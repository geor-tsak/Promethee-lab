// Reading .xlsx / .csv / pasted rows into criteria, and writing a simple .xlsx (shared with lab.js through window.LabIO)
(function () {
  const BANKS = ['NBG', 'Eurobank', 'Alpha Bank', 'Piraeus Bank'];
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const sdp = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
  const fold = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9α-ω↑↓+-]/g, '');
  function parseNum(x) {
    if (typeof x === 'number') return x;
    let s = String(x == null ? '' : x).trim().replace(/[\s ]/g, ''); if (!s) return NaN;
    let pct = false; if (s.endsWith('%')) { pct = true; s = s.slice(0, -1); }
    s = s.replace(/^−/, '-');
    const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc >= 0 && ld >= 0) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (lc >= 0) s = s.replace(',', '.');
    const v = Number(s); return Number.isFinite(v) ? (pct ? v / 100 : v) : NaN;
  }
  const ALIAS = { code: ['code', 'κωδικος', 'id'], name: ['name', 'kpi', 'ονομα', 'κριτηριο', 'criterion', 'δεικτης'], unit: ['unit', 'μοναδα', 'units'], dir: ['direction', 'κατευθυνση', 'type', 'τυπος', 'dir', '↑↓'], fn: ['function', 'συναρτηση', 'fn', 'preferencefunction'], q: ['q'], p: ['p'], s: ['s'], inc: ['include', 'μεσα', 'in', 'ενεργο', 'included'], w: ['weight', 'βαρος', 'w'] };
  const bankOf = (h) => { const k = fold(h); if (/nbg|εθνικ|national/.test(k)) return 0; if (/eurobank|eurob/.test(k)) return 1; if (/alpha/.test(k)) return 2; if (/piraeus|πειραι/.test(k)) return 3; return -1; };
  function parseDir(x) { const k = fold(x); if (!k) return null; if (/^(min|↓|-|lower|nonbeneficial|cost|μικροτερο|μικ|ελαχ|down)/.test(k) || k.includes('nonbenef')) return 'min'; if (/^(max|↑|\+|higher|beneficial|benefit|μεγαλυτερο|μεγ|up)/.test(k)) return 'max'; return null; }
  function parseFn(x) { const k = fold(x).replace(/^type/, ''); const R = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, usual: 1, ushape: 2, vshape: 3, level: 4, linear: 5, gaussian: 6 }; return R[k] || null; }
  const parseInc = (x) => !['0', 'no', 'οχι', 'false', 'εκτος', 'n', 'out'].includes(fold(x));
  function toCriteria(grid, label, T) {
    const rep = { label, skipped: [], warn: [] };
    let hr = -1, cols = null;
    for (let r = 0; r < Math.min(grid.length, 30) && hr < 0; r++) {
      const m = { banks: [] };
      (grid[r] || []).forEach((h, i) => { const k = fold(h); for (const [key, al] of Object.entries(ALIAS)) if (al.includes(k) && m[key] == null) m[key] = i; const b = bankOf(h); if (b >= 0 && m.banks[b] == null) m.banks[b] = i; });
      if (m.code != null) { hr = r; cols = m; }
    }
    if (hr < 0) { rep.error = T('Δεν βρέθηκε γραμμή επικεφαλίδων με στήλη «code» (ή «κωδικός»).', 'No header row with a "code" column was found.'); return { crit: [], rep }; }
    const miss = BANKS.filter((b, i) => cols.banks[i] == null);
    if (miss.length) { rep.error = T(`Λείπουν στήλες για: ${miss.join(', ')}.`, `Missing columns for: ${miss.join(', ')}.`); return { crit: [], rep }; }
    if (cols.dir == null) { rep.error = T('Λείπει η στήλη «direction» (max ή min).', 'The "direction" column (max or min) is missing.'); return { crit: [], rep }; }
    const crit = [], seen = new Set();
    for (let r = hr + 1; r < grid.length; r++) {
      const row = grid[r] || [], get = (i) => (i == null || row[i] == null ? '' : row[i]);
      if (row.every((x) => String(x == null ? '' : x).trim() === '')) continue;
      const line = r + 1, code = String(get(cols.code)).trim();
      if (!code) { rep.skipped.push(T(`γραμμή ${line}: χωρίς code`, `row ${line}: no code`)); continue; }
      if (seen.has(code)) { rep.skipped.push(T(`γραμμή ${line}: διπλό code ${code}`, `row ${line}: duplicate code ${code}`)); continue; }
      const dir = parseDir(get(cols.dir));
      if (!dir) { rep.skipped.push(T(`γραμμή ${line} (${code}): άγνωστη κατεύθυνση «${get(cols.dir)}»`, `row ${line} (${code}): unknown direction "${get(cols.dir)}"`)); continue; }
      const v = BANKS.map((b, i) => parseNum(get(cols.banks[i]))), bad = BANKS.filter((b, i) => !Number.isFinite(v[i]));
      if (bad.length) { rep.skipped.push(T(`γραμμή ${line} (${code}): λείπει τιμή για ${bad.join(', ')}`, `row ${line} (${code}): no value for ${bad.join(', ')}`)); continue; }
      seen.add(code);
      const k = { code: code.slice(0, 16), name: String(get(cols.name) || code).trim().slice(0, 160), unit: String(get(cols.unit)).trim().slice(0, 30), dir, v, inc: cols.inc == null ? true : parseInc(get(cols.inc)) };
      const fn = cols.fn == null ? null : parseFn(get(cols.fn)); if (fn) k.fn = fn;
      const sg = sdp(v), q = parseNum(get(cols.q)), p = parseNum(get(cols.p)), s = parseNum(get(cols.s)), w = parseNum(get(cols.w));
      if (Number.isFinite(q) && Number.isFinite(p) && q >= 0 && p > q) { k.q = q; k.p = p; } else if (Number.isFinite(q) || Number.isFinite(p)) rep.warn.push(T(`${code}: q, p άκυρα (θέλει 0 ≤ q < p), μπήκαν οι προεπιλογές`, `${code}: invalid q, p (needs 0 ≤ q < p), defaults used`));
      if (Number.isFinite(s) && s > 0) k.s = s;
      if (Number.isFinite(w) && w >= 0) k.w = w;
      if (!(sg > 0)) rep.warn.push(T(`${code}: ίδια τιμή σε όλες τις τράπεζες (σ = 0)`, `${code}: same value for every bank (σ = 0)`));
      crit.push(k);
    }
    if (cols.w != null && crit.some((k) => !Number.isFinite(k.w))) { crit.forEach((k) => { delete k.w; }); rep.warn.push(T('Η στήλη weight δεν είχε τιμή σε όλες τις γραμμές: χρησιμοποιείται το CRITIC.', 'The weight column was not filled on every row: CRITIC is used.')); }
    if (!crit.length) rep.error = T('Δεν διαβάστηκε κανένα κριτήριο.', 'No criterion could be read.');
    return { crit, rep };
  }
  function parseText(text) {
    text = text.replace(/^﻿/, '');
    const first = text.split(/\r?\n/).find((l) => l.trim()) || '';
    const cnt = (ch) => { let n = 0, inq = false; for (const c of first) { if (c === '"') inq = !inq; else if (c === ch && !inq) n++; } return n; };
    const delim = ['\t', ';', ','].sort((a, b) => cnt(b) - cnt(a))[0];
    const out = []; let row = [], cell = '', inq = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inq) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inq = false; } else cell += ch; continue; }
      if (ch === '"') inq = true; else if (ch === delim) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; } else cell += ch;
    }
    if (cell || row.length) { row.push(cell); out.push(row); }
    return out;
  }
  async function unzip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder();
    let e = -1; for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('zip');
    const files = {}; let off = dv.getUint32(e + 16, true);
    for (let k = 0, n = dv.getUint16(e + 10, true); k < n && dv.getUint32(off, true) === 0x02014b50; k++) {
      const nl = dv.getUint16(off + 28, true), xl = dv.getUint16(off + 30, true), cl = dv.getUint16(off + 32, true);
      files[dec.decode(u8.subarray(off + 46, off + 46 + nl))] = { method: dv.getUint16(off + 10, true), size: dv.getUint32(off + 20, true), loc: dv.getUint32(off + 42, true) };
      off += 46 + nl + xl + cl;
    }
    return async (name) => {
      const fe = files[name]; if (!fe) return null;
      const start = fe.loc + 30 + dv.getUint16(fe.loc + 26, true) + dv.getUint16(fe.loc + 28, true), raw = u8.slice(start, start + fe.size);
      if (fe.method === 0) return dec.decode(raw);
      if (fe.method !== 8 || !window.DecompressionStream) throw new Error('zip');
      return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    };
  }
  async function readXlsx(buf) {
    const get = await unzip(buf), X = (s) => new DOMParser().parseFromString(s, 'application/xml'), tags = (d, t) => [...d.getElementsByTagNameNS('*', t)];
    const wbx = X(await get('xl/workbook.xml')), rels = {};
    tags(X(await get('xl/_rels/workbook.xml.rels')), 'Relationship').forEach((r) => { rels[r.getAttribute('Id')] = r.getAttribute('Target'); });
    const sheets = tags(wbx, 'sheet').map((s) => ({ name: s.getAttribute('name'), target: rels[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id')] }));
    const pick = sheets.find((s) => /κριτηρ|criteria/.test(fold(s.name))) || sheets[0];
    const sst = [], ss = await get('xl/sharedStrings.xml'); if (ss) tags(X(ss), 'si').forEach((si) => sst.push(tags(si, 't').map((t) => t.textContent).join('')));
    const path = pick.target.startsWith('/') ? pick.target.slice(1) : 'xl/' + pick.target.replace(/^\.\//, '');
    const grid = [];
    tags(X(await get(path)), 'row').forEach((r) => {
      const ri = r.getAttribute('r') ? +r.getAttribute('r') - 1 : grid.length, cells = []; let next = 0;
      tags(r, 'c').forEach((c) => {
        const ref = c.getAttribute('r') || '', ci = ref ? ref.replace(/[0-9]/g, '').split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : next, t = c.getAttribute('t'), v = tags(c, 'v')[0]; next = ci + 1;
        cells[ci] = t === 's' ? sst[+v.textContent] : t === 'inlineStr' ? tags(c, 't').map((x) => x.textContent).join('') : t === 'b' ? !!(v && v.textContent === '1') : v ? (t === 'str' || t === 'e' ? v.textContent : Number(v.textContent)) : '';
      });
      grid[ri] = cells;
    });
    return { grid, sheet: pick.name };
  }
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return (u) => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = t[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }; })();
  function zipStore(files) {
    const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
    const put = (dv, list) => list.forEach(([o, v, s]) => (s === 4 ? dv.setUint32(o, v, true) : dv.setUint16(o, v, true)));
    files.forEach(([name, text]) => {
      const n = enc.encode(name), d = enc.encode(text), crc = CRC(d), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
      put(h, [[0, 0x04034b50, 4], [4, 20, 2], [8, 0, 2], [12, 33, 2], [14, crc, 4], [18, d.length, 4], [22, d.length, 4], [26, n.length, 2]]);
      put(c, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [14, 33, 2], [16, crc, 4], [20, d.length, 4], [24, d.length, 4], [28, n.length, 2], [42, off, 4]]);
      parts.push(new Uint8Array(h.buffer), n, d); cen.push(new Uint8Array(c.buffer), n); off += 30 + n.length + d.length;
    });
    const e = new DataView(new ArrayBuffer(22)); put(e, [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, cen.reduce((a, x) => a + x.length, 0), 4], [16, off, 4]]);
    const all = [...parts, ...cen, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((a, x) => a + x.length, 0)); let p = 0; all.forEach((x) => { out.set(x, p); p += x.length; }); return out;
  }
  function xlsx(grid, sheet) {
    const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const cn = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
    const body = grid.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => { const ref = cn(ci) + (ri + 1), st = ri === 0 ? ' s="1"' : ''; return typeof v === 'number' && Number.isFinite(v) ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${st}><is><t>${esc(v == null ? '' : v)}</t></is></c>`; }).join('')}</row>`).join('');
    const ns = 'http://schemas.openxmlformats.org', X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    return zipStore([
      ['[Content_Types].xml', `${X}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ['_rels/.rels', `${X}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${X}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="${esc(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `${X}<styleSheet xmlns="${ns}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ['xl/worksheets/sheet1.xml', `${X}<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="2" max="2" width="48" customWidth="1"/></cols><sheetData>${body}</sheetData></worksheet>`]
    ]);
  }
  window.LabIO = { fold, parseNum, toCriteria, parseText, readXlsx, xlsx };
})();