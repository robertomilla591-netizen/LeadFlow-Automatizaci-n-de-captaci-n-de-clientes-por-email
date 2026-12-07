/**
 * LeadFlow — lightweight SVG / HTML charts with hover + keyboard tooltips.
 * No dependencies. Colours come from CSS custom properties (see app.css).
 */
(function () {
  'use strict';

  const LF = window.LF;
  const { esc } = LF;
  const SVG = 'http://www.w3.org/2000/svg';

  /* ---------- Shared tooltip ---------- */

  const tip = document.createElement('div');
  tip.className = 'viz-tip';
  tip.setAttribute('role', 'tooltip');
  document.body.append(tip);

  function showTip(html, x, y) {
    tip.innerHTML = html;
    tip.classList.add('is-on');
    const r = tip.getBoundingClientRect();
    let left = x + 14;
    let top = y + 14;
    if (left + r.width > window.innerWidth - 8) left = x - r.width - 14;
    if (top + r.height > window.innerHeight - 8) top = y - r.height - 14;
    tip.style.transform = `translate(${Math.max(8, left)}px, ${Math.max(8, top)}px)`;
  }
  const hideTip = () => tip.classList.remove('is-on');

  function niceMax(v) {
    if (v <= 0) return 1;
    const p = 10 ** Math.floor(Math.log10(v));
    const n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }

  const el = (tag, attrs) => {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
    return n;
  };

  /* Redraw on container resize. Returns a cleanup function. */
  function responsive(container, draw) {
    let last = 0;
    const ro = new ResizeObserver(() => {
      const w = Math.round(container.clientWidth);
      if (w && w !== last) {
        last = w;
        draw(w);
      }
    });
    ro.observe(container);
    return () => ro.disconnect();
  }

  /* ---------- Line chart (single series, crosshair tooltip) ---------- */

  /**
   * rows: [{ label, value, tooltip }]
   * opts: { height, format, ariaLabel }
   */
  function line(container, rows, opts) {
    opts = Object.assign({ height: 220, format: (v) => v }, opts);
    return responsive(container, (width) => {
      container.replaceChildren();
      const m = { t: 12, r: 12, b: 26, l: 36 };
      const W = width;
      const H = opts.height;
      const iw = W - m.l - m.r;
      const ih = H - m.t - m.b;
      const max = niceMax(Math.max(...rows.map((r) => r.value)));
      const x = (i) => m.l + (rows.length === 1 ? iw / 2 : (i / (rows.length - 1)) * iw);
      const y = (v) => m.t + ih - (v / max) * ih;

      const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'viz', role: 'img', tabindex: '0', 'aria-label': opts.ariaLabel || '' });

      for (let i = 0; i <= 4; i++) {
        const v = (max / 4) * i;
        svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: i === 0 ? 'viz-axis' : 'viz-grid' }));
        const t = el('text', { x: m.l - 8, y: y(v) + 4, class: 'viz-label', 'text-anchor': 'end' });
        t.textContent = opts.format(v);
        svg.append(t);
      }

      const every = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(iw / 70))));
      rows.forEach((r, i) => {
        const last = rows.length - 1;
        if (i !== last && (i % every || last - i < every * 0.75)) return;
        const t = el('text', { x: x(i), y: H - 6, class: 'viz-label', 'text-anchor': i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle' });
        t.textContent = r.label;
        svg.append(t);
      });

      const pts = rows.map((r, i) => [x(i), y(r.value)]);
      const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
      svg.append(el('path', { d: `${d} L${pts[pts.length - 1][0]} ${y(0)} L${pts[0][0]} ${y(0)} Z`, class: 'viz-area' }));
      svg.append(el('path', { d, class: 'viz-line' }));

      const cross = el('line', { y1: m.t, y2: m.t + ih, class: 'viz-cross', visibility: 'hidden' });
      const dot = el('circle', { r: 5, class: 'viz-dot', visibility: 'hidden' });
      svg.append(cross, dot);

      const overlay = el('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent' });
      svg.append(overlay);

      let active = -1;
      function focus(i, clientX, clientY) {
        active = i;
        const [px, py] = pts[i];
        cross.setAttribute('x1', px);
        cross.setAttribute('x2', px);
        dot.setAttribute('cx', px);
        dot.setAttribute('cy', py);
        cross.setAttribute('visibility', 'visible');
        dot.setAttribute('visibility', 'visible');
        if (clientX == null) {
          const b = svg.getBoundingClientRect();
          clientX = b.left + px;
          clientY = b.top + py;
        }
        showTip(rows[i].tooltip || `<strong>${esc(rows[i].label)}</strong><br>${esc(opts.format(rows[i].value))}`, clientX, clientY);
      }
      function blur() {
        cross.setAttribute('visibility', 'hidden');
        dot.setAttribute('visibility', 'hidden');
        hideTip();
      }

      overlay.addEventListener('pointermove', (e) => {
        const b = svg.getBoundingClientRect();
        const rel = (e.clientX - b.left - m.l) / iw;
        focus(Math.round(LF.clamp(rel, 0, 1) * (rows.length - 1)), e.clientX, e.clientY);
      });
      overlay.addEventListener('pointerleave', blur);
      svg.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        focus(LF.clamp((active < 0 ? rows.length - 1 : active) + (e.key === 'ArrowRight' ? 1 : -1), 0, rows.length - 1));
      });
      svg.addEventListener('blur', blur);

      container.append(svg);
    });
  }

  /* ---------- Horizontal bars (funnel, comparisons) ---------- */

  /**
   * rows: [{ label, value, display, note, tooltip, series }]
   * `series` (1–3) picks a categorical slot; omitted = slot 1.
   */
  function hbars(container, rows, opts) {
    opts = Object.assign({ max: null }, opts);
    const max = opts.max || Math.max(...rows.map((r) => r.value)) || 1;
    container.replaceChildren();
    const list = document.createElement('div');
    list.className = 'hbars';
    rows.forEach((r) => {
      const row = document.createElement('div');
      row.className = 'hbar';
      row.tabIndex = 0;
      row.innerHTML = `
        <span class="hbar__label">${esc(r.label)}</span>
        <span class="hbar__track"><span class="hbar__fill s-${r.series || 1}" style="width:${Math.max(0.6, (r.value / max) * 100).toFixed(2)}%"></span></span>
        <span class="hbar__value">${esc(r.display != null ? r.display : r.value)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</span>`;
      const html = r.tooltip || `<strong>${esc(r.label)}</strong><br>${esc(r.display != null ? r.display : r.value)}`;
      row.addEventListener('pointermove', (e) => showTip(html, e.clientX, e.clientY));
      row.addEventListener('pointerleave', hideTip);
      row.addEventListener('focus', () => {
        const b = row.getBoundingClientRect();
        showTip(html, b.left + b.width / 2, b.top);
      });
      row.addEventListener('blur', hideTip);
      list.append(row);
    });
    container.append(list);
  }

  LF.charts = { line, hbars, hideTip };
})();
