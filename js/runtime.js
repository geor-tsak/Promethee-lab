// Stand-alone runtime for the PROMETHEE II lab.
// In Claude the page runs inside a dashboard that supplies `dash` (data and drawings) and
// `claude.use('downloads')`. This file gives the same small API from local data (js/data.js),
// so the lab's own scripts (lab-io.js, lab-model.js, lab.js) run unchanged on any static host.
(function () {
  const DATA = window.LAB_DATA || {};
  const draws = {};
  const onData = [];
  let started = false;

  function run(name) {
    const fn = draws[name];
    if (!fn) return;
    document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => {
      try { fn(el); } catch (e) { console.error('drawing "' + name + '" failed', e); }
    });
  }
  function runAll() {
    onData.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
    Object.keys(draws).forEach(run);
  }

  window.dash = {
    colors: ['#2f6db5', '#e0793a', '#2f9e6e', '#8b63c9', '#c8506a', '#8a8a8a'],
    data(id) {
      const rows = DATA[id];
      return rows
        ? { status: 'ok', data: rows, columns: Object.keys(rows[0] || {}), refreshing: false, truncated: false, meta: [] }
        : { status: 'missing', data: [], refreshing: false, truncated: false, meta: [] };
    },
    draw(name, fn) {
      if (typeof fn === 'function') { draws[name] = fn; if (started) run(name); return; }
      run(name);
    },
    onData(fn) { onData.push(fn); if (started) fn(); },
    calc() {}, loader() {}, refresh() {},
    params() { return {}; }, setParams() {}, resetParams() {}, setLink() {}
  };

  // Downloads: save a file through the browser.
  const downloads = {
    save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename || 'download';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return Promise.resolve();
    }
  };
  window.claude = {
    use(name) { return name === 'downloads' ? Promise.resolve(downloads) : Promise.reject(new Error('not available: ' + name)); }
  };

  // First drawing once all scripts have run, then again whenever the width changes.
  document.addEventListener('DOMContentLoaded', () => { started = true; runAll(); });
  let w = window.innerWidth, t = 0;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => { if (window.innerWidth !== w) { w = window.innerWidth; runAll(); } }, 150);
  });
})();
