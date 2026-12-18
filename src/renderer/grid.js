'use strict';
// Spreadsheet component. One shared Time column, then one column group per formulation:
// [Release (%)] [SD] [n]. SD and n are hidden until the group is expanded (horizontal expansion tile).
(function () {
  const MINROWS = 40, GROW = 20;
  const W = { rn: 44, time: 90, rel: 156, sd: 88, n: 60, add: 150 };
  const COLORS = window.Plot.PALETTE;
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const isNum = (s) => /^-?\d+([.,]\d+)?(e[+-]?\d+)?$/i.test(String(s).trim());
  const blank = (x) => x === '' || x === null || x === undefined;

  function newGroup(i) { return { id: 'g' + Math.random().toString(36).slice(2, 9), name: `Formulation ${i + 1}`, expanded: false, nrep: '', release: [], sd: [], n: [] }; }
  function newModel(rows = MINROWS) { const m = { times: Array(rows).fill(''), groups: [] }; m.groups.push(newGroup(0)); fit(m); return m; }
  function fit(m, rows) {
    const R = Math.max(rows || 0, m.times.length);
    const pad = (a) => { while (a.length < R) a.push(''); };
    pad(m.times); m.groups.forEach((g) => { pad(g.release); pad(g.sd); pad(g.n); });
  }

  function effN(g, r) { return blank(g.release[r]) ? '' : String(g.nrep ?? ''); }
  function mount(host, initialModel, hooks) {
    let model = initialModel, sel = null, drag = null;
    const cols = () => { const c = [{ k: 'time', g: -1 }]; model.groups.forEach((g, i) => c.push({ k: 'rel', g: i }, { k: 'sd', g: i })); return c; };
    const hidden = (c) => { const d = cols()[c]; return d && d.g >= 0 && d.k === 'sd' && !model.groups[d.g].expanded; };
    const getv = (r, c) => { const d = cols()[c]; if (d.k === 'n') return ''; return d.k === 'time' ? model.times[r] : model.groups[d.g][{ rel: 'release', sd: 'sd', n: 'n' }[d.k]][r]; };
    const setv = (r, c, v) => { const d = cols()[c]; if (d.k === 'n') return; if (d.k === 'time') model.times[r] = v; else model.groups[d.g][{ rel: 'release', sd: 'sd', n: 'n' }[d.k]][r] = v; };
    const inputAt = (r, c) => host.querySelector(`input[data-r="${r}"][data-c="${c}"]`);

    function nText(g) { return blank(g.nrep) ? '' : String(g.nrep); }
    function refreshN() {
      model.groups.forEach((g, gi) => {
        const chip = host.querySelector(`[data-nchip="${gi}"]`);
        if (chip && !chip.querySelector('input')) { chip.textContent = blank(g.nrep) ? 'n=?' : `n=${g.nrep}`; chip.classList.toggle('missing', blank(g.nrep)); }
      });
    }

    function bodyRow(r) {
      const gr = r + 3;
      let h = `<div class="cell rn" style="grid-row:${gr};grid-column:1">${r + 1}</div>`;
      h += `<div class="cell stl" style="grid-row:${gr};grid-column:2"><input data-r="${r}" data-c="0" value="${esc(model.times[r])}" inputmode="decimal" spellcheck="false"></div>`;
      model.groups.forEach((g, i) => {
        const c0 = 1 + i * 2;
        h += `<div class="cell" data-g="${i}" data-k="rel" style="grid-row:${gr};grid-column:${c0 + 2}"><input data-r="${r}" data-c="${c0}" value="${esc(g.release[r])}" inputmode="decimal" spellcheck="false"></div>`;
        h += `<div class="cell ${g.expanded ? '' : 'hid'}" data-g="${i}" data-k="sd" style="grid-row:${gr};grid-column:${c0 + 3}"><input data-r="${r}" data-c="${c0 + 1}" value="${esc(g.sd[r])}" inputmode="decimal" spellcheck="false" tabindex="${g.expanded ? 0 : -1}"></div>`;
      });
      return h;
    }
    function template() {
      return `${W.rn}px ${W.time}px ` + model.groups.map((g) => `${W.rel}px ${g.expanded ? W.sd : 0}px`).join(' ') + ` ${W.add}px`;
    }
    function chevron(g) {
      const hasSd = g.sd.some((x) => !blank(x));
      return g.expanded ? '◂' : `<span class="${hasSd ? 'has' : ''}">± ▸</span>`;
    }
    function build() {
      fit(model);
      let h = `<div class="cell corner" style="grid-row:1/3;grid-column:1"></div><div class="cell hdr timeh" style="grid-row:1/3;grid-column:2"><div>Time<small>min</small></div></div>`;
      model.groups.forEach((g, i) => {
        const c0 = 3 + i * 2, col = COLORS[i % COLORS.length];
        h += `<div class="cell ghdr" data-g="${i}" style="grid-row:1;grid-column:${c0}/span 2;--gc:${col}"><span class="dot"></span><input class="gname" data-gname="${i}" value="${esc(g.name)}" spellcheck="false" title="Formulation name"><span class="nchip ${blank(g.nrep) ? 'missing' : ''}" data-nchip="${i}" title="Double-click to enter the number of replicates behind each mean">${blank(g.nrep) ? 'n=?' : 'n = ' + esc(g.nrep)}</span><button class="xp" data-xp="${i}" title="${g.expanded ? 'Hide SD and n' : 'Add SD and n (replicates)'}">${chevron(g)}</button><button class="rm" data-rm="${i}" title="Remove this formulation">×</button></div>`;
        h += `<div class="cell lab" data-g="${i}" data-k="rel" style="grid-row:2;grid-column:${c0}">Release (%)</div>`;
        h += `<div class="cell lab ${g.expanded ? '' : 'hid'}" data-g="${i}" data-k="sd" style="grid-row:2;grid-column:${c0 + 1}">SD</div>`;
      });
      h += `<div class="cell addcol" style="grid-row:1/3;grid-column:${3 + model.groups.length * 2}"><button id="addGroup">＋ Formulation</button></div>`;
      for (let r = 0; r < model.times.length; r++) h += bodyRow(r);
      host.innerHTML = `<div class="sheet" style="grid-template-columns:${template()}">${h}</div>`;
      refreshN(); paintSel();
    }
    function layout() {
      const s = host.querySelector('.sheet'); s.style.gridTemplateColumns = template();
      model.groups.forEach((g, i) => {
        host.querySelectorAll(`[data-g="${i}"][data-k="sd"]`).forEach((el) => { el.classList.toggle('hid', !g.expanded); const inp = el.querySelector('input'); if (inp) inp.tabIndex = g.expanded ? 0 : -1; });
        const b = host.querySelector(`[data-xp="${i}"]`); b.innerHTML = chevron(g); b.title = g.expanded ? 'Hide SD and n' : 'Add SD and n (replicates)';
      });
    }
    function growTo(n) {
      if (n <= model.times.length) return;
      const old = model.times.length; fit(model, Math.max(n, old + GROW));
      const s = host.querySelector('.sheet'); let h = ''; for (let r = old; r < model.times.length; r++) h += bodyRow(r);
      s.insertAdjacentHTML('beforeend', h);
    }
    function setExpanded(i, on) { if (model.groups[i].expanded === on) return; model.groups[i].expanded = on; layout(); hooks.onStruct && hooks.onStruct(); }
    function focusCell(r, c) {
      if (c < 0 || r < 0) return;
      const d = cols()[c]; if (!d) return;
      if (hidden(c)) setExpanded(d.g, true);
      growTo(r + 1);
      const el = inputAt(r, c); if (el) { el.focus(); el.select(); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    }
    function step(c, dir) { let n = c + dir; const L = cols().length; while (n >= 0 && n < L && hidden(n)) n += dir; return n; }

    // ---- selection ----
    function normSel() { if (!sel) return null; return { r0: Math.min(sel.r0, sel.r1), r1: Math.max(sel.r0, sel.r1), c0: Math.min(sel.c0, sel.c1), c1: Math.max(sel.c0, sel.c1) }; }
    function paintSel() {
      const s = normSel();
      host.querySelectorAll('.cell.sel').forEach((el) => el.classList.remove('sel'));
      if (!s) return;
      host.querySelectorAll('input[data-r]').forEach((i) => { const r = +i.dataset.r, c = +i.dataset.c; if (r >= s.r0 && r <= s.r1 && c >= s.c0 && c <= s.c1) i.parentElement.classList.add('sel'); });
    }
    function clearSel() { if (sel) { sel = null; paintSel(); } }
    function selText() {
      const s = normSel(); if (!s) return '';
      const L = []; for (let r = s.r0; r <= s.r1; r++) { const row = []; for (let c = s.c0; c <= s.c1; c++) if (!hidden(c)) row.push(getv(r, c) ?? ''); L.push(row.join('\t')); }
      return L.join('\n');
    }

    // ---- bulk placing (paste / import) ----
    function parseText(text) { const lines = text.replace(/\r/g, '').split('\n'); while (lines.length && lines[lines.length - 1].trim() === '') lines.pop(); return lines.map((l) => l.split('\t').map((x) => x.trim())); }
    // An SD column is any header that starts with ± or contains SD / Std / StDev as a separate word ("Mod SD", "50% infill SD (%)", "SD").
    const isSdHeader = (lab) => /^±/.test(lab) || /(^|[\s_\-–(\[])(sd|std|stdev|stddev|s\.\s?d\.?)($|[\s_\-–)\]%(])/i.test(lab);
    // "50% infill mean (%)" / "Mod release (%)" -> "50% infill" / "Mod"
    const cleanName = (lab) => String(lab || '').replace(/\s*[-–(]?\s*(mean|average|avg|release|released)\b.*$/i, '').replace(/[\s\-–(]+$/, '').trim();
    function smartLoad(rows) {
      const header = rows[0], data = rows.slice(1);
      const m = { times: [], groups: [] };
      let cur = null;
      for (let j = 1; j < header.length; j++) {
        const lab = String(header[j] ?? '').trim();
        if (isSdHeader(lab) && cur) { cur.sdCol = j; continue; }
        if (/^(n|n\s*=?.*|replicates?|no\.?)$/i.test(lab) && cur) { cur.nCol = j; continue; }
        if (!lab && !data.some((r) => !blank(r[j]))) continue;
        cur = newGroup(m.groups.length); cur.name = cleanName(lab) || cur.name; cur.relCol = j; m.groups.push(cur);
      }
      if (!m.groups.length) { const g = newGroup(0); g.relCol = 1; m.groups.push(g); }
      m.times = data.map((r) => String(r[0] ?? '')); fit(m, Math.max(MINROWS, data.length + 10));
      m.groups.forEach((g) => {
        data.forEach((r, i) => { g.release[i] = String(r[g.relCol] ?? ''); if (g.sdCol) g.sd[i] = String(r[g.sdCol] ?? ''); });
        if (g.nCol) { const v = data.map((r) => String(r[g.nCol] ?? '').trim()).find((x) => /^\d+$/.test(x)); if (v) g.nrep = v; } g.expanded = !!(g.sdCol || g.nCol); delete g.relCol; delete g.sdCol; delete g.nCol;
      });
      return m;
    }
    function place(rows, r0, c0) {
      if (!rows.length) return;
      const header = rows[0].some((x) => !blank(x) && !isNum(x));
      if (header && r0 === 0 && c0 === 0) { replaceModel(smartLoad(rows)); return; }
      const data = header ? rows.slice(1) : rows;
      const need = Math.max(...data.map((r) => r.length)) + c0;
      while (cols().length < need) model.groups.push(newGroup(model.groups.length));
      fit(model); build(); growTo(r0 + data.length);
      data.forEach((r, i) => r.forEach((v, j) => { const c = c0 + j, d = cols()[c]; if (!d || !d) return; if (d.g >= 0 && d.k !== 'rel' && !blank(v)) model.groups[d.g].expanded = true; setv(r0 + i, c, v); }));
      build(); refreshN(); hooks.onEdit(); hooks.onCommit();
    }
    function replaceModel(m) { model = m; fit(model); build(); hooks.onModel && hooks.onModel(model); hooks.onEdit(); hooks.onCommit(); }

    // ---- events ----
    host.addEventListener('input', (e) => {
      const t = e.target; if (t.tagName !== 'INPUT') return;
      if (t.dataset.gname !== undefined) { model.groups[+t.dataset.gname].name = t.value; hooks.onEdit('name'); return; }
      setv(+t.dataset.r, +t.dataset.c, t.value);
      if (+t.dataset.r >= model.times.length - 3) growTo(model.times.length + GROW);
      if (+t.dataset.c > 0 && cols()[+t.dataset.c].k === 'sd') { const g = host.querySelector(`[data-xp="${cols()[+t.dataset.c].g}"]`); if (g) g.innerHTML = chevron(model.groups[cols()[+t.dataset.c].g]); }
      refreshN(); hooks.onEdit();
    });
    host.addEventListener('change', () => hooks.onCommit());
    host.addEventListener('keydown', (e) => {
      const t = e.target; if (t.tagName !== 'INPUT' || t.dataset.r === undefined) return;
      let r = +t.dataset.r, c = +t.dataset.c; const k = e.key;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && k.toLowerCase() === 'z') { e.preventDefault(); hooks.undo(); return; }
      if ((e.ctrlKey || e.metaKey) && (k.toLowerCase() === 'y' || (e.shiftKey && k.toLowerCase() === 'z'))) { e.preventDefault(); hooks.redo(); return; }
      if (sel && (k === 'Delete' || k === 'Backspace')) { const s = normSel(); for (let i = s.r0; i <= s.r1; i++) for (let j = s.c0; j <= s.c1; j++) setv(i, j, ''); build(); hooks.onEdit(); hooks.onCommit(); e.preventDefault(); return; }
      if (k === 'Enter' || k === 'ArrowDown') r++;
      else if (k === 'ArrowUp') r--;
      else if (k === 'ArrowLeft' && t.selectionStart === 0 && t.selectionEnd === 0) c = step(c, -1);
      else if (k === 'ArrowRight' && t.selectionStart === t.value.length) c = step(c, 1);
      else if (k === 'Tab') { c = step(c, e.shiftKey ? -1 : 1); if (c >= cols().length) { c = 0; r++; } if (c < 0) { c = 0; } }
      else if (k === 'Escape') { clearSel(); return; }
      else return;
      e.preventDefault(); clearSel();
      if (r < 0 || c < 0 || c >= cols().length) return;
      focusCell(r, c);
    });
    host.addEventListener('focusin', (e) => { if (e.target.tagName === 'INPUT' && e.target.dataset.r !== undefined && !drag) { if (sel) clearSel(); } if (e.target.classList.contains('gname')) e.target.select(); });
    host.addEventListener('paste', (e) => {
      const t = e.target; if (t.tagName !== 'INPUT' || t.dataset.r === undefined) return;
      const text = (e.clipboardData || window.clipboardData).getData('text');
      if (!/[\t\n]/.test(text.trim())) return;
      e.preventDefault(); place(parseText(text), +t.dataset.r, +t.dataset.c);
    });
    document.addEventListener('copy', (e) => { if (!sel || !host.contains(document.activeElement) && document.activeElement !== document.body) return; const s = selText(); if (s) { e.clipboardData.setData('text/plain', s); e.preventDefault(); } });
    host.addEventListener('mousedown', (e) => {
      const t = e.target; if (t.tagName === 'INPUT' && t.dataset.r !== undefined) { drag = { r: +t.dataset.r, c: +t.dataset.c, on: false }; } else if (!t.closest('button')) { clearSel(); }
    });
    host.addEventListener('mouseover', (e) => {
      if (!drag || e.buttons !== 1) return; const t = e.target; if (t.tagName !== 'INPUT' || t.dataset.r === undefined) return;
      const r = +t.dataset.r, c = +t.dataset.c; if (!drag.on && r === drag.r && c === drag.c) return;
      drag.on = true; sel = { r0: drag.r, c0: drag.c, r1: r, c1: c }; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); window.getSelection().removeAllRanges(); paintSel();
    });
    document.addEventListener('mouseup', () => { drag = null; });
    host.addEventListener('dblclick', (e) => {
      const lab = e.target.closest('[data-nchip]'); if (!lab || lab.querySelector('input')) return;
      const i = +lab.dataset.nchip, g = model.groups[i];
      lab.classList.remove('missing'); lab.innerHTML = `<input class="ninput" inputmode="numeric" value="${esc(g.nrep)}" placeholder="n">`;
      const inp = lab.querySelector('input'); inp.focus(); inp.select();
      const done = (ok) => { if (!inp.isConnected) return; if (ok) { const v = inp.value.trim().replace(/^n\s*=\s*/i, ''); if (v === '' || (/^\d+$/.test(v) && +v >= 1)) { if (v !== g.nrep) { g.nrep = v; hooks.onEdit('n'); hooks.onCommit(); } } } lab.textContent = ''; refreshN(); };
      inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); done(true); } else if (ev.key === 'Escape') done(false); ev.stopPropagation(); });
      inp.addEventListener('blur', () => done(true));
    });
    host.addEventListener('click', (e) => {
      const xp = e.target.closest('[data-xp]'); if (xp) { const i = +xp.dataset.xp; setExpanded(i, !model.groups[i].expanded); return; }
      const rm = e.target.closest('[data-rm]'); if (rm) { const i = +rm.dataset.rm; const g = model.groups[i]; const has = g.release.some((x) => !blank(x)) || g.sd.some((x) => !blank(x)); if (has && !window.confirm(`Remove "${g.name}" and its data?`)) return; model.groups.splice(i, 1); if (!model.groups.length) model.groups.push(newGroup(0)); build(); hooks.onEdit(); hooks.onCommit(); return; }
      if (e.target.closest('#addGroup')) { model.groups.push(newGroup(model.groups.length)); fit(model); build(); hooks.onEdit(); hooks.onCommit(); const gi = model.groups.length - 1; const nm = host.querySelector(`[data-gname="${gi}"]`); if (nm) { nm.focus(); nm.select(); } }
    });

    build();
    return {
      rebuild: build, focusCell, setExpanded, refreshN,
      setModel(m) { model = m; fit(model); build(); },
      loadRows(rows) {                       // rows: array of arrays of strings/numbers (file import)
        const s = rows.map((r) => r.map((x) => (x === null || x === undefined ? '' : String(x).trim()))).filter((r) => r.some((x) => x !== ''));
        if (!s.length) return false;
        const header = s[0].some((x) => !blank(x) && !isNum(x));
        if (header) replaceModel(smartLoad(s));
        else { const m = newModel(Math.max(MINROWS, s.length + 10)); m.groups = []; model = m; const need = Math.max(...s.map((r) => r.length)); while (cols().length < need) model.groups.push(newGroup(model.groups.length)); if (!model.groups.length) model.groups.push(newGroup(0)); fit(model, s.length + 10); build(); place(s, 0, 0); }
        return true;
      },
    };
  }
  window.Sheet = { mount, newModel, newGroup, fit, blank, isNum, effN };
})();
