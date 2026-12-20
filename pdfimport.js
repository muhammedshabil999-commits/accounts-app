/* Bank statement PDF reader for the Accounts app.
   Reads text PDFs with pdf.js; pages that are only pictures (scanned or "compressed") are read with OCR (tesseract.js).
   Every line is checked against the running balance; lines whose numbers don't add up are flagged for review. */
(function () {
  const SCALE = 200 / 72; // render scale for OCR, about 200 dpi
  const MON = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  const pad = n => String(n).padStart(2, '0');
  const r2 = n => Math.round(((+n || 0) + Number.EPSILON) * 100) / 100;
  const loadS = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.append(s) });

  let pdfReady = null, ocrWorker = null;
  function pdfLib() {
    return pdfReady || (pdfReady = loadS('lib/pdf.min.js').then(() => { pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js'; return pdfjsLib }).catch(e => { pdfReady = null; throw e }));
  }
  async function ocr() {
    if (ocrWorker) return ocrWorker;
    if (!window.Tesseract) await loadS('lib/tesseract/tesseract.min.js');
    const base = new URL('lib/tesseract/', location.href).href;
    const w = await Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base, gzip: true, workerBlobURL: false });
    await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    return ocrWorker = w;
  }

  /* ---- dates ---- */
  function dateOf(words, i) {
    // returns [iso, wordsUsed] for a date starting at words[i]
    const a = words[i]?.t || '', b = words[i + 1]?.t || '', c = words[i + 2]?.t || '';
    let m = a.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (m) { let y = +m[3]; if (y < 100) y += 2000; if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return [y + '-' + pad(m[2]) + '-' + pad(m[1]), 1]; return null }
    m = a.match(/^(\d{1,2})[\-\/ ]?([A-Za-z]{3})[A-Za-z]*[\-\/ ,]?(\d{2,4})$/);
    if (m) { const mi = MON.indexOf(m[2].toLowerCase()); if (mi >= 0) { let y = +m[3]; if (y < 100) y += 2000; return [y + '-' + pad(mi + 1) + '-' + pad(m[1]), 1] } }
    m = a.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return [a, 1];
    if (/^\d{1,2}$/.test(a) && /^[A-Za-z]{3,9},?$/.test(b) && /^\d{2,4}$/.test(c)) { const mi = MON.indexOf(b.slice(0, 3).toLowerCase()); if (mi >= 0) { let y = +c; if (y < 100) y += 2000; return [y + '-' + pad(mi + 1) + '-' + pad(a), 3] } }
    return null;
  }
  const MONEY = /^\(?-?[₹]?[\d,]*\d\.\d{2}\)?(cr|dr)?$/i;
  const money = t => { const neg = /^\(.*\)$/.test(t) || /^-/.test(t) || /dr$/i.test(t); const v = parseFloat(t.replace(/[^\d.]/g, '')); return isNaN(v) ? null : (neg ? -v : v) };

  /* ---- page → lines of words {t,x0,x1,y,h} ---- */
  async function textLines(page) {
    const vp = page.getViewport({ scale: SCALE });
    const tc = await page.getTextContent();
    const words = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
      const w = (it.width || 0) * SCALE, h = Math.abs(it.transform[3] || it.height || 8) * SCALE;
      const parts = it.str.split(/(\s+)/); let off = 0; const per = it.str.length ? w / it.str.length : 0;
      for (const p of parts) { if (p.trim()) words.push({ t: p, x0: x + off * per, x1: x + (off + p.length) * per, y: y - h, h }); off += p.length }
    }
    return group(words);
  }
  function group(words) {
    words.sort((a, b) => a.y - b.y || a.x0 - b.x0);
    const lines = [];
    for (const w of words) {
      const l = lines[lines.length - 1];
      if (l && Math.abs(w.y - l.y) < Math.max(4, l.h * 0.5)) { l.words.push(w); l.h = Math.max(l.h, w.h) }
      else lines.push({ y: w.y, h: w.h, words: [w] });
    }
    for (const l of lines) l.words.sort((a, b) => a.x0 - b.x0);
    return lines;
  }
  async function ocrLines(page, onStep) {
    const vp = page.getViewport({ scale: SCALE });
    const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const w = await ocr(); onStep && onStep();
    const r = await w.recognize(c, {}, { blocks: true });
    const out = [];
    for (const b of r.data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) {
      const ws = l.words.filter(x => x.text.trim()).map(x => ({ t: x.text.trim(), x0: x.bbox.x0, x1: x.bbox.x1, y: x.bbox.y0, h: x.bbox.y1 - x.bbox.y0 }));
      if (ws.length) out.push({ y: Math.min(...ws.map(x => x.y)), h: Math.max(...ws.map(x => x.h)), words: ws.sort((a, b) => a.x0 - b.x0) });
    }
    c.width = c.height = 0;
    return out;
  }

  /* ---- lines → transactions ---- */
  function parse(pages) {
    const tx = []; let opening = null, cur = null;
    for (const lines of pages) {
      let last = null;
      for (const l of lines) {
        const ws = l.words.filter(w => !/^[|\[\]{}()_]+$/.test(w.t));
        if (!ws.length) continue;
        const text = ws.map(w => w.t).join(' ');
        if (opening == null && /opening\s+balance|balance\s+(b\/f|brought)/i.test(text)) {
          const m = ws.filter(w => MONEY.test(w.t)); if (m.length) { opening = money(m[m.length - 1].t); const nx = ws[ws.indexOf(m[m.length - 1]) + 1]; if (nx && /^dr$/i.test(nx.t)) opening = -Math.abs(opening) }
          continue;
        }
        // a transaction line starts with a date among its first words
        let k = -1, d = null;
        for (let i = 0; i < Math.min(3, ws.length); i++) { const r = dateOf(ws, i); if (r) { k = i; d = r; break } }
        if (d) {
          let j = k + d[1]; const d2 = dateOf(ws, j); if (d2) j += d2[1]; // value date
          const rest = ws.slice(j);
          const mi = rest.map((w, i) => MONEY.test(w.t) ? i : -1).filter(i => i >= 0);
          if (!mi.length) { cur = null; continue }
          const mon = mi.map(i => { let v = money(rest[i].t); const nx = rest[i + 1]; if (nx && /^dr\.?$/i.test(nx.t)) v = -Math.abs(v); return { v, x: rest[i].x0, i } });
          const bal = mon.length >= 2 ? mon[mon.length - 1] : null, amt = mon.length >= 2 ? mon[mon.length - 2] : mon[0];
          cur = { d: d[0], words: rest.slice(0, mi[0]), cont: [], amt: Math.abs(amt.v), ax: amt.x, bal: bal ? bal.v : null, single: !bal, y: l.y, h: l.h, nx: rest[0]?.x0 };
          tx.push(cur); last = l; continue;
        }
        // continuation of the narration: starts near the narration column, close below the previous line, no amounts
        if (cur && last && l.y - (last.y + last.h) < Math.max(last.h, l.h) * 1.6 && !ws.some(w => MONEY.test(w.t)) && cur.nx != null && Math.abs(ws[0].x0 - cur.nx) < cur.h * 2.5) {
          cur.cont.push(ws); last = l; continue;
        }
        cur = null; last = null;
      }
      cur = null;
    }
    // narration column ends where continuation lines end
    // (footers and stray lines are much wider than the column, so use the 90th percentile and drop wider lines)
    const edges = []; for (const t of tx) for (const ws of t.cont) edges.push(ws[ws.length - 1].x1);
    edges.sort((a, b) => a - b);
    const nEnd = edges.length >= 5 ? edges[Math.floor(edges.length * 0.9)] : 0;
    for (const t of tx) {
      if (nEnd) t.cont = t.cont.filter(ws => ws[ws.length - 1].x1 <= nEnd + t.h * 1.5);
      const keep = nEnd ? t.words.filter(w => w.x1 <= nEnd + t.h * 1.5) : t.words;
      t.nar = [keep, ...t.cont].map(ws => ws.map(w => w.t).join(' ')).join(' ').replace(/\s+/g, ' ').replace(/^[|:\s]+/, '').trim();
    }
    // a line read with one number: is it the amount or the balance? The next line's balance tells.
    for (let i = 0; i < tx.length; i++) {
      const t = tx[i], n = tx[i + 1];
      if (t.bal != null || !n || n.bal == null || n.single) continue;
      const cands = [r2(n.bal - n.amt), r2(n.bal + n.amt)];
      const prevBal = i ? tx[i - 1].bal : opening;
      if (prevBal == null) continue;
      const ok = cands.filter(c => Math.abs(Math.abs(c - prevBal) - t.amt) < 0.011);
      if (ok.length === 1) t.bal = ok[0];
      else if (ok.length === 0) { const asBal = cands.find(c => Math.abs(c - t.amt) < 0.011); if (asBal != null) { t.bal = asBal; t.amt = Math.abs(r2(asBal - prevBal)) } }
      else t.both = cands; // both fit: decide by column below
    }
    // direction from the running balance
    let prev = opening; const wx = [], dx = [];
    for (const t of tx) {
      t.wd = 0; t.dep = 0; t.flag = '';
      if (prev != null && t.bal != null) {
        const diff = r2(t.bal - prev);
        if (Math.abs(Math.abs(diff) - t.amt) < 0.011) { if (diff < 0) { t.wd = t.amt; wx.push(t.ax) } else { t.dep = t.amt; dx.push(t.ax) } }
        else t.flag = 'Balance doesn’t add up: check the amount';
      } else if (t.bal == null) t.flag = 'No balance on this line: check the amount';
      else t.flag = 'No opening balance: check in or out';
      if (t.bal != null) prev = t.bal;
    }
    const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
    const aw = avg(wx), ad = avg(dx);
    const sep = aw != null && ad != null ? Math.abs(aw - ad) : 0;
    for (let i = 0; i < tx.length; i++) {
      const t = tx[i]; if (!t.flag && !t.both) continue;
      const dw = aw != null ? Math.abs(t.ax - aw) : Infinity, dd = ad != null ? Math.abs(t.ax - ad) : Infinity;
      const out = dw <= dd; t.wd = out ? t.amt : 0; t.dep = out ? 0 : t.amt;
      const clear = sep && Math.min(dw, dd) < sep / 4;
      // the column settles it when the balance can't: the first line, or a line whose balance was missing but fits either way
      if (clear && (t.both || (i === 0 && opening == null))) {
        t.flag = ''; if (t.both) { const p = i ? tx[i - 1].bal : opening; t.bal = r2(p + (out ? -t.amt : t.amt)) }
        const n = tx[i + 1]; if (n && n.flag && n.bal != null && t.bal != null && Math.abs(Math.abs(r2(n.bal - t.bal)) - n.amt) < 0.011) { n.flag = ''; if (n.bal < t.bal) { n.wd = n.amt; n.dep = 0 } else { n.dep = n.amt; n.wd = 0 } }
      }
    }
    return { opening, rows: tx.map(t => ({ d: t.d, nar: t.nar, wd: r2(t.wd), dep: r2(t.dep), bal: t.bal, flag: t.flag })) };
  }

  async function readPdfStatement(file, progress, password) {
    const lib = await pdfLib();
    let doc;
    try { doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password: password || undefined }).promise }
    catch (e) { if (e && e.name === 'PasswordException') { const x = new Error(password ? 'wrong-password' : 'needs-password'); x.code = password ? 'wrong-password' : 'needs-password'; throw x } throw e }
    const pages = []; let ocrUsed = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      let lines = await textLines(page);
      if (lines.reduce((s, l) => s + l.words.length, 0) < 15) {
        progress && progress(ocrUsed ? 'Reading page ' + n + ' of ' + doc.numPages + ' (OCR)…' : 'Getting the text reader ready…');
        lines = await ocrLines(page, () => progress && progress('Reading page ' + n + ' of ' + doc.numPages + ' (OCR)…')); ocrUsed++;
      } else progress && progress('Reading page ' + n + ' of ' + doc.numPages + '…');
      pages.push(lines); page.cleanup();
    }
    doc.destroy();
    window._lastPdfPages = pages;
    const out = parse(pages); out.ocr = ocrUsed; out.pages = pages.length;
    return out;
  }
  window.readPdfStatement = readPdfStatement;
  window._parsePdfLines = parse; // for tests
})();
