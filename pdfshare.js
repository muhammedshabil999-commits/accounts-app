/* Makes a PDF of the print view on the phone itself (no server), so it can be shared to WhatsApp, Gmail and so on.
   The page is laid out in a hidden frame with the app's print styles, drawn page by page on a canvas, and saved
   with an invisible text layer so the PDF can be searched and copied from. */
(() => {
  const PX = 96 / 25.4;               // css px per mm
  const tick = () => new Promise(r => setTimeout(r, 0));
  const clear = c => !c || c === 'transparent' || /^rgba\(.*,\s*0\)$/.test(c) || /\/\s*0\)$/.test(c);

  async function frameFor(src, W) {
    const f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1; f.setAttribute('scrolling', 'no');
    f.style.cssText = 'position:fixed;left:-20000px;top:0;border:0;visibility:visible;height:1200px;width:' + W + 'px';
    document.body.append(f);
    const d = f.contentDocument;
    d.open(); d.write('<!DOCTYPE html><html><head></head><body></body></html>'); d.close();
    const root = document.documentElement;
    d.documentElement.className = root.className;
    d.documentElement.style.cssText = root.style.cssText;
    d.documentElement.dataset.theme = 'light';
    const asPrint = t => t.replace(/@media\s+print/g, '@media all');
    for (const n of document.head.querySelectorAll('style,link[rel=stylesheet]')) {
      if (n.tagName === 'LINK') { const l = d.createElement('link'); l.rel = 'stylesheet'; l.href = n.href; d.head.append(l) }
      else { const s = d.createElement('style'); s.textContent = asPrint(n.textContent); d.head.append(s) }
    }
    const own = d.createElement('style');
    own.textContent = 'html{color-scheme:light!important;overflow:hidden}body{margin:0!important;padding:0!important;min-height:0!important}main{margin:0!important;padding:0!important;max-width:none!important}*{font-variant-numeric:normal!important;transition:none!important;animation:none!important}tr:focus,.it:focus{outline:0!important}';
    d.head.append(own);
    for (const [k, v] of Object.entries(document.body.dataset)) d.body.dataset[k] = v;
    const c = d.importNode(src, true);
    c.querySelectorAll('style').forEach(s => { s.textContent = asPrint(s.textContent) });
    c.querySelectorAll('script').forEach(s => s.remove());
    d.body.append(c);
    await Promise.all([...d.images].map(i => i.decode ? i.decode().catch(() => {}) : 0));
    await Promise.race([
      (async () => {
        await Promise.all([...d.querySelectorAll('link')].map(l => l.sheet ? 0 : new Promise(r => { l.onload = l.onerror = r })));
        c.getBoundingClientRect();
        await d.fonts?.ready;
      })(),
      new Promise(r => setTimeout(r, 3000))
    ]);
    return { f, d, c };
  }

  /* Everything visible, in paint order, plus the places where a page must not be cut. */
  function collect(d, root) {
    const win = d.defaultView, items = [], atoms = [], forced = [], heads = [];
    const range = d.createRange();
    const seg = window.Intl?.Segmenter ? new Intl.Segmenter() : null;
    const glyphs = s => seg ? [...seg.segment(s)].map(x => x.segment) : Array.from(s);
    const add = (y0, y1, draw, text) => items.push({ y0, y1, draw, text });

    function box(el, cs) {
      const rs = cs.display === 'inline' ? [...el.getClientRects()] : [el.getBoundingClientRect()];
      const bg = cs.backgroundColor, rad = parseFloat(cs.borderTopLeftRadius) || 0;
      const sides = ['Top', 'Right', 'Bottom', 'Left'].map(s => ({ w: parseFloat(cs['border' + s + 'Width']) || 0, st: cs['border' + s + 'Style'], c: cs['border' + s + 'Color'] }))
        .map(b => b.st === 'none' || b.st === 'hidden' || clear(b.c) ? { ...b, w: 0 } : b);
      const any = sides.some(b => b.w);
      if (clear(bg) && !any) return;
      const mid = /^table/.test(cs.display) && cs.borderCollapse === 'collapse';
      for (const r of rs) {
        if (!r.width && !r.height) continue;
        add(r.top - 3, r.bottom + 3, g => {
          const path = i => { g.beginPath(); if (rad && g.roundRect) g.roundRect(r.left + i, r.top + i, r.width - 2 * i, r.height - 2 * i, Math.max(0, rad - i)); else g.rect(r.left + i, r.top + i, r.width - 2 * i, r.height - 2 * i) };
          if (!clear(bg)) {
            g.fillStyle = bg;
            if (rad) { path(0); g.fill() }
            else {                       // on whole pixels, so cells side by side leave no hairline gap
              const t = g.getTransform(), X = v => (Math.round(v * t.a + t.e) - t.e) / t.a, Y = v => (Math.round(v * t.d + t.f) - t.f) / t.d;
              g.fillRect(X(r.left), Y(r.top), X(r.right) - X(r.left), Y(r.bottom) - Y(r.top));
            }
          }
          if (!any) return;
          if (rad && sides.every(b => b.w === sides[0].w && b.c === sides[0].c)) { g.strokeStyle = sides[0].c; g.lineWidth = sides[0].w; path(sides[0].w / 2); g.stroke(); return }
          sides.forEach((b, k) => {
            if (!b.w) return;
            const o = mid ? 0 : b.w / 2, hor = k % 2 === 0;
            const at = k === 0 ? r.top + o : k === 2 ? r.bottom - o : k === 1 ? r.right - o : r.left + o;
            const line = (p, w) => { g.lineWidth = w; g.beginPath(); if (hor) { g.moveTo(r.left, p); g.lineTo(r.right, p) } else { g.moveTo(p, r.top); g.lineTo(p, r.bottom) } g.stroke() };
            g.strokeStyle = b.c;
            g.setLineDash(b.st === 'dashed' ? [b.w * 3, b.w * 3] : b.st === 'dotted' ? [b.w, b.w] : []);
            if (b.st === 'double' && b.w >= 3) { line(at - b.w / 3, b.w / 3); line(at + b.w / 3, b.w / 3) } else line(at, b.w);
            g.setLineDash([]);
          });
        });
      }
    }

    function text(n, cs) {
      const raw = n.data;
      if (!/\S/.test(raw)) return;
      range.selectNodeContents(n);
      const all = [...range.getClientRects()].filter(r => r.width > 0);
      if (!all.length) return;
      const lines = [];
      const push = (s, r) => {
        const l = lines[lines.length - 1];
        if (l && Math.abs(l.top - r.top) < 2 && r.left >= l.left - 1) { l.s += s; l.right = Math.max(l.right, r.right) }
        else lines.push({ s, left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      };
      if (all.length === 1) {
        const a = raw.search(/\S/), z = raw.trimEnd().length;   // leave out the spaces at both ends, they shift the text
        range.setStart(n, a); range.setEnd(n, z);
        push(raw.slice(a, z), range.getBoundingClientRect());
      }
      else {
        const re = /\S+\s*/g; let m;
        while ((m = re.exec(raw))) {
          const word = m[0].trimEnd();
          range.setStart(n, m.index); range.setEnd(n, m.index + word.length);
          const rs = [...range.getClientRects()].filter(r => r.width > 0);
          if (rs.length === 1) push(m[0], rs[0]);
          else { let i = m.index; for (const ch of glyphs(word)) { range.setStart(n, i); range.setEnd(n, i += ch.length); const r = range.getBoundingClientRect(); if (r.width) push(ch, r) } if (lines.length) lines[lines.length - 1].s += ' ' }
        }
      }
      const font = [cs.fontStyle, cs.fontWeight, cs.fontSize, cs.fontFamily].join(' '), size = parseFloat(cs.fontSize), ls = parseFloat(cs.letterSpacing) || 0, col = cs.color;
      const pre = /pre/.test(cs.whiteSpace), up = cs.textTransform, und = /underline/.test(cs.textDecorationLine || '');
      for (const l of lines) {
        let s = pre ? l.s.replace(/[\n\r]/g, '') : l.s.replace(/\s+/g, ' ').trim();
        if (!s) continue;
        if (up === 'uppercase') s = s.toUpperCase(); else if (up === 'lowercase') s = s.toLowerCase(); else if (up === 'capitalize') s = s.replace(/(^|\s)\S/g, c => c.toUpperCase());
        const w = l.right - l.left;
        atoms.push({ t: l.top, b: l.bottom });
        const it = { s, x: l.left, w, size, y: l.bottom - (l.bottom - l.top - size) / 2 - size * .2 };
        add(l.top - 2, l.bottom + 2, g => {
          g.font = font; g.fillStyle = col; g.textBaseline = 'alphabetic';
          const m = g.measureText('x'), a = m.fontBoundingBoxAscent ?? size * .9, de = m.fontBoundingBoxDescent ?? size * .22;
          const y = l.top + (l.bottom - l.top - a - de) / 2 + a;
          it.y = y;
          if (ls && !('letterSpacing' in g)) { let x = l.left; for (const ch of glyphs(s)) { g.fillText(ch, x, y); x += g.measureText(ch).width + ls } }
          else {
            if ('letterSpacing' in g) g.letterSpacing = ls + 'px';
            const mw = g.measureText(s).width;
            /* same font, so the widths agree; the squeeze only covers small rounding or a missing font */
            if (mw > w + .5) { g.save(); g.translate(l.left, y); g.scale(w / mw, 1); g.fillText(s, 0, 0); g.restore() } else g.fillText(s, l.left, y);
            if ('letterSpacing' in g) g.letterSpacing = '0px';
          }
          if (und) g.fillRect(l.left, y + size * .1, w, Math.max(.6, size * .06));
        }, it);
      }
    }

    (function walk(el) {
      const cs = win.getComputedStyle(el);
      if (cs.display === 'none') return;
      const r = el.getBoundingClientRect(), tag = el.tagName;
      if (cs.visibility !== 'hidden') {
        box(el, cs);
        if (tag === 'IMG' && el.naturalWidth && r.width) {
          const iw = el.naturalWidth, ih = el.naturalHeight, fit = cs.objectFit === 'contain' ? Math.min(r.width / iw, r.height / ih) : 0;
          const w = fit ? iw * fit : r.width, ht = fit ? ih * fit : r.height;
          add(r.top, r.bottom, g => g.drawImage(el, r.left + (r.width - w) / 2, r.top + (r.height - ht) / 2, w, ht));
          atoms.push({ t: r.top, b: r.bottom });
        }
      }
      if (tag === 'TR' || cs.breakInside === 'avoid' || cs.breakInside === 'avoid-page') atoms.push({ t: r.top, b: r.bottom });
      if (/^H[1-4]$/.test(tag)) atoms.push({ t: r.top, b: r.bottom + 48 });
      if (tag === 'THEAD' && r.height) { atoms.push({ t: r.top, b: r.bottom + 24 }); const t = el.closest('table').getBoundingClientRect(); heads.push({ t: r.top, b: r.bottom, end: t.bottom, l: t.left, r: t.right }) }
      if (cs.breakBefore === 'page') forced.push(r.top);
      if (cs.breakAfter === 'page') forced.push(r.bottom);
      if (tag === 'IMG' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'INPUT') return;
      for (const n of el.childNodes) { if (n.nodeType === 1) walk(n); else if (n.nodeType === 3 && cs.visibility !== 'hidden') text(n, cs) }
    })(root);
    return { items, atoms, forced, heads };
  }

  function paginate({ items, atoms, forced, heads }, PH) {
    const end = items.reduce((m, i) => Math.max(m, i.text ? i.y1 : i.y1 - 3), 0), pages = [];
    let y = Math.min(0, ...items.map(i => i.y0 + 3));
    while (y < end - 2 && pages.length < 1000) {
      const hd = heads.filter(k => k.b <= y + 1 && k.end > y + 4 && k.b - k.t < PH / 3);
      const hh = hd.length ? Math.max(...hd.map(k => k.b - k.t)) : 0;
      const room = PH - hh;
      let lim = y + room;
      const f = forced.filter(p => p > y + 1 && p <= lim + 2);
      if (f.length) lim = Math.min(...f);
      else if (end <= lim + 2) lim = end + 1;
      else for (let again = true; again;) {
        again = false;
        for (const a of atoms) if (a.t < lim - .5 && a.b > lim + .5 && a.t > y + 1 && a.b - a.t <= room) { lim = a.t; again = true }
      }
      pages.push({ y0: y, y1: lim, hd, hh });
      y = lim;
    }
    return pages.length ? pages : [{ y0: 0, y1: PH, hd: [], hh: 0 }];
  }

  const latin = s => s.replace(/₹\s*/g, 'Rs ').replace(/[–—−]/g, '-').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7e\xa0-\xff]/g, '');
  const esc = s => s.replace(/[\\()]/g, '\\$&');
  const n2 = n => (Math.round(n * 100) / 100).toString();

  function pdfFile(pages, title) {
    const parts = [], off = []; let len = 0;
    const bin = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u };
    const put = x => { const u = typeof x === 'string' ? bin(x) : x; parts.push(u); len += u.length };
    const obj = (id, dict, data) => { off[id] = len; put(id + ' 0 obj\n' + dict + '\n'); if (data) { put('stream\n'); put(data); put('\nendstream\n') } put('endobj\n') };
    put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
    const kid = i => 5 + i * 3, N = 5 + pages.length * 3;
    obj(1, '<</Type/Catalog/Pages 2 0 R>>');
    obj(2, '<</Type/Pages/Count ' + pages.length + '/Kids[' + pages.map((_, i) => kid(i) + ' 0 R').join(' ') + ']>>');
    obj(3, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
    let u16 = 'FEFF'; for (const c of title.split('')) u16 += c.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase();
    obj(4, '<</Title<' + u16 + '>/Producer(Zerobal)>>');
    pages.forEach((p, i) => {
      const k = kid(i), body = bin('q ' + n2(p.w) + ' 0 0 ' + n2(p.h) + ' 0 0 cm /I Do Q\n' + p.ops);
      obj(k, '<</Type/Page/Parent 2 0 R/MediaBox[0 0 ' + n2(p.w) + ' ' + n2(p.h) + ']/Resources<</XObject<</I ' + (k + 1) + ' 0 R>>/Font<</F 3 0 R>>>>/Contents ' + (k + 2) + ' 0 R>>');
      obj(k + 1, '<</Type/XObject/Subtype/Image/Width ' + p.iw + '/Height ' + p.ih + '/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ' + p.jpg.length + '>>', p.jpg);
      obj(k + 2, '<</Length ' + body.length + '>>', body);
    });
    const x = len;
    put('xref\n0 ' + N + '\n0000000000 65535 f \n');
    for (let i = 1; i < N; i++) put(String(off[i]).padStart(10, '0') + ' 00000 n \n');
    put('trailer\n<</Size ' + N + '/Root 1 0 R/Info 4 0 R>>\nstartxref\n' + x + '\n%%EOF');
    return new Blob(parts, { type: 'application/pdf' });
  }

  /* o: {w,h mm (h 0 = as long as needed), m:[top,right,bottom,left] mm, foot, title} */
  window.makePdf = async (src, o) => {
    const cw = (o.w - o.m[1] - o.m[3]) * PX;
    const { f, d, c } = await frameFor(src, cw);
    try {
      let z = 1;                       // wide tables are shrunk to the paper, as the browser's print does
      const need = Math.max(c.scrollWidth, d.body.scrollWidth);
      if (need > cw + 1) { z = cw / need; f.style.width = Math.ceil(need) + 'px'; await tick() }
      const got = collect(d, c);
      const roll = !o.h, bottom = got.items.reduce((m, i) => Math.max(m, i.y1), 0);
      const H = roll ? Math.max(60, bottom * z / PX + o.m[0] + o.m[2]) : o.h;
      const PH = roll ? bottom + 10 : (H - o.m[0] - o.m[2]) * PX / z;
      const pg = paginate(got, PH), out = [];
      const dpi = pg.length > 60 ? 1.6 : pg.length > 20 ? 2 : 2.6;
      const cv = d.createElement('canvas'), g = cv.getContext('2d', { alpha: false });
      const mc = document.createElement('canvas').getContext('2d'); mc.font = '100px Helvetica,Arial,sans-serif';
      for (let i = 0; i < pg.length; i++) {
        const p = pg[i];
        o.progress?.(i + 1, pg.length);
        cv.width = Math.round(o.w * PX * dpi); cv.height = Math.round(H * PX * dpi);
        g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
        const ox = o.m[3] * PX, oy = o.m[0] * PX;
        const part = (y0, y1, top, l = -1e4, r = 1e5) => {
          g.save(); g.setTransform(dpi * z, 0, 0, dpi * z, ox * dpi, (oy + (top - y0) * z) * dpi);
          g.beginPath(); g.rect(l - 1, y0 - 1, r - l + 2, y1 - y0 + 2); g.clip();
          for (const it of got.items) if (it.y1 > y0 && it.y0 < y1 && !(it.text && (it.text.y <= y0 || it.y0 + 3 >= y1)) && (it.text || y0 === p.hd[0]?.t || it.y1 - 3 > y0 + .6 || y0 <= 0)) { g.save(); it.draw(g); g.restore() }
          g.restore();
        };
        for (const k of p.hd) part(k.t, k.b, 0, k.l, k.r);
        part(p.y0, p.y1, p.hh);
        let ops = 'BT 3 Tr\n';
        for (const it of got.items) {
          const t = it.text; if (!t || t.y <= p.y0 || t.y > p.y1) continue;
          const s = latin(t.s).trim(); if (!s) continue;
          const fs = t.size * z * .75, nat = mc.measureText(s).width / 100 * fs;
          ops += '/F ' + n2(fs) + ' Tf ' + n2(Math.max(10, t.w * z * .75 / (nat || 1) * 100)) + ' Tz 1 0 0 1 ' + n2((ox + t.x * z) * .75) + ' ' + n2((H * PX - oy - (t.y - p.y0 + p.hh) * z) * .75) + ' Tm (' + esc(s) + ') Tj\n';
        }
        ops += 'ET\n';
        if (o.foot) {
          const s = 'Page ' + (i + 1) + ' of ' + pg.length, y = n2(o.m[2] * PX * .75 * .45), w = mc.measureText(s).width / 100 * 7;
          ops += 'BT 0 Tr 100 Tz /F 7 Tf .33 g 1 0 0 1 ' + n2((o.w - o.m[1]) * PX * .75 - w) + ' ' + y + ' Tm (' + s + ') Tj .6 g 1 0 0 1 ' + n2(ox * .75) + ' ' + y + ' Tm (Zerobal) Tj ET\n';
        }
        const b = await new Promise(r => cv.toBlob(r, 'image/jpeg', pg.length > 20 ? .7 : .88));
        if (!b) throw new Error('canvas');
        out.push({ w: o.w * PX * .75, h: H * PX * .75, iw: cv.width, ih: cv.height, jpg: new Uint8Array(await b.arrayBuffer()), ops });
        await tick();
      }
      cv.width = cv.height = 0;
      return { blob: pdfFile(out, o.title || 'Zerobal'), pages: pg.length };
    } finally { f.remove() }
  };
})();
