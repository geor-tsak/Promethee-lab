(function () {
  const KEY = 'esg-lab2-v1', IDS = ['criteria', 'matrix', 'ranking', 'montecarlo'];
  const BANKS = ['NBG', 'Eurobank', 'Alpha Bank', 'Piraeus Bank'], NB = BANKS.length;
  const FN = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI' };
  const FN_NAME = { 1: 'Usual', 2: 'U-shape', 3: 'V-shape', 4: 'Level', 5: 'Linear', 6: 'Gaussian' };
  const NEEDS = { 1: [], 2: ['q'], 3: ['p'], 4: ['q', 'p'], 5: ['q', 'p'], 6: ['s'] };
  const UNIFORM = 'Uniform (volatile)';
  const qa = (s) => [...document.querySelectorAll(s)], q1 = (s) => document.querySelector(s);
  const LS = {
    get() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } },
    set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); return true; } catch (e) { return false; } }
  };
  const store = LS.get(); store.edits = store.edits || {};
  const save = () => LS.set(store);
  const S = { lang: store.lang === 'en' ? 'en' : 'el', caseId: store.caseId || 'FY2025 (ESG)', ready: false, ev: 0, cases: [], base: null, crit: [], wmode: 'critic', w: null, res: null, sel: null, mc: null, report: null, msg: null, focus: null };
  const LOC = { el: d3.formatLocale({ decimal: ',', thousands: '.', grouping: [3], currency: ['', ' €'] }), en: d3.formatLocale({ decimal: '.', thousands: ',', grouping: [3], currency: ['€', ''] }) };
  const f = (spec) => LOC[S.lang].format(spec);
  const T = (el, en) => (S.lang === 'el' ? el : en);
  const ord = (n) => (S.lang === 'el' ? n + 'η' : n + (['st', 'nd', 'rd'][n - 1] || 'th'));
  const num = (v) => (Number.isFinite(v) ? String(+(+v).toPrecision(6)) : '');
  const E = (tag, props, ...kids) => { const e = document.createElement(tag); Object.assign(e, props || {}); kids.forEach((k) => e.append(k)); return e; };
  const td = (txt, cls) => E('td', { className: cls || '', textContent: txt == null ? '' : String(txt) });
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const sdp = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
  const defQ = (sg) => 0.525 * sg, defP = (sg) => { const qq = 0.525 * sg; return qq + 0.525 * (2 * sg - qq); };
  const col = (i) => dash.colors[i % dash.colors.length];
  // dimensions for new criteria: the code prefixes used in the workbook (E, S, G and the financial groups of the ESG + Financial case)
  const DIMS = [['E', 'Περιβάλλον', 'Environmental'], ['S', 'Κοινωνία', 'Social'], ['G', 'Διακυβέρνηση', 'Governance'], ['Cap', 'Κεφαλαιακή επάρκεια', 'Capital adequacy'], ['Ass', 'Ποιότητα ενεργητικού', 'Asset quality'], ['Man', 'Διοίκηση', 'Management'], ['Ear', 'Κερδοφορία', 'Earnings'], ['Liq', 'Ρευστότητα', 'Liquidity'], ['Mar', 'Κίνδυνος αγοράς', 'Market risk']];
  const prefixOf = (code) => { const m = /^([A-Za-z]+)(\d+)$/.exec(String(code == null ? '' : code).trim()); return m ? m[1] : null; };
  // dimensions the person adds on the page: [{k: prefix, name}], kept in this browser with the rest of the edits
  const customDims = () => (Array.isArray(store.dims) ? store.dims.filter((d) => d && /^[A-Za-z]{1,6}$/.test(d.k)) : []);
  const dimName = (pre) => { const d = DIMS.find((x) => x[0] === pre); if (d) return T(d[1], d[2]); const c = customDims().find((x) => x.k === pre); return c ? c.name : ''; };
  const dimRank = (pre) => { const i = DIMS.findIndex((x) => x[0] === pre); if (i >= 0) return i; const j = customDims().findIndex((x) => x.k === pre); return DIMS.length + (j < 0 ? customDims().length : j); };
  // next free number after the highest one in use for that prefix (FY2025 has no S6, S7: a new S criterion is S11, so it never takes a code the workbook uses in another year)
  const nextCode = (pre) => { let n = 0; S.crit.forEach((c) => { const m = /^([A-Za-z]+)(\d+)$/.exec(c.code); if (m && m[1] === pre) n = Math.max(n, +m[2]); }); return pre + (n + 1); };
  // a new criterion goes after the last one with its prefix, or before the first criterion of a later dimension
  function insertAt(code) {
    const pre = prefixOf(code); if (!pre) return S.crit.length;
    let last = -1; S.crit.forEach((c, i) => { if (prefixOf(c.code) === pre) last = i; });
    if (last >= 0) return last + 1;
    const r = dimRank(pre), i = S.crit.findIndex((c) => { const p = prefixOf(c.code); return !!p && dimRank(p) > r; });
    return i < 0 ? S.crit.length : i;
  }
  let codeAuto = true;

  // ---------- engine ----------
  function P(fn, d, q, p, s) {
    if (d <= 0) return 0;
    switch (fn) {
      case 1: return 1;
      case 2: return d <= q ? 0 : 1;
      case 3: return d >= p ? 1 : d / p;
      case 4: return d <= q ? 0 : (d <= p ? 0.5 : 1);
      case 5: return d <= q ? 0 : (d >= p ? 1 : (d - q) / (p - q));
      case 6: return 1 - Math.exp(-(d * d) / (2 * s * s));
    }
    return 0;
  }
  // CRITIC on the criteria switched in: min-max normalise (reversed for min), C_j = sd_j * sum_k (1 - r_jk), w = C / sum C
  function critic(V, dirs) {
    const N = V.map((row, j) => { const mn = Math.min(...row), mx = Math.max(...row), r = mx - mn; return r > 0 ? row.map((v) => (dirs[j] === 'max' ? (v - mn) / r : (mx - v) / r)) : null; });
    const corr = (a, b) => { const ma = mean(a), mb = mean(b); let sab = 0, sa = 0, sb = 0; a.forEach((x, i) => { sab += (x - ma) * (b[i] - mb); sa += (x - ma) ** 2; sb += (b[i] - mb) ** 2; }); return sab / Math.sqrt(sa * sb); };
    const C = N.map((a, j) => { if (!a) return 0; let s = 0; N.forEach((b, k) => { if (k !== j && b) s += 1 - corr(a, b); }); return sdp(a) * s; });
    const tot = C.reduce((s, x) => s + x, 0);
    if (tot > 0) return C.map((c) => c / tot);
    const k = N.filter(Boolean).length; return k ? N.map((a) => (a ? 1 / k : 0)) : null;
  }
  function weights() {
    const on = S.crit.map((c) => c.inc);
    if (!on.some(Boolean)) return null;
    if (S.wmode === 'critic') {
      const idx = S.crit.map((c, j) => j).filter((j) => on[j]), w = critic(idx.map((j) => S.crit[j].v), idx.map((j) => S.crit[j].dir));
      if (!w) return null; const out = S.crit.map(() => 0); idx.forEach((j, i) => { out[j] = w[i]; }); return out;
    }
    if (S.wmode === 'equal') { const n = on.filter(Boolean).length; return on.map((x) => (x ? 1 / n : 0)); }
    const raw = S.crit.map((c) => (c.inc ? Math.max(0, +c.wman || 0) : 0)), tot = raw.reduce((a, b) => a + b, 0);
    return tot > 0 ? raw.map((x) => x / tot) : null;
  }
  function promethee(w, q, p, s) {
    const plus = new Array(NB).fill(0), minus = new Array(NB).fill(0);
    S.crit.forEach((c, j) => {
      if (!w[j]) return;
      const x = c.v, ben = c.dir === 'max';
      for (let a = 0; a < NB; a++) for (let o = 0; o < NB; o++) {
        if (a === o) continue;
        const d = ben ? x[a] - x[o] : x[o] - x[a], v = P(c.fn, d, q[j], p[j], s[j]) * w[j];
        plus[a] += v; minus[o] += v;
      }
    });
    const phi = plus.map((v, i) => (v - minus[i]) / (NB - 1));
    return { plus: plus.map((v) => v / (NB - 1)), minus: minus.map((v) => v / (NB - 1)), phi, rank: phi.map((v) => 1 + phi.filter((o) => o > v + 1e-12).length) };
  }
  function problems() {
    const out = [];
    S.crit.forEach((c) => {
      if (!c.inc || !(c.sigma > 0)) return; // with σ = 0 every d is 0, so the thresholds never matter
      const n = NEEDS[c.fn];
      if (n.includes('q') && !(c.q >= 0)) out.push(c.code + ': q');
      if (n.includes('p') && !(c.p > 0)) out.push(c.code + ': p');
      if ((c.fn === 4 || c.fn === 5) && !(c.p > c.q)) out.push(c.code + ': p ≤ q');
      if (c.fn === 6 && !(c.s > 0)) out.push(c.code + ': s');
    });
    if (!S.w) out.push(T('κανένα κριτήριο με βάρος', 'no criterion with weight'));
    return out;
  }
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function monteCarlo(o) {
    const R = rng(o.seed), cnt = BANKS.map(() => new Array(NB).fill(0));
    for (let r = 0; r < o.runs; r++) {
      const q = [], p = [], s = [];
      S.crit.forEach((c) => {
        const u1 = R(), u2 = R(), u3 = R(), sg = c.sigma;
        if (o.mode === 'workbook') { const qq = (o.a + (1 - o.a) * u1) * sg; q.push(qq); p.push(qq + (o.b + (1 - o.b) * u2) * (2 * sg - qq)); s.push(c.s); }
        else { let qq = c.q * (1 + o.x * (2 * u1 - 1)), pp = c.p * (1 + o.x * (2 * u2 - 1)); if (pp < qq) [qq, pp] = [pp, qq]; q.push(qq); p.push(pp); s.push(c.s * (1 + o.x * (2 * u3 - 1))); }
      });
      promethee(S.w, q, p, s).rank.forEach((k, i) => { cnt[i][k - 1]++; });
    }
    return BANKS.map((b, i) => ({ i, bank: b, share: cnt[i].map((v) => v / o.runs), mean: cnt[i].reduce((a, v, k) => a + v * (k + 1), 0) / o.runs }));
  }

  // ---------- data and state ----------
  const dataState = () => { const st = IDS.map((id) => dash.data(id).status); return st.includes('error') ? 'error' : st.every((x) => x === 'ok') ? 'ok' : 'loading'; };
  function ensure() {
    if (S.ready) return true;
    if (dataState() !== 'ok') return false;
    const C = dash.data('criteria').data, MX = dash.data('matrix').data, RK = dash.data('ranking').data, MC = dash.data('montecarlo').data;
    const ids = [...new Set(C.map((r) => r.case))];
    S.cases = ids.map((id) => {
      const rows = C.filter((r) => r.case === id);
      const crit = rows.map((r) => ({ code: r.code, name: r.name, unit: r.unit, dir: r.direction, q: +r.q, p: +r.p, w: +r.weight, v: BANKS.map((b) => { const m = MX.find((x) => x.case === id && x.code === r.code && x.bank === b); return m ? +m.value : NaN; }) }));
      const rk = BANKS.map((b) => RK.find((x) => x.case === id && x.bank === b)), mc = BANKS.map((b) => MC.find((x) => x.case === id && x.bank === b));
      return { id, a: +rows[0].mc_min_q_share, b: +rows[0].mc_min_gap_share, crit: crit.filter((k) => k.v.every(Number.isFinite)), wb: rk.every(Boolean) ? { phi: rk.map((x) => +x.phi), rank: rk.map((x) => +x.rank), mc1: mc.map((x) => (x ? +x.p_rank1 : null)) } : null };
    });
    S.ready = true; load(S.caseId); recalc(); return true;
  }
  const caseBase = (id) => (id === 'upload' ? (store.upload ? { id, a: 0.05, b: 0.05, crit: store.upload.crit, wb: null } : null) : S.cases.find((c) => c.id === id) || null);
  function fromBase(k, src) {
    const sg = sdp(k.v), d = { fn: k.fn || 5, q: Number.isFinite(k.q) ? k.q : defQ(sg), p: Number.isFinite(k.p) ? k.p : defP(sg), s: Number.isFinite(k.s) ? k.s : sg, v: k.v.slice(), dir: k.dir, inc: k.inc !== false };
    return { code: k.code, name: k.name, unit: k.unit || '', src, ...d, v: k.v.slice(), wman: k.w, d };
  }
  function load(id) {
    let base = caseBase(id);
    if (!base) { id = (S.cases.find((c) => c.id === 'FY2025 (ESG)') || S.cases[0]).id; base = caseBase(id); }
    S.caseId = id; S.base = base; S.mc = null; S.sel = null; S.ev++;
    const ed = store.edits[id];
    if (ed && Array.isArray(ed.crit)) { S.crit = ed.crit.map((c) => ({ ...c, v: c.v.slice(), d: { ...c.d, v: c.d.v.slice() } })); S.wmode = ed.wmode || 'critic'; }
    else { S.crit = base.crit.map((k) => fromBase(k, id === 'upload' ? 'file' : 'wb')); S.wmode = id === 'upload' && base.crit.some((k) => Number.isFinite(k.w)) ? 'manual' : 'critic'; }
    S.crit.forEach((c) => { c.sigma = sdp(c.v); });
    store.caseId = id; save();
    qa('#lab-drop').forEach((b) => { b.hidden = id !== 'upload'; });
    qa('[data-wmode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wmode === S.wmode)));
  }
  function persist() {
    store.edits[S.caseId] = { wmode: S.wmode, crit: S.crit.map(({ sigma, ...c }) => c) };
    if (!save()) S.report = { kind: 'err', head: T('Ο browser δεν επιτρέπει αποθήκευση: οι αλλαγές θα χαθούν με την ανανέωση.', 'This browser does not allow saving: changes will be lost on reload.') };
  }
  const changed = (c) => !!c && (c.fn !== c.d.fn || c.q !== c.d.q || c.p !== c.d.p || c.s !== c.d.s || c.dir !== c.d.dir || c.inc !== c.d.inc || c.v.some((x, i) => x !== c.d.v[i]));
  const pristine = () => !!(S.base && S.base.wb) && S.wmode === 'critic' && S.crit.length === S.base.crit.length && S.crit.every((c) => !c.added && !changed(c));
  function recalc() { S.w = weights(); S.res = !problems().length ? promethee(S.w, S.crit.map((c) => c.q), S.crit.map((c) => c.p), S.crit.map((c) => c.s)) : null; }
  const RES = ['lead-bank', 'lead-phi', 'result', 'status', 'strip'];
  const ALL = ['case', 'report', ...RES, 'editor', 'add-msg', 'dim', 'mc-chart', 'mc-body', 'mc-note'];
  const draw = (names) => names.forEach((n) => dash.draw(n));
  function refresh(c) { persist(); recalc(); updWeights(); draw([...RES, 'report']); if (det && (!c || det.c === c)) paint(); }
  const rebuild = () => { S.ev++; draw(['editor', ...RES, 'report', 'add-msg', 'dim']); };
  const order = () => BANKS.map((b, i) => i).sort((a, b) => S.res.rank[a] - S.res.rank[b] || S.res.phi[b] - S.res.phi[a]);

  // ---------- result drawings ----------
  const placeholder = (el) => { el.textContent = '—'; if (dataState() !== 'loading') el.classList.remove('dash-skeleton'); };
  dash.draw('lead-bank', (el) => { if (!ensure() || !S.res) return placeholder(el); el.classList.remove('dash-skeleton'); el.textContent = order().filter((i) => S.res.rank[i] === 1).map((i) => BANKS[i]).join(T(' και ', ' and ')); });
  dash.draw('lead-phi', (el) => { if (!ensure() || !S.res) return placeholder(el); el.classList.remove('dash-skeleton'); el.textContent = f('+.3f')(S.res.phi[order()[0]]); });
  dash.draw('result', (body) => {
    const ds = dataState();
    if (ds === 'error') { const c = td(T('Τα δεδομένα δεν φόρτωσαν.', 'The data failed to load.'), 'l muted'); c.colSpan = 6; body.replaceChildren(E('tr', {}, c)); return; }
    if (!ensure() || !S.res) { body.replaceChildren(); return; }
    const wb = S.base.wb, r = S.res;
    qa('#lab-wb-col').forEach((th) => { th.hidden = !wb; });
    body.replaceChildren(...order().map((i) => {
      const tr = E('tr', {}, td(r.rank[i], 'lab-rk'), td(BANKS[i], 'l'), td(f('.4f')(r.plus[i])), td(f('.4f')(r.minus[i])), td(f('+.4f')(r.phi[i])));
      tr.firstChild.style.setProperty('--lab-rk', col(r.rank[i] - 1));
      if (wb) {
        const c = E('td'), sp = E('span', { textContent: String(wb.rank[i]) });
        sp.setAttribute('data-source', 'ranking'); sp.setAttribute('data-field', 'rank'); sp.setAttribute('data-where', `case=${S.caseId}&bank=${BANKS[i]}`);
        c.append(sp); if (wb.rank[i] !== r.rank[i]) c.append(E('span', { className: 'esg-flag', textContent: wb.rank[i] > r.rank[i] ? ' ▲' : ' ▼' }));
        tr.append(c);
      }
      return tr;
    }));
  });
  dash.draw('status', (el) => {
    if (!ensure()) { el.textContent = dataState() === 'error' ? T('Τα δεδομένα δεν φόρτωσαν.', 'The data failed to load.') : '—'; return; }
    const pr = problems();
    if (pr.length) { el.replaceChildren(E('span', { className: 'esg-flag', textContent: '⚠ ' + T('Διόρθωσε: ', 'Fix: ') + pr.join(', ') })); return; }
    const wb = S.base.wb, nin = S.crit.filter((c) => c.inc).length, mode = { critic: 'CRITIC', equal: T('ίσα', 'equal'), manual: T('χειροκίνητα', 'manual') }[S.wmode];
    let st = T(`${nin} από ${S.crit.length} κριτήρια μέσα · βάρη ${mode}. `, `${nin} of ${S.crit.length} criteria in · ${mode} weights. `);
    if (pristine()) { const same = BANKS.every((b, i) => Math.abs(wb.phi[i] - S.res.phi[i]) < 1e-9 && wb.rank[i] === S.res.rank[i]); st += same ? T('Ρυθμίσεις του workbook: οι ροές και οι θέσεις ταυτίζονται με το φύλλο Flows ✓', 'Workbook settings: flows and ranks match the Flows sheet ✓') : T('Ρυθμίσεις του workbook, αλλά οι ροές διαφέρουν από το φύλλο Flows.', 'Workbook settings, but the flows differ from the Flows sheet.'); }
    else if (wb) {
      const n = S.crit.filter((c) => !c.added && changed(c)).length, a = S.crit.filter((c) => c.added).length, parts = [];
      if (n) parts.push(T(`${n} ${n === 1 ? 'κριτήριο αλλαγμένο' : 'κριτήρια αλλαγμένα'}`, `${n} ${n === 1 ? 'criterion' : 'criteria'} changed`));
      if (a) parts.push(T(`${a} ${a === 1 ? 'νέο' : 'νέα'}`, `${a} new`));
      if (S.crit.length - a < S.base.crit.length) parts.push(T('κριτήρια διαγραμμένα', 'criteria deleted'));
      if (S.wmode !== 'critic') parts.push(T(`βάρη ${mode}`, `${mode} weights`));
      st += T(`Διαφορές από το workbook: ${parts.join(', ')}. Η στήλη «Workbook» δείχνει τη θέση του workbook.`, `Differences from the workbook: ${parts.join(', ')}. The "Workbook" column shows the workbook's rank.`);
    } else st += T(`Δεδομένα από «${store.upload.name}».`, `Data from "${store.upload.name}".`);
    el.replaceChildren(st);
    const zero = S.crit.filter((c) => c.inc && !(c.sigma > 0)).map((c) => c.code);
    if (zero.length) el.append(E('span', { className: 'esg-flag', textContent: ' ' + T(`σ = 0 (ίδιες τιμές): ${zero.join(', ')}, χωρίς επίδραση.`, `σ = 0 (same values): ${zero.join(', ')}, no effect.`) }));
  });
  dash.draw('strip', (el) => {
    if (!ensure()) { el.replaceChildren(); return; }
    if (!S.res) { el.replaceChildren(E('span', { className: 'esg-flag', textContent: T('Η κατάταξη δεν υπολογίζεται: διόρθωσε τις ρυθμίσεις.', 'The ranking cannot be computed: fix the settings.') })); return; }
    el.replaceChildren(E('span', { className: 'esg-note', textContent: T('Τώρα:', 'Now:') }), ...order().map((i) => { const sw = E('i', { className: 'esg-sw' }); sw.style.background = col(S.res.rank[i] - 1); return E('span', {}, sw, E('b', { textContent: `${S.res.rank[i]}. ${BANKS[i]}` }), ` ${f('+.3f')(S.res.phi[i])}`); }));
  });
  dash.draw('case', (sel) => {
    if (!ensure()) { sel.replaceChildren(); return; }
    sel.replaceChildren(...S.cases.map((c) => new Option(c.id, c.id)));
    if (store.upload) sel.append(new Option(T(`Δικό μου αρχείο: ${store.upload.name}`, `My file: ${store.upload.name}`), 'upload'));
    sel.value = S.caseId;
    sel.onchange = () => { load(sel.value); recalc(); S.report = null; S.msg = null; draw(ALL); };
  });
  dash.draw('report', (el) => {
    const r = S.report; el.className = 'lab-report ' + (r ? r.kind : 'empty');
    if (!r) { el.replaceChildren(); return; }
    el.replaceChildren(r.head);
    if (r.items && r.items.length) el.append(E('ul', {}, ...r.items.slice(0, 10).map((x) => E('li', { textContent: x })), ...(r.items.length > 10 ? [E('li', { textContent: T(`και ${r.items.length - 10} ακόμα`, `and ${r.items.length - 10} more`) })] : [])));
  });
  dash.draw('add-msg', (el) => {
    const m = S.msg; if (!m) { el.replaceChildren(); return; }
    el.replaceChildren(m.text);
    if (m.undo) { const u = E('button', { type: 'button', className: 'esg-chip lab-btn', textContent: T('Αναίρεση', 'Undo') }); u.addEventListener('click', m.undo); el.append(' ', u); }
  });
  const NEWDIM = '__new';
  let dimPrev = 'E', dimWant = null;
  const fillCode = (pre) => { qa('#lab-a-code').forEach((i) => { i.value = pre && pre !== NEWDIM ? nextCode(pre) : ''; }); };
  const showNewDim = (on) => { qa('#lab-newdim').forEach((e) => { e.hidden = !on; }); };
  const showDelDim = (pre) => { qa('#lab-nd-del').forEach((b) => { b.hidden = !customDims().some((d) => d.k === pre); }); };
  dash.draw('dim', (sel) => {
    if (!ensure()) { sel.replaceChildren(); return; }
    const cur = dimWant || sel.value || dimPrev, known = DIMS.map((d) => d[0]), mine = customDims().map((d) => d.k); dimWant = null;
    const extra = [...new Set(S.crit.map((c) => prefixOf(c.code)).filter((p) => p && !known.includes(p) && !mine.includes(p)))];
    const grp = (label, list) => { const g = E('optgroup', { label }); list.forEach(([k, txt]) => g.append(new Option(txt, k))); return g; };
    const named = (list) => list.map(([k, el, en]) => [k, `${k} — ${T(el, en)}`]);
    const groups = [grp('ESG', named(DIMS.slice(0, 3))), grp(T('Χρηματοοικονομικά', 'Financial'), named(DIMS.slice(3)))];
    if (mine.length) groups.push(grp(T('Δικές μου διαστάσεις', 'My dimensions'), customDims().map((d) => [d.k, d.name && d.name !== d.k ? `${d.k} — ${d.name}` : d.k])));
    if (extra.length) groups.push(grp(T('Άλλοι κωδικοί', 'Other codes'), extra.map((k) => [k, k])));
    sel.replaceChildren(...groups, new Option(T('+ Νέα διάσταση…', '+ New dimension…'), NEWDIM));
    sel.value = [...known, ...mine, ...extra, NEWDIM].includes(cur) ? cur : 'E';
    if (sel.value !== NEWDIM) dimPrev = sel.value;
    sel.onchange = () => {
      if (sel.value === NEWDIM) { showNewDim(true); showDelDim(null); fillCode(null); qa('#lab-nd-pre').forEach((i) => i.focus()); return; }
      dimPrev = sel.value; showNewDim(false); showDelDim(sel.value); codeAuto = true; fillCode(sel.value);
    };
    showNewDim(sel.value === NEWDIM); showDelDim(sel.value);
    if (codeAuto) fillCode(sel.value);
  });
  function addDim() {
    const g = (id) => { const e = document.getElementById(id); return e ? e.value.trim() : ''; };
    const k = g('lab-nd-pre'), name = g('lab-nd-name').slice(0, 40);
    const fail = (text) => { S.msg = { text }; dash.draw('add-msg'); };
    if (!/^[A-Za-z]{1,6}$/.test(k)) return fail(T('Το πρόθεμα θέλει 1 έως 6 λατινικά γράμματα, χωρίς αριθμούς (π.χ. Cl).', 'The prefix needs 1 to 6 Latin letters, no digits (e.g. Cl).'));
    const taken = [...DIMS.map((d) => d[0]), ...customDims().map((d) => d.k)].find((x) => x.toLowerCase() === k.toLowerCase());
    if (taken) return fail(T(`Υπάρχει ήδη η διάσταση ${taken}.`, `There is already a dimension ${taken}.`));
    store.dims = [...customDims(), { k, name: name || k }];
    const ok = save(); dimWant = k; codeAuto = true;
    qa('#lab-nd-pre, #lab-nd-name').forEach((i) => { i.value = ''; });
    const nm = name && name !== k ? ` (${name})` : '';
    S.msg = { text: T(`Προστέθηκε η διάσταση ${k}${nm}· το πρώτο της κριτήριο θα πάρει κωδικό ${nextCode(k)}.${ok ? ' Μένει αποθηκευμένη σε αυτόν τον browser, για όλα τα σενάρια.' : ' Ο browser δεν την αποθήκευσε: θα χαθεί με την ανανέωση.'}`, `Dimension ${k}${nm} added; its first criterion will get code ${nextCode(k)}.${ok ? ' It is kept in this browser, for every case.' : ' This browser did not save it: it will be lost on reload.'}`) };
    draw(['dim', 'add-msg']);
  }
  qa('#lab-nd-add').forEach((b) => b.addEventListener('click', addDim));
  qa('#lab-nd-pre, #lab-nd-name').forEach((i) => i.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); addDim(); } }));
  qa('#lab-nd-cancel').forEach((b) => b.addEventListener('click', () => { dimWant = dimPrev; codeAuto = true; qa('#lab-nd-pre, #lab-nd-name').forEach((i) => { i.value = ''; }); dash.draw('dim'); }));
  qa('#lab-nd-del').forEach((b) => b.addEventListener('click', () => {
    const k = dimPrev, d = customDims().find((x) => x.k === k); if (!d) return;
    store.dims = customDims().filter((x) => x.k !== k); save(); dimWant = 'E'; codeAuto = true;
    const used = S.crit.some((c) => prefixOf(c.code) === k);
    S.msg = { text: T(`Η διάσταση ${k} αφαιρέθηκε από τη λίστα.${used ? ' Τα κριτήριά της μένουν στον πίνακα.' : ''}`, `Dimension ${k} removed from the list.${used ? ' Its criteria stay in the table.' : ''}`), undo: () => { if (customDims().some((x) => x.k === k)) return; store.dims = [...customDims(), d]; save(); dimWant = k; codeAuto = true; S.msg = null; draw(['dim', 'add-msg']); } };
    draw(['dim', 'add-msg']);
  }));
  qa('#lab-a-code').forEach((i) => i.addEventListener('input', () => { codeAuto = i.value.trim() === ''; }));

  // ---------- criteria editor ----------
  let rows = {}, det = null, DR = null, edBody = null, built = -1;
  function updWeights() {
    S.crit.forEach((c, j) => {
      const r = rows[c.code]; if (!r) return;
      r.wi.disabled = !c.inc;
      if (document.activeElement !== r.wi) r.wi.value = c.inc && S.w ? num(S.w[j]) : '';
      r.sig.textContent = f('.4~g')(c.sigma); r.sig.className = c.sigma > 0 ? 'muted' : 'esg-flag';
    });
  }
  function setMode(m) {
    if (m === 'manual' && S.wmode !== 'manual') { const w = S.w || weights(); S.crit.forEach((c, j) => { c.wman = w ? w[j] : 0; }); }
    S.wmode = m; qa('[data-wmode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wmode === m)));
  }
  function editRow(c) {
    const tr = E('tr'); tr.dataset.code = c.code; tr.classList.toggle('off', !c.inc);
    const mark = () => { tr.children[1].className = 'l pick' + (c.added || changed(c) ? ' mod' : ''); tr.classList.toggle('off', !c.inc); };
    const cb = E('input', { type: 'checkbox', checked: c.inc }); cb.setAttribute('aria-label', c.code + ' ' + T('μέσα', 'in'));
    cb.addEventListener('change', () => {
      c.inc = cb.checked;
      if (S.wmode === 'manual' && c.inc) { const o = S.crit.filter((k) => k.inc && k !== c); c.wman = o.length ? o.reduce((a, k) => a + (+k.wman || 0), 0) / o.length : 1; }
      mark(); refresh(c);
    });
    const ob = E('button', { type: 'button', className: 'lab-open', textContent: c.code, title: T('Εξίσωση, γράφημα και τιμές', 'Equation, plot and values') }); ob.dataset.code = c.code; ob.setAttribute('aria-expanded', 'false');
    ob.addEventListener('click', () => { S.sel = S.sel === c.code ? '' : c.code; openDetail(); });
    const nm = td(c.name, 'l'); if (c.added) nm.append(E('span', { className: 'lab-tag', textContent: T('νέο', 'new') }));
    const db = E('button', { type: 'button', className: 'lab-dir', textContent: c.dir === 'max' ? '↑' : '↓', title: T('Αλλαγή κατεύθυνσης', 'Flip direction') }); db.setAttribute('aria-label', c.code + ' direction');
    db.addEventListener('click', () => { c.dir = c.dir === 'max' ? 'min' : 'max'; db.textContent = c.dir === 'max' ? '↑' : '↓'; mark(); refresh(c); });
    const sel = E('select'); sel.setAttribute('aria-label', c.code + ' function'); Object.keys(FN).forEach((k) => sel.append(new Option('Type ' + FN[k], k))); sel.value = String(c.fn);
    const tstep = c.sigma > 0 ? String(+Math.pow(10, Math.floor(Math.log10(c.sigma)) - 1).toPrecision(1)) : 'any';
    const inputs = {};
    tr.append(E('td', { className: 'c' }, cb), E('td', { className: 'l pick' }, ob), nm, E('td', { className: 'c' }, db), E('td', { className: 'l' }, sel));
    ['q', 'p', 's'].forEach((k) => {
      const i = E('input', { type: 'number', step: tstep, min: '0', value: num(c[k]) }); i.setAttribute('aria-label', c.code + ' ' + k);
      i.addEventListener('input', () => { const v = parseFloat(i.value); if (Number.isFinite(v)) { c[k] = v; validate(); mark(); refresh(c); } });
      inputs[k] = i; tr.append(E('td', {}, i));
    });
    const sig = td('', 'muted'); tr.append(sig);
    const wi = E('input', { type: 'number', step: '0.01', min: '0', max: '1', placeholder: '—' }); wi.setAttribute('aria-label', c.code + ' weight');
    wi.addEventListener('input', () => {
      let v = parseFloat(wi.value); if (!Number.isFinite(v) || !c.inc) return;
      v = Math.min(1, Math.max(0, v)); setMode('manual');
      const o = S.crit.filter((k) => k.inc && k !== c), O = o.reduce((a, k) => a + Math.max(0, +k.wman || 0), 0);
      o.forEach((k) => { k.wman = O > 0 ? Math.max(0, +k.wman || 0) * (1 - v) / O : (1 - v) / o.length; }); c.wman = v;
      refresh(c);
    });
    tr.append(E('td', {}, wi));
    const dc = E('td');
    if (c.added || c.src === 'file') { const x = E('button', { type: 'button', className: 'lab-del', textContent: '×', title: T('Διαγραφή', 'Delete') }); x.setAttribute('aria-label', T('Διαγραφή ', 'Delete ') + c.code); x.addEventListener('click', () => removeCrit(c)); dc.append(x); }
    tr.append(dc);
    function validate() { const n = NEEDS[c.fn]; ['q', 'p', 's'].forEach((k) => { inputs[k].disabled = !n.includes(k); }); inputs.p.classList.toggle('bad', (c.fn === 4 || c.fn === 5) && !(c.p > c.q)); }
    sel.addEventListener('change', () => { c.fn = +sel.value; validate(); mark(); refresh(c); });
    validate(); mark();
    rows[c.code] = { tr, inputs, validate, mark, sig, wi };
    return tr;
  }
  dash.draw('editor', (body) => {
    edBody = body;
    const ds = dataState();
    if (ds === 'error') { built = -1; const c = td(T('Τα δεδομένα δεν φόρτωσαν.', 'The data failed to load.'), 'l muted'); c.colSpan = 11; body.replaceChildren(E('tr', {}, c)); return; }
    if (!ensure()) { built = -1; body.replaceChildren(); return; }
    if (built === S.ev && body.children.length) { if (det) { fit(); if (det.chart.clientWidth !== det.w) paint(); } return; }
    built = S.ev; rows = {}; det = null;
    body.replaceChildren(...S.crit.map(editRow));
    setMode(S.wmode); openDetail(); updWeights();
  });
  function fit() { if (!det) return; const sc = edBody && edBody.closest('.esg-scroll'), w = sc ? sc.clientWidth : 0, cs = getComputedStyle(det.cell); det.wrap.style.width = w > 0 ? (w - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) + 'px' : ''; }
  function openDetail() {
    if (!edBody) return;
    if (det) { det.tr.remove(); det = null; }
    if (S.sel !== '' && !rows[S.sel]) S.sel = S.crit.length ? S.crit[0].code : '';
    edBody.querySelectorAll('.lab-open').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.code === S.sel)));
    edBody.querySelectorAll('tr[data-code]').forEach((r) => r.classList.toggle('sel', r.dataset.code === S.sel));
    const c = S.crit.find((k) => k.code === S.sel); if (!c) return;
    const cell = E('td', { colSpan: 11, className: 'l' }), wrap = E('div', { className: 'lab-detail' }), eq = E('div', { className: 'lab-eq' }), chart = E('div', { className: 'esg-chart lab-curve' });
    wrap.append(eq, chart); cell.append(wrap);
    const tr = E('tr', { className: 'lab-detail-row sel' }, cell); rows[c.code].tr.after(tr);
    det = { tr, cell, wrap, eq, chart, c, w: 0 };
    fit(); paint();
  }
  function paint() { if (!det) return; drawEq(det.eq, det.c); drawCurve(det.chart, det.c, null); det.w = det.chart.clientWidth; }
  function removeCrit(c) {
    const i = S.crit.indexOf(c); if (i < 0) return;
    S.crit.splice(i, 1); if (S.sel === c.code) S.sel = null;
    S.msg = { text: T(`Διαγράφηκε το ${c.code}.`, `${c.code} deleted.`), undo: () => { if (S.crit.some((k) => k.code === c.code)) return; S.crit.splice(Math.min(i, S.crit.length), 0, c); S.sel = c.code; S.msg = null; persist(); recalc(); rebuild(); } };
    persist(); recalc(); rebuild();
  }

  // ---------- equation and plot ----------
  const FORMULA = { 1: 'P(d) = 0 if d ≤ 0, 1 if d > 0', 2: 'P(d) = 0 if d ≤ q, 1 if d > q', 3: 'P(d) = d/p up to p, then 1', 4: 'P(d) = 0, 1/2, 1 with steps at q and p', 5: 'P(d) = (d − q)/(p − q) between q and p', 6: 'P(d) = 1 − exp(−d² / 2s²)' };
  const NS = 'http://www.w3.org/1998/Math/MathML';
  const M = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v)); kids.forEach((k) => e.append(k)); return e; };
  const mi = (t) => M('mi', {}, t), mn = (t) => M('mn', {}, t), mo = (t) => M('mo', {}, t), mrow = (...k) => M('mrow', {}, ...k), frac = (a, b) => M('mfrac', {}, a, b);
  const rel = (...parts) => mrow(...parts.map((x) => (['≤', '<', '>', '=', '−'].includes(x) ? mo(x) : (/^[0-9]+$/.test(x) ? mn(x) : mi(x)))));
  function equation(fn) {
    const z = () => mn('0');
    const cases = {
      1: [[z(), rel('d', '≤', '0')], [mn('1'), rel('d', '>', '0')]],
      2: [[z(), rel('d', '≤', 'q')], [mn('1'), rel('d', '>', 'q')]],
      3: [[z(), rel('d', '≤', '0')], [frac(mi('d'), mi('p')), rel('0', '<', 'd', '≤', 'p')], [mn('1'), rel('d', '>', 'p')]],
      4: [[z(), rel('d', '≤', 'q')], [frac(mn('1'), mn('2')), rel('q', '<', 'd', '≤', 'p')], [mn('1'), rel('d', '>', 'p')]],
      5: [[z(), rel('d', '≤', 'q')], [frac(rel('d', '−', 'q'), rel('p', '−', 'q')), rel('q', '<', 'd', '≤', 'p')], [mn('1'), rel('d', '>', 'p')]],
      6: [[z(), rel('d', '≤', '0')], [mrow(mn('1'), mo('−'), M('msup', {}, mi('e'), mrow(mo('−'), frac(M('msup', {}, mi('d'), mn('2')), mrow(mn('2'), M('msup', {}, mi('s'), mn('2'))))))), rel('d', '>', '0')]]
    }[fn];
    const cell = (k) => M('mtd', { style: 'text-align:left;padding:0.15em 0.6em 0.15em 0' }, k);
    const table = M('mtable', {}, ...cases.map(([v, k]) => M('mtr', {}, cell(v), cell(mrow(M('mtext', {}, T('αν', 'if')), M('mspace', { width: '0.4em' }), k)))));
    return M('math', { displaystyle: 'true', class: 'lab-math', alttext: FORMULA[fn] }, mrow(mi('P'), M('mo', { stretchy: 'false' }, '('), mi('d'), M('mo', { stretchy: 'false' }, ')'), mo('='), mrow(M('mo', { stretchy: 'true', fence: 'true' }, '{'), table)));
  }
  function drawEq(el, c) {
    const lg = E('div', { className: 'esg-legend lab-legend' });
    if (NEEDS[c.fn].length) lg.append(E('span', {}, E('i', { className: 'lab-dot-q' }), T('κατώφλι: σύρε το', 'threshold: drag it')));
    const dp = E('i', { className: 'lab-dot-pair' }); dp.style.borderColor = col(1);
    lg.append(E('span', {}, dp, T('ζεύγος τραπεζών: η διαφορά d και η προτίμηση P(d)', 'bank pair: its difference d and preference P(d)')));
    const vals = E('div', { className: 'lab-vals' });
    BANKS.forEach((b, i) => {
      const inp = E('input', { className: 'lab-in', inputMode: 'decimal', value: num(c.v[i]) }); inp.setAttribute('aria-label', `${c.code} ${b}`);
      inp.addEventListener('change', () => {
        const v = parseNum(inp.value); if (!Number.isFinite(v)) { inp.value = num(c.v[i]); return; }
        c.v[i] = v; c.sigma = sdp(c.v); rows[c.code].mark(); persist(); recalc(); updWeights(); draw([...RES, 'report']); if (det && det.c === c) drawCurve(det.chart, c, null);
      });
      vals.append(E('span', { className: 'esg-note', textContent: b }), inp);
    });
    const hint = NEEDS[c.fn].length ? T(`Σύρε το ${NEEDS[c.fn].join(' ή το ')} πάνω στη γραμμή, ή πήγαινε σε αυτό με Tab και άλλαξέ το με τα βελάκια (Shift για μεγαλύτερο βήμα).`, `Drag ${NEEDS[c.fn].join(' or ')} along the line, or Tab to it and use the arrow keys (Shift for bigger steps).`) : T('Το Type I δεν έχει κατώφλια: κάθε θετική διαφορά δίνει P = 1.', 'Type I has no thresholds: any positive difference gives P = 1.');
    el.replaceChildren(E('span', { className: 'lab-eq-type', textContent: `Type ${FN[c.fn]} — ${FN_NAME[c.fn]}` }), equation(c.fn), lg, E('p', { className: 'lab-hint', textContent: hint }),
      E('p', { className: 'lab-hint', textContent: T(`Τιμές${c.unit ? ` (${c.unit})` : ''}: η αλλαγή μιας τιμής αλλάζει το σ, τα βάρη CRITIC και την κατάταξη.`, `Values${c.unit ? ` (${c.unit})` : ''}: changing one changes σ, the CRITIC weights and the ranking.`) }), vals);
  }
  const raf = (fn) => (window.requestAnimationFrame ? requestAnimationFrame(fn) : setTimeout(fn, 16));
  // move threshold k of criterion c to v (rounded to the plot's resolution, q < p kept for Types IV and V), then update its row, the results and the plot
  function nudge(c, k, v, o) {
    const step = Math.pow(10, Math.floor(Math.log10(o.span / 400))), two = c.fn === 4 || c.fn === 5;
    v = Math.min(o.max, Math.round(v / step) * step);
    if (two && k === 'q') v = Math.min(v, c.p - step);
    if (two && k === 'p') v = Math.max(v, c.q + step);
    v = +Math.max(k === 'q' ? 0 : step, v).toPrecision(6);
    if (Number.isFinite(v) && v !== c[k]) { c[k] = v; const r = rows[c.code]; if (r) { r.inputs[k].value = num(v); r.validate(); r.mark(); } recalc(); updWeights(); draw(RES); }
    drawCurve(o.el, c, o.dom);
  }
  function drawCurve(el, c, frozen) {
    const ben = c.dir === 'max', pairs = [];
    for (let a = 0; a < NB; a++) for (let b = a + 1; b < NB; b++) {
      const [hi, lo] = (ben ? c.v[a] >= c.v[b] : c.v[a] <= c.v[b]) ? [a, b] : [b, a];
      pairs.push({ d: Math.abs(c.v[a] - c.v[b]), label: `${BANKS[hi]} − ${BANKS[lo]}` });
    }
    const marks = NEEDS[c.fn].map((k) => ({ k, x: c[k] }));
    const xmax = frozen ? frozen[1] : (Math.max(d3.max(pairs, (x) => x.d) || 0, ...marks.map((m) => m.x * 1.25), c.fn === 6 ? c.s * 3 : 0, c.sigma * 2) || 1);
    const xmin = frozen ? frozen[0] : -0.08 * xmax;
    const W = Math.max(280, el.clientWidth), H = 250, m = { t: 24, r: 18, b: 34, l: 40 };
    el.replaceChildren();
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'group').attr('aria-label', T(`Συνάρτηση προτίμησης Type ${FN[c.fn]} για το ${c.code}`, `Preference function Type ${FN[c.fn]} for ${c.code}`));
    const x = d3.scaleLinear().domain([xmin, xmax]).range([m.l, W - m.r]), y = d3.scaleLinear().domain([0, 1]).range([H - m.b, m.t]);
    svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.max(3, Math.floor((W - m.l - m.r) / 80))).tickFormat(f('.3~g')).tickSizeOuter(0)).call((g) => g.selectAll('line,path').style('stroke', 'var(--cds-chart-axis)'));
    svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues([0, 0.5, 1]).tickFormat(f('.1f')).tickSizeOuter(0)).call((g) => g.selectAll('line,path').style('stroke', 'var(--cds-chart-axis)'));
    [0.5, 1].forEach((v) => svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(v)).attr('y2', y(v)).style('stroke', 'var(--cds-chart-grid)'));
    svg.append('text').attr('x', W - m.r).attr('y', H - 4).attr('text-anchor', 'end').text(c.unit ? `d (${c.unit})` : 'd');
    svg.append('text').attr('x', m.l - 6).attr('y', 12).attr('text-anchor', 'end').text('P(d)');
    const q = c.q, p = c.p, s = c.s, segs = [], jumps = [];
    if (c.fn === 1) { segs.push([[xmin, 0], [0, 0]], [[0, 1], [xmax, 1]]); jumps.push([0, 0, 1]); }
    if (c.fn === 2) { segs.push([[xmin, 0], [q, 0]], [[q, 1], [xmax, 1]]); jumps.push([q, 0, 1]); }
    if (c.fn === 3) segs.push([[xmin, 0], [0, 0], [p, 1], [xmax, 1]]);
    if (c.fn === 4) { segs.push([[xmin, 0], [q, 0]], [[q, 0.5], [p, 0.5]], [[p, 1], [xmax, 1]]); jumps.push([q, 0, 0.5], [p, 0.5, 1]); }
    if (c.fn === 5) segs.push([[xmin, 0], [q, 0], [p, 1], [xmax, 1]]);
    if (c.fn === 6) segs.push([[xmin, 0], [0, 0]].concat(d3.range(0, 121).map((i) => { const d = xmax * i / 120; return [d, 1 - Math.exp(-(d * d) / (2 * s * s))]; })));
    const line = d3.line().x((d) => x(Math.min(xmax, d[0]))).y((d) => y(d[1]));
    segs.forEach((sg) => svg.append('path').attr('d', line(sg)).style('fill', 'none').style('stroke', col(0)).style('stroke-width', 2.5));
    jumps.forEach(([jx, y0, y1]) => svg.append('line').attr('x1', x(jx)).attr('x2', x(jx)).attr('y1', y(y0)).attr('y2', y(y1)).style('stroke', col(0)).style('stroke-dasharray', '3 3'));
    const t = E('div', { className: 'esg-tip', hidden: true }); el.append(t);
    pairs.forEach((pr) => {
      const pv = P(c.fn, pr.d, q, p, s), px = x(Math.min(xmax, pr.d));
      svg.append('line').attr('x1', px).attr('x2', px).attr('y1', y(0)).attr('y2', y(0) - 7).style('stroke', col(1));
      svg.append('circle').attr('cx', px).attr('cy', y(pv)).attr('r', 4.5).style('fill', 'var(--color-bg)').style('stroke', col(1)).style('stroke-width', 2)
        .on('mousemove', (ev) => { t.replaceChildren(...[pr.label, `d = ${f('.4~g')(pr.d)}`, `P(d) = ${f('.3f')(pv)}`].map((l) => E('div', { textContent: l }))); t.hidden = false; const r = el.getBoundingClientRect(); t.style.left = Math.max(4, Math.min(ev.clientX - r.left + 12, el.clientWidth - t.offsetWidth - 4)) + 'px'; t.style.top = (ev.clientY - r.top + 12) + 'px'; })
        .on('mouseleave', () => { t.hidden = true; });
    });
    const toVal = (cx) => { const r = svg.node().getBoundingClientRect(); return x.invert((cx - r.left) * (r.width > 0 ? W / r.width : 1)); };
    if (DR && DR.el === el) DR.toVal = toVal;
    const opt = (dom, max) => ({ el, dom, max, span: xmax - xmin });
    marks.forEach((mk, i) => {
      const xv = Math.min(xmax, Math.max(xmin, mk.x)), yv = mk.k === 's' ? 1 - Math.exp(-0.5) : P(c.fn, mk.x, q, p, s);
      svg.append('line').attr('x1', x(xv)).attr('x2', x(xv)).attr('y1', y(0)).attr('y2', y(yv)).style('stroke', 'var(--cds-chart-reference)').style('stroke-dasharray', '2 3');
      const g = svg.append('g').attr('class', 'lab-handle').attr('data-k', mk.k).attr('tabindex', 0).attr('role', 'slider').attr('aria-label', `${c.code} ${mk.k}`).attr('aria-valuemin', 0).attr('aria-valuenow', mk.x).attr('aria-valuetext', `${mk.k} = ${f('.4~g')(mk.x)}`);
      g.append('circle').attr('class', 'lab-hit').attr('cx', x(xv)).attr('cy', y(yv)).attr('r', 16).style('fill', 'transparent');
      g.append('circle').attr('class', 'lab-dot').attr('cx', x(xv)).attr('cy', y(yv)).attr('r', 7).style('fill', 'var(--color-fg)');
      const lx = x(xv), anchor = lx > W - 90 ? 'end' : (lx < m.l + 60 ? 'start' : 'middle');
      svg.append('text').attr('class', 'lbl').attr('x', lx + (anchor === 'start' ? 10 : anchor === 'end' ? -10 : 0)).attr('y', y(yv) - 13 - (i > 0 && Math.abs(marks[i - 1].x - mk.x) < (xmax - xmin) * 0.12 ? 14 : 0)).attr('text-anchor', anchor).style('pointer-events', 'none').text(`${mk.k} = ${f('.4~g')(mk.x)}`);
      g.on('pointerdown', (ev) => {
        if (ev.button > 0) return;
        ev.preventDefault(); t.hidden = true;
        DR = { el, c, k: mk.k, toVal, o: opt([xmin, xmax], xmax), cx: null, raf: 0 };
        const move = (e) => { if (!DR) return; DR.cx = e.clientX; if (!DR.raf) DR.raf = raf(() => { if (!DR) return; DR.raf = 0; nudge(DR.c, DR.k, DR.toVal(DR.cx), DR.o); }); };
        const up = () => {
          window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
          const d = DR; DR = null; if (!d) return;
          if (d.cx !== null) nudge(d.c, d.k, d.toVal(d.cx), d.o);
          persist(); drawCurve(d.el, d.c, null); // on release the axis rescales to the new values
        };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      });
      g.on('keydown', (ev) => {
        const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[ev.key]; if (!dir) return;
        ev.preventDefault(); S.focus = mk.k;
        nudge(c, mk.k, c[mk.k] + dir * (xmax - xmin) / (ev.shiftKey ? 10 : 100), opt(null, Infinity)); persist();
      });
    });
    if (S.focus) { const h = el.querySelector(`.lab-handle[data-k="${S.focus}"]`); S.focus = null; if (h) h.focus(); }
  }

  // ---------- Monte Carlo ----------
  const mcHas = () => !!(S.mc && S.mc.res && S.mc.caseId === S.caseId);
  dash.draw('mc-chart', (el) => {
    if (!ensure() || !mcHas()) { el.replaceChildren(E('p', { className: 'esg-note', textContent: S.mc && S.mc.error ? T('Διόρθωσε πρώτα τις ρυθμίσεις.', 'Fix the settings first.') : T('Πάτησε «Εκτέλεση Monte Carlo»: τρέχει με τα κριτήρια και τα βάρη που ισχύουν τώρα.', 'Press "Run Monte Carlo": it uses the criteria and weights in force now.') })); return; }
    const rs = S.mc.res.slice().sort((a, b) => a.mean - b.mean), W = Math.max(280, el.clientWidth), rowH = 40;
    el.replaceChildren();
    const svg = d3.select(el).append('svg').attr('role', 'img').attr('aria-label', T('Μερίδιο εκτελέσεων ανά θέση, Monte Carlo της σελίδας', 'Share of runs by place, page Monte Carlo'));
    const probe = svg.append('text').attr('class', 'lbl'); const lw = d3.max(rs, (r) => { probe.text(r.bank); return probe.node().getComputedTextLength(); }) || 80; probe.remove();
    const m = { t: 8, r: 24, b: 24, l: lw + 12 }, H = m.t + rs.length * rowH + m.b;
    svg.attr('viewBox', `0 0 ${W} ${H}`).attr('height', H);
    const x = d3.scaleLinear().domain([0, 1]).range([m.l, W - m.r]), y = d3.scaleBand().domain(rs.map((r) => r.bank)).range([m.t, H - m.b]).padding(0.3);
    svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(4).tickFormat(f('.0%')).tickSizeOuter(0)).call((g) => g.selectAll('line,path').style('stroke', 'var(--cds-chart-axis)'));
    rs.forEach((r) => {
      let acc = 0;
      r.share.forEach((v, i) => { if (v > 0) { const w = x(acc + v) - x(acc); svg.append('rect').attr('x', x(acc)).attr('y', y(r.bank)).attr('width', Math.max(0, w - 1)).attr('height', y.bandwidth()).style('fill', col(i)); if (w > 34) svg.append('text').attr('x', x(acc) + w / 2).attr('y', y(r.bank) + y.bandwidth() / 2).attr('dy', '0.35em').attr('text-anchor', 'middle').style('fill', 'var(--color-bg)').text(f('.0%')(v)); } acc += v; });
      svg.append('text').attr('class', 'lbl').attr('x', 0).attr('y', y(r.bank) + y.bandwidth() / 2).attr('dy', '0.35em').text(r.bank);
    });
  });
  dash.draw('mc-body', (body) => {
    const has = ensure() && mcHas();
    qa('#lab-heat-legend').forEach((l) => { l.hidden = !has; });
    if (!has) { body.replaceChildren(); return; }
    const wb = S.base.wb, M_ = S.mc;
    body.replaceChildren(...M_.res.slice().sort((a, b) => a.mean - b.mean).map((r) => {
      const tr = E('tr', {}, td(r.bank, 'l'));
      r.share.forEach((v, k) => {
        const d = E('div', { className: 'lab-heat-cell', textContent: f('.1%')(v), title: `${r.bank} · ${ord(k + 1)} ${T('θέση', 'place')} · ${f('.1%')(v)}` });
        d.style.background = `color-mix(in oklab, ${col(0)} ${Math.round(v * 100)}%, var(--color-panel))`;
        d.style.color = v >= 0.75 ? 'var(--color-bg)' : (v > 0 ? 'var(--color-fg)' : 'var(--color-fg-muted)');
        tr.append(E('td', { className: 'lab-heat' }, d));
      });
      tr.append(td(f('.2f')(r.mean)));
      const wc = E('td');
      if (M_.def && wb && wb.mc1[r.i] != null && S.caseId !== UNIFORM) { const sp = E('span', { textContent: f('.1%')(wb.mc1[r.i]) }); sp.setAttribute('data-source', 'montecarlo'); sp.setAttribute('data-field', 'p_rank1'); sp.setAttribute('data-where', `case=${S.caseId}&bank=${r.bank}`); wc.append(sp); }
      else { wc.textContent = '—'; wc.className = 'muted'; }
      tr.append(wc);
      return tr;
    }));
  });
  dash.draw('mc-note', (el) => {
    if (!ensure()) { el.textContent = '—'; return; }
    if (!mcHas()) { el.textContent = S.caseId === UNIFORM ? T('Η Monte Carlo του workbook για το Uniform αλλάζει και τα δεδομένα και τα βάρη, οπότε δεν συγκρίνεται με αυτήν εδώ.', 'The workbook Monte Carlo for Uniform also redraws data and weights, so it is not comparable with this one.') : '—'; return; }
    const o = S.mc.opt;
    const tail = S.mc.def && S.caseId !== UNIFORM ? T(' Ίδιες ρυθμίσεις με το workbook: η στήλη «1η στο workbook» πρέπει να διαφέρει μόνο κατά το τυχαίο σφάλμα (περίπου ±1 μονάδα στις 10.000 εκτελέσεις).', ' Same settings as the workbook: "1st in workbook" should differ only by random error (about ±1 point at 10,000 runs).') : T(' Οι ρυθμίσεις διαφέρουν από το workbook, οπότε δεν δείχνεται σύγκριση.', ' Settings differ from the workbook, so no comparison is shown.');
    el.textContent = `${f(',')(o.runs)} ${T('εκτελέσεις', 'runs')} · seed ${o.seed} · ${f(',.0f')(S.mc.ms)} ms · ` + (o.mode === 'workbook' ? `a = ${f('.2f')(o.a)}, b = ${f('.2f')(o.b)}` : `± ${f('.0f')(o.x * 100)}%`) + '.' + tail;
  });
  const val = (id, d) => { const e = document.getElementById(id); const v = e ? parseFloat(e.value) : NaN; return Number.isFinite(v) ? v : d; };
  qa('#lab-mc-mode').forEach((m) => m.addEventListener('change', () => { const wbm = m.value === 'workbook'; qa('#lab-mc-wb').forEach((e) => { e.hidden = !wbm; }); qa('#lab-mc-around').forEach((e) => { e.hidden = wbm; }); }));
  qa('#lab-run').forEach((btn) => btn.addEventListener('click', () => {
    if (!ensure()) return;
    if (!S.res) { S.mc = { error: true }; draw(['mc-chart', 'mc-body', 'mc-note']); return; }
    btn.disabled = true;
    setTimeout(() => {
      const mm = document.getElementById('lab-mc-mode');
      const o = { mode: mm ? mm.value : 'workbook', runs: Math.round(Math.min(100000, Math.max(100, val('lab-runs', 10000)))), seed: Math.max(1, Math.round(val('lab-seed', 1))), a: Math.min(1, Math.max(0, val('lab-a', 0.05))), b: Math.min(1, Math.max(0, val('lab-b', 0.05))), x: Math.min(1, Math.max(0, val('lab-x', 25) / 100)) };
      const t0 = performance.now(), res = monteCarlo(o);
      S.mc = { res, opt: o, ms: performance.now() - t0, caseId: S.caseId, def: pristine() && o.mode === 'workbook' && Math.abs(o.a - S.base.a) < 1e-12 && Math.abs(o.b - S.base.b) < 1e-12 };
      btn.disabled = false; draw(['mc-chart', 'mc-body', 'mc-note']);
    }, 20);
  }));

  // ---------- reading files (helpers in lab-io.js) ----------
  const { parseNum, toCriteria: toCrit, parseText, readXlsx, xlsx } = window.LabIO;
  const toCriteria = (grid, label) => toCrit(grid, label, T);
  function useParsed(res, name) {
    const { crit, rep } = res;
    if (rep.error) { S.report = { kind: 'err', head: `«${name}»: ${rep.error}`, items: rep.skipped }; dash.draw('report'); return; }
    store.upload = { name, at: new Date().toISOString().slice(0, 10), crit }; delete store.edits.upload;
    const ok = save(); load('upload'); recalc();
    S.report = { kind: rep.skipped.length ? 'err' : 'ok', head: T(`Διαβάστηκαν ${crit.length} κριτήρια από «${name}»${rep.label ? ` (${rep.label})` : ''}.${ok ? '' : ' Δεν αποθηκεύτηκε στον browser.'}`, `Read ${crit.length} criteria from "${name}"${rep.label ? ` (${rep.label})` : ''}.${ok ? '' : ' Not saved in this browser.'}`), items: [...rep.skipped.map((x) => T('παραλείφθηκε: ', 'skipped: ') + x), ...rep.warn] };
    S.msg = null; draw(ALL);
  }
  qa('#lab-file').forEach((inp) => inp.addEventListener('change', async () => {
    const file = inp.files && inp.files[0]; inp.value = ''; if (!file || !ensure()) return;
    try {
      const buf = await file.arrayBuffer(), u8 = new Uint8Array(buf);
      if (u8[0] === 0x50 && u8[1] === 0x4b) { const { grid, sheet } = await readXlsx(buf); useParsed(toCriteria(grid, T(`φύλλο ${sheet}`, `sheet ${sheet}`)), file.name); return; }
      let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (e) { text = new TextDecoder('windows-1253').decode(u8); }
      useParsed(toCriteria(parseText(text), ''), file.name);
    } catch (e) { S.report = { kind: 'err', head: T(`Το «${file.name}» δεν διαβάστηκε. Χρησιμοποίησε .xlsx ή .csv.`, `"${file.name}" could not be read. Use .xlsx or .csv.`) }; dash.draw('report'); }
  }));
  qa('#lab-paste-toggle').forEach((b) => b.addEventListener('click', () => { const box = document.getElementById('lab-paste-box'); if (!box) return; const open = box.hidden; box.hidden = !open; b.setAttribute('aria-expanded', String(open)); }));
  qa('#lab-paste-read').forEach((b) => b.addEventListener('click', () => { const ta = document.getElementById('lab-paste'); if (!ta || !ta.value.trim() || !ensure()) return; useParsed(toCriteria(parseText(ta.value), ''), T('επικόλληση', 'pasted rows')); }));

  // ---------- export ----------
  function exportGrid() {
    const head = ['code', 'name', 'unit', 'direction', ...BANKS, 'function', 'q', 'p', 's', 'include'];
    if (S.wmode === 'manual') head.push('weight');
    return [head, ...S.crit.map((c, j) => { const r = [c.code, c.name, c.unit, c.dir, ...c.v, c.fn, c.q, c.p, c.s, c.inc ? 1 : 0]; if (S.wmode === 'manual') r.push(S.w ? S.w[j] : 0); return r; })];
  }
  const fileBase = () => 'kritiria-' + (S.caseId === 'upload' ? 'arxeio' : S.caseId.replace(/[^A-Za-z0-9]+/g, '-').replace(/-+$/, '')).toLowerCase();
  let DL = null;
  if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then((d) => { DL = d; qa('#lab-export, #lab-export-model').forEach((b) => { b.hidden = !DL; }); }).catch(() => {});
  const say = (kind, head) => { S.report = { kind, head }; dash.draw('report'); };
  qa('#lab-export').forEach((b) => b.addEventListener('click', () => {
    if (!DL || !ensure()) return;
    DL.save({ filename: fileBase() + '.xlsx', data: xlsx(exportGrid(), T('Κριτήρια', 'Criteria')) })
      .then(() => say('ok', T('Το αρχείο αποθηκεύτηκε. Άλλαξέ το στο Excel και ανέβασέ το ξανά.', 'File saved. Edit it in Excel and upload it again.')))
      .catch((e) => { const code = e && e.code; say('err', code === 'declined' ? T('Η λήψη ακυρώθηκε.', 'Download cancelled.') : code === 'rate_limited' ? T('Ένα παράθυρο λήψης είναι ήδη ανοιχτό· δοκίμασε ξανά σε λίγο.', 'A download prompt is already open; try again shortly.') : T('Η λήψη δεν είναι διαθέσιμη εδώ· χρησιμοποίησε το «Αντιγραφή πίνακα».', 'Download is not available here; use "Copy table".')); if (code && code !== 'declined' && code !== 'rate_limited') b.hidden = true; });
  }));
  // the whole model of the current case, laid out like the workbook (lab-model.js)
  const WB_DIM = { E: 'Environmental (E)', S: 'Social (S)', G: 'Governance (G)' }, FIN = ['Cap', 'Ass', 'Man', 'Ear', 'Liq', 'Mar'];
  const dimLabel = (code) => { const p = prefixOf(code); if (WB_DIM[p]) return WB_DIM[p]; if (FIN.includes(p)) return 'Financial (Fin)'; const d = customDims().find((x) => x.k === p); return d ? `${d.name} (${d.k})` : (p || 'Other'); };
  qa('#lab-export-model').forEach((b) => b.addEventListener('click', () => {
    if (!DL || !ensure() || !window.LabModel) return;
    if (!S.res) { say('err', T('Η κατάταξη δεν υπολογίζεται με τις τωρινές ρυθμίσεις: διόρθωσέ τες πρώτα.', 'The ranking cannot be computed with the current settings: fix them first.')); return; }
    const mm = document.getElementById('lab-mc-mode'), asked = Math.round(Math.max(100, val('lab-runs', 10000)));
    const mc = { mode: mm ? mm.value : 'workbook', runs: Math.min(10000, asked), seed: Math.max(1, Math.round(val('lab-seed', 1))), a: Math.min(1, Math.max(0, val('lab-a', 0.05))), b: Math.min(1, Math.max(0, val('lab-b', 0.05))), x: Math.min(1, Math.max(0, val('lab-x', 25) / 100)) };
    const slug = (S.caseId === 'upload' ? 'arxeio' : S.caseId.replace(/[^A-Za-z0-9]+/g, '-').replace(/-+$/, '')).toLowerCase();
    b.disabled = true; say('ok', T('Ετοιμάζεται το αρχείο…', 'Preparing the file…'));
    setTimeout(() => {
      window.LabModel.build({ caseLabel: S.caseId === 'upload' ? store.upload.name : S.caseId, banks: BANKS, crit: S.crit, w: S.w, wmode: S.wmode, phi: S.res.phi, dimOf: dimLabel, dimOrder: ['Environmental (E)', 'Social (S)', 'Governance (G)', 'Financial (Fin)', ...customDims().map((d) => `${d.name} (${d.k})`)], mc, rng, P, T })
        .then((data) => DL.save({ filename: `montelo-${slug}.xlsx`, data }))
        .then(() => say('ok', T(`Το μοντέλο αποθηκεύτηκε: μεθοδολογία PROMETHEE και CRITIC, και εφαρμογή Monte Carlo με ${f(',')(mc.runs)} εκτελέσεις${asked > mc.runs ? ' (το αρχείο κρατά έως 10.000· η σελίδα είχε ρυθμιστεί σε περισσότερες)' : ''}. Το φύλλο «Σημειώσεις» εξηγεί τα φύλλα.`, `Model saved: PROMETHEE and CRITIC methodology, and Monte Carlo application with ${f(',')(mc.runs)} runs${asked > mc.runs ? ' (the file holds up to 10,000; the page was set to more)' : ''}. The "Notes" sheet explains the sheets.`)))
        .catch((e) => { const code = e && e.code; say('err', code === 'declined' ? T('Η λήψη ακυρώθηκε.', 'Download cancelled.') : code === 'rate_limited' ? T('Ένα παράθυρο λήψης είναι ήδη ανοιχτό· δοκίμασε ξανά σε λίγο.', 'A download prompt is already open; try again shortly.') : T('Το αρχείο δεν δημιουργήθηκε.', 'The file could not be made.')); })
        .finally(() => { b.disabled = false; });
    }, 20);
  }));
  qa('#lab-copy').forEach((b) => b.addEventListener('click', () => {
    if (!ensure()) return;
    const tsv = exportGrid().map((r) => r.map((v) => (typeof v === 'number' ? String(v).replace('.', S.lang === 'el' ? ',' : '.') : String(v).replace(/[\t\n]/g, ' '))).join('\t')).join('\n');
    if (!navigator.clipboard) { say('err', T('Ο browser δεν επέτρεψε την αντιγραφή.', 'The browser did not allow copying.')); return; }
    navigator.clipboard.writeText(tsv).then(() => say('ok', T('Ο πίνακας αντιγράφηκε: επικόλλησέ τον στο Excel.', 'Table copied: paste it into Excel.')), () => say('err', T('Ο browser δεν επέτρεψε την αντιγραφή.', 'The browser did not allow copying.')));
  }));

  // ---------- controls ----------
  qa('#lab-drop').forEach((b) => b.addEventListener('click', () => { delete store.upload; delete store.edits.upload; save(); load('FY2025 (ESG)'); recalc(); S.report = { kind: 'ok', head: T('Το αρχείο αφαιρέθηκε από τον browser.', 'The file was removed from this browser.') }; S.msg = null; draw(ALL); }));
  qa('#lab-reset').forEach((b) => b.addEventListener('click', () => { if (!ensure()) return; delete store.edits[S.caseId]; save(); load(S.caseId); recalc(); qa('#lab-fn-all').forEach((s) => { s.value = '5'; }); S.msg = { text: T('Επαναφορά στα αρχικά δεδομένα και ρυθμίσεις.', 'Back to the original data and settings.') }; draw(ALL); }));
  qa('#lab-fn-apply').forEach((b) => b.addEventListener('click', () => { if (!ensure()) return; const s = document.getElementById('lab-fn-all'); S.crit.forEach((c) => { c.fn = +(s ? s.value : 5); }); persist(); recalc(); rebuild(); }));
  qa('[data-wmode]').forEach((b) => b.addEventListener('click', () => { if (!ensure()) return; setMode(b.dataset.wmode); refresh(null); }));
  qa('#lab-add').forEach((form) => form.addEventListener('submit', (ev) => {
    ev.preventDefault(); if (!ensure()) return;
    const g = (id) => { const e = document.getElementById(id); return e ? e.value : ''; };
    const pre = g('lab-a-dim'), code = g('lab-a-code').trim() || (pre && pre !== NEWDIM ? nextCode(pre) : ''), name = g('lab-a-name').trim(), v = BANKS.map((b, i) => parseNum(g('lab-a-v' + i)));
    const fail = (text) => { S.msg = { text }; dash.draw('add-msg'); };
    if (!code && pre === NEWDIM) return fail(T('Πρόσθεσε πρώτα τη νέα διάσταση, ή διάλεξε μία από τη λίστα.', 'Add the new dimension first, or pick one from the list.'));
    if (!code || !name) return fail(T('Χρειάζονται code και όνομα.', 'Code and name are needed.'));
    if (S.crit.some((c) => c.code === code)) return fail(T(`Υπάρχει ήδη κριτήριο ${code}.`, `There is already a criterion ${code}.`));
    const bad = BANKS.filter((b, i) => !Number.isFinite(v[i]));
    if (bad.length) return fail(T(`Λείπει ή δεν είναι αριθμός η τιμή για ${bad.join(', ')}.`, `Missing or non-numeric value for ${bad.join(', ')}.`));
    const c = fromBase({ code, name, unit: g('lab-a-unit').trim(), dir: g('lab-a-dir') || 'max', v }, 'new'); c.added = true; c.sigma = sdp(v);
    if (S.wmode === 'manual') { const o = S.crit.filter((k) => k.inc); c.wman = o.length ? o.reduce((a, k) => a + (+k.wman || 0), 0) / o.length : 1; }
    S.crit.splice(insertAt(code), 0, c); S.sel = code; codeAuto = true;
    ['lab-a-code', 'lab-a-name', 'lab-a-unit', 'lab-a-v0', 'lab-a-v1', 'lab-a-v2', 'lab-a-v3'].forEach((id) => { const e = document.getElementById(id); if (e) e.value = ''; });
    const dn = dimName(prefixOf(code)), at = dn ? T(` στη διάσταση ${dn}`, ` under ${dn}`) : '';
    S.msg = { text: c.sigma > 0 ? T(`Προστέθηκε το ${code}${at}, με q = ${f('.4~g')(c.q)} και p = ${f('.4~g')(c.p)} από τη σύμβαση της σελίδας (βλ. «Μέθοδος και πηγές»).`, `${code} added${at}, with q = ${f('.4~g')(c.q)} and p = ${f('.4~g')(c.p)} from the page convention (see "Method and sources").`) : T(`Προστέθηκε το ${code}${at}, αλλά έχει ίδια τιμή σε όλες τις τράπεζες (σ = 0), οπότε δεν επηρεάζει την κατάταξη.`, `${code} added${at}, but it has the same value for every bank (σ = 0), so it does not affect the ranking.`) };
    persist(); recalc(); rebuild();
    if (rows[code]) rows[code].tr.scrollIntoView({ block: 'nearest' });
  }));
  function setLang(l) {
    S.lang = l; store.lang = l; save();
    qa('#lab').forEach((r) => { r.classList.toggle('lang-el', l === 'el'); r.classList.toggle('lang-en', l === 'en'); });
    qa('#lab .esg-lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === l)));
  }
  qa('#lab .esg-lang button').forEach((b) => b.addEventListener('click', () => { setLang(b.dataset.lang); S.ev++; draw(ALL); }));
  setLang(S.lang);
  dash.onData(() => {
    qa('#lab-mc-legend .esg-sw').forEach((sw) => { sw.style.background = col(+sw.dataset.sw); });
    qa('#lab-heat-scale').forEach((hs) => { hs.style.background = `linear-gradient(to right, var(--color-panel), ${col(0)})`; hs.style.background = `linear-gradient(in oklab to right, var(--color-panel), ${col(0)})`; });
  });
})();