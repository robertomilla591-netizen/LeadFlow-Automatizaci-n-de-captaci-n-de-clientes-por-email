/**
 * LeadFlow — demo workspace
 * Fictional company "Kora" (appointment software for clinics) prospecting
 * clinics in Spain. All people, companies and metrics are generated with a
 * seeded PRNG: they are simulated, not real.
 */
(function () {
  'use strict';

  const LF = window.LF;
  const rand = LF.rng(20261207);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const between = (a, b) => Math.round(a + rand() * (b - a));

  const FIRST = ['Lucía', 'Javier', 'Marta', 'Carlos', 'Elena', 'Pablo', 'Sara', 'Diego', 'Nuria', 'Álvaro', 'Irene', 'Raúl', 'Paula', 'Andrés', 'Clara', 'Hugo', 'Laura', 'Sergio', 'Ana', 'Miguel', 'Carmen', 'Iván', 'Beatriz', 'Óscar'];
  const LAST = ['García', 'Romero', 'Navarro', 'Torres', 'Ruiz', 'Molina', 'Ortega', 'Delgado', 'Castro', 'Rubio', 'Serrano', 'Morales', 'Iglesias', 'Medina', 'Garrido', 'Cortés', 'Lozano', 'Vidal'];
  const TYPES = [
    ['Clínica dental', 'Clínica Dental'],
    ['Centro de estética', 'Centro de Estética'],
    ['Fisioterapia', 'Fisioterapia'],
    ['Clínica veterinaria', 'Clínica Veterinaria'],
    ['Centro médico', 'Centro Médico'],
    ['Psicología', 'Gabinete de Psicología']
  ];
  const NAMES = ['Alameda', 'Mediterránea', 'Vitalia', 'Nova', 'Del Sol', 'Arenal', 'Lumen', 'Bahía', 'Albor', 'Siena', 'Olivo', 'Duna', 'Ribera', 'Cierzo', 'Aura', 'Montaña', 'Brisa', 'Faro'];
  const CITIES = ['Madrid', 'Barcelona', 'Valencia', 'Sevilla', 'Málaga', 'Bilbao', 'Zaragoza', 'Alicante', 'Murcia', 'Granada', 'Valladolid', 'Palma'];
  const ROLES = ['Gerente', 'Directora médica', 'Director', 'Propietaria', 'Responsable de marketing', 'Recepción', 'Coordinador clínico', 'CEO', 'Socio fundador', 'Administración'];
  const SOURCES = ['LinkedIn Sales Navigator', 'Formulario web', 'Feria Expodental', 'Base de datos Apollo', 'Referido'];
  const STATUS_POOL = ['new', 'new', 'in_sequence', 'in_sequence', 'in_sequence', 'in_sequence', 'opened', 'opened', 'opened', 'replied', 'meeting', 'not_interested', 'unsubscribed', 'bounced'];

  const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');

  const today = new Date();
  today.setHours(10, 0, 0, 0);
  const daysAgo = (n) => new Date(today.getTime() - n * 86400000).toISOString();

  const leads = [];
  const usedCompanies = new Set();
  while (leads.length < 48) {
    const [industry, prefix] = pick(TYPES);
    const company = `${prefix} ${pick(NAMES)}`;
    if (usedCompanies.has(company)) continue;
    usedCompanies.add(company);
    const firstName = pick(FIRST);
    const lastName = pick(LAST);
    const status = pick(STATUS_POOL);
    const engaged = ['opened', 'replied', 'meeting', 'not_interested'].includes(status);
    const step = status === 'new' ? 0 : between(1, 4);
    leads.push({
      id: 'l' + (leads.length + 1),
      firstName,
      lastName,
      email: `${slug(firstName)}.${slug(lastName)}@${slug(company)}.example`,
      company,
      role: pick(ROLES),
      industry,
      city: pick(CITIES),
      employees: pick([4, 7, 12, 18, 25, 34, 45, 60, 85, 140]),
      source: pick(SOURCES),
      status,
      step,
      opens: engaged ? between(1, 5) : status === 'in_sequence' ? between(0, 1) : 0,
      clicks: engaged && rand() > 0.5 ? between(1, 2) : 0,
      lastActivity: status === 'new' ? null : daysAgo(between(0, 20))
    });
  }

  /* 30 days of campaign activity (simulated). */
  const daily = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 86400000);
    const weekend = d.getDay() === 0 || d.getDay() === 6;
    const ramp = Math.min(1, (30 - i) / 14); // mailbox warm-up
    const sent = weekend ? 0 : Math.round((40 + rand() * 25) * (0.45 + 0.55 * ramp));
    const opened = Math.round(sent * (0.48 + rand() * 0.16));
    const replied = Math.round(sent * (0.035 + rand() * 0.035));
    daily.push({ date: d.toISOString().slice(0, 10), sent, opened, replied });
  }

  window.LF.demo = {
    settings: {
      campaign: 'Clínicas España — T4',
      senderName: 'Laura Martín',
      senderCompany: 'Kora',
      senderEmail: 'laura@kora.example',
      unsubscribeText: 'Si prefieres no recibir más correos míos, responde «baja» y no volveré a escribirte.',
      mailboxes: 3,
      dailyLimit: 40,
      windowStart: 9,
      windowEnd: 17,
      days: [1, 2, 3, 4, 5],
      timezone: 'Europe/Madrid',
      dns: { spf: true, dkim: true, dmarc: false, tracking: false, warmup: true },
      suppression: 'competidor@ejemplo.example\n@dominio-bloqueado.example'
    },

    sequence: [
      {
        id: 's1',
        delayDays: 0,
        subject: '{{company}}: menos huecos en la agenda',
        subjectB: '¿Cuántas citas se pierden al mes en {{company}}?',
        body:
          'Hola {{first_name|}},\n\n' +
          'En las clínicas con las que trabajamos en {{city|tu zona}}, entre un 15 y un 20 % de las citas acaban en ausencia o se cancelan a última hora. Casi siempre por lo mismo: el recordatorio llega tarde o no llega.\n\n' +
          '{{sender_company}} envía recordatorios automáticos por WhatsApp y email, y permite al paciente reprogramar en un clic. La Clínica Dental Arenal redujo sus ausencias un 38 % en tres meses.\n\n' +
          '¿Te encaja una llamada de 15 minutos la semana que viene para ver si tendría sentido en {{company}}?\n\n' +
          'Un saludo,\n{{sender_name}}\n\n{{unsubscribe}}'
      },
      {
        id: 's2',
        delayDays: 3,
        subject: 'Re: {{company}}: menos huecos en la agenda',
        subjectB: '',
        body:
          'Hola {{first_name|}},\n\n' +
          'Te escribo de nuevo por si el anterior se quedó enterrado en la bandeja.\n\n' +
          'Una idea rápida: si cada ausencia en {{company}} cuesta unos 60 €, recuperar solo dos citas a la semana son más de 6.000 € al año.\n\n' +
          '¿Te mando un vídeo de 2 minutos con cómo funciona?\n\n' +
          '{{sender_name}}\n\n{{unsubscribe}}'
      },
      {
        id: 's3',
        delayDays: 4,
        subject: 'Cómo lo hizo la Clínica Arenal',
        subjectB: '',
        body:
          'Hola {{first_name|}},\n\n' +
          'La Clínica Arenal tenía un problema parecido al de muchos centros de {{industry|tu sector}}: recepción saturada de llamadas para confirmar citas.\n\n' +
          'En seis semanas automatizaron confirmaciones y lista de espera. Hoy recepción dedica esas horas a atender a los pacientes en persona.\n\n' +
          'Si quieres, te enseño en 15 minutos cómo quedaría con vuestra agenda.\n\n' +
          '{{sender_name}}\n{{sender_company}}\n\n{{unsubscribe}}'
      },
      {
        id: 's4',
        delayDays: 5,
        subject: '¿Cierro el tema?',
        subjectB: '',
        body:
          'Hola {{first_name|}},\n\n' +
          'No he sabido de ti, así que entiendo que ahora no es prioridad para {{company}}. Es totalmente normal.\n\n' +
          '¿Te parece bien que te escriba de nuevo dentro de tres meses? Si la respuesta es no, con una palabra me basta.\n\n' +
          'Gracias por tu tiempo,\n{{sender_name}}\n\n{{unsubscribe}}'
      }
    ],

    abResult: {
      a: { sent: 412, conversions: 201 },
      b: { sent: 408, conversions: 236 }
    },

    simulation: {
      leads: 1000,
      bounceRate: 3,
      openRate: 55,
      replyRate: 6,
      positiveRate: 40,
      meetingRate: 60,
      closeRate: 25,
      dealValue: 1800,
      monthlyCost: 1200
    },

    leads,
    daily
  };
})();
