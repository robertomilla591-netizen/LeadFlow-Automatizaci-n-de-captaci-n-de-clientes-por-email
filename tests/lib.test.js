'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const LF = require('../js/lib.js');

const lead = { firstName: 'Marta', company: 'Clínica Alameda', city: '' };
const ctx = { senderName: 'Laura', unsubscribeText: 'Responde «baja».' };

test('render: variables, fallbacks y valores vacíos', () => {
  assert.equal(LF.render('Hola {{first_name}}, {{company}}', lead, ctx), 'Hola Marta, Clínica Alameda');
  assert.equal(LF.render('En {{city|tu zona}}', lead, ctx), 'En tu zona');
  assert.equal(LF.render('Hola {{last_name|}}!', lead, ctx), 'Hola !');
  assert.equal(LF.render('{{sender_name}} · {{unsubscribe}}', lead, ctx), 'Laura · Responde «baja».');
});

test('unknownVariables detecta errores tipográficos', () => {
  assert.deepEqual(LF.unknownVariables('{{first_name}} {{frist_name}}'), ['frist_name']);
});

test('checkEmail bloquea emails sin opción de baja y con spam', () => {
  const bad = LF.checkEmail({ subject: 'OFERTA EXCLUSIVA GRATIS!!!', body: 'Haz clic aquí http://a.es http://b.es http://c.es' });
  const crit = bad.checks.filter((c) => c.status === 'critical').map((c) => c.id);
  assert.ok(crit.includes('opt-out'));
  assert.ok(crit.includes('caps'));
  assert.ok(crit.includes('links'));
  assert.ok(bad.score < 40);

  const good = LF.checkEmail({ subject: 'Una idea para {{company}}', body: 'Hola {{first_name}}, ' + 'texto '.repeat(60) + '{{unsubscribe}}' });
  assert.equal(good.score, 100);
});

test('scoreLead: encaje + interés y casos no contactables', () => {
  const hot = LF.scoreLead({ role: 'Gerente', employees: 20, industry: 'Clínica dental', opens: 3, clicks: 2, status: 'replied' });
  assert.equal(hot.grade, 'A');
  assert.equal(LF.scoreLead({ role: 'CEO', employees: 20, status: 'unsubscribed' }).score, 0);
});

test('parseCSV: comillas, punto y coma y BOM', () => {
  const rows = LF.parseCSV('\uFEFFnombre;empresa\n"Ana";"Clínica ""Sol"", S.L."\n');
  assert.deepEqual(rows, [{ nombre: 'Ana', empresa: 'Clínica "Sol", S.L.' }]);
});

test('importLeads: deduplica, valida y respeta la lista de exclusión', () => {
  const rows = [
    { email: 'a@x.es' }, { email: 'A@X.ES' }, { email: 'no-valido' },
    { email: 'b@bloqueado.es' }, { email: 'c@x.es' }
  ];
  const rep = LF.importLeads(rows, [{ email: 'c@x.es' }], ['@bloqueado.es']);
  assert.equal(rep.added.length, 1);
  assert.equal(rep.duplicate.length, 2);
  assert.equal(rep.invalid.length, 1);
  assert.equal(rep.suppressed.length, 1);
});

test('simulate: embudo coherente y ROI', () => {
  const r = LF.simulate({ leads: 1000, bounceRate: 0, openRate: 50, replyRate: 10, positiveRate: 50, meetingRate: 50, closeRate: 50, dealValue: 1000, monthlyCost: 1000 });
  const v = Object.fromEntries(r.stages.map((s) => [s.key, s.value]));
  assert.equal(v.replied, 100);
  assert.equal(v.clients, 12.5);
  assert.equal(r.revenue, 12500);
  assert.equal(r.roi, 11.5);
});

test('abTest: prueba z de dos proporciones', () => {
  const sig = LF.abTest({ sent: 400, conversions: 200 }, { sent: 400, conversions: 240 });
  assert.equal(sig.winner, 'B');
  assert.ok(sig.pValue < 0.01);
  const ns = LF.abTest({ sent: 100, conversions: 50 }, { sent: 100, conversions: 52 });
  assert.equal(ns.significant, false);
  assert.ok(Math.abs(LF.normCdf(1.96) - 0.975) < 1e-3);
});

test('scheduleDays acumula los retrasos', () => {
  assert.deepEqual(LF.scheduleDays([{ delayDays: 0 }, { delayDays: 3 }, { delayDays: 4 }]), [0, 3, 7]);
});
