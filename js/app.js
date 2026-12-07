/**
 * LeadFlow — dashboard application
 */
(function () {
  'use strict';

  const LF = window.LF;
  const { esc } = LF;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const STORE_KEY = 'leadflow.workspace.v1';
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /* ---------- State ---------- */

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY));
      if (saved && Array.isArray(saved.leads) && Array.isArray(saved.sequence)) {
        saved.settings = Object.assign(clone(LF.demo.settings), saved.settings);
        saved.simulation = Object.assign(clone(LF.demo.simulation), saved.simulation);
        return saved;
      }
    } catch (e) {
      /* fall through to demo */
    }
    return {
      settings: clone(LF.demo.settings),
      sequence: clone(LF.demo.sequence),
      leads: clone(LF.demo.leads),
      simulation: clone(LF.demo.simulation)
    };
  }

  let state = load();
  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(state));
      } catch (e) {
        toast('No se pudo guardar en este navegador.');
      }
    }, 250);
  }

  /* ---------- Formatting ---------- */

  const nf = new Intl.NumberFormat('es-ES');
  const n0 = (v) => nf.format(Math.round(v));
  const pct = (v, d = 1) => new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: d, minimumFractionDigits: d }).format(v);
  const eur = (v) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v);
  const dateShort = (iso) => new Date(iso).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' }).replace('.', '');
  function relDays(iso) {
    if (!iso) return '—';
    const d = Math.round((Date.now() - new Date(iso).getTime()) / 86400000);
    return d <= 0 ? 'Hoy' : d === 1 ? 'Ayer' : `Hace ${d} días`;
  }

  const STATUS = {
    new: { label: 'Nuevo', tone: 'neutral' },
    in_sequence: { label: 'En secuencia', tone: 'info' },
    opened: { label: 'Abrió', tone: 'info' },
    replied: { label: 'Respondió', tone: 'good' },
    meeting: { label: 'Reunión', tone: 'good' },
    not_interested: { label: 'No interesado', tone: 'warning' },
    unsubscribed: { label: 'Baja', tone: 'critical' },
    bounced: { label: 'Rebotado', tone: 'critical' }
  };
  const pill = (status) => {
    const s = STATUS[status] || STATUS.new;
    return `<span class="pill pill--${s.tone}"><i aria-hidden="true"></i>${s.label}</span>`;
  };

  const STATUS_ICON = { good: '✓', warning: '!', critical: '✕' };
  const STATUS_WORD = { good: 'Correcto', warning: 'Revisar', critical: 'Bloqueante' };
  const statusMark = (st) => `<span class="mark mark--${st}" aria-hidden="true">${STATUS_ICON[st]}</span><span class="sr-only">${STATUS_WORD[st]}: </span>`;

  const gradeBadge = (g) => `<span class="grade grade--${g}" title="Grado ${g}">${g}</span>`;

  /* ---------- Toast ---------- */

  const toastEl = $('#toast');
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 3200);
  }

  /* ---------- Router ---------- */

  const VIEWS = {
    panel: { title: 'Rendimiento de la campaña', eyebrow: 'Últimos 30 días', render: renderPanel },
    secuencia: { title: 'Secuencia de emails', eyebrow: 'Automatización', render: renderSequence },
    leads: { title: 'Leads', eyebrow: 'Prospección', render: renderLeads },
    simulador: { title: 'Simulador de conversión', eyebrow: 'Previsión', render: renderSimulator },
    envio: { title: 'Envío y cumplimiento', eyebrow: 'Entregabilidad y RGPD', render: renderSending }
  };

  const viewEl = $('#view');
  const actionsEl = $('#top-actions');
  let cleanups = [];
  let current = null;

  function go(name, opts) {
    if (!VIEWS[name]) name = 'panel';
    cleanups.forEach((fn) => fn());
    cleanups = [];
    LF.charts.hideTip();
    current = name;
    $$('[data-view]').forEach((b) => b.setAttribute('aria-current', b.dataset.view === name ? 'page' : 'false'));
    $('#view-title').textContent = VIEWS[name].title;
    $('#view-eyebrow').textContent = VIEWS[name].eyebrow;
    $('#campaign-name').textContent = state.settings.campaign;
    actionsEl.replaceChildren();
    viewEl.replaceChildren();
    VIEWS[name].render();
    if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name);
    if (opts && opts.focus) viewEl.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  $$('[data-view]').forEach((b) => b.addEventListener('click', () => go(b.dataset.view, { focus: true })));
  window.addEventListener('hashchange', () => {
    const v = location.hash.slice(1);
    if (v !== current) go(v);
  });

  $('#reset').addEventListener('click', () => {
    if (!confirm('¿Restaurar los datos de demostración? Se perderán tus cambios.')) return;
    localStorage.removeItem(STORE_KEY);
    state = load();
    go(current);
    toast('Datos de demostración restaurados');
  });

  function card(title, body, opts) {
    opts = opts || {};
    return `<section class="card ${opts.cls || ''}">
      ${title ? `<header class="card__head"><div><h2>${title}</h2>${opts.sub ? `<p>${opts.sub}</p>` : ''}</div>${opts.aside || ''}</header>` : ''}
      ${body}
    </section>`;
  }

  /* ==========================================================================
     Panel
     ========================================================================== */

  function renderPanel() {
    const days = LF.demo.daily;
    const sum = (k) => days.reduce((s, d) => s + d[k], 0);
    const sent = sum('sent');
    const opened = sum('opened');
    const replied = sum('replied');
    const positive = Math.round(replied * 0.44);
    const meetings = Math.round(positive * 0.62);

    const scored = state.leads
      .filter((l) => !['unsubscribed', 'bounced', 'not_interested'].includes(l.status))
      .map((l) => Object.assign({ s: LF.scoreLead(l) }, l))
      .sort((a, b) => b.s.score - a.s.score)
      .slice(0, 6);

    const ab = LF.abTest(LF.demo.abResult.a, LF.demo.abResult.b);
    const first = state.sequence[0] || {};

    const kpi = (label, value, note) => `<div class="kpi"><p class="kpi__label">${label}</p><p class="kpi__value">${value}</p>${note ? `<p class="kpi__note">${note}</p>` : ''}</div>`;

    viewEl.innerHTML = `
      <div class="kpis">
        ${kpi('Emails enviados', n0(sent), `${n0(sent / days.filter((d) => d.sent).length)} por día laborable`)}
        ${kpi('Tasa de apertura', pct(opened / sent), `${n0(opened)} aperturas únicas`)}
        ${kpi('Tasa de respuesta', pct(replied / sent), `${n0(replied)} respuestas`)}
        ${kpi('Respuestas positivas', n0(positive), pct(positive / replied, 0) + ' de las respuestas')}
        ${kpi('Reuniones agendadas', n0(meetings), pct(meetings / sent, 2) + ' de los enviados')}
      </div>

      <div class="grid grid--2-1">
        ${card('Emails enviados por día', `<div class="chart" id="chart-daily"></div><div id="daily-table" hidden></div>`, {
          sub: 'Datos simulados · rampa de calentamiento, sin envíos en fin de semana',
          aside: '<button type="button" class="btn btn--ghost btn--sm" id="toggle-table" aria-expanded="false">Ver tabla</button>'
        })}
        ${card('Embudo de conversión', '<div id="chart-funnel"></div>', { sub: 'Datos simulados · % sobre la etapa anterior' })}
      </div>

      <div class="grid grid--1-1">
        ${card('Test A/B · asunto del email 1', `
          <div id="chart-ab"></div>
          <div class="callout callout--${ab.significant ? 'good' : 'warning'}">
            ${statusMark(ab.significant ? 'good' : 'warning')}
            <p>${ab.significant
              ? `<strong>La variante ${ab.winner} gana</strong> con un ${pct(Math.abs(ab.lift), 0)} ${ab.lift > 0 ? 'más' : 'menos'} de aperturas (confianza ${pct(ab.confidence, 1)}, p = ${ab.pValue.toFixed(3)}). Se aplicará a los próximos envíos.`
              : `Diferencia aún no significativa (p = ${ab.pValue.toFixed(2)}). Seguir enviando ambas variantes.`}</p>
          </div>`, { sub: 'Datos simulados · prueba z de dos proporciones' })}
        ${card('Leads más calientes', `
          <ol class="hot">
            ${scored.map((l) => `
              <li>
                <button type="button" class="hot__item" data-lead="${esc(l.id)}">
                  ${gradeBadge(l.s.grade)}
                  <span class="hot__who"><strong>${esc(l.firstName)} ${esc(l.lastName)}</strong><span>${esc(l.role)} · ${esc(l.company)}</span></span>
                  ${pill(l.status)}
                  <span class="hot__score">${l.s.score}</span>
                </button>
              </li>`).join('')}
          </ol>`, { sub: 'Ordenados por puntuación (encaje + interés)', aside: '<a class="btn btn--ghost btn--sm" href="#leads">Ver todos</a>' })}
      </div>`;

    cleanups.push(
      LF.charts.line(
        $('#chart-daily'),
        days.map((d) => ({
          label: dateShort(d.date),
          value: d.sent,
          tooltip: `<strong>${esc(new Date(d.date).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))}</strong>
            <dl><dt>Enviados</dt><dd>${d.sent}</dd><dt>Abiertos</dt><dd>${d.opened}${d.sent ? ` · ${pct(d.opened / d.sent, 0)}` : ''}</dd><dt>Respuestas</dt><dd>${d.replied}${d.sent ? ` · ${pct(d.replied / d.sent)}` : ''}</dd></dl>`
        })),
        { height: 230, ariaLabel: `Emails enviados por día en los últimos 30 días. Total ${sent}. Usa las flechas para recorrer los días.` }
      )
    );

    const stages = [
      ['Enviados', sent],
      ['Abiertos', opened],
      ['Respuestas', replied],
      ['Positivas', positive],
      ['Reuniones', meetings]
    ];
    LF.charts.hbars(
      $('#chart-funnel'),
      stages.map(([label, v], i) => ({
        label,
        value: v,
        display: n0(v),
        note: i ? pct(v / stages[i - 1][1], 0) : '',
        tooltip: `<strong>${label}</strong><br>${n0(v)}${i ? `<br>${pct(v / stages[i - 1][1])} de ${stages[i - 1][0].toLowerCase()}` : ''}<br>${pct(v / sent, 2)} del total`
      }))
    );

    LF.charts.hbars(
      $('#chart-ab'),
      [
        { label: `A · ${LF.render(first.subject, { company: 'Clínica Nova' })}`, value: ab.rateA, display: pct(ab.rateA), note: `n = ${LF.demo.abResult.a.sent}`, series: 1 },
        { label: `B · ${LF.render(first.subjectB, { company: 'Clínica Nova' })}`, value: ab.rateB, display: pct(ab.rateB), note: `n = ${LF.demo.abResult.b.sent}`, series: 2 }
      ],
      { max: 1 }
    );
    $('#chart-ab .hbars').classList.add('hbars--wide');

    $('#toggle-table').addEventListener('click', (e) => {
      const t = $('#daily-table');
      const open = t.hidden;
      t.hidden = !open;
      e.currentTarget.setAttribute('aria-expanded', String(open));
      e.currentTarget.textContent = open ? 'Ocultar tabla' : 'Ver tabla';
      if (open && !t.innerHTML) {
        t.innerHTML = `<div class="table-wrap table-wrap--short"><table class="table table--compact"><thead><tr><th>Día</th><th class="num">Enviados</th><th class="num">Abiertos</th><th class="num">Respuestas</th></tr></thead><tbody>
          ${days.slice().reverse().map((d) => `<tr><td>${dateShort(d.date)}</td><td class="num">${d.sent}</td><td class="num">${d.opened}</td><td class="num">${d.replied}</td></tr>`).join('')}
          </tbody></table></div>`;
      }
    });

    viewEl.addEventListener('click', onLeadClick);
    cleanups.push(() => viewEl.removeEventListener('click', onLeadClick));
  }

  function onLeadClick(e) {
    const b = e.target.closest('[data-lead]');
    if (b) openLead(b.dataset.lead);
  }

  /* ==========================================================================
     Sequence builder
     ========================================================================== */

  let selectedStep = 0;

  function renderSequence() {
    const seq = state.sequence;
    if (selectedStep >= seq.length) selectedStep = Math.max(0, seq.length - 1);
    const sampleLeads = state.leads.filter((l) => !['unsubscribed', 'bounced'].includes(l.status)).slice(0, 12);

    actionsEl.innerHTML = `
      <button type="button" class="btn btn--ghost" id="export-seq">Exportar JSON</button>
      <button type="button" class="btn btn--primary" id="add-step">+ Añadir email</button>`;

    viewEl.innerHTML = `
      <div class="seq">
        <div class="seq__rail">
          <p class="rail__note">La secuencia se detiene automáticamente cuando el lead <strong>responde</strong>, <strong>se da de baja</strong> o el email <strong>rebota</strong>.</p>
          <ol class="steps" id="steps"></ol>
        </div>
        <div class="seq__editor" id="editor"></div>
      </div>`;

    function drawSteps() {
      const days = LF.scheduleDays(seq);
      $('#steps').innerHTML = seq
        .map((s, i) => {
          const chk = LF.checkEmail(s, { isFollowUp: i > 0 });
          const tone = chk.score >= 85 ? 'good' : chk.score >= 65 ? 'warning' : 'critical';
          return `
          <li class="step${i === selectedStep ? ' is-active' : ''}">
            ${i ? `<span class="step__wait">Esperar ${s.delayDays} día${Number(s.delayDays) === 1 ? '' : 's'} sin respuesta</span>` : ''}
            <button type="button" class="step__card" data-step="${i}" aria-current="${i === selectedStep}">
              <span class="step__meta"><span>Email ${i + 1}</span><span>Día ${days[i]}</span></span>
              <span class="step__subject">${esc(s.subject || 'Sin asunto').replace(/\{\{\s*([a-z_]+)[^}]*\}\}/gi, '<span class="var">$1</span>')}</span>
              <span class="step__tags">
                ${s.subjectB ? '<span class="tag">A/B</span>' : ''}
                <span class="score score--${tone}">${statusMark(tone)}${chk.score}</span>
              </span>
            </button>
          </li>`;
        })
        .join('');
    }

    function drawEditor() {
      const s = seq[selectedStep];
      const ed = $('#editor');
      if (!s) {
        ed.innerHTML = '<p class="empty">La secuencia está vacía. Añade el primer email.</p>';
        return;
      }
      const i = selectedStep;
      ed.innerHTML = `
        <section class="card">
          <header class="card__head">
            <div><h2>Email ${i + 1}</h2><p>${i ? 'Seguimiento' : 'Primer contacto'}</p></div>
            <div class="btn-group">
              <button type="button" class="icon-btn" data-act="up" ${i === 0 ? 'disabled' : ''} aria-label="Mover antes" title="Mover antes">↑</button>
              <button type="button" class="icon-btn" data-act="down" ${i === seq.length - 1 ? 'disabled' : ''} aria-label="Mover después" title="Mover después">↓</button>
              <button type="button" class="icon-btn icon-btn--danger" data-act="delete" aria-label="Eliminar email" title="Eliminar email">✕</button>
            </div>
          </header>
          <div class="form">
            ${i ? `<label class="field field--inline"><span>Enviar si no hay respuesta tras</span><input class="input input--num" type="number" min="1" max="30" id="f-delay" value="${esc(s.delayDays)}"><span>días</span></label>` : ''}
            <label class="field"><span>Asunto <em>variante A</em></span><input class="input" id="f-subject" value="${esc(s.subject)}"></label>
            <label class="field"><span>Asunto <em>variante B · opcional</em></span><input class="input" id="f-subjectB" value="${esc(s.subjectB || '')}" placeholder="Déjalo vacío para no hacer test A/B"></label>
            <div class="field">
              <label for="f-body">Cuerpo</label>
              <div class="chips" role="group" aria-label="Insertar variable">
                ${LF.VARIABLES.map((v) => `<button type="button" class="chip" data-var="${v.key}" title="Insertar {{${v.key}}}">${v.label}</button>`).join('')}
              </div>
              <textarea class="input input--body" id="f-body" rows="14" spellcheck="true">${esc(s.body)}</textarea>
              <p class="hint">Usa <code>{{variable|alternativa}}</code> para un valor por defecto, p. ej. <code>{{city|tu zona}}</code>.</p>
            </div>
          </div>
        </section>

        <div class="grid grid--1-1">
          <section class="card">
            <header class="card__head">
              <div><h2>Vista previa</h2><p>Así lo recibirá el lead</p></div>
            </header>
            <label class="field field--inline preview-pick"><span>Lead</span>
              <select class="input input--sm" id="f-lead">
                ${sampleLeads.map((l) => `<option value="${esc(l.id)}">${esc(l.firstName)} ${esc(l.lastName)} · ${esc(l.company)}</option>`).join('')}
              </select>
            </label>
            <div class="mail" id="preview"></div>
          </section>
          <section class="card">
            <header class="card__head"><div><h2>Entregabilidad</h2><p>Revisión antes de enviar</p></div><span id="check-score"></span></header>
            <ul class="checks" id="checks"></ul>
          </section>
        </div>`;

      const body = $('#f-body');
      const update = () => {
        drawPreview();
        drawChecks();
        drawSteps();
        save();
      };
      $('#f-subject').addEventListener('input', (e) => { s.subject = e.target.value; update(); });
      $('#f-subjectB').addEventListener('input', (e) => { s.subjectB = e.target.value; update(); });
      body.addEventListener('input', () => { s.body = body.value; update(); });
      const delay = $('#f-delay');
      if (delay) delay.addEventListener('input', () => { s.delayDays = LF.clamp(Number(delay.value) || 1, 1, 30); update(); });
      $('#f-lead').addEventListener('change', drawPreview);

      $$('.chip', ed).forEach((chip) =>
        chip.addEventListener('click', () => {
          const token = `{{${chip.dataset.var}}}`;
          const { selectionStart: a, selectionEnd: b, value } = body;
          body.value = value.slice(0, a) + token + value.slice(b);
          body.focus();
          body.setSelectionRange(a + token.length, a + token.length);
          s.body = body.value;
          update();
        })
      );

      $$('[data-act]', ed).forEach((btn) =>
        btn.addEventListener('click', () => {
          const act = btn.dataset.act;
          if (act === 'delete') {
            if (!confirm(`¿Eliminar el email ${i + 1} de la secuencia?`)) return;
            seq.splice(i, 1);
            selectedStep = Math.max(0, i - 1);
            toast('Email eliminado');
          } else {
            const j = act === 'up' ? i - 1 : i + 1;
            [seq[i], seq[j]] = [seq[j], seq[i]];
            seq[0].delayDays = 0;
            if (seq[1] && !Number(seq[1].delayDays)) seq[1].delayDays = 3;
            selectedStep = j;
          }
          save();
          drawSteps();
          drawEditor();
        })
      );

      drawPreview();
      drawChecks();
    }

    function drawPreview() {
      const s = seq[selectedStep];
      const lead = state.leads.find((l) => l.id === $('#f-lead').value) || sampleLeads[0] || {};
      const ctx = state.settings;
      const bodyHtml = esc(LF.render(s.body, lead, ctx))
        .split(/\n{2,}/)
        .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
        .join('');
      $('#preview').innerHTML = `
        <dl class="mail__head">
          <dt>De</dt><dd>${esc(ctx.senderName)} &lt;${esc(ctx.senderEmail)}&gt;</dd>
          <dt>Para</dt><dd>${esc(lead.email || '')}</dd>
          <dt>Asunto</dt><dd><strong>${esc(LF.render(s.subject, lead, ctx))}</strong>${s.subjectB ? `<br><span class="muted">B: ${esc(LF.render(s.subjectB, lead, ctx))}</span>` : ''}</dd>
        </dl>
        <div class="mail__body">${bodyHtml}</div>`;
    }

    function drawChecks() {
      const s = seq[selectedStep];
      const res = LF.checkEmail(s, { isFollowUp: selectedStep > 0 });
      const tone = res.score >= 85 ? 'good' : res.score >= 65 ? 'warning' : 'critical';
      $('#check-score').innerHTML = `<span class="score score--${tone} score--lg">${statusMark(tone)}${res.score}<small>/100</small></span>`;
      $('#checks').innerHTML = res.checks
        .map((c) => `<li class="check">${statusMark(c.status)}<div><strong>${esc(c.label)}</strong><p>${esc(c.detail)}</p></div></li>`)
        .join('');
    }

    $('#steps').addEventListener('click', (e) => {
      const b = e.target.closest('[data-step]');
      if (!b) return;
      selectedStep = Number(b.dataset.step);
      drawSteps();
      drawEditor();
    });

    $('#add-step').addEventListener('click', () => {
      const prev = seq[seq.length - 1];
      seq.push({
        id: 's' + Date.now().toString(36),
        delayDays: seq.length ? 4 : 0,
        subject: prev ? 'Re: ' + prev.subject.replace(/^re:\s*/i, '') : 'Una idea para {{company}}',
        subjectB: '',
        body: 'Hola {{first_name|}},\n\n\n\n{{sender_name}}\n\n{{unsubscribe}}'
      });
      selectedStep = seq.length - 1;
      save();
      drawSteps();
      drawEditor();
      $('#f-body').focus();
      toast('Email añadido a la secuencia');
    });

    $('#export-seq').addEventListener('click', () => {
      const payload = {
        campaign: state.settings.campaign,
        sender: { name: state.settings.senderName, email: state.settings.senderEmail, company: state.settings.senderCompany },
        unsubscribeText: state.settings.unsubscribeText,
        sending: { dailyLimit: state.settings.dailyLimit, windowStart: state.settings.windowStart, windowEnd: state.settings.windowEnd, days: state.settings.days, timezone: state.settings.timezone },
        steps: seq
      };
      download('sequence.json', JSON.stringify(payload, null, 2), 'application/json');
      toast('Secuencia exportada · úsala con engine/send.js');
    });

    drawSteps();
    drawEditor();
  }

  /* ==========================================================================
     Leads
     ========================================================================== */

  const leadFilter = { q: '', status: 'all', grade: 'all', sort: 'score', dir: -1 };

  function renderLeads() {
    actionsEl.innerHTML = `
      <button type="button" class="btn btn--ghost" id="tpl-csv">Plantilla CSV</button>
      <button type="button" class="btn btn--ghost" id="export-csv">Exportar CSV</button>
      <button type="button" class="btn btn--primary" id="import-csv">Importar CSV</button>`;

    const counts = {};
    state.leads.forEach((l) => (counts[l.status] = (counts[l.status] || 0) + 1));

    viewEl.innerHTML = `
      <div class="filters" role="search">
        <input class="input" type="search" id="q" placeholder="Buscar por nombre, empresa, email o ciudad" value="${esc(leadFilter.q)}" aria-label="Buscar leads">
        <select class="input" id="f-status" aria-label="Filtrar por estado">
          <option value="all">Todos los estados (${state.leads.length})</option>
          ${Object.entries(STATUS).map(([k, s]) => `<option value="${k}">${s.label} (${counts[k] || 0})</option>`).join('')}
        </select>
        <select class="input" id="f-grade" aria-label="Filtrar por grado">
          <option value="all">Todos los grados</option>
          <option value="A">Grado A · 70+</option>
          <option value="B">Grado B · 45–69</option>
          <option value="C">Grado C · &lt;45</option>
        </select>
      </div>
      <section class="card card--flush">
        <div class="table-wrap">
          <table class="table" id="lead-table">
            <thead><tr>
              <th scope="col"><button type="button" class="th-sort" data-sort="name">Lead</button></th>
              <th scope="col"><button type="button" class="th-sort" data-sort="company">Empresa</button></th>
              <th scope="col">Ciudad</th>
              <th scope="col">Estado</th>
              <th scope="col" class="num">Paso</th>
              <th scope="col"><button type="button" class="th-sort" data-sort="score">Puntuación</button></th>
              <th scope="col"><button type="button" class="th-sort" data-sort="activity">Actividad</button></th>
            </tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <p class="table-foot" id="lead-count"></p>
      </section>`;

    $('#f-status').value = leadFilter.status;
    $('#f-grade').value = leadFilter.grade;

    function draw() {
      const q = leadFilter.q.toLowerCase().trim();
      let rows = state.leads.map((l) => Object.assign({ s: LF.scoreLead(l) }, l));
      if (q) rows = rows.filter((l) => [l.firstName, l.lastName, l.company, l.email, l.city, l.role].join(' ').toLowerCase().includes(q));
      if (leadFilter.status !== 'all') rows = rows.filter((l) => l.status === leadFilter.status);
      if (leadFilter.grade !== 'all') rows = rows.filter((l) => l.s.grade === leadFilter.grade);
      const key = {
        score: (l) => l.s.score,
        name: (l) => (l.firstName + l.lastName).toLowerCase(),
        company: (l) => l.company.toLowerCase(),
        activity: (l) => (l.lastActivity ? new Date(l.lastActivity).getTime() : 0)
      }[leadFilter.sort];
      rows.sort((a, b) => (key(a) > key(b) ? 1 : key(a) < key(b) ? -1 : 0) * leadFilter.dir);

      $$('.th-sort').forEach((b) => {
        const th = b.closest('th');
        th.setAttribute('aria-sort', b.dataset.sort === leadFilter.sort ? (leadFilter.dir > 0 ? 'ascending' : 'descending') : 'none');
      });

      $('#lead-table tbody').innerHTML = rows.length
        ? rows.map((l) => `
          <tr data-lead="${esc(l.id)}" tabindex="0">
            <td><strong>${esc(l.firstName)} ${esc(l.lastName)}</strong><span class="sub">${esc(l.email)}</span></td>
            <td>${esc(l.company)}<span class="sub">${esc(l.role)}</span></td>
            <td>${esc(l.city)}</td>
            <td>${pill(l.status)}</td>
            <td class="num">${l.step ? `${l.step}/${state.sequence.length}` : '—'}</td>
            <td><span class="scorebar">${gradeBadge(l.s.grade)}<span class="scorebar__track"><span style="width:${l.s.score}%"></span></span><span class="scorebar__num">${l.s.score}</span></span></td>
            <td class="muted">${relDays(l.lastActivity)}</td>
          </tr>`).join('')
        : '<tr><td colspan="7" class="empty">Ningún lead coincide con los filtros.</td></tr>';
      $('#lead-count').textContent = `${rows.length} de ${state.leads.length} leads · haz clic en una fila para ver el detalle`;
    }

    $('#q').addEventListener('input', (e) => { leadFilter.q = e.target.value; draw(); });
    $('#f-status').addEventListener('change', (e) => { leadFilter.status = e.target.value; draw(); });
    $('#f-grade').addEventListener('change', (e) => { leadFilter.grade = e.target.value; draw(); });
    $$('.th-sort').forEach((b) =>
      b.addEventListener('click', () => {
        if (leadFilter.sort === b.dataset.sort) leadFilter.dir *= -1;
        else {
          leadFilter.sort = b.dataset.sort;
          leadFilter.dir = b.dataset.sort === 'score' || b.dataset.sort === 'activity' ? -1 : 1;
        }
        draw();
      })
    );

    const tbody = $('#lead-table tbody');
    tbody.addEventListener('click', onLeadClick);
    tbody.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.dataset.lead) openLead(e.target.dataset.lead);
    });

    $('#import-csv').addEventListener('click', () => $('#csv-file').click());
    $('#export-csv').addEventListener('click', () => {
      const cols = ['firstName', 'lastName', 'email', 'company', 'role', 'industry', 'city', 'employees', 'source', 'status', 'step', 'opens', 'clicks', 'score'];
      const rows = state.leads.map((l) => Object.assign({ score: LF.scoreLead(l).score }, l));
      download('leads.csv', LF.toCSV(rows, cols), 'text/csv');
      toast(`${rows.length} leads exportados`);
    });
    $('#tpl-csv').addEventListener('click', () => {
      download('plantilla-leads.csv', 'nombre,apellido,email,empresa,cargo,sector,ciudad,empleados\nMarta,Ruiz,marta.ruiz@clinica-ejemplo.example,Clínica Ejemplo,Gerente,Clínica dental,Valencia,18\n', 'text/csv');
    });

    draw();
    renderLeads.redraw = draw;
  }

  $('#csv-file').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rows = LF.parseCSV(reader.result);
      const suppression = state.settings.suppression.split(/\r?\n/);
      const rep = LF.importLeads(rows, state.leads, suppression);
      rep.added.forEach((l, i) => {
        state.leads.push(Object.assign(l, {
          id: 'l' + Date.now().toString(36) + i,
          industry: l.industry || 'Sin clasificar',
          source: 'Importación CSV',
          status: 'new',
          step: 0,
          opens: 0,
          clicks: 0,
          lastActivity: null
        }));
      });
      save();
      if (current === 'leads') go('leads');
      const parts = [`${rep.added.length} importados`];
      if (rep.duplicate.length) parts.push(`${rep.duplicate.length} duplicados`);
      if (rep.invalid.length) parts.push(`${rep.invalid.length} emails no válidos`);
      if (rep.suppressed.length) parts.push(`${rep.suppressed.length} en lista de exclusión`);
      toast(parts.join(' · '));
    };
    reader.readAsText(file);
  });

  /* Lead detail drawer */
  const drawer = $('#drawer');
  let lastFocus = null;

  function openLead(id) {
    const l = state.leads.find((x) => x.id === id);
    if (!l) return;
    const s = LF.scoreLead(l);
    const next = state.sequence[l.step] && !['replied', 'meeting', 'not_interested', 'unsubscribed', 'bounced'].includes(l.status) ? state.sequence[l.step] : null;
    $('#drawer-body').innerHTML = `
      <header class="drawer__head">
        <div>
          <h2 id="drawer-title">${esc(l.firstName)} ${esc(l.lastName)}</h2>
          <p>${esc(l.role)} · ${esc(l.company)}</p>
        </div>
        <button type="button" class="icon-btn" data-close aria-label="Cerrar">✕</button>
      </header>
      <dl class="facts">
        <dt>Email</dt><dd>${esc(l.email)}</dd>
        <dt>Sector</dt><dd>${esc(l.industry)}</dd>
        <dt>Ciudad</dt><dd>${esc(l.city)}</dd>
        <dt>Empleados</dt><dd>${esc(l.employees)}</dd>
        <dt>Origen</dt><dd>${esc(l.source)}</dd>
        <dt>Actividad</dt><dd>${l.opens} aperturas · ${l.clicks} clics · ${relDays(l.lastActivity)}</dd>
      </dl>
      <label class="field"><span>Estado</span>
        <select class="input" id="lead-status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}"${k === l.status ? ' selected' : ''}>${v.label}</option>`).join('')}</select>
      </label>
      <section class="drawer__sec">
        <h3>Puntuación ${gradeBadge(s.grade)} <span class="muted">${s.score}/100</span></h3>
        <ul class="breakdown">${s.parts.map(([label, pts]) => `<li><span>${esc(label)}</span><span class="${pts < 0 ? 'neg' : ''}">${pts > 0 ? '+' : ''}${pts}</span></li>`).join('')}</ul>
      </section>
      <section class="drawer__sec">
        <h3>Próximo email</h3>
        ${next
          ? `<div class="mail mail--sm"><dl class="mail__head"><dt>Asunto</dt><dd><strong>${esc(LF.render(next.subject, l, state.settings))}</strong></dd></dl><div class="mail__body"><p>${esc(LF.render(next.body, l, state.settings)).replace(/\n/g, '<br>')}</p></div></div>`
          : '<p class="muted">Este lead no recibirá más emails de la secuencia.</p>'}
      </section>`;

    $('#lead-status').addEventListener('change', (e) => {
      l.status = e.target.value;
      l.lastActivity = new Date().toISOString();
      save();
      toast(`Estado actualizado: ${STATUS[l.status].label}`);
      openLead(id);
      if (current === 'leads' && renderLeads.redraw) renderLeads.redraw();
    });

    if (!drawer.classList.contains('is-open')) lastFocus = document.activeElement;
    drawer.classList.add('is-open');
    drawer.inert = false;
    drawer.setAttribute('aria-hidden', 'false');
    $('#drawer-body [data-close]').focus();
  }

  function closeDrawer() {
    if (!drawer.classList.contains('is-open')) return;
    drawer.classList.remove('is-open');
    drawer.inert = true;
    drawer.setAttribute('aria-hidden', 'true');
    if (lastFocus) lastFocus.focus();
    if (current === 'panel') go('panel');
  }
  drawer.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeDrawer();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
  });

  /* ==========================================================================
     Simulator
     ========================================================================== */

  const SIM_FIELDS = [
    { key: 'leads', label: 'Leads al mes', min: 100, max: 5000, step: 50, fmt: n0 },
    { key: 'bounceRate', label: 'Rebote', min: 0, max: 15, step: 0.5, fmt: (v) => v + ' %' },
    { key: 'openRate', label: 'Apertura', min: 10, max: 90, step: 1, fmt: (v) => v + ' %' },
    { key: 'replyRate', label: 'Respuesta', min: 0.5, max: 20, step: 0.5, fmt: (v) => v + ' %' },
    { key: 'positiveRate', label: 'Respuestas positivas', min: 5, max: 90, step: 1, fmt: (v) => v + ' %' },
    { key: 'meetingRate', label: 'Positivas → reunión', min: 5, max: 100, step: 1, fmt: (v) => v + ' %' },
    { key: 'closeRate', label: 'Reunión → cliente', min: 1, max: 80, step: 1, fmt: (v) => v + ' %' },
    { key: 'dealValue', label: 'Valor por cliente', min: 100, max: 20000, step: 100, fmt: eur },
    { key: 'monthlyCost', label: 'Coste mensual (herramientas + horas)', min: 0, max: 10000, step: 50, fmt: eur }
  ];

  function renderSimulator() {
    const p = state.simulation;
    actionsEl.innerHTML = '<button type="button" class="btn btn--ghost" id="sim-reset">Valores de referencia</button>';
    viewEl.innerHTML = `
      <div class="grid grid--sim">
        ${card('Supuestos', `<div class="sliders">${SIM_FIELDS.map((f) => `
          <label class="slider">
            <span class="slider__top"><span>${f.label}</span><output id="o-${f.key}">${f.fmt(p[f.key])}</output></span>
            <input type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${p[f.key]}" data-key="${f.key}">
          </label>`).join('')}</div>`, { sub: 'Mueve los controles para ver el impacto' })}
        <div class="stack">
          <div class="kpis kpis--4" id="sim-kpis"></div>
          ${card('Embudo previsto', '<div id="sim-funnel"></div>', { sub: 'Valores esperados al mes' })}
          ${card('Dónde está la palanca', '<ul class="levers" id="levers"></ul>', { sub: 'Ingresos extra al mes por mejorar cada tasa 1 punto porcentual' })}
        </div>
      </div>`;

    function draw() {
      const r = LF.simulate(p);
      const st = Object.fromEntries(r.stages.map((s) => [s.key, s.value]));
      const roiTone = r.roi == null ? 'neutral' : r.roi >= 1 ? 'good' : r.roi >= 0 ? 'warning' : 'critical';
      $('#sim-kpis').innerHTML = `
        <div class="kpi"><p class="kpi__label">Reuniones / mes</p><p class="kpi__value">${n0(st.meetings)}</p><p class="kpi__note">${r.costPerMeeting != null ? eur(r.costPerMeeting) + ' por reunión' : ''}</p></div>
        <div class="kpi"><p class="kpi__label">Clientes / mes</p><p class="kpi__value">${st.clients.toLocaleString('es-ES', { maximumFractionDigits: 1 })}</p><p class="kpi__note">${pct(st.clients / p.leads, 2)} de los leads</p></div>
        <div class="kpi"><p class="kpi__label">Ingresos / mes</p><p class="kpi__value">${eur(r.revenue)}</p><p class="kpi__note">Coste ${eur(r.cost)}</p></div>
        <div class="kpi"><p class="kpi__label">ROI</p><p class="kpi__value">${r.roi == null ? '—' : pct(r.roi, 0)}</p><p class="kpi__note">${r.roi == null ? 'Indica un coste' : `${statusMark(roiTone)} ${roiTone === 'good' ? 'Rentable' : roiTone === 'warning' ? 'Margen ajustado' : 'Pérdidas'}`}</p></div>`;

      LF.charts.hbars($('#sim-funnel'), r.stages.map((s, i) => ({
        label: s.label,
        value: s.value,
        display: s.value < 10 ? s.value.toLocaleString('es-ES', { maximumFractionDigits: 1 }) : n0(s.value),
        note: i ? pct(s.value / (r.stages[i - 1].value || 1), 0) : ''
      })));

      const levers = ['bounceRate', 'replyRate', 'positiveRate', 'meetingRate', 'closeRate'].map((k) => {
        const alt = Object.assign({}, p, { [k]: k === 'bounceRate' ? Math.max(0, p[k] - 1) : Math.min(100, p[k] + 1) });
        const gain = LF.simulate(alt).revenue - r.revenue;
        return { k, gain, label: k === 'bounceRate' ? 'Rebote (−1 punto)' : SIM_FIELDS.find((f) => f.key === k).label };
      }).sort((a, b) => b.gain - a.gain);
      const top = levers[0].gain || 1;
      $('#levers').innerHTML = levers.map((l) => `
        <li><span>${l.label}</span><span class="lever__bar"><span style="width:${Math.max(2, (l.gain / top) * 100)}%"></span></span><strong>${l.gain > 0 ? '+' : ''}${eur(l.gain)}</strong></li>`).join('');
    }

    $$('input[type=range]', viewEl).forEach((inp) =>
      inp.addEventListener('input', () => {
        const f = SIM_FIELDS.find((x) => x.key === inp.dataset.key);
        p[f.key] = Number(inp.value);
        $('#o-' + f.key).textContent = f.fmt(p[f.key]);
        draw();
        save();
      })
    );
    $('#sim-reset').addEventListener('click', () => {
      state.simulation = clone(LF.demo.simulation);
      save();
      go('simulador');
    });
    draw();
  }

  /* ==========================================================================
     Sending & compliance
     ========================================================================== */

  const DNS_ITEMS = [
    { key: 'spf', label: 'SPF', text: 'Autoriza a tu proveedor a enviar en nombre del dominio.' },
    { key: 'dkim', label: 'DKIM', text: 'Firma criptográfica que demuestra que el email no ha sido alterado.' },
    { key: 'dmarc', label: 'DMARC', text: 'Política que indica qué hacer con correos que fallen SPF o DKIM. Obligatorio para Gmail y Yahoo desde 2024 en envíos masivos.' },
    { key: 'tracking', label: 'Dominio de seguimiento propio', text: 'Evita compartir la reputación de los enlaces de seguimiento con otros remitentes.' },
    { key: 'warmup', label: 'Calentamiento de buzones', text: 'Aumento progresivo del volumen durante 3–4 semanas antes de escalar.' }
  ];
  const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

  function renderSending() {
    const st = state.settings;
    viewEl.innerHTML = `
      <div class="grid grid--1-1">
        ${card('Capacidad de envío', `
          <div class="form form--2">
            <label class="field"><span>Buzones de envío</span><input class="input" type="number" min="1" max="50" data-num="mailboxes" value="${st.mailboxes}"></label>
            <label class="field"><span>Límite diario por buzón</span><input class="input" type="number" min="5" max="200" data-num="dailyLimit" value="${st.dailyLimit}"></label>
            <label class="field"><span>Ventana de envío desde</span><input class="input" type="number" min="0" max="23" data-num="windowStart" value="${st.windowStart}"></label>
            <label class="field"><span>hasta (hora)</span><input class="input" type="number" min="1" max="24" data-num="windowEnd" value="${st.windowEnd}"></label>
          </div>
          <fieldset class="days"><legend>Días de envío</legend>
            ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="daychip"><input type="checkbox" value="${d}" ${st.days.includes(d) ? 'checked' : ''}><span>${DAY_NAMES[d]}</span></label>`).join('')}
          </fieldset>
          <div class="callout callout--info" id="capacity"></div>`, { sub: 'Volumen seguro para proteger la reputación del dominio' })}

        ${card('Plan de calentamiento', '<div id="warmup"></div>', { sub: 'Emails por buzón y día durante el primer mes' })}
      </div>

      <div class="grid grid--1-1">
        ${card('Autenticación del dominio', `<ul class="checks checks--toggle">${DNS_ITEMS.map((d) => `
          <li class="check">
            <span id="dns-mark-${d.key}">${statusMark(st.dns[d.key] ? 'good' : 'critical')}</span>
            <div><strong>${d.label}</strong><p>${d.text}</p></div>
            <label class="switch"><input type="checkbox" data-dns="${d.key}" ${st.dns[d.key] ? 'checked' : ''}><span class="switch__track" aria-hidden="true"></span><span class="sr-only">${d.label} configurado</span></label>
          </li>`).join('')}</ul>`, { sub: 'Marca lo que ya está configurado', aside: '<span id="dns-score"></span>' })}

        ${card('Remitente y RGPD / LSSI', `
          <div class="form">
            <div class="form form--2">
              <label class="field"><span>Nombre del remitente</span><input class="input" data-text="senderName" value="${esc(st.senderName)}"></label>
              <label class="field"><span>Email del remitente</span><input class="input" data-text="senderEmail" value="${esc(st.senderEmail)}"></label>
            </div>
            <label class="field"><span>Empresa</span><input class="input" data-text="senderCompany" value="${esc(st.senderCompany)}"></label>
            <label class="field"><span>Texto de baja <code>{{unsubscribe}}</code></span><textarea class="input" rows="2" data-text="unsubscribeText">${esc(st.unsubscribeText)}</textarea></label>
            <label class="field"><span>Lista de exclusión</span><textarea class="input input--mono" rows="4" data-text="suppression" spellcheck="false">${esc(st.suppression)}</textarea>
              <span class="hint">Un email o <code>@dominio</code> por línea. Nunca se importarán ni recibirán correos.</span></label>
            <ul class="legal">
              <li>Prospección B2B a direcciones profesionales, amparada en el interés legítimo (RGPD art. 6.1.f) con prueba de ponderación documentada.</li>
              <li>Identificación clara del remitente y de la empresa en cada mensaje.</li>
              <li>Baja sencilla en todos los emails y tratada en menos de 48 h; las bajas pasan a la lista de exclusión.</li>
              <li>Cabeceras <code>List-Unsubscribe</code> y <code>List-Unsubscribe-Post</code> (baja en un clic) incluidas por el motor de envío.</li>
            </ul>
          </div>`, { sub: 'Requisitos legales y de reputación' })}
      </div>`;

    function drawCapacity() {
      const perDay = st.mailboxes * st.dailyLimit;
      const active = state.leads.filter((l) => ['new', 'in_sequence', 'opened'].includes(l.status)).length;
      const remainingEmails = state.leads.reduce((s, l) => s + (['new', 'in_sequence', 'opened'].includes(l.status) ? Math.max(0, state.sequence.length - l.step) : 0), 0);
      const hours = Math.max(1, st.windowEnd - st.windowStart);
      const workDays = Math.ceil(remainingEmails / perDay);
      $('#capacity').innerHTML = `${statusMark('good')}<p><strong>${n0(perDay)} emails/día</strong> en ${st.days.length} días por semana, uno cada ~${Math.round((hours * 60) / Math.max(1, st.dailyLimit))} min por buzón para parecer envío humano. Los ${active} leads activos (${remainingEmails} emails pendientes) se completan en <strong>${workDays} día${workDays === 1 ? '' : 's'} de envío</strong>.</p>`;

      const weeks = [0.25, 0.5, 0.75, 1].map((f) => Math.max(5, Math.round(st.dailyLimit * f)));
      $('#warmup').innerHTML = `<table class="table table--compact">
        <thead><tr><th>Semana</th><th class="num">Por buzón / día</th><th class="num">Total / día</th><th>Objetivo</th></tr></thead>
        <tbody>${weeks.map((w, i) => `<tr><td>Semana ${i + 1}</td><td class="num">${w}</td><td class="num">${n0(w * st.mailboxes)}</td><td class="muted">${['Solo leads A, sin enlaces', 'Leads A y B', 'Todos los leads', 'Volumen normal · vigilar rebote < 2 %'][i]}</td></tr>`).join('')}</tbody>
      </table>`;
    }

    function drawDns() {
      const ok = DNS_ITEMS.filter((d) => st.dns[d.key]).length;
      const tone = ok === DNS_ITEMS.length ? 'good' : ok >= 3 ? 'warning' : 'critical';
      $('#dns-score').innerHTML = `<span class="score score--${tone}">${statusMark(tone)}${ok}/${DNS_ITEMS.length}</span>`;
    }

    $$('[data-num]', viewEl).forEach((inp) =>
      inp.addEventListener('input', () => {
        const v = Number(inp.value);
        if (!Number.isFinite(v) || v <= 0) return;
        st[inp.dataset.num] = v;
        if (st.windowEnd <= st.windowStart) st.windowEnd = st.windowStart + 1;
        save();
        drawCapacity();
      })
    );
    $$('.daychip input', viewEl).forEach((cb) =>
      cb.addEventListener('change', () => {
        st.days = $$('.daychip input:checked', viewEl).map((c) => Number(c.value));
        save();
        drawCapacity();
      })
    );
    $$('[data-dns]', viewEl).forEach((cb) =>
      cb.addEventListener('change', () => {
        st.dns[cb.dataset.dns] = cb.checked;
        $('#dns-mark-' + cb.dataset.dns).innerHTML = statusMark(cb.checked ? 'good' : 'critical');
        save();
        drawDns();
      })
    );
    $$('[data-text]', viewEl).forEach((inp) =>
      inp.addEventListener('input', () => {
        st[inp.dataset.text] = inp.value;
        save();
      })
    );

    drawCapacity();
    drawDns();
  }

  /* ---------- Helpers ---------- */

  function download(name, text, type) {
    const blob = new Blob([text], { type: type + ';charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- Boot ---------- */

  go(location.hash.slice(1) || 'panel');
})();
