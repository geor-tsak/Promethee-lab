// Export of the lab's current model as an .xlsx laid out like the workbook:
// Criteria → Decision tables → Critic → Promethee → Flows → Monte Carlo, plus a notes sheet.
// Every sheet but Monte Carlo is live formulas over the Criteria values; each formula also carries the value
// this script computes for it, so the file reads correctly before Excel recalculates. Shared with lab.js as window.LabModel.
(function () {
  const NB = 4;
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const sdp = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const cn = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const ref = (c, r) => cn(c) + r;
  const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const numTxt = (v, prec) => { if (!isNum(v)) return null; const s = prec ? String(+v.toPrecision(prec)) : String(v); return s === '-0' ? '0' : s; };
  const rankAvg = (v, arr) => 1 + arr.filter((x) => x > v).length + (arr.filter((x) => x === v).length - 1) / 2;
  const rankMin = (v, arr) => 1 + arr.filter((x) => x > v + 1e-12).length;
  const pearson = (a, b) => { const ma = mean(a), mb = mean(b); let sab = 0, sa = 0, sb = 0; a.forEach((x, i) => { sab += (x - ma) * (b[i] - mb); sa += (x - ma) ** 2; sb += (b[i] - mb) ** 2; }); return sab / Math.sqrt(sa * sb); };

  // ---------- a small sheet model ----------
  // cell: {v} (number, string or boolean), {f, v} (formula with its computed value), s = style index
  function Sheet(name) { this.name = name; this.rows = []; this.merges = []; this.cols = []; this.freeze = null; this.raw = null; }
  Sheet.prototype.set = function (r, c, cell) { (this.rows[r] = this.rows[r] || [])[c] = cell; return this; };
  Sheet.prototype.v = function (r, c, v, s) { return this.set(r, c, { v, s }); };
  Sheet.prototype.f = function (r, c, f, v, s) { return this.set(r, c, { f, v, s }); };
  function cellXml(r, c, x) {
    const at = ` r="${ref(c, r)}"` + (x.s ? ` s="${x.s}"` : '');
    if (x.f != null) {
      const v = x.v;
      if (isNum(v)) return `<c${at}><f>${esc(x.f)}</f><v>${numTxt(v)}</v></c>`;
      if (typeof v === 'boolean') return `<c${at} t="b"><f>${esc(x.f)}</f><v>${v ? 1 : 0}</v></c>`;
      if (typeof v === 'string' && /^#(DIV\/0!|VALUE!|N\/A|REF!|NUM!)$/.test(v)) return `<c${at} t="e"><f>${esc(x.f)}</f><v>${v}</v></c>`;
      return `<c${at} t="str"><f>${esc(x.f)}</f><v>${esc(v == null ? '' : v)}</v></c>`;
    }
    if (isNum(x.v)) return `<c${at}><v>${numTxt(x.v)}</v></c>`;
    if (typeof x.v === 'boolean') return `<c${at} t="b"><v>${x.v ? 1 : 0}</v></c>`;
    if (x.v == null || x.v === '') return x.s ? `<c${at}/>` : '';
    return `<c${at} t="inlineStr"><is><t xml:space="preserve">${esc(x.v)}</t></is></c>`;
  }
  function sheetXml(sh) {
    const parts = [];
    if (sh.freeze) {
      const [fr, fc] = sh.freeze, tl = ref(fc, fr + 1), pane = fr && fc ? 'bottomRight' : fr ? 'bottomLeft' : 'topRight';
      parts.push(`<sheetViews><sheetView workbookViewId="0"><pane${fc ? ` xSplit="${fc}"` : ''}${fr ? ` ySplit="${fr}"` : ''} topLeftCell="${tl}" activePane="${pane}" state="frozen"/></sheetView></sheetViews>`);
    }
    if (sh.cols.length) parts.push('<cols>' + sh.cols.map(([a, b, w]) => `<col min="${a + 1}" max="${b + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>');
    const body = [];
    sh.rows.forEach((row, r) => { if (!row) return; const cells = []; row.forEach((x, c) => { if (x) { const t = cellXml(r, c, x); if (t) cells.push(t); } }); if (cells.length) body.push(`<row r="${r}">${cells.join('')}</row>`); });
    if (sh.raw) body.push(sh.raw);
    parts.push(`<sheetData>${body.join('')}</sheetData>`);
    if (sh.merges.length) parts.push(`<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`);
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${parts.join('')}</worksheet>`;
  }

  // ---------- zip (deflate where the browser has it) ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return (u) => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = t[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }; })();
  async function deflate(u8) {
    if (typeof CompressionStream === 'undefined') return null;
    try { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch (e) { return null; }
  }
  async function zip(files) {
    const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
    const put = (dv, list) => list.forEach(([o, v, s]) => (s === 4 ? dv.setUint32(o, v, true) : dv.setUint16(o, v, true)));
    for (const [name, text] of files) {
      const n = enc.encode(name), d = enc.encode(text), crc = CRC(d), z = await deflate(d), method = z ? 8 : 0, body = z || d;
      const h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
      put(h, [[0, 0x04034b50, 4], [4, 20, 2], [8, method, 2], [12, 33, 2], [14, crc, 4], [18, body.length, 4], [22, d.length, 4], [26, n.length, 2]]);
      put(c, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [10, method, 2], [14, 33, 2], [16, crc, 4], [20, body.length, 4], [24, d.length, 4], [28, n.length, 2], [42, off, 4]]);
      parts.push(new Uint8Array(h.buffer), n, body); cen.push(new Uint8Array(c.buffer), n); off += 30 + n.length + body.length;
    }
    const e = new DataView(new ArrayBuffer(22)); put(e, [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, cen.reduce((a, x) => a + x.length, 0), 4], [16, off, 4]]);
    const all = [...parts, ...cen, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((a, x) => a + x.length, 0)); let p = 0; all.forEach((x) => { out.set(x, p); p += x.length; }); return out;
  }
  async function workbook(sheets) {
    const ns = 'http://schemas.openxmlformats.org', X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const files = [
      ['[Content_Types].xml', `${X}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ['_rels/.rels', `${X}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${X}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${ns}/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      // styles: 0 normal, 1 bold, 2 percent, 3 wrapped text, 4 bold title
      ['xl/styles.xml', `${X}<styleSheet xmlns="${ns}/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="13"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`]
    ];
    sheets.forEach((s, i) => files.push([`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]));
    return zip(files);
  }

  // ---------- the model ----------
  async function build(m) {
    const T = m.T, banks = m.banks, P = m.P, BOLD = 1, PCT = 2, WRAP = 3, TITLE = 4;
    const all = m.crit, I = all.filter((c) => c.inc), n = I.length;
    if (!n) throw new Error('no criteria');
    const DT = "'Decision tables'";
    const dims = [], dimOf = I.map((c) => { const d = m.dimOf(c.code); if (!dims.includes(d)) dims.push(d); return d; });
    const order = m.dimOrder ? m.dimOrder.filter((d) => dims.includes(d)).concat(dims.filter((d) => !m.dimOrder.includes(d))) : dims;
    const col = (j) => j + 1; // criterion j in column B.. of Decision tables and Critic

    // 1. Criteria: values from the page, every criterion (the ones left out are marked as in the workbook)
    const cr = new Sheet('Criteria'), crRow = new Map();
    ['CODE', 'Comparable KPI', 'Unit', 'NBG value', 'Eurobank value', 'Alpha value', 'Piraeus value', 'Dimension', 'Direction', 'Preference function', 'In model'].forEach((h, c) => cr.v(1, c, h, BOLD));
    all.forEach((c, i) => {
      const r = i + 2; crRow.set(c, r);
      cr.v(r, 0, c.code).v(r, 1, c.inc ? c.name : `${c.name} — EXCLUDED`).v(r, 2, c.unit || '');
      c.v.forEach((x, b) => cr.v(r, 3 + b, x));
      cr.v(r, 7, m.dimOf(c.code)).v(r, 8, c.dir === 'max' ? 'Beneficial' : 'Non Beneficial').v(r, 9, c.fn).v(r, 10, c.inc ? 1 : 0);
    });
    cr.cols = [[0, 0, 9], [1, 1, 58], [2, 2, 16], [3, 6, 15], [7, 7, 22], [8, 8, 15], [9, 10, 12]]; cr.freeze = [1, 0];

    // 2. Decision tables: one block like the workbook's (rows 1-11, 13-14), with the page's thresholds as values
    const dt = new Sheet('Decision tables');
    const X = I.map((c) => c.v.slice()), mx = X.map((v) => Math.max(...v)), mn = X.map((v) => Math.min(...v)), sg = X.map(sdp);
    dt.v(1, 0, `Banks (${m.caseLabel})`, BOLD);
    banks.forEach((b, a) => dt.v(2 + a, 0, b, BOLD));
    [[6, 'Max'], [7, 'Min'], [8, 'Type'], [9, 'q'], [10, 'p'], [11, 'σ'], [12, 'Preference function (1–6 = Type I–VI)'], [15, 's (Type VI only)']].forEach(([r, t]) => dt.v(r, 0, t, BOLD));
    dt.v(13, 0, 'Min p-q gap (share of the remaining range 2σ-q)', BOLD).v(13, 1, m.mc.b);
    dt.v(14, 0, 'Min q (share of σ)', BOLD).v(14, 1, m.mc.a);
    I.forEach((c, j) => {
      const k = col(j), L = cn(k), r0 = crRow.get(c);
      dt.v(1, k, c.code, BOLD);
      banks.forEach((b, a) => dt.f(2 + a, k, `Criteria!${cn(3 + a)}${r0}`, X[j][a]));
      dt.f(6, k, `MAX(${L}2:${L}5)`, mx[j]).f(7, k, `MIN(${L}2:${L}5)`, mn[j]);
      dt.v(8, k, c.dir === 'max' ? 'Beneficial' : 'Non Beneficial');
      dt.v(9, k, c.q).v(10, k, c.p).f(11, k, `_xlfn.STDEV.P(${L}2:${L}5)`, sg[j]).v(12, k, c.fn).v(15, k, c.s);
    });
    dt.cols = [[0, 0, 44], [1, n, 13]]; dt.freeze = [1, 1];

    // 3. Critic: normalisation, σj, Pearson, (1 − rjk), Σk, then the weights table (the workbook's first block)
    const ct = new Sheet('Critic');
    const N = X.map((v, j) => (mx[j] === mn[j] ? null : v.map((x) => (I[j].dir === 'max' ? (x - mn[j]) / (mx[j] - mn[j]) : (mx[j] - x) / (mx[j] - mn[j])))));
    const sigma = N.map((v) => (v ? sdp(v) : ''));
    const R = N.map((a) => N.map((b) => (a && b ? pearson(a, b) : '')));
    const OM = R.map((row) => row.map((r) => (r === '' ? '' : 1 - r)));
    const SUMK = I.map((c, j) => { const vals = OM.map((row) => row[j]).filter(isNum); return vals.length ? vals.reduce((s, x) => s + x, 0) : ''; });
    const Cj = I.map((c, j) => (sigma[j] === '' ? '' : sigma[j] * SUMK[j]));
    const sumC = Cj.filter(isNum).reduce((s, x) => s + x, 0), cntC = Cj.filter(isNum).length;
    const Wj = Cj.map((x) => (x === '' ? '' : sumC === 0 ? 1 / cntC : x / sumC));
    const pageW = I.map((c) => { const i = all.indexOf(c); return m.w && isNum(m.w[i]) ? m.w[i] : 0; });
    const W = m.wmode === 'critic' ? Wj.map((x) => (x === '' ? 0 : x)) : pageW;
    ct.v(1, 0, `Κανονικοποίηση δεδομένων — ${m.caseLabel}`, TITLE); ct.merges.push('A1:C1');
    ct.v(2, 0, 'Banks', BOLD);
    banks.forEach((b, a) => ct.f(3 + a, 0, `${DT}!A${2 + a}`, b, BOLD));
    ct.v(7, 0, 'Standard deviation (σj)', BOLD).v(9, 0, 'Pearson (rjk)', BOLD);
    const hOM = 13 + n, rSum = 14 + 2 * n, hW = 18 + 2 * n, w0 = 20 + 2 * n, wEnd = 19 + 3 * n;
    ct.v(hOM, 0, '(1 − rjk)', BOLD).v(rSum, 0, 'Σk (1 − rjk)', BOLD).v(hW, 0, 'CRITIC weights', TITLE);
    ['Criterion', 'σj', 'Σk (1 − rjk)', 'Cj = σj · Σk (1 − rjk)', 'wj = Cj / ΣCj', T('Βάρος στο μοντέλο', 'Weight used')].forEach((h, c) => ct.v(hW + 1, c, h, BOLD));
    I.forEach((c, j) => {
      const k = col(j), L = cn(k);
      ct.v(2, k, c.code, BOLD).v(9, k, c.code, BOLD).v(hOM, k, c.code, BOLD);
      ct.v(10 + j, 0, c.code, BOLD).v(hOM + 1 + j, 0, c.code, BOLD);
      banks.forEach((b, a) => ct.f(3 + a, k, `IF(${DT}!${L}$6=${DT}!${L}$7,"",IF(${DT}!${L}$8="Beneficial",(${DT}!${L}${2 + a}-${DT}!${L}$7)/(${DT}!${L}$6-${DT}!${L}$7),(${DT}!${L}$6-${DT}!${L}${2 + a})/(${DT}!${L}$6-${DT}!${L}$7)))`, N[j] ? N[j][a] : ''));
      ct.f(7, k, `IF(COUNT(${L}3:${L}6)<4,"",_xlfn.STDEV.P(${L}3:${L}6))`, sigma[j]);
      I.forEach((c2, i) => { const Li = cn(col(i)); ct.f(10 + i, k, `IFERROR(PEARSON($${Li}$3:$${Li}$6,${L}$3:${L}$6),"")`, R[i][j]); ct.f(hOM + 1 + i, k, `IF(${L}${10 + i}="","",1-${L}${10 + i})`, OM[i][j]); });
      ct.f(rSum, k, `IF(COUNT(${L}${hOM + 1}:${L}${hOM + n})=0,"",SUM(${L}${hOM + 1}:${L}${hOM + n}))`, SUMK[j]);
      const r = w0 + j;
      ct.v(r, 0, c.code, BOLD).f(r, 1, `${L}$7`, sigma[j]).f(r, 2, `${L}$${rSum}`, SUMK[j]).f(r, 3, `IF(B${r}="","",B${r}*C${r})`, Cj[j]);
      ct.f(r, 4, `IF(D${r}="","",IF(SUM($D$${w0}:$D$${wEnd})=0,1/COUNT($D$${w0}:$D$${wEnd}),D${r}/SUM($D$${w0}:$D$${wEnd})))`, Wj[j]);
      if (m.wmode === 'critic') ct.f(r, 5, `IF(E${r}="",0,E${r})`, W[j]); else ct.v(r, 5, W[j]);
    });
    const rTot = wEnd + 2;
    ct.v(rTot, 0, 'Total', BOLD).f(rTot, 1, `COUNT(B${w0}:B${wEnd})`, sigma.filter(isNum).length).f(rTot, 3, `SUM(D${w0}:D${wEnd})`, sumC).f(rTot, 4, `SUM(E${w0}:E${wEnd})`, Wj.filter(isNum).reduce((s, x) => s + x, 0)).f(rTot, 5, `SUM(F${w0}:F${wEnd})`, W.reduce((s, x) => s + x, 0));
    ct.cols = [[0, 0, 26], [1, n, 13]];

    // 4. Promethee: one 7-row block per criterion, as in the workbook (d matrix, P(d), unweighted and weighted flows, rank)
    const pr = new Sheet('Promethee'), flows = [];
    I.forEach((c, j) => {
      const L = cn(col(j)), r0 = 1 + 7 * j, wr = `Critic!$F$${w0 + j}`;
      banks.forEach((b, x) => { pr.v(r0, 2 + x, b, BOLD); pr.v(r0, 9 + x, b, BOLD); });
      pr.v(r0, 8, 'P(d)', BOLD).v(r0, 13, 'Μη Σταθμισμένα', BOLD).v(r0, 14, `F+${c.code}`, BOLD).v(r0, 15, `F-${c.code}`, BOLD).v(r0, 16, 'Σταθμισμένα', BOLD).v(r0, 17, `F+${c.code}`, BOLD).v(r0, 18, `F-${c.code}`, BOLD).v(r0, 19, `Net Flow ${c.code}`, BOLD).v(r0, 20, 'rank', BOLD);
      const ben = c.dir === 'max', D = [], PP = [];
      for (let a = 0; a < NB; a++) {
        D[a] = []; PP[a] = [];
        for (let b = 0; b < NB; b++) { D[a][b] = ben ? X[j][a] - X[j][b] : -(X[j][a] - X[j][b]); PP[a][b] = P(c.fn, D[a][b], c.q, c.p, c.s); }
      }
      const colSum = [0, 1, 2, 3].map((b) => PP.reduce((s, row) => s + row[b], 0));
      const out = [];
      for (let a = 0; a < NB; a++) {
        const r = r0 + 1 + a;
        if (a === 0) pr.v(r, 0, c.code, BOLD);
        pr.v(r, 1, banks[a], BOLD).v(r, 8, banks[a], BOLD);
        for (let b = 0; b < NB; b++) {
          const dc = ref(2 + b, r), qq = `${DT}!${L}$9`, pp = `${DT}!${L}$10`, ss = `${DT}!${L}$15`;
          pr.f(r, 2 + b, `IF(${DT}!${L}$8="Beneficial",${DT}!${L}${2 + a}-${DT}!${L}${2 + b},-(${DT}!${L}${2 + a}-${DT}!${L}${2 + b}))`, D[a][b]);
          pr.f(r, 9 + b, `IF(${dc}<=0,0,CHOOSE(${DT}!${L}$12,1,IF(${dc}<=${qq},0,1),IF(${dc}>=${pp},1,${dc}/${pp}),IF(${dc}<=${qq},0,IF(${dc}<=${pp},0.5,1)),IF(${dc}<=${qq},0,IF(${dc}>=${pp},1,(${dc}-${qq})/(${pp}-${qq}))),1-EXP(-(${dc}^2)/(2*${ss}^2))))`, PP[a][b]);
        }
        const fp = PP[a].reduce((s, x) => s + x, 0) / 3, fm = colSum[a] / 3, w = W[j];
        const wp = w === 0 ? 0 : fp * w, wm = w === 0 ? 0 : fm * w;
        out.push({ fp, fm, wp, wm, net: wp - wm });
        pr.f(r, 14, `SUM(J${r}:M${r})/3`, fp).f(r, 15, `INDEX($J${r0 + 5}:$M${r0 + 5},1,${a + 1})/3`, fm);
        pr.f(r, 17, `IF(N(${wr})=0,0,O${r}*${wr})`, wp).f(r, 18, `IF(N(${wr})=0,0,P${r}*${wr})`, wm).f(r, 19, `R${r}-S${r}`, wp - wm);
      }
      const nets = out.map((o) => o.net);
      for (let a = 0; a < NB; a++) { const r = r0 + 1 + a; pr.f(r, 20, `_xlfn.RANK.AVG(T${r},$T$${r0 + 1}:$T$${r0 + 4})`, rankAvg(nets[a], nets)); }
      pr.v(r0 + 5, 8, 'Sum=', BOLD);
      for (let b = 0; b < NB; b++) { const Lc = cn(9 + b); pr.f(r0 + 5, 9 + b, `IF(COUNT(${Lc}${r0 + 1}:${Lc}${r0 + 4})<4,"",SUM(${Lc}${r0 + 1}:${Lc}${r0 + 4}))`, colSum[b]); }
      flows.push(out);
    });
    pr.cols = [[0, 1, 13], [2, 20, 12]];

    // 5. Flows: per criterion and bank, unweighted and weighted Φ−, Φ+, Φ net; total, rank, then the table by dimension
    const fl = new Sheet('Flows');
    [['Unweighted Φ−', 1], ['Unweighted Φ+', 5], ['Unweighted Φ net', 9], ['Weighted Φ−', 13], ['Weighted Φ+', 17], ['Weighted Φ net', 21]].forEach(([t, c]) => { fl.v(1, c, t, BOLD); fl.merges.push(`${ref(c, 1)}:${ref(c + 3, 1)}`); });
    fl.v(1, 25, 'wj', BOLD).v(1, 26, 'Dimension', BOLD);
    fl.v(2, 0, m.caseLabel, BOLD).v(2, 25, 'weight', BOLD);
    for (let g = 0; g < 6; g++) banks.forEach((b, a) => fl.v(2, 1 + 4 * g + a, b, BOLD));
    const last = 2 + n, total = banks.map(() => 0), byDim = order.map(() => banks.map(() => 0));
    I.forEach((c, j) => {
      const r = 3 + j, pr0 = 1 + 7 * j;
      fl.f(r, 0, `Promethee!A${pr0 + 1}`, c.code, BOLD);
      banks.forEach((b, a) => {
        const o = flows[j][a], B = cn(1 + a), F = cn(5 + a), Nn = cn(13 + a), Rr = cn(17 + a);
        fl.f(r, 1 + a, `Promethee!P${pr0 + 1 + a}`, o.fm).f(r, 5 + a, `Promethee!O${pr0 + 1 + a}`, o.fp).f(r, 9 + a, `${F}${r}-${B}${r}`, o.fp - o.fm);
        const wm = W[j] === 0 ? 0 : o.fm * W[j], wp = W[j] === 0 ? 0 : o.fp * W[j];
        fl.f(r, 13 + a, `IF(N($Z${r})=0,0,${B}${r}*$Z${r})`, wm).f(r, 17 + a, `IF(N($Z${r})=0,0,${F}${r}*$Z${r})`, wp).f(r, 21 + a, `${Rr}${r}-${Nn}${r}`, wp - wm);
        total[a] += wp - wm; byDim[order.indexOf(dimOf[j])][a] += wp - wm;
      });
      fl.f(r, 25, `Critic!$F$${w0 + j}`, W[j]).v(r, 26, dimOf[j]);
    });
    const rS = last + 1, rR = last + 2, rankT = total.map((v) => rankAvg(v, total));
    fl.v(rS, 20, 'Sum=', BOLD).v(rR, 20, 'Rank=', BOLD);
    banks.forEach((b, a) => { const V = cn(21 + a); fl.f(rS, 21 + a, `SUM(${V}3:${V}${last})`, total[a]).f(rR, 21 + a, `_xlfn.RANK.AVG(${V}${rS},$V$${rS}:$Y$${rS})`, rankT[a]); });
    const s0 = rR + 4, nd = order.length;
    fl.v(s0, 1, 'PROMETHEE II – Weighted Net Flows (Φ net) by Dimension, Final Net Flow and Rank', TITLE);
    fl.v(s0 + 3, 1, m.caseLabel, BOLD).v(s0 + 3, 5 + nd, 'Dimension Rankings', BOLD);
    const hdr = s0 + 4, b0 = hdr + 1, b1 = hdr + NB;
    fl.v(hdr, 1, 'Bank', BOLD); order.forEach((d, i) => fl.v(hdr, 2 + i, d, BOLD));
    fl.v(hdr, 2 + nd, 'Final Net Flow (Φ)', BOLD).v(hdr, 3 + nd, 'Rank', BOLD).v(hdr, 4 + nd, 'Check', BOLD);
    order.forEach((d, i) => fl.f(hdr, 5 + nd + i, `${cn(2 + i)}${hdr}&" Rank"`, `${d} Rank`, BOLD));
    const dimRanks = order.map((d, i) => byDim[i].map((v) => rankAvg(v, byDim[i])));
    banks.forEach((b, a) => {
      const r = b0 + a, V = cn(21 + a);
      fl.v(r, 1, b, BOLD);
      order.forEach((d, i) => fl.f(r, 2 + i, `SUMIF($AA$3:$AA$${last},"${d.replace(/"/g, '""')}",${V}$3:${V}$${last})`, byDim[i][a]));
      const sumDims = byDim.reduce((s, row) => s + row[a], 0);
      fl.f(r, 2 + nd, `${V}${rS}`, total[a]).f(r, 3 + nd, `${V}${rR}`, rankT[a]).f(r, 4 + nd, `ROUND(${cn(2 + nd)}${r}-SUM(${cn(2)}${r}:${cn(1 + nd)}${r}),10)`, Math.round((total[a] - sumDims) * 1e10) / 1e10);
      order.forEach((d, i) => fl.f(r, 5 + nd + i, `_xlfn.RANK.AVG(${cn(2 + i)}${r},${cn(2 + i)}$${b0}:${cn(2 + i)}$${b1})`, dimRanks[i][a]));
    });
    fl.cols = [[0, 0, 22], [1, 24, 12], [26, 26, 20]];

    // 6. Monte Carlo: the page's runs as values (q, p and, with ± X%, s; ranks by dimension and final), with a SUMMARY of formulas
    const mc = new Sheet('Monte Carlo'), o = m.mc, runs = o.runs, around = o.mode !== 'workbook';
    const groups = [['q threshold', 'q'], ['p threshold', 'p']].concat(around ? [['s threshold', 's']] : []);
    const cQ = 1, rankStart = 1 + groups.length * n, rankGroups = order.map((d) => `${d.replace(/ \(.*\)$/, '')} Rank`).concat(['Final Rank']);
    mc.v(1, 1, `Monte Carlo simulation — ${m.caseLabel} (${n} active criteria)`, TITLE);
    mc.v(3, 0, 'run', BOLD).v(4, 0, T('μοντέλο', 'model'), BOLD);
    groups.forEach(([t, k], g) => { mc.v(2, cQ + g * n, t, BOLD); I.forEach((c, j) => { mc.v(3, cQ + g * n + j, c.code, BOLD); const L = cn(col(j)); mc.f(4, cQ + g * n + j, `${DT}!${L}$${k === 'q' ? 9 : k === 'p' ? 10 : 15}`, c[k]); }); });
    rankGroups.forEach((t, g) => {
      const c0 = rankStart + 4 * g; mc.v(2, c0, t, BOLD);
      banks.forEach((b, a) => { mc.v(3, c0 + a, b, BOLD); mc.f(4, c0 + a, g < nd ? `Flows!${cn(5 + nd + g)}${b0 + a}` : `Flows!${cn(3 + nd)}${b0 + a}`, g < nd ? dimRanks[g][a] : rankT[a]); });
    });
    // the page's draws, in the page's order (every criterion of the case draws three numbers per run, as on the page)
    const Rn = m.rng(o.seed), drawn = [], rk = [], lines = [];
    const idxIn = all.map((c) => I.indexOf(c));
    for (let run = 0; run < runs; run++) {
      const q = new Array(n), p = new Array(n), s = new Array(n);
      all.forEach((c, i) => {
        const u1 = Rn(), u2 = Rn(), u3 = Rn(), j = idxIn[i]; if (j < 0) return;
        const sgm = c.sigma;
        if (!around) { const qq = (o.a + (1 - o.a) * u1) * sgm; q[j] = qq; p[j] = qq + (o.b + (1 - o.b) * u2) * (2 * sgm - qq); s[j] = c.s; }
        else { let qq = c.q * (1 + o.x * (2 * u1 - 1)), pp = c.p * (1 + o.x * (2 * u2 - 1)); if (pp < qq) [qq, pp] = [pp, qq]; q[j] = qq; p[j] = pp; s[j] = c.s * (1 + o.x * (2 * u3 - 1)); }
      });
      const net = banks.map(() => 0), dimNet = order.map(() => banks.map(() => 0));
      I.forEach((c, j) => {
        const w = W[j]; if (!w) return;
        const ben = c.dir === 'max', x = X[j];
        for (let a = 0; a < NB; a++) for (let b = 0; b < NB; b++) {
          if (a === b) continue;
          const d = ben ? x[a] - x[b] : x[b] - x[a], v = P(c.fn, d, q[j], p[j], s[j]) * w / 3;
          net[a] += v; net[b] -= v; const di = dimNet[order.indexOf(dimOf[j])]; di[a] += v; di[b] -= v;
        }
      });
      const ranks = dimNet.map((dn) => dn.map((v) => rankMin(v, dn))).concat([net.map((v) => rankMin(v, net))]);
      drawn.push([q, p, s]); rk.push(ranks);
      const r = 5 + run, cells = [`<c r="A${r}"><v>${run + 1}</v></c>`];
      [q, p].concat(around ? [s] : []).forEach((arr, g) => arr.forEach((v, j) => cells.push(`<c r="${ref(cQ + g * n + j, r)}"><v>${numTxt(v, 12)}</v></c>`)));
      ranks.forEach((rr, g) => rr.forEach((v, a) => cells.push(`<c r="${ref(rankStart + 4 * g + a, r)}"><v>${v}</v></c>`)));
      lines.push(`<row r="${r}">${cells.join('')}</row>`);
    }
    const lastRun = 4 + runs, sumC0 = rankStart + 4 * rankGroups.length + 2, lab = sumC0 + 1, first = lab + 1;
    // summary rows: share of runs per rank, mean rank (as the workbook's SUMMARY block), then q and p by final rank
    mc.v(7, lab, `SUMMARY — ${runs} runs (${T('τιμές της σελίδας', 'values from the page')}, seed ${o.seed})`, TITLE);
    rankGroups.forEach((t, g) => {
      mc.v(8, first + 4 * g, t, BOLD);
      banks.forEach((b, a) => {
        const cc = first + 4 * g + a, src = cn(rankStart + 4 * g + a), vals = rk.map((x) => x[g][a]);
        mc.f(9, cc, `${src}$3`, b, BOLD);
        for (let k = 1; k <= NB; k++) mc.f(9 + k, cc, `COUNTIF(${src}$5:${src}$${lastRun},$${cn(sumC0)}${9 + k})/MAX(1,$${cn(first)}$16)`, vals.filter((v) => v === k).length / Math.max(1, runs), PCT);
        mc.f(14, cc, `IF($${cn(first)}$16=0,"",AVERAGE(${src}$5:${src}$${lastRun}))`, runs ? vals.reduce((s, v) => s + v, 0) / runs : '');
      });
    });
    for (let k = 1; k <= NB; k++) mc.v(9 + k, sumC0, k).v(9 + k, lab, `Rank ${k}`, BOLD);
    mc.v(14, lab, 'Mean rank', BOLD).v(16, lab, 'Runs completed', BOLD);
    const fin = cn(rankStart + 4 * (rankGroups.length - 1));
    mc.f(16, first, `COUNT(${fin}5:${fin}${lastRun})`, runs);
    // q and p by final rank (the workbook: lowest, highest and average q and p of the runs in which a bank took each place)
    const t0 = 20;
    mc.v(t0, sumC0, T('q ΚΑΙ p ΑΝΑ ΘΕΣΗ — ελάχιστο, μέγιστο και μέσο q και p στις εκτελέσεις όπου η τράπεζα πήρε κάθε θέση (τελική κατάταξη)', 'q AND p BY RANK — lowest, highest and average q and p in the runs where the bank took each place (final rank)'), BOLD);
    const hT = t0 + 3;
    mc.v(hT, sumC0, 'Bank', BOLD).v(hT, sumC0 + 1, 'Rank', BOLD).v(hT, sumC0 + 2, 'Runs', BOLD).v(hT, sumC0 + 3, '% of runs', BOLD);
    const stats = ['min', 'max', 'mean'], cS = sumC0 + 4;
    I.forEach((c, j) => {
      const c0 = cS + 6 * j; mc.f(hT, c0, `${cn(cQ + j)}$3`, c.code, BOLD);
      ['q', 'p'].forEach((k, g) => stats.forEach((st, si) => mc.v(hT + 1, c0 + 3 * g + si, `${k} ${st}`, BOLD)));
    });
    const rows = [{ label: 'All runs', sel: () => true }];
    banks.forEach((b, a) => { for (let k = 1; k <= NB; k++) rows.push({ a, k, sel: (run) => rk[run][rankGroups.length - 1][a] === k }); });
    rows.forEach((row, i) => {
      const r = hT + 2 + i, idx = []; for (let run = 0; run < runs; run++) if (row.sel(run)) idx.push(run);
      const finCol = row.a == null ? null : cn(rankStart + 4 * (rankGroups.length - 1) + row.a);
      if (row.a == null) { mc.v(r, sumC0, 'All runs', BOLD); mc.f(r, sumC0 + 2, `$${cn(first)}$16`, runs); }
      else { mc.f(r, sumC0, `${finCol}$3`, banks[row.a], BOLD).v(r, sumC0 + 1, row.k); mc.f(r, sumC0 + 2, `COUNTIF(${finCol}$5:${finCol}$${lastRun},${cn(sumC0 + 1)}${r})`, idx.length); }
      mc.f(r, sumC0 + 3, `${cn(sumC0 + 2)}${r}/MAX(1,$${cn(first)}$16)`, idx.length / Math.max(1, runs), PCT);
      I.forEach((c, j) => ['q', 'p'].forEach((k, g) => {
        const src = cn(cQ + g * n + j), vals = idx.map((run) => drawn[run][g][j]);
        const mnv = vals.length ? Math.min(...vals) : '–', mxv = vals.length ? Math.max(...vals) : '–', avg = vals.length ? vals.reduce((s, x) => s + x, 0) / vals.length : '–';
        const c0 = cS + 6 * j + 3 * g, range = `${src}$5:${src}$${lastRun}`;
        if (row.a == null) { mc.f(r, c0, `MIN(${range})`, mnv).f(r, c0 + 1, `MAX(${range})`, mxv).f(r, c0 + 2, `AVERAGE(${range})`, avg); }
        else {
          const crit = `${finCol}$5:${finCol}$${lastRun},$${cn(sumC0 + 1)}${r}`, z = `$${cn(sumC0 + 2)}${r}=0`;
          mc.f(r, c0, `IF(${z},"–",_xlfn.MINIFS(${range},${crit}))`, mnv).f(r, c0 + 1, `IF(${z},"–",_xlfn.MAXIFS(${range},${crit}))`, mxv).f(r, c0 + 2, `IF(${z},"–",AVERAGEIFS(${range},${crit}))`, avg);
        }
      }));
    });
    mc.freeze = [4, 1];
    // the run rows go after rows 1-4 and before the summary rows, which share row numbers with them: merge by row
    const head = mc.rows; mc.rows = []; const runRows = new Map(lines.map((l, i) => [5 + i, l]));
    const merged = [];
    const maxRow = Math.max(head.length - 1, lastRun);
    for (let r = 1; r <= maxRow; r++) {
      const h = head[r], cells = [];
      if (h) h.forEach((x, c) => { if (x) { const t = cellXml(r, c, x); if (t) cells.push(t); } });
      const line = runRows.get(r);
      if (line) { const inner = line.slice(line.indexOf('>') + 1, -6); merged.push(`<row r="${r}">${inner}${cells.join('')}</row>`); }
      else if (cells.length) merged.push(`<row r="${r}">${cells.join('')}</row>`);
    }
    mc.raw = merged.join('');

    // 7. Notes: what this file is and where it differs from the workbook
    const nt = new Sheet(T('Σημειώσεις', 'Notes')), today = new Date().toISOString().slice(0, 10);
    const modeTxt = { critic: 'CRITIC', equal: T('ίσα', 'equal'), manual: T('χειροκίνητα', 'manual') }[m.wmode];
    const out = I.length < all.length ? all.filter((c) => !c.inc).map((c) => c.code).join(', ') : T('κανένα', 'none');
    const maxDiff = Math.max(...banks.map((b, a) => Math.abs(total[a] - m.phi[a])));
    const notes = [
      [T(`Εξαγωγή από το Εργαστήριο PROMETHEE II — ${m.caseLabel}`, `Export from the PROMETHEE II lab — ${m.caseLabel}`), TITLE],
      [T(`Ημερομηνία: ${today}`, `Date: ${today}`)],
      [''],
      [T('Μεθοδολογία PROMETHEE και CRITIC, και εφαρμογή Monte Carlo, στα φύλλα Criteria → Decision tables → Critic → Promethee → Flows → Monte Carlo. Όλα τα φύλλα εκτός από το Monte Carlo υπολογίζονται με τύπους από τις τιμές του φύλλου Criteria· αν αλλάξεις μια τιμή εκεί, ξαναϋπολογίζονται τα βάρη, οι ροές και η κατάταξη.', 'PROMETHEE and CRITIC methodology, and Monte Carlo application, in the sheets Criteria → Decision tables → Critic → Promethee → Flows → Monte Carlo. Every sheet but Monte Carlo is formulas over the Criteria values: change a value there and the weights, flows and ranking are recomputed.')],
      [T(`Ένα σενάριο ανά αρχείο: ${m.caseLabel}. Κριτήρια στο μοντέλο: ${n} από ${all.length}. Εκτός μοντέλου (στο Criteria με την ένδειξη EXCLUDED): ${out}.`, `One case per file: ${m.caseLabel}. Criteria in the model: ${n} of ${all.length}. Left out (marked EXCLUDED in Criteria): ${out}.`)],
      [T(`Έλεγχος κατά την εξαγωγή: οι καθαρές ροές του φύλλου Flows (γραμμή Sum=) διαφέρουν από αυτές της σελίδας το πολύ κατά ${maxDiff.toExponential(1)}.`, `Check at export: the net flows of the Flows sheet (Sum= row) differ from the page's by at most ${maxDiff.toExponential(1)}.`)],
      [''],
      [T('Σημειώσεις για τα φύλλα', 'Notes on the sheets'), BOLD],
      [T('1. Τα q και p του Decision tables (γραμμές 9–10) είναι οι τιμές της σελίδας, σταθερές.', '1. q and p in Decision tables (rows 9–10) are the page\'s values, fixed.')],
      [T(`2. Η Monte Carlo είναι γραμμένη ως τιμές: ${runs} εκτελέσεις όπως στη σελίδα, με seed ${o.seed} και ${around ? `± ${Math.round(o.x * 100)}% γύρω από τα q, p, s της σελίδας` : `a = ${o.a}, b = ${o.b}, με q = (a + (1−a)·U)·σ και p = q + (b + (1−b)·U′)·(2σ − q)`}. Οι πίνακες SUMMARY και «q και p ανά θέση» υπολογίζονται με τύπους από αυτές τις τιμές.`, `2. The Monte Carlo is written as values: ${runs} runs as on the page, with seed ${o.seed} and ${around ? `± ${Math.round(o.x * 100)}% around the page's q, p, s` : `a = ${o.a}, b = ${o.b}, with q = (a + (1−a)·U)·σ and p = q + (b + (1−b)·U′)·(2σ − q)`}. The SUMMARY and "q and p by rank" tables are formulas over these values.`)],
      [T('3. Η συνάρτηση προτίμησης ορίζεται ανά κριτήριο (Decision tables, γραμμή 12: 1–6 = Type I–VI). Το s (γραμμή 15) χρειάζεται μόνο για Type VI.', '3. The preference function is set per criterion (Decision tables, row 12: 1–6 = Type I–VI). s (row 15) is used by Type VI only.')],
      [T(`4. Βάρη: ${modeTxt}. Τα Promethee και Flows χρησιμοποιούν τη στήλη «Βάρος στο μοντέλο» του πίνακα CRITIC weights (φύλλο Critic). Με CRITIC είναι ίση με το wj· με ίσα ή χειροκίνητα βάρη είναι οι τιμές της σελίδας.`, `4. Weights: ${modeTxt}. Promethee and Flows use the "Weight used" column of the CRITIC weights table (Critic sheet). With CRITIC it equals wj; with equal or manual weights it holds the page's values.`)],
      [T('5. Το Criteria έχει τιμές. Οι στήλες H–K (Dimension, Direction, Preference function, In model) δίνουν τη διάσταση, την κατεύθυνση, τη συνάρτηση προτίμησης και αν το κριτήριο είναι στο μοντέλο.', '5. Criteria holds values. Columns H–K (Dimension, Direction, Preference function, In model) give the dimension, the direction, the preference function and whether the criterion is in the model.')],
      [T('6. Στο Flows οι διαστάσεις αθροίζονται με SUMIF πάνω στη στήλη AA (Dimension), όχι με σταθερά εύρη γραμμών.', '6. In Flows the dimensions are summed with SUMIF over column AA (Dimension), not over fixed row ranges.')],
      [T('7. Στις εκτελέσεις της Monte Carlo οι ισοβαθμίες παίρνουν την ίδια, καλύτερη θέση, όπως στη σελίδα. Στα Promethee και Flows η θέση είναι RANK.AVG.', '7. In the Monte Carlo runs, ties share the same, better place, as on the page. In Promethee and Flows the rank is RANK.AVG.')],
      [T('8. Σύμβαση της σελίδας: νέο κριτήριο, ή κριτήριο από αρχείο χωρίς q και p, ξεκινά από q = 0,525·σ, p = q + 0,525·(2σ − q) και s = σ.', '8. Page convention: a new criterion, or one from a file without q and p, starts at q = 0.525·σ, p = q + 0.525·(2σ − q) and s = σ.')]
    ];
    notes.forEach(([t, s], i) => nt.v(1 + i, 0, t, s || WRAP));
    nt.cols = [[0, 0, 120]];

    return workbook([cr, dt, ct, pr, fl, mc, nt]);
  }

  window.LabModel = { build };
})();
