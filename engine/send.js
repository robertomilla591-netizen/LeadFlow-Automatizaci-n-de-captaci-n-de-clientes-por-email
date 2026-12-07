#!/usr/bin/env node
/**
 * LeadFlow — sending engine
 *
 * Runs an email sequence exported from the dashboard against a CSV of leads.
 * Designed to be scheduled (cron, Windows Task Scheduler, GitHub Actions,
 * n8n "Execute Command"…) several times a day: each run sends only the
 * emails that are due, inside the sending window, under the daily limit.
 *
 *   node engine/send.js                 dry run: writes .eml previews to engine/outbox/
 *   node engine/send.js --send          real send through SMTP (see .env.example)
 *   node engine/send.js --mark ana@x.es replied
 *
 * Options
 *   --leads <file>       CSV of leads            (default engine/data/leads.csv)
 *   --sequence <file>    sequence.json           (default engine/data/sequence.json)
 *   --suppression <file> one email/@domain/line  (default engine/data/suppression.txt)
 *   --state <file>       progress per lead       (default engine/data/state.json)
 *   --limit <n>          max emails this run
 *   --now <ISO date>     pretend it is this time (testing)
 *   --force              ignore sending window and pre-flight warnings
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const LF = require('../js/lib.js');

const ROOT = __dirname;
const STOP_STATUSES = ['replied', 'unsubscribed', 'bounced', 'not_interested'];

/* ---------- CLI ---------- */

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next == null || next.startsWith('--')) args[key] = true;
      else {
        args[key] = next;
        i++;
      }
    } else args._.push(a);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const file = (key, def) => path.resolve(args[key] || path.join(ROOT, def));

const paths = {
  leads: file('leads', 'data/leads.csv'),
  sequence: file('sequence', 'data/sequence.json'),
  suppression: file('suppression', 'data/suppression.txt'),
  state: file('state', 'data/state.json'),
  outbox: path.join(ROOT, 'outbox'),
  env: path.join(ROOT, '.env')
};

const log = (...m) => console.log(...m);
const fail = (msg) => {
  console.error('\n✕ ' + msg + '\n');
  process.exit(1);
};

/* ---------- Files ---------- */

function readJSON(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    if (fallback !== undefined) return fallback;
    fail(`No se puede leer ${path.relative(process.cwd(), p)}: ${e.message}`);
  }
}

function loadEnv(p) {
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] == null) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

/* ---------- Time helpers ---------- */

function zonedParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t).value;
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { hour: Number(get('hour')), weekday, day: `${get('year')}-${get('month')}-${get('day')}` };
}

const daysBetween = (a, b) => (new Date(b) - new Date(a)) / 86400000;

/* ---------- Email building ---------- */

const encodeHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);

/** Stable 50/50 split so a lead always gets the same subject variant. */
const variantFor = (email) => (crypto.createHash('sha1').update(email).digest()[0] % 2 ? 'B' : 'A');

function buildMessage(seq, step, stepIndex, lead, prev) {
  const ctx = {
    senderName: seq.sender.name,
    senderCompany: seq.sender.company,
    unsubscribeText: seq.unsubscribeText
  };
  const variant = step.subjectB && step.subjectB.trim() ? variantFor(lead.email) : 'A';
  const subject = LF.render(variant === 'B' ? step.subjectB : step.subject, lead, ctx).trim();
  const text = LF.render(step.body, lead, ctx).replace(/\n{3,}/g, '\n\n').trim() + '\n';
  const domain = seq.sender.email.split('@')[1] || 'localhost';
  const messageId = `<${crypto.randomUUID()}@${domain}>`;

  const unsubscribe = [`<mailto:${seq.sender.email}?subject=baja>`];
  if (process.env.UNSUBSCRIBE_URL) unsubscribe.unshift(`<${process.env.UNSUBSCRIBE_URL}?e=${encodeURIComponent(lead.email)}>`);

  const headers = {
    'List-Unsubscribe': unsubscribe.join(', '),
    'X-LeadFlow-Step': String(stepIndex + 1),
    'X-LeadFlow-Variant': variant
  };
  if (process.env.UNSUBSCRIBE_URL) headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  // Follow-ups reply in the same thread as the previous email.
  if (stepIndex > 0 && prev && prev.messageId && /^re:/i.test(subject)) {
    headers['In-Reply-To'] = prev.messageId;
    headers.References = prev.messageId;
  }

  return {
    from: { name: seq.sender.name, address: seq.sender.email },
    to: lead.email,
    subject,
    text,
    messageId,
    headers,
    variant
  };
}

function toEml(msg, date) {
  const lines = [
    `From: ${encodeHeader(msg.from.name)} <${msg.from.address}>`,
    `To: ${msg.to}`,
    `Subject: ${encodeHeader(msg.subject)}`,
    `Date: ${date.toUTCString()}`,
    `Message-ID: ${msg.messageId}`,
    ...Object.entries(msg.headers).map(([k, v]) => `${k}: ${v}`),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    msg.text
  ];
  return lines.join('\r\n');
}

/* ---------- Commands ---------- */

function markLead(state, email, status) {
  if (!LF.isEmail(email)) fail('Indica un email válido: --mark ana@empresa.es replied');
  if (!STOP_STATUSES.includes(status)) fail(`Estado no válido. Usa: ${STOP_STATUSES.join(', ')}`);
  const key = email.toLowerCase();
  state.leads[key] = Object.assign(state.leads[key] || { step: 0 }, { status, updatedAt: new Date().toISOString() });
  fs.writeFileSync(paths.state, JSON.stringify(state, null, 2));
  if (status === 'unsubscribed' || status === 'bounced') {
    fs.appendFileSync(paths.suppression, `\n${key}`);
    log(`✓ ${key} añadido a la lista de exclusión.`);
  }
  log(`✓ ${key} marcado como "${status}". La secuencia se detiene para este lead.`);
}

async function main() {
  loadEnv(paths.env);
  const state = readJSON(paths.state, { leads: {}, log: [] });
  state.leads = state.leads || {};
  state.log = state.log || [];

  if (args.mark) return markLead(state, String(args.mark), args._[0]);

  const seq = readJSON(paths.sequence);
  if (!Array.isArray(seq.steps) || !seq.steps.length) fail('sequence.json no contiene pasos.');
  if (!seq.sender || !LF.isEmail(seq.sender.email)) fail('sequence.json necesita sender.email.');
  const sending = Object.assign({ dailyLimit: 40, windowStart: 9, windowEnd: 17, days: [1, 2, 3, 4, 5], timezone: 'Europe/Madrid' }, seq.sending);
  const realSend = !!args.send;
  const now = args.now ? new Date(args.now) : new Date();
  if (isNaN(now)) fail('--now no es una fecha válida.');

  log(`\nLeadFlow · ${seq.campaign || 'campaña'} · ${realSend ? 'ENVÍO REAL' : 'simulación (dry run)'}`);
  log('─'.repeat(64));

  // 1. Pre-flight: every step must pass the deliverability checks.
  let blocking = 0;
  seq.steps.forEach((s, i) => {
    const res = LF.checkEmail(s, { isFollowUp: i > 0 });
    const crit = res.checks.filter((c) => c.status === 'critical');
    blocking += crit.length;
    log(`Email ${i + 1}: entregabilidad ${res.score}/100${crit.length ? '  ✕ ' + crit.map((c) => c.label).join(', ') : '  ✓'}`);
  });
  if (blocking && !args.force) fail('Hay comprobaciones bloqueantes. Corrige la secuencia o usa --force.');

  // 2. Sending window.
  const t = zonedParts(now, sending.timezone);
  const inWindow = sending.days.includes(t.weekday) && t.hour >= sending.windowStart && t.hour < sending.windowEnd;
  if (!inWindow && !args.force) {
    log(`\nFuera de la ventana de envío (${sending.windowStart}:00–${sending.windowEnd}:00, ${sending.timezone}). No se envía nada.`);
    log('Usa --force para ignorarla en pruebas.\n');
    return;
  }

  // 3. Leads: validate, de-duplicate, apply suppression list.
  const suppression = fs.existsSync(paths.suppression) ? fs.readFileSync(paths.suppression, 'utf8').split(/\r?\n/) : [];
  const rows = LF.parseCSV(fs.readFileSync(paths.leads, 'utf8'));
  const rep = LF.importLeads(rows, [], suppression);
  log(`\nLeads: ${rep.added.length} válidos · ${rep.duplicate.length} duplicados · ${rep.invalid.length} no válidos · ${rep.suppressed.length} excluidos`);

  // 4. Who is due today?
  const sentToday = state.log.filter((e) => e.day === t.day).length;
  const budget = Math.max(0, Math.min(Number(args.limit) || Infinity, sending.dailyLimit - sentToday));
  const due = [];
  for (const lead of rep.added) {
    const st = state.leads[lead.email] || { step: 0 };
    if (STOP_STATUSES.includes(st.status)) continue;
    if (st.step >= seq.steps.length) continue;
    const step = seq.steps[st.step];
    if (st.step > 0 && daysBetween(st.lastSent, now) < (Number(step.delayDays) || 0)) continue;
    due.push({ lead, st, stepIndex: st.step });
  }
  // Follow-ups first: finishing open conversations beats starting new ones.
  due.sort((a, b) => b.stepIndex - a.stepIndex);
  const batch = due.slice(0, budget);
  log(`Pendientes hoy: ${due.length} · límite diario ${sending.dailyLimit} (ya enviados hoy: ${sentToday}) · en esta ejecución: ${batch.length}\n`);
  if (!batch.length) return log('Nada que enviar.\n');

  // 5. Transport.
  let transport = null;
  if (realSend) {
    let nodemailer;
    try {
      nodemailer = require('nodemailer');
    } catch (e) {
      fail('Falta nodemailer. Ejecuta: npm install');
    }
    for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) if (!process.env[k]) fail(`Falta ${k} en engine/.env (ver .env.example).`);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
    await transport.verify();
  } else {
    fs.mkdirSync(paths.outbox, { recursive: true });
  }

  const minGap = Number(process.env.MIN_DELAY_SECONDS) || 45;
  const maxGap = Number(process.env.MAX_DELAY_SECONDS) || 120;

  // 6. Send.
  let ok = 0;
  for (const [i, item] of batch.entries()) {
    const { lead, st, stepIndex } = item;
    const msg = buildMessage(seq, seq.steps[stepIndex], stepIndex, lead, st);
    const label = `${String(i + 1).padStart(3)}. ${lead.email.padEnd(42)} email ${stepIndex + 1} · ${msg.variant}`;
    try {
      if (realSend) {
        await transport.sendMail(msg);
        state.leads[lead.email] = { step: stepIndex + 1, lastSent: now.toISOString(), messageId: msg.messageId, status: 'active' };
        state.log.push({ day: t.day, at: new Date().toISOString(), email: lead.email, step: stepIndex + 1, variant: msg.variant });
        fs.writeFileSync(paths.state, JSON.stringify(state, null, 2));
      } else {
        const name = `${t.day}_${String(i + 1).padStart(3, '0')}_${lead.email.replace(/[^a-z0-9]+/gi, '-')}.eml`;
        fs.writeFileSync(path.join(paths.outbox, name), toEml(msg, now));
      }
      ok++;
      log(`✓ ${label}  ${msg.subject}`);
    } catch (e) {
      log(`✕ ${label}  ${e.message}`);
    }
    // Human-like pacing between real sends.
    if (realSend && i < batch.length - 1) {
      const wait = Math.round(minGap + Math.random() * (maxGap - minGap));
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }

  log('─'.repeat(64));
  log(realSend
    ? `${ok} emails enviados. Progreso guardado en ${path.relative(process.cwd(), paths.state)}.\n`
    : `${ok} emails generados en ${path.relative(process.cwd(), paths.outbox)}/ (no se ha enviado nada).\n`);
}

main().catch((e) => fail(e.stack || e.message));
