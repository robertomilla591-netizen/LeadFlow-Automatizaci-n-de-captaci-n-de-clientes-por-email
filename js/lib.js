/**
 * LeadFlow — core logic
 * Pure functions shared by the browser dashboard and the Node.js sending
 * engine (engine/send.js): templating, deliverability checks, lead scoring,
 * CSV handling, funnel simulation and A/B significance testing.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LF = Object.assign(root.LF || {}, factory());
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- Utilities ---------- */

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);

  /** Small deterministic PRNG so demo data is identical on every load. */
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const EMAIL_RE = /^[^\s@"<>]+@[^\s@"<>]+\.[a-z]{2,}$/i;
  const isEmail = (s) => EMAIL_RE.test(String(s || '').trim());

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /* ---------- Templates ---------- */

  const VARIABLES = [
    { key: 'first_name', label: 'Nombre', from: (l) => l.firstName },
    { key: 'last_name', label: 'Apellido', from: (l) => l.lastName },
    { key: 'company', label: 'Empresa', from: (l) => l.company },
    { key: 'role', label: 'Cargo', from: (l) => l.role },
    { key: 'city', label: 'Ciudad', from: (l) => l.city },
    { key: 'industry', label: 'Sector', from: (l) => l.industry },
    { key: 'sender_name', label: 'Remitente', from: (l, c) => c.senderName },
    { key: 'sender_company', label: 'Tu empresa', from: (l, c) => c.senderCompany },
    { key: 'unsubscribe', label: 'Enlace de baja', from: (l, c) => c.unsubscribeText }
  ];
  const VAR_MAP = Object.fromEntries(VARIABLES.map((v) => [v.key, v]));
  const VAR_RE = /\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}/gi;

  /**
   * Render {{variable}} and {{variable|fallback}} placeholders.
   * Missing values use the fallback, so "Hola {{first_name|}}," never
   * becomes "Hola undefined,".
   */
  function render(tpl, lead, ctx) {
    lead = lead || {};
    ctx = ctx || {};
    return String(tpl || '').replace(VAR_RE, (m, key, fallback) => {
      const def = VAR_MAP[key.toLowerCase()];
      const value = def ? def.from(lead, ctx) : '';
      if (value != null && String(value).trim() !== '') return String(value);
      return fallback != null ? fallback.trim() : '';
    });
  }

  function unknownVariables(tpl) {
    const out = new Set();
    String(tpl || '').replace(VAR_RE, (m, key) => {
      if (!VAR_MAP[key.toLowerCase()]) out.add(key);
      return m;
    });
    return [...out];
  }

  /* ---------- Deliverability ---------- */

  const SPAM_TRIGGERS = [
    'gratis', 'urgente', 'oferta exclusiva', '100%', 'garantizado', 'garantía total', 'dinero fácil',
    'haz clic aquí', 'haga clic aquí', 'sin compromiso', 'última oportunidad', 'gana', 'premio',
    'oferta limitada', 'compra ya', 'free', 'click here', 'act now', 'guaranteed', 'winner', '€€€', '$$$'
  ];

  /**
   * Heuristic pre-send check for a single email step.
   * Returns a 0–100 score plus each check with a status
   * ('good' | 'warning' | 'critical') so the UI can show icon + label.
   */
  function checkEmail(step, opts) {
    opts = opts || {};
    const subject = String(step.subject || '');
    const body = String(step.body || '');
    const text = (subject + ' ' + body).toLowerCase();
    const words = body.replace(VAR_RE, 'x').split(/\s+/).filter(Boolean).length;
    const links = (body.match(/https?:\/\/\S+/g) || []).length;
    const exclamations = (text.match(/!/g) || []).length;
    const letters = subject.replace(/[^a-záéíóúñü]/gi, '');
    const capsRatio = letters ? letters.replace(/[^A-ZÁÉÍÓÚÑÜ]/g, '').length / letters.length : 0;
    const spam = SPAM_TRIGGERS.filter((w) => text.includes(w));
    const personalised = /\{\{\s*(first_name|company|city|role|industry)/i.test(subject + body);
    const unknown = unknownVariables(subject + ' ' + body);
    const hasOptOut = /\{\{\s*unsubscribe/i.test(body) || /darte de baja|darse de baja|unsubscribe|responde\s+["“]?baja/i.test(body);

    const checks = [];
    const add = (id, label, status, detail, penalty) => checks.push({ id, label, status, detail, penalty: status === 'good' ? 0 : penalty });

    add('subject-length', 'Longitud del asunto',
      subject.length === 0 ? 'critical' : subject.length > 60 ? 'warning' : 'good',
      subject.length === 0 ? 'El asunto está vacío.' : `${subject.length} caracteres${subject.length > 60 ? ': se cortará en móvil (ideal < 50).' : '.'}`, subject.length === 0 ? 30 : 8);

    add('caps', 'Mayúsculas en el asunto', capsRatio > 0.5 && letters.length > 6 ? 'critical' : 'good',
      capsRatio > 0.5 && letters.length > 6 ? 'Demasiadas mayúsculas: los filtros lo penalizan.' : 'Uso normal de mayúsculas.', 12);

    add('spam-words', 'Palabras de riesgo', spam.length ? (spam.length > 2 ? 'critical' : 'warning') : 'good',
      spam.length ? `Detectadas: ${spam.join(', ')}.` : 'Ninguna palabra típica de spam.', Math.min(30, spam.length * 8));

    add('length', 'Longitud del cuerpo', words < 30 ? 'warning' : words > 160 ? 'warning' : 'good',
      `${words} palabras${words > 160 ? ': los correos en frío funcionan mejor por debajo de 125.' : words < 30 ? ': quizá demasiado breve para aportar contexto.' : '.'}`, 8);

    add('links', 'Enlaces', links > 2 ? 'critical' : links === 2 ? 'warning' : 'good',
      links === 0 ? 'Sin enlaces: ideal para el primer contacto.' : `${links} enlace${links > 1 ? 's' : ''}${links > 1 ? ': reduce a uno como máximo.' : '.'}`, links > 2 ? 15 : 6);

    add('exclamations', 'Signos de exclamación', exclamations > 2 ? 'warning' : 'good',
      `${exclamations} en total.`, 5);

    add('personalisation', 'Personalización', personalised ? 'good' : 'warning',
      personalised ? 'Usa variables del lead.' : 'Añade al menos {{first_name}} o {{company}}.', 10);

    add('variables', 'Variables válidas', unknown.length ? 'critical' : 'good',
      unknown.length ? `Desconocidas: ${unknown.map((u) => '{{' + u + '}}').join(', ')}.` : 'Todas las variables existen.', 15);

    add('opt-out', 'Opción de baja (RGPD / LSSI)', hasOptOut ? 'good' : 'critical',
      hasOptOut ? 'Incluye una forma clara de darse de baja.' : 'Obligatorio: añade {{unsubscribe}}.', 20);

    if (opts.isFollowUp != null) {
      add('thread', 'Hilo de conversación', opts.isFollowUp && !/^re:/i.test(subject) && subject ? 'warning' : 'good',
        opts.isFollowUp && !/^re:/i.test(subject) && subject ? 'En seguimientos, "Re:" + asunto original mantiene el hilo.' : 'Correcto.', 3);
    }

    const score = clamp(100 - checks.reduce((s, c) => s + c.penalty, 0), 0, 100);
    return { score, checks, words, links };
  }

  /* ---------- Lead scoring ---------- */

  const FIT_INDUSTRIES = ['Clínica dental', 'Centro de estética', 'Fisioterapia'];

  /**
   * Transparent points-based scoring: fit (who they are) + intent (what they did).
   * Every part is returned so the UI can explain the score.
   */
  function scoreLead(lead) {
    const parts = [];
    const role = String(lead.role || '').toLowerCase();
    if (/(ceo|propietari|fundador|director|gerente|socio)/.test(role)) parts.push(['Cargo con decisión', 30]);
    else if (/(responsable|coordinador|manager|jefe)/.test(role)) parts.push(['Cargo con influencia', 18]);
    else parts.push(['Cargo sin decisión', 4]);

    const emp = Number(lead.employees) || 0;
    if (emp >= 10 && emp <= 50) parts.push(['Tamaño ideal (10–50)', 20]);
    else if (emp > 50) parts.push(['Empresa grande', 14]);
    else parts.push(['Empresa pequeña', 8]);

    parts.push(FIT_INDUSTRIES.includes(lead.industry) ? ['Sector prioritario', 15] : ['Sector secundario', 6]);

    const opens = Math.min(3, Number(lead.opens) || 0);
    const clicks = Math.min(2, Number(lead.clicks) || 0);
    if (opens) parts.push([`${lead.opens} apertura${lead.opens > 1 ? 's' : ''}`, opens * 5]);
    if (clicks) parts.push([`${lead.clicks} clic${lead.clicks > 1 ? 's' : ''}`, clicks * 8]);
    if (['replied', 'meeting'].includes(lead.status)) parts.push(['Ha respondido', 20]);
    if (lead.status === 'not_interested') parts.push(['No interesado', -40]);
    if (lead.status === 'unsubscribed' || lead.status === 'bounced') parts.push(['No contactable', -100]);

    const score = clamp(parts.reduce((s, p) => s + p[1], 0), 0, 100);
    const grade = score >= 70 ? 'A' : score >= 45 ? 'B' : 'C';
    return { score, grade, parts };
  }

  /* ---------- CSV ---------- */

  function parseCSV(text) {
    text = String(text || '').replace(/^﻿/, '');
    const firstLine = text.split(/\r?\n/, 1)[0] || '';
    const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    const clean = rows.filter((r) => r.some((c) => c.trim() !== ''));
    if (!clean.length) return [];
    const head = clean[0].map((h) => h.trim());
    return clean.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
  }

  function toCSV(rows, columns) {
    const q = (v) => {
      const s = String(v == null ? '' : v);
      return /[",;\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return [columns.map(q).join(','), ...rows.map((r) => columns.map((c) => q(r[c])).join(','))].join('\n');
  }

  /** Map common header spellings (ES/EN) to the lead model. */
  const HEADER_ALIASES = {
    firstName: ['firstname', 'first_name', 'first name', 'nombre'],
    lastName: ['lastname', 'last_name', 'last name', 'apellido', 'apellidos'],
    email: ['email', 'e-mail', 'correo', 'correo electrónico', 'mail'],
    company: ['company', 'empresa', 'compañía', 'organization'],
    role: ['role', 'title', 'job title', 'cargo', 'puesto'],
    city: ['city', 'ciudad', 'localidad'],
    industry: ['industry', 'sector'],
    employees: ['employees', 'empleados', 'tamaño', 'size']
  };

  function normaliseRow(row) {
    const lower = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase().trim(), v]));
    const out = {};
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      const hit = aliases.find((a) => lower[a] != null && lower[a] !== '');
      out[field] = hit ? lower[hit] : '';
    }
    out.email = out.email.toLowerCase();
    out.employees = Number(out.employees) || 0;
    return out;
  }

  /**
   * Validate, de-duplicate and filter against the suppression list.
   * Returns accepted leads plus a report of everything rejected and why.
   */
  function importLeads(rows, existing, suppression) {
    const seen = new Set((existing || []).map((l) => l.email.toLowerCase()));
    const blocked = new Set((suppression || []).map((e) => e.toLowerCase().trim()).filter(Boolean));
    const report = { added: [], duplicate: [], invalid: [], suppressed: [] };
    rows.map(normaliseRow).forEach((l) => {
      if (!isEmail(l.email)) report.invalid.push(l);
      else if (blocked.has(l.email) || blocked.has('@' + l.email.split('@')[1])) report.suppressed.push(l);
      else if (seen.has(l.email)) report.duplicate.push(l);
      else {
        seen.add(l.email);
        report.added.push(l);
      }
    });
    return report;
  }

  /* ---------- Funnel simulation ---------- */

  /**
   * Expected-value funnel for a campaign. Rates are percentages (0–100).
   */
  function simulate(p) {
    const r = (k) => (Number(p[k]) || 0) / 100;
    const delivered = p.leads * (1 - r('bounceRate'));
    const opened = delivered * r('openRate');
    const replied = delivered * r('replyRate');
    const positive = replied * r('positiveRate');
    const meetings = positive * r('meetingRate');
    const clients = meetings * r('closeRate');
    const revenue = clients * (Number(p.dealValue) || 0);
    const cost = Number(p.monthlyCost) || 0;
    return {
      stages: [
        { key: 'leads', label: 'Leads en secuencia', value: p.leads },
        { key: 'delivered', label: 'Entregados', value: delivered },
        { key: 'opened', label: 'Abiertos', value: opened },
        { key: 'replied', label: 'Respuestas', value: replied },
        { key: 'positive', label: 'Respuestas positivas', value: positive },
        { key: 'meetings', label: 'Reuniones', value: meetings },
        { key: 'clients', label: 'Clientes', value: clients }
      ],
      revenue,
      cost,
      roi: cost ? (revenue - cost) / cost : null,
      costPerMeeting: meetings ? cost / meetings : null
    };
  }

  /* ---------- A/B testing ---------- */

  function normCdf(x) {
    // Abramowitz & Stegun 7.1.26
    const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
    return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
  }

  /** Two-proportion z-test (two-sided). */
  function abTest(a, b) {
    const pa = a.conversions / a.sent;
    const pb = b.conversions / b.sent;
    const pool = (a.conversions + b.conversions) / (a.sent + b.sent);
    const se = Math.sqrt(pool * (1 - pool) * (1 / a.sent + 1 / b.sent));
    const z = se ? (pb - pa) / se : 0;
    const pValue = 2 * (1 - normCdf(Math.abs(z)));
    return {
      rateA: pa,
      rateB: pb,
      z,
      pValue,
      confidence: 1 - pValue,
      significant: pValue < 0.05,
      winner: pValue < 0.05 ? (pb > pa ? 'B' : 'A') : null,
      lift: pa ? (pb - pa) / pa : 0
    };
  }

  /* ---------- Scheduling ---------- */

  /** Day offset of each email in a sequence (cumulative delays). */
  function scheduleDays(steps) {
    let day = 0;
    return steps.map((s, i) => (day += i === 0 ? 0 : Number(s.delayDays) || 0));
  }

  return {
    esc, rng, isEmail, clamp,
    VARIABLES, render, unknownVariables,
    SPAM_TRIGGERS, checkEmail,
    FIT_INDUSTRIES, scoreLead,
    parseCSV, toCSV, normaliseRow, importLeads,
    simulate, abTest, normCdf, scheduleDays
  };
});
