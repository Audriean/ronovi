// Ronovi Value: menus, tabs, tables, charts, the search box, a player's inventory, compare and the trade calculator.
(() => {
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const base = document.body.dataset.base;

  $('.burger').addEventListener('click', e => e.currentTarget.setAttribute('aria-expanded', $('#nav').classList.toggle('open')));
  document.addEventListener('click', e => $$('details.menu[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $$('details.menu[open]').forEach(d => { d.open = false; $('summary', d).focus(); }); });
  $$('[data-panel]').forEach(b => b.addEventListener('click', () => { const p = document.getElementById(b.dataset.panel); p.hidden = !p.hidden; b.setAttribute('aria-expanded', !p.hidden); }));
  $$('[data-submit]').forEach(s => s.addEventListener('change', () => s.form.submit()));
  $$('[data-tabs]').forEach(box => {
    const tabs = $$(':scope > .tabs button', box), panes = [...box.children].slice(1);
    const pick = k => { tabs.forEach((t, n) => { t.setAttribute('aria-selected', n === k); t.tabIndex = n === k ? 0 : -1; }); panes.forEach((p, n) => { p.hidden = n !== k; }); };
    tabs.forEach((t, k) => {
      t.addEventListener('click', () => pick(k));
      t.addEventListener('keydown', e => { const to = { ArrowRight: k + 1, ArrowLeft: k - 1 }[e.key]; if (to != null && tabs[to]) { pick(to); tabs[to].focus(); } });
    });
  });
  $('a[href="#owners"]')?.addEventListener('click', () => $$('#owners + [data-tabs] > .tabs button')[2].click());

  $$('.carousel').forEach(c => {
    const row = c.firstElementChild, btns = $$('button', c);
    const sync = () => { btns[0].hidden = row.scrollLeft < 5; btns[1].hidden = row.scrollLeft + row.clientWidth > row.scrollWidth - 5; };
    btns.forEach(b => b.addEventListener('click', () => row.scrollBy({ left: +b.dataset.go * row.clientWidth * 0.86, behavior: 'smooth' })));
    row.addEventListener('scroll', sync, { passive: true }); new ResizeObserver(sync).observe(row);
  });

  const cols = $('[data-columns]');
  if (cols) {
    const style = document.head.appendChild(document.createElement('style')), boxes = $$('input', cols);
    let off = []; try { off = JSON.parse(localStorage.getItem('rzv-cols')) || []; } catch { }
    const draw = () => { style.textContent = off.map(n => `[data-cols] tr>:nth-child(${+n}){display:none}`).join(''); };
    boxes.forEach(b => { b.checked = !off.includes(b.value); });
    cols.addEventListener('change', () => { off = boxes.filter(b => !b.checked).map(b => b.value); try { localStorage.setItem('rzv-cols', JSON.stringify(off)); } catch { } draw(); });
    draw();
  }

  function pager(el, page, pages, go) {
    el.innerHTML = '';
    if (pages < 2) return;
    const add = (label, n, aria, off) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.setAttribute('aria-label', aria); b.disabled = !!off; if (n === page && !off) b.setAttribute('aria-current', 'page'); b.onclick = () => go(n); el.append(b); };
    const dots = () => { const i = document.createElement('i'); i.textContent = '...'; el.append(i); };
    const from = Math.max(1, Math.min(page - 2, pages - 4)), to = Math.min(pages, from + 4);
    add('ΓùÇ', page - 1, 'Previous page', page < 2);
    if (from > 1) { add('1', 1, 'Page 1'); if (from > 2) dots(); }
    for (let n = from; n <= to; n++) add(n, n, 'Page ' + n);
    if (to < pages) { if (to < pages - 1) dots(); add(pages, pages, 'Page ' + pages); }
    add('Γû╢', page + 1, 'Next page', page >= pages);
  }

  $$('[data-list]').forEach(box => {
    const body = $('tbody', box), all = [...body.rows], size = $('[data-size]', box), q = $('[data-q]', box), count = $('[data-count]', box);
    if (!all.length) { $('.tbar', box).hidden = true; $('.scroll', box).hidden = true; return; }
    let rows = all, page = 1;
    const draw = () => {
      const n = +size.value, pages = Math.ceil(rows.length / n) || 1; page = Math.min(page, pages);
      body.replaceChildren(...rows.slice((page - 1) * n, page * n));
      count.textContent = rows.length ? `Showing ${fmt((page - 1) * n + 1)} to ${fmt(Math.min(page * n, rows.length))} of ${fmt(rows.length)} entries` : 'No matches';
      pager($('[data-pager]', box), page, pages, p => { page = p; draw(); });
    };
    size.addEventListener('change', draw);
    q.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); rows = all.filter(r => r.textContent.toLowerCase().includes(t)); page = 1; draw(); });
    $$('th button', box).forEach(b => b.addEventListener('click', () => {
      const th = b.parentElement, k = th.cellIndex, dir = th.getAttribute('aria-sort') === 'ascending' ? -1 : 1, key = r => r.cells[k].dataset.s;
      $$('th', box).forEach(x => x.removeAttribute('aria-sort')); th.setAttribute('aria-sort', dir > 0 ? 'ascending' : 'descending');
      const cmp = (a, b) => dir * (key(a) == null ? a.cells[k].textContent.localeCompare(b.cells[k].textContent) : key(a) - key(b));
      all.sort(cmp); if (rows !== all) rows.sort(cmp); page = 1; draw();
    }));
    draw();
  });

  const DAY = 864e5, RANGES = [['1w', 7], ['1m', 30], ['3m', 91], ['6m', 182], ['1y', 365], ['All', 1e5]];
  const day = (t, o) => new Date(t).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', ...o });
  const short = v => v >= 1e9 ? +(v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? +(v / 1e6).toFixed(2) + 'M' : v >= 1e4 ? +(v / 1e3).toFixed(1) + 'K' : fmt(v);
  $$('[data-chart]').forEach(box => {
    const series = JSON.parse(box.dataset.chart), every = series.flatMap(s => s.points.map(p => p[0]));
    if (every.length === 0) { box.innerHTML = '<p class="empty">No history yet. The chart fills in as the item sells and as values are recorded each day.</p>'; return; }
    const last = Math.max(...every), first = Math.min(...every); let range = 365;
    box.innerHTML = `<div class="ranges2">${RANGES.map(([l, d]) => `<button type="button" data-d="${d}">${l}</button>`).join('')}<small></small></div><svg role="img"></svg><div class="legend">${series.map((s, k) => `<button type="button" data-k="${k}" class="${s.bars ? 'bars' : ''}" style="--c:${s.color}">${esc(s.name)}</button>`).join('')}</div><div class="tip" hidden></div>`;
    const svg = $('svg', box), tip = $('.tip', box);
    let hit = [];
    function draw() {
      const W = svg.clientWidth, H = svg.clientHeight; if (!W) return;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      $$('.ranges2 button', box).forEach(b => b.setAttribute('aria-pressed', +b.dataset.d === range));
      $$('.legend button', box).forEach(b => b.setAttribute('aria-pressed', series[b.dataset.k].on));
      let x0 = Math.max(first, last - range * DAY), x1 = last; if (x1 - x0 < DAY) { x0 -= DAY; x1 += DAY; }
      $('.ranges2 small', box).textContent = `${day(x0, { day: 'numeric', year: 'numeric' })} ΓåÆ ${day(x1, { day: 'numeric', year: 'numeric' })}`;
      const on = series.filter(s => s.on).map(s => ({ ...s, points: s.points.filter(p => p[0] >= x0) })), lines = on.filter(s => !s.bars), bars = on.filter(s => s.bars && s.points.length);
      const L = 46, R = W - 8, top = 14, foot = H - 24, mid = bars.length ? foot - (foot - top) * 0.28 : foot, ys = lines.flatMap(s => s.points.map(p => p[1]));
      const raw = Math.max(1, ...ys) / 4, p10 = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 2.5, 5, 10].find(m => m * p10 >= raw) * p10), y1 = step * 4;
      const X = t => L + (t - x0) / (x1 - x0) * (R - L), Y = v => mid - v / y1 * (mid - top);
      let h = '';
      if (ys.length) for (let k = 0; k <= 4; k++) h += `<line class="g" x1="${L}" x2="${R}" y1="${Y(step * k)}" y2="${Y(step * k)}"/><text x="${L - 6}" y="${Y(step * k) + 4}" text-anchor="end">${short(step * k)}</text>`;
      h += `<line class="g" x1="${L}" x2="${R}" y1="${foot}" y2="${foot}"/>`;
      const ticks = Math.max(2, Math.min(8, Math.floor((R - L) / 90), Math.round((x1 - x0) / DAY)));
      for (let k = 0; k <= ticks; k++) { const t = x0 + (x1 - x0) * k / ticks; h += `<text x="${X(t)}" y="${H - 6}" text-anchor="${k === 0 ? 'start' : k === ticks ? 'end' : 'middle'}">${x1 - x0 > 200 * DAY ? day(t, {}) + " '" + day(t, { month: undefined, year: '2-digit' }) : day(t, { day: 'numeric' })}</text>`; }
      for (const s of bars) { const m = Math.max(...s.points.map(p => p[1])), w = Math.max(2, Math.min(14, (R - L) / ((x1 - x0) / DAY) - 1)); for (const [t, v] of s.points) { const bh = v / m * (foot - mid - 12); h += `<rect fill="${s.color}" x="${Math.min(R - w, Math.max(L, X(t) - w / 2))}" y="${foot - bh}" width="${w}" height="${bh}"/>`; } }
      for (const s of lines) if (s.points.length) h += s.points.length < 3 ? s.points.map(p => `<circle r="3.5" fill="${s.color}" cx="${X(p[0])}" cy="${Y(p[1])}"/>`).join('') + (s.points[1] ? `<path fill="none" stroke="${s.color}" stroke-width="2" d="M${s.points.map(p => X(p[0]) + ' ' + Y(p[1])).join('L')}"/>` : '') : `<path fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" d="M${s.points.map(p => X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('L')}"/>`;
      if (!on.some(s => s.points.length)) h += `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">Nothing recorded for this.</text>`;
      svg.innerHTML = h + `<line class="g" data-cross y1="${top}" y2="${foot}" visibility="hidden"/>`;
      svg.setAttribute('aria-label', on.filter(s => s.points.length).map(s => `${s.name}: ${fmt(s.points.at(-1)[1])} on ${day(s.points.at(-1)[0], { day: 'numeric' })}`).join(', ') || 'No data');
      hit = [...new Set(on.flatMap(s => s.points.map(p => p[0])))].map(t => ({ t, x: X(t), rows: on.flatMap(s => { const p = s.points.find(p => p[0] === t); return p ? [[s, p[1]]] : []; }) }));
    }
    box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.d) range = +b.dataset.d; else { const s = series[b.dataset.k]; s.on = !s.on; } draw(); });
    svg.addEventListener('pointermove', e => {
      const r = svg.getBoundingClientRect(), x = e.clientX - r.left, h = hit.reduce((a, b) => !a || Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a, null); if (!h) return;
      const c = $('[data-cross]', svg); c.setAttribute('x1', h.x); c.setAttribute('x2', h.x); c.setAttribute('visibility', 'visible');
      tip.innerHTML = `${day(h.t, { day: 'numeric', year: 'numeric' })}<br>${h.rows.map(([s, v]) => `<i style="color:${s.color}">ΓùÅ</i> ${esc(s.name)}: <i>${fmt(v)}</i>`).join('<br>')}`; tip.hidden = false;
      tip.style.top = svg.offsetTop + 16 + 'px'; tip.style.left = Math.max(4, h.x + svg.offsetLeft + (h.x > r.width / 2 ? -tip.offsetWidth - 12 : 12)) + 'px';
    });
    svg.addEventListener('pointerleave', () => { tip.hidden = true; $('[data-cross]', svg)?.setAttribute('visibility', 'hidden'); });
    new ResizeObserver(draw).observe(svg);
  });

  const once = f => { let p; return () => p ??= f().catch(e => { p = null; throw e; }); };
  const load = (path, what) => fetch(base + path).then(r => { if (!r.ok) throw new Error(r.status === 503 ? 'Ronovi Value is still starting; try again in a minute.' : `Could not load ${what}.`); return r.json(); });
  const items = once(() => load('/api/items', 'items').then(j => Object.entries(j.items).map(([id, a]) => ({ id: +id, name: a[0], type: a[1], u: a[2] === 2, rap: a[3], value: a[4], worth: a[4] ?? a[3], known: a[4] != null || a[3] > 0 })).sort((a, b) => b.worth - a.worth || a.id - b.id)));
  const players = once(() => load('/api/players', 'players').then(j => j.players));
  const find = (all, q) => { q = q.trim().toLowerCase(); return q ? all.filter(i => i.name.toLowerCase().includes(q) || i.displayName?.toLowerCase().includes(q) || String(i.id) === q) : all; };
  const num = v => v ? fmt(v) : '-';
  const card = (tag, attr, i) => `<${tag} ${attr} class="card" title="${esc(i.name)}"><h3>${esc(i.name)}</h3><div class="pic"><img loading="lazy" src="${base}/img/item/${i.id}" alt="" width="100" height="100"><span class="tags"><b class="lim">LIMITED</b>${i.u ? '<b class="u">U</b>' : ''}</span></div><dl><dt>RAP</dt><dd>${num(i.rap)}</dd><dt>Value</dt><dd>${num(i.value)}</dd></dl></${tag}>`;
  const later = f => { let t; return () => { clearTimeout(t); t = setTimeout(f, 120); }; };

  const dlg = $('dialog.search');
  {
    const input = $('input', dlg), out = $('[data-found]', dlg); let kind = 'limiteds';
    const show = async () => {
      const k = kind, q = input.value;
      try {
        const got = find(await (k === 'limiteds' ? items() : players()), q).slice(0, 15); if (k !== kind || q !== input.value) return;
        out.innerHTML = !got.length ? '<p class="empty" style="grid-column:1/-1">Nothing found.</p>' : got.map(i => k === 'limiteds' ? card('a', `href="${base}/item/${i.id}"`, i)
          : `<a class="card" href="${base}/player/${i.userId}"><h3>${esc(i.name)}</h3><div class="pic"><img loading="lazy" src="${base}/img/user/${i.userId}" alt="" width="100" height="100"></div><dl><dt>Rank</dt><dd>#${fmt(i.rank)}</dd><dt>Value</dt><dd>${fmt(i.value)}</dd></dl></a>`).join('');
      } catch (e) { out.innerHTML = `<p class="empty" style="grid-column:1/-1">${esc(e.message)}</p>`; }
    };
    $('[data-search]').addEventListener('click', () => { dlg.showModal(); input.focus(); show(); });
    $('[data-close]', dlg).addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    input.addEventListener('input', later(show));
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && input.value.trim()) location.href = `${base}/${kind === 'limiteds' ? 'items' : 'players'}?q=${encodeURIComponent(input.value.trim())}`; });
    $$('[data-kind]', dlg).forEach(b => b.addEventListener('click', () => { kind = b.dataset.kind; $$('[data-kind]', dlg).forEach(x => x.setAttribute('aria-pressed', x === b)); input.placeholder = 'Search ' + kind; input.focus(); show(); }));
  }

  const inv = $('[data-inventory]');
  if (inv) {
    const grid = $('.grid', inv), all = $$('.card', grid), q = $('[data-q]', inv), min = $('[data-min]', inv), max = $('[data-max]', inv), sort = $('[data-sort]', inv); let page = 1;
    const draw = () => {
      const t = q.value.trim().toLowerCase(), k = sort.value, up = k === 'serial';
      const got = all.filter(c => c.dataset.name.toLowerCase().includes(t) && (!min.value || +c.dataset.worth >= +min.value) && (!max.value || +c.dataset.worth <= +max.value))
        .sort((a, b) => k === 'name' ? a.dataset.name.localeCompare(b.dataset.name) : (a.dataset[k] - b.dataset[k]) * (up ? 1 : -1));
      const pages = Math.ceil(got.length / 60) || 1; page = Math.min(page, pages);
      grid.replaceChildren(...got.slice((page - 1) * 60, page * 60)); $('[data-none]', inv).hidden = got.length > 0;
      pager($('[data-pager]', inv), page, pages, p => { page = p; draw(); });
    };
    inv.addEventListener('input', () => { page = 1; draw(); }); draw();
  }

  const cmp = $('[data-compare]');
  if (cmp) {
    const input = $('input', cmp), list = $('.suggest', cmp); let shown = [], active = -1;
    const close = () => { list.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
    const choose = i => { if (!i) return; const ids = cmp.dataset.ids ? cmp.dataset.ids.split(',') : []; if (!ids.includes(String(i.id))) ids.push(i.id); location.search = '?ids=' + ids.join(','); };
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-expanded', 'false');
    input.addEventListener('input', async () => {
      if (!input.value.trim()) { close(); return; }
      try { shown = find(await items(), input.value).slice(0, 12); } catch (e) { list.innerHTML = `<li>${esc(e.message)}</li>`; list.hidden = false; return; }
      list.innerHTML = shown.length ? shown.map((i, k) => `<li role="option" id="sg${k}" data-k="${k}"><img src="${base}/img/item/${i.id}" alt="" width="32" height="32" loading="lazy"><span>${esc(i.name)}</span><span>${num(i.worth)}</span></li>`).join('') : '<li>No limited matches.</li>';
      list.hidden = false; active = -1; input.setAttribute('aria-expanded', 'true');
    });
    input.addEventListener('keydown', e => {
      if (list.hidden || !shown.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length; $$('li', list).forEach((li, k) => li.setAttribute('aria-selected', k === active)); input.setAttribute('aria-activedescendant', 'sg' + active); }
      else if (e.key === 'Enter') { e.preventDefault(); choose(shown[Math.max(0, active)]); } else if (e.key === 'Escape') close();
    });
    list.addEventListener('mousedown', e => { const li = e.target.closest('li[data-k]'); if (li) { e.preventDefault(); choose(shown[li.dataset.k]); } });
    input.addEventListener('blur', () => setTimeout(close, 100));
  }

  const calc = $('[data-calc]');
  if (!calc) return;
  const keep = 1 - calc.dataset.fee, maxItems = +calc.dataset.max, sides = { give: { ids: [], robux: 0 }, get: { ids: [], robux: 0 } };
  const grid = $('[data-grid]', calc), q = $('[data-q]', calc), type = $('[data-type]', calc), verdict = $('[data-verdict]', calc), boxOf = k => $(`[data-side=${k}]`, calc);
  let all = [], byId = new Map(), now = 'give', page = 1;
  const sum = s => { const its = s.ids.map(id => byId.get(id)), r = Math.floor(s.robux * keep); return { value: its.reduce((a, i) => a + i.worth, 0) + r, rap: its.reduce((a, i) => a + i.rap, 0) + r, unknown: its.filter(i => !i.known).length, any: its.length + s.robux > 0 }; };
  function render() {
    const p = new URLSearchParams();
    for (const [k, s] of Object.entries(sides)) {
      const box = boxOf(k), t = sum(s); if (s.ids.length) p.set(k, s.ids.join(',')); if (s.robux) p.set(k + 'R', s.robux);
      $('.sidename', box).setAttribute('aria-pressed', k === now);
      $('.slots', box).innerHTML = Array.from({ length: maxItems }, (_, n) => { const i = byId.get(s.ids[n]); return i ? `<button type="button" class="slot" data-n="${n}" title="Remove ${esc(i.name)}" aria-label="Remove ${esc(i.name)}"><img src="${base}/img/item/${i.id}" alt=""><span>${esc(i.name)}</span></button>` : '<button type="button" class="slot" aria-label="Empty slot: choose this side"></button>'; }).join('');
      $('[data-v]', box).textContent = fmt(t.value); $('[data-r]', box).textContent = fmt(t.rap);
      const r = $('.robux input', box); if (document.activeElement !== r) r.value = s.robux || '';
    }
    history.replaceState(null, '', p.size ? '#' + p : location.pathname);
    const a = sum(sides.give), b = sum(sides.get);
    if (!a.any || !b.any) { verdict.textContent = 'Add items or Robux to see gain/loss'; return; }
    const line = (name, x, y) => { const d = y - x; return `${name} <b class="${d > 0 ? 'green' : d < 0 ? 'red' : ''}">${d > 0 ? '+' : d < 0 ? 'ΓêÆ' : ''}${fmt(Math.abs(d))}${x > 0 ? ` (${d < 0 ? 'ΓêÆ' : '+'}${Math.abs(d * 100 / x).toFixed(1)}%)` : ''}</b>`; };
    verdict.innerHTML = line('Value', a.value, b.value) + ' &nbsp; ' + line('RAP', a.rap, b.rap)
      + (a.unknown + b.unknown ? `<br>${a.unknown + b.unknown} item(s) have no value or RAP yet and count as 0.` : '');
  }
  function list() {
    const got = find(type.value ? all.filter(i => i.type === +type.value) : all, q.value), pages = Math.ceil(got.length / 35) || 1; page = Math.min(page, pages);
    grid.innerHTML = got.slice((page - 1) * 35, page * 35).map(i => card('button', `type="button" data-id="${i.id}"`, i)).join('') || '<p class="empty" style="grid-column:1/-1">No items match.</p>';
    pager($('.pager', calc), page, pages, p => { page = p; list(); });
  }
  items().then(got => {
    all = got; byId = new Map(got.map(i => [i.id, i]));
    const p = new URLSearchParams(location.hash.slice(1));
    for (const [k, s] of Object.entries(sides)) { s.ids = (p.get(k) || '').split(',').map(Number).filter(id => byId.has(id)).slice(0, maxItems); s.robux = Math.max(0, parseInt(p.get(k + 'R'), 10) || 0); }
    render(); list();
    q.addEventListener('input', later(() => { page = 1; list(); })); type.addEventListener('change', () => { page = 1; list(); });
    grid.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (!b) return; if (sides[now].ids.length >= maxItems) { verdict.textContent = `That side is full: Ronovi trades allow ${maxItems} items per side.`; return; } sides[now].ids.push(+b.dataset.id); render(); });
    for (const [k, s] of Object.entries(sides)) {
      boxOf(k).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.n) s.ids.splice(+b.dataset.n, 1); now = k; render(); });
      $('.robux input', boxOf(k)).addEventListener('input', e => { s.robux = Math.max(0, Math.min(1e12, parseInt(e.target.value, 10) || 0)); render(); });
    }
  }, e => { verdict.textContent = e.message; });
})();
