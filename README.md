# LeadFlow · Automatización de captación de clientes por email

**Sistema para automatizar la prospección B2B por email: secuencias con test A/B, puntuación de leads, control de entregabilidad, simulador de conversión y un motor de envío real en Node.js.**

🔗 **Demo:** `https://github.com/robertomilla591-netizen/LeadFlow-Automatizaci-n-de-captaci-n-de-clientes-por-email.git`

![Panel de campaña](docs/panel.png)

---

## El problema

Muchas empresas captan clientes por email de forma manual: copian y pegan mensajes, olvidan seguimientos, no saben qué asunto funciona mejor y acaban con el dominio en spam. LeadFlow convierte ese proceso en un **sistema medible y escalable**:

1. **Leads limpios:** importación de CSV con validación, deduplicación y lista de exclusión.
2. **Secuencias automáticas:** cuatro emails con seguimientos que se detienen solos si el lead responde, se da de baja o rebota.
3. **Optimización continua:** test A/B con significación estadística y puntuación de leads para priorizar a los más calientes.
4. **Entregabilidad y cumplimiento:** revisión antispam antes de enviar, límites diarios, calentamiento de buzones y RGPD/LSSI.
5. **Previsión:** simulador que traduce las tasas de conversión en reuniones, clientes, ingresos y ROI.

> La demo usa una empresa ficticia (*Kora*, software de reservas para clínicas) y **datos simulados**.

## Funcionalidades

### Constructor de secuencias
![Secuencia](docs/secuencia.png)

- Emails con retraso configurable ("enviar si no hay respuesta tras N días") y vista de calendario (día 0, 3, 7, 12).
- **Variables de personalización** con valores por defecto: `{{first_name|}}`, `{{city|tu zona}}`, `{{company}}`…
- **Asunto A/B** por email. El reparto es estable: cada lead ve siempre la misma variante.
- **Vista previa real** con los datos de cualquier lead.
- **Revisión de entregabilidad** (0–100): longitud, mayúsculas, palabras de riesgo, enlaces, personalización, variables mal escritas y presencia del enlace de baja.
- Exportación a `sequence.json` para el motor de envío.

### Leads y puntuación
![Leads](docs/leads.png)

- Búsqueda, filtros por estado y grado, y ordenación por puntuación, empresa o actividad.
- **Puntuación transparente** de encaje + interés (cargo, tamaño, sector, aperturas, clics y respuestas), con el desglose de cada punto.
- Ficha del lead con cambio de estado y vista previa del **próximo email** que recibirá.
- Importación y exportación CSV con detección de `,` o `;`, cabeceras en español o inglés y un informe de importados, duplicados, inválidos y excluidos.

### Simulador de conversión y ROI
![Simulador](docs/simulador.png)

Embudo esperado (entregados → respuestas → reuniones → clientes), ingresos, coste por reunión y ROI. Además, el bloque **"Dónde está la palanca"** calcula qué tasa conviene mejorar primero.

### Envío y cumplimiento
![Envío](docs/envio.png)

Capacidad diaria por buzón, ventana horaria, plan de calentamiento, checklist SPF/DKIM/DMARC y lista de exclusión, con las bases legales de RGPD y LSSI.

## Motor de envío (Node.js)

`engine/send.js` ejecuta la secuencia exportada contra un CSV de leads. Está pensado para programarse varias veces al día (cron, Programador de tareas, GitHub Actions o n8n), y en cada ejecución envía solo lo que toca:

```bash
npm install                         # instala nodemailer
npm run send:dry -- --force         # simulación: genera .eml en engine/outbox/
npm run send                        # envío real por SMTP (configura engine/.env)
node engine/send.js --mark ana@empresa.es replied   # detiene la secuencia para ese lead
```

```
LeadFlow · Clínicas España — T4 · simulación (dry run)
────────────────────────────────────────────────────────────────
Email 1: entregabilidad 100/100  ✓
...
Leads: 6 válidos · 1 duplicados · 1 no válidos · 1 excluidos
Pendientes hoy: 6 · límite diario 40 (ya enviados hoy: 0) · en esta ejecución: 6

✓   1. marta.ruiz@clinicadentalalameda.example    email 1 · B  ¿Cuántas citas se pierden al mes en Clínica Dental Alameda?
✓   5. lucia.torres@centromedicoolivo.example     email 1 · A  Centro Médico Olivo: menos huecos en la agenda
```

Qué hace en cada ejecución:
- **Revisión previa:** no envía si algún email tiene problemas bloqueantes (p. ej. falta el enlace de baja).
- Respeta la **ventana de envío** y los días laborables en la zona horaria configurada, además del **límite diario**.
- Valida, deduplica y aplica la **lista de exclusión**.
- Da prioridad a los seguimientos y respeta los días de espera entre emails.
- Envía los seguimientos en el **mismo hilo** (`In-Reply-To` / `References`).
- Añade las cabeceras **`List-Unsubscribe`** y `List-Unsubscribe-Post` (baja en un clic).
- Introduce **pausas aleatorias** entre envíos para un ritmo humano.
- Guarda el progreso por lead en `engine/data/state.json`. Las bajas y los rebotes pasan solos a la lista de exclusión.

Compatible con cualquier SMTP: Google Workspace, Microsoft 365, Brevo, Amazon SES, Mailgun…

## Metodología

La estrategia completa (perfil de cliente ideal, infraestructura, estructura de la secuencia, copy, test A/B, métricas de referencia, gestión de respuestas y marco legal) está en **[docs/PLAYBOOK.md](docs/PLAYBOOK.md)**.

## Aspectos técnicos

- **Sin dependencias en el panel:** HTML, CSS y JavaScript nativos, con gráficos SVG propios.
- **Lógica compartida:** `js/lib.js` funciona en el navegador y en Node (UMD), así que el panel y el motor aplican exactamente las mismas reglas.
- **Tests:** `npm test` ejecuta 9 tests con `node:test` sobre plantillas, entregabilidad, puntuación, CSV, importación, simulación, test A/B y calendario.
- **Gráficos accesibles:** tooltips al pasar el ratón y con teclado (flechas), vista en tabla, colores validados para daltonismo y estados siempre con icono + texto.
- **Accesibilidad:** navegación por teclado, `aria-current`, `aria-sort`, panel lateral modal con `Escape` y `prefers-reduced-motion`.
- **Seguridad:** todo el contenido se escapa antes de renderizar. Las credenciales SMTP van en `.env`, que está fuera del repositorio.
- **Responsive:** de escritorio a móvil.

```
├── index.html            Panel
├── css/app.css
├── js/
│   ├── lib.js            Lógica compartida (navegador + Node)
│   ├── data.js           Datos de demostración (generador con semilla)
│   ├── charts.js         Gráficos SVG con tooltips
│   └── app.js            Vistas del panel
├── engine/
│   ├── send.js           Motor de envío por SMTP
│   ├── .env.example
│   └── data/             leads.csv · sequence.json · suppression.txt
├── tests/lib.test.js
└── docs/                 Playbook y capturas
```

## Uso local

```bash
npx serve .      # o simplemente abre index.html en el navegador
npm test
```

## Publicar en GitHub Pages

**Settings → Pages → Deploy from a branch → `main` / `(root)`.**

---

## English summary

**LeadFlow** automates B2B client acquisition by email. It combines a dashboard with a Node.js sending engine:

- **Sequences:** delays, personalisation variables and A/B subjects, with a live preview and a 0–100 pre-send deliverability check.
- **Leads:** transparent lead scoring (fit + intent), plus CSV import with validation, deduplication and a suppression list.
- **Optimisation:** A/B significance testing with a two-proportion z-test, and a conversion and ROI simulator that shows which lever to improve first.
- **Compliance:** sending windows, daily limits, a mailbox warm-up plan, SPF/DKIM/DMARC tracking, one-click unsubscribe and GDPR/LSSI rules.
- **Sending engine:** a real SMTP engine with throttling, threaded follow-ups and per-lead state, built on logic shared with the dashboard and covered by unit tests.

Demo data is simulated; the brand is fictional.

## Licencia

MIT. Consulta [LICENSE](LICENSE).
