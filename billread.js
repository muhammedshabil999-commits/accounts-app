/* Purchase bill reader for the Accounts app.
   Reads a bill photo (JPG/PNG) or PDF, finds the supplier GSTIN, bill number, date and the GST amounts,
   and checks that taxable value + tax adds up to the bill total before anything is filled in. */
(function () {
  const r2 = n => Math.round(((+n || 0) + Number.EPSILON) * 100) / 100;
  const pad = n => String(n).padStart(2, '0');
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const RATES = [5, 12, 18, 28, 3, 0.25, 1.5, 6, 40];
  const STATES = { '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '19': 'West Bengal', '24': 'Gujarat', '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '36': 'Telangana', '37': 'Andhra Pradesh' };

  /* ---- GSTIN ---- */
  // OCR often swaps letters and digits; fix them by position (2 digits, 5 letters, 4 digits, letter, entity, Z, check)
  const toD = { O: '0', D: '0', Q: '0', I: '1', L: '1', T: '1', Z: '2', S: '5', B: '8', G: '6' };
  const toL = { 0: 'O', 1: 'I', 2: 'Z', 5: 'S', 8: 'B', 6: 'G' };
  function fixGstin(s) {
    s = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (s.length !== 15) return null;
    const a = s.split('');
    const want = 'DDLLLLLDDDDLXZX';
    for (let i = 0; i < 15; i++) {
      if (want[i] === 'D' && !/\d/.test(a[i])) a[i] = toD[a[i]] || a[i];
      if (want[i] === 'L' && !/[A-Z]/.test(a[i])) a[i] = toL[a[i]] || a[i];
      if (want[i] === 'Z' && a[i] === '2') a[i] = 'Z';
    }
    const g = a.join('');
    return /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(g) && +g.slice(0, 2) >= 1 && +g.slice(0, 2) <= 38 ? g : null;
  }
  function findGstins(lines) {
    const out = [];
    lines.forEach((l, i) => {
      const s = l.replace(/GSTIN|UIN|GST\s*NO|GST\s*IN/gi, ' ');
      for (const m of (s.toUpperCase() + ' | ' + s.toUpperCase().replace(/ /g, '')).matchAll(/[0-9OIDQSZLT]{2}[A-Z0-9]{5}[0-9OIDQSZLTBG]{4}[A-Z0-9]{2}[Z2][A-Z0-9]/g)) {
        const g = fixGstin(m[0]); if (g && !out.some(x => x.g === g)) out.push({ g, i });
      }
    });
    return out;
  }
  const BUYER_W = /(^|[\s|©:.,'’])(m\/s|party|buyer|bill(ed)?\s*to|ship(ped)?\s*to|consignee|customer|recipient\s*details|details\s*of\s*(receiver|recipient|buyer))\s*[:’'.\-]\s*[A-Za-z]{3}/i;
  const isBuyer = l => BUYER_W.test(l) || /^\W{0,6}to\s*[:.\-]\s*[A-Za-z]{3}/i.test(l);

  /* ---- dates ---- */
  function dates(s) {
    const out = [];
    for (const m of s.matchAll(/\b(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4}|\d{2})\b/g)) {
      let y = +m[3]; if (y < 100) y += 2000; const mo = +m[2], d = +m[1];
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y > 2015 && y < 2040) out.push(y + '-' + pad(mo) + '-' + pad(d));
    }
    for (const m of s.matchAll(/\b(\d{1,2})\s*[\-\/ .]?\s*([A-Za-z]{3})[A-Za-z]*\.?\s*[\-\/ ,.]?\s*'?(\d{4}|\d{2})\b/g)) {
      const mi = MON.indexOf(m[2].toLowerCase()); let y = +m[3]; if (y < 100) y += 2000;
      if (mi >= 0 && +m[1] >= 1 && +m[1] <= 31 && y > 2015 && y < 2040) out.push(y + '-' + pad(mi + 1) + '-' + pad(m[1]));
    }
    return out;
  }

  /* ---- money ---- */
  function moneyIn(s) {
    const out = [];
    for (const m of s.matchAll(/(?<![\d.])(\d{1,3}(?:,\d{2,3})+|\d+)\s?[.,]\s?(\d{2})(?![\d%])/g)) {
      const v = parseFloat(m[1].replace(/,/g, '') + '.' + m[2]);
      if (v > 0 && v < 1e9) out.push(v);
    }
    return out;
  }

  // "Rupees Seventeen Thousand One Hundred Fourteen Only" → 17114 (amounts in words are easier for OCR than small digits)
  const NUMW = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const MULW = { hundred: 100, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7 };
  function wordsAmount(line) {
    const m = line.match(/\b(?:rupees|inr|rs\.?)\s+([a-z\s\-]+?)(?:\s+and\s+([a-z\s\-]+?)\s+paise)?\s+only\b/i); if (!m) return null;
    const val = t => { let tot = 0, cur = 0, any = false; for (const w of t.toLowerCase().split(/[\s\-]+/)) { if (w in NUMW) { cur += NUMW[w]; any = true } else if (w === 'hundred') cur *= 100; else if (w in MULW) { tot += (cur || 1) * MULW[w]; cur = 0; any = true } else if (w !== 'and' && w) return null } return any ? tot + cur : null };
    const r = val(m[1]); if (r == null) return null; const p = m[2] ? val(m[2]) : 0;
    return r + (p || 0) / 100;
  }

  function parseBill(text, own) {
    const lines = String(text || '').split(/\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const all = lines.join('\n');
    own = String(own || '').toUpperCase();
    const res = { gstin: '', buyerGstin: '', name: '', no: '', d: '', inter: null, items: [], total: null, rnd: false, ok: false, msg: '' };

    // GSTINs: the supplier is the one that isn't ours and isn't in a "To / Party / Buyer" block
    const gs = findGstins(lines);
    const buyerAt = lines.map((l, i) => isBuyer(l) ? i : -1).filter(i => i >= 0);
    for (const x of gs) x.buyer = x.g === own || buyerAt.some(b => x.i >= b && x.i - b <= 10);
    const sup = gs.find(x => !x.buyer && x.g !== own);
    if (sup) res.gstin = sup.g;
    const buy = gs.find(x => x.buyer || x.g === own); if (buy) res.buyerGstin = buy.g;

    // supplier name: "for XYZ" signature line, else a company-looking line outside the buyer block
    const CO = /\b(pvt|private|ltd|limited|llp|traders?|trading|enterprises?|agenc(y|ies)|stores?|industries|corporation|company|& ?co|marketing|distributors?|associates|electricals?|hardwares?|textiles?|agencies)\b/i;
    for (const l of lines) { const m = l.match(/\bfor\s+([A-Z][A-Z0-9&.,'\- ]{3,60})$/); if (m && CO.test(m[1])) { res.name = m[1].replace(/[\s.,\-]+$/, '').trim(); break } }
    if (!res.name) {
      const lim = sup ? sup.i : Math.min(lines.length, 15);
      for (let i = 0; i < lim; i++) {
        const l = lines[i]; if (buyerAt.some(b => i >= b && i - b <= 10) || !CO.test(l) || /invoice|jurisdiction|gstin|bank/i.test(l)) continue;
        const m = l.match(/([A-Z][A-Z0-9&.'\- ]*\b(?:PVT|PRIVATE|LTD|LIMITED|LLP|TRADERS?|ENTERPRISES?|AGENC(?:Y|IES)|STORES?|INDUSTRIES|CORPORATION|& ?CO|DISTRIBUTORS?|ELECTRICALS?|HARDWARES?)\b[A-Z.\s]*)/);
        if (m) { res.name = m[1].trim(); break }
      }
    }

    // bill number; OCR often reads "/" as I, 1 or 7, so prefer a look-alike copy (e.g. "Ref. No.") that kept the slash
    const nos = [];
    for (const l of lines) {
      const m = l.match(/\b(invoice|inv|bill|qtn|quotation|voucher|ref)\.?\s*(no|number|#|num)\b\.?\s*[:\-.]?\s*([A-Z0-9][A-Z0-9\/\-]{1,24})/i);
      if (m && /\d/.test(m[3])) nos.push({ ref: /^ref/i.test(m[1]), v: m[3].toUpperCase() });
    }
    const main = nos.find(x => !x.ref);
    if (main) {
      const nm = x => x.replace(/[\/I1L7|]/g, '#');
      const alt = nos.find(x => x !== main && x.v.includes('/') && nm(x.v) === nm(main.v) && x.v.length === main.v.length);
      const sl = x => (x.match(/\//g) || []).length;
      res.no = alt && sl(alt.v) > sl(main.v) ? alt.v : main.v;
    }

    // date: one on a "date / dated" line first, else the first date anywhere
    for (const l of lines) if (/\bdated?\b/i.test(l) && !/due|po\b|order|l\.?r/i.test(l)) { const d = dates(l); if (d.length) { res.d = d[0]; break } }
    if (!res.d) { const d = dates(all); if (d.length) res.d = d[0] }

    // amounts
    const V = [], W = []; for (const l of lines) { for (const v of moneyIn(l)) if (!V.includes(v)) V.push(v); const w = wordsAmount(l); if (w) { W.push(w); if (!V.includes(w)) V.push(w) } }
    const has = (x, tol = 0.02) => V.some(v => Math.abs(v - x) <= tol);
    const hasTotal = x => { // total may be rounded to the rupee
      const r = Math.round(x); if (Math.abs(r - x) <= 1 && has(r, 0.001)) return { t: r, rnd: Math.abs(r - x) > 0.004 };
      if (has(x, 0.011)) return { t: x, rnd: false }; return null;
    };
    const cgstWord = /\b(c\s?gst|s\s?gst|utgst)/i.test(all), igstWord = /\bi\s?gst/i.test(all);
    const taxOf = (T, r) => ({ tax: r2(T * r / 100), half: r2(T * r / 200) });
    const evidence = (T, r) => { const { tax, half } = taxOf(T, r); let e = 0; if (has(half)) e += 2; if (has(tax)) e += 1; return e };
    let best = null;
    const cands = V.filter(v => v >= 1).sort((a, b) => b - a);
    // one GST rate: the right answer is the one whose bill total is biggest (item lines also "add up" on their own)
    for (const T of cands) for (const r of RATES) {
      const e = evidence(T, r); if (!e) continue;
      const tt = hasTotal(r2(T + taxOf(T, r).tax)); if (!tt || tt.t < T + 0.5) continue;
      const sc = tt.t * 10 + e;
      if (!best || sc > best.sc) best = { sc, items: [{ tx: T, r }], total: tt.t, rnd: tt.rnd, half: has(taxOf(T, r).half) };
    }
    // the grand total wasn't read: accept a rate when both the half tax (CGST) and the full tax are on the bill
    if (!best) for (const T of cands) for (const r of RATES) {
      if (evidence(T, r) < 3 || W.some(w => w > T + taxOf(T, r).tax + 1)) continue;
      const tot = r2(T + taxOf(T, r).tax);
      best = { items: [{ tx: T, r }], total: Math.round(tot), rnd: true, half: true, noTotal: true }; break;
    }
    // two GST rates, when no single rate adds up
    if (!best) {
      const small = cands.slice(0, 80);
      for (let a = 0; a < small.length && !best; a++) for (const ra of RATES) {
        if (!evidence(small[a], ra)) continue;
        for (let b = a + 1; b < small.length; b++) for (const rb of RATES) {
          if (rb === ra || !evidence(small[b], rb)) continue;
          const T = small[a] + small[b], tax = taxOf(small[a], ra).tax + taxOf(small[b], rb).tax;
          const tt = hasTotal(r2(T + tax)); if (!tt || tt.t < T + 0.5) continue;
          best = { items: [{ tx: small[a], r: ra }, { tx: small[b], r: rb }], total: tt.t, rnd: tt.rnd, half: has(taxOf(small[a], ra).half) };
          break;
        }
      }
    }
    if (best) {
      res.items = best.items; res.total = best.total; res.rnd = best.rnd; res.ok = true; res.noTotal = !!best.noTotal;
      res.inter = igstWord && !cgstWord ? true : (best.half || cgstWord) ? false : null;
    } else {
      // no combination adds up: report the biggest "total"-looking number so the user can enter the split
      for (const l of lines) if (/\b(grand\s*total|bill\s*amount|net\s*amount|invoice\s*(total|value|amount)|total\s*amount)\b/i.test(l)) { const m = moneyIn(l); if (m.length) res.total = Math.max(...m) }
      res.msg = 'The amounts on this bill could not be matched up. Enter the taxable value and GST rate yourself.';
    }
    if (res.inter == null && res.gstin && own) res.inter = res.gstin.slice(0, 2) !== own.slice(0, 2);
    if (res.gstin) res.state = STATES[res.gstin.slice(0, 2)] || '';
    return res;
  }

  /* ---- reading the file ---- */
  const loadS = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.append(s) });
  let worker = null;
  async function ocr() {
    if (worker) return worker;
    if (!window.Tesseract) await loadS('lib/tesseract/tesseract.min.js');
    const base = new URL('lib/tesseract/', location.href).href;
    const w = await Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base, gzip: true, workerBlobURL: false });
    await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    return worker = w;
  }
  // Photos are often small or dim: scale to about 2200px wide, grey, and stretch the contrast before OCR
  function prep(src, w0, h0, target) {
    let kk = Math.max(1, Math.min(3.2, (target || 2200) / Math.max(w0, 1)));
    kk = Math.min(kk, Math.sqrt(14e6 / Math.max(1, w0 * h0))); // keep phones from running out of memory
    const c = document.createElement('canvas'); c.width = Math.round(w0 * kk); c.height = Math.round(h0 * kk);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data, hist = new Uint32Array(256);
    for (let i = 0; i < p.length; i += 4) { const g = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000 | 0; p[i] = g; hist[g]++ }
    const n = p.length / 4; let lo = 0, hi = 255, s = 0; for (; lo < 255; lo++) { s += hist[lo]; if (s > n * 0.01) break } s = 0; for (; hi > 0; hi--) { s += hist[hi]; if (s > n * 0.01) break }
    const sc = 255 / Math.max(1, hi - lo);
    for (let i = 0; i < p.length; i += 4) { const g = Math.max(0, Math.min(255, (p[i] - lo) * sc)); p[i] = p[i + 1] = p[i + 2] = g }
    x.putImageData(d, 0, 0); return c;
  }
  const target2 = [2200, 1600];
  async function imageText(file, onPass) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(Object.assign(new Error('This picture could not be opened. Use a JPG or PNG photo.'), { code: 'bad-image' })); i.src = url });
      const w = await ocr(), texts = [];
      for (const target of target2) {
        const c = prep(img, img.naturalWidth, img.naturalHeight, target);
        const r = await w.recognize(c); c.width = c.height = 0; texts.push(r.data.text);
        if (onPass && !onPass(texts.join('\n'))) break; // stop when the first reading already adds up
      }
      return texts.join('\n');
    } finally { URL.revokeObjectURL(url) }
  }
  async function pdfText(file, password, progress) {
    if (!window.pdfjsLib) { await loadS('lib/pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js' }
    let doc;
    try { doc = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password: password || undefined }).promise }
    catch (e) { if (e && e.name === 'PasswordException') throw Object.assign(new Error(password ? 'wrong-password' : 'needs-password'), { code: password ? 'wrong-password' : 'needs-password' }); throw e }
    const out = [];
    for (let n = 1; n <= Math.min(doc.numPages, 3); n++) {
      const page = await doc.getPage(n), tc = await page.getTextContent();
      const rows = {};
      for (const it of tc.items) { if (!it.str || !it.str.trim()) continue; const y = Math.round(it.transform[5] / 3); (rows[y] = rows[y] || []).push([it.transform[4], it.str]) }
      const txt = Object.keys(rows).map(Number).sort((a, b) => b - a).map(y => rows[y].sort((a, b) => a[0] - b[0]).map(x => x[1]).join(' ')).join('\n');
      if (txt.replace(/\s/g, '').length > 60) out.push(txt);
      else {
        progress && progress('Reading page ' + n + ' (OCR)…');
        const vp = page.getViewport({ scale: 200 / 72 }), c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        const g = prep(c, c.width, c.height); c.width = c.height = 0;
        const w = await ocr(); const r = await w.recognize(g); g.width = g.height = 0; out.push(r.data.text);
      }
      page.cleanup();
    }
    doc.destroy();
    return out.join('\n');
  }
  async function readBill(file, own, progress, password) {
    const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
    progress && progress(isPdf ? 'Opening the PDF…' : 'Getting the text reader ready…');
    const text = isPdf ? await pdfText(file, password, progress) : (await ocr().then(() => progress && progress('Reading the bill…')), await imageText(file, t => { const r = parseBill(t, own); if (r.ok && !r.noTotal && r.gstin && r.d) return false; progress && progress('Reading the bill again more closely…'); return true }));
    window._lastBillText = text;
    return parseBill(text, own);
  }
  window.readBill = readBill;
  window.parseBill = parseBill;
})();
