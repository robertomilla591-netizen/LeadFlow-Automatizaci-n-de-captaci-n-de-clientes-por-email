# Playbook · Captación de clientes por email (B2B)

Metodología que sigue LeadFlow y que aplico al montar un sistema de captación por email para una empresa. Las cifras son **rangos orientativos** del sector y deben validarse con los datos de cada caso.

---

## 1. Antes de escribir un solo email

**Perfil de cliente ideal (ICP).** Sector, tamaño, país, cargo que decide y problema concreto que resolvemos. En la demo: clínicas de 10–50 empleados en España; deciden gerencia o dirección; el problema son las citas perdidas.

**Construcción de la lista.**
- Fuentes: LinkedIn Sales Navigator, Apollo, ferias del sector, formularios propios y referidos.
- Verificar los emails antes de enviar (ZeroBounce, NeverBounce o similar). Un rebote > 2 % daña el dominio.
- Deduplicar y cruzar siempre con la **lista de exclusión** (bajas, clientes actuales, competidores).

**Segmentación.** Una secuencia por segmento (sector × cargo). Un mensaje genérico para todos rinde menos que tres mensajes específicos.

## 2. Infraestructura y entregabilidad

| Elemento | Por qué importa |
| --- | --- |
| **Dominio secundario** (p. ej. `kora-mail.com`) | Protege el dominio principal si algo sale mal. |
| **SPF, DKIM y DMARC** | Gmail y Yahoo los exigen desde 2024 para remitentes de volumen. Sin ellos, el email va a spam. |
| **Baja en un clic** (`List-Unsubscribe-Post`) | Requisito de Gmail y Yahoo para remitentes masivos. El motor de LeadFlow lo añade. |
| **Calentamiento de 3–4 semanas** | Subir de ~10 a ~40 emails por buzón y día de forma gradual. |
| **Varios buzones** | Escalar con más buzones, no con más volumen por buzón. |
| **Ventana y ritmo humanos** | Horario laboral, días laborables y pausas aleatorias entre envíos. |
| **Texto plano, 0–1 enlaces** | Menos señales de marketing masivo y más tasa de entrada en la bandeja principal. |

**Umbrales de alerta:** rebote > 2 %, quejas de spam > 0,1 % (Google fija 0,3 % como límite máximo) o caída brusca de aperturas. Si salta alguno, hay que pausar y revisar.

## 3. Estructura de la secuencia

| Paso | Día | Objetivo | Claves |
| --- | --- | --- | --- |
| 1 · Primer contacto | 0 | Relevancia | Problema concreto del sector, prueba social breve y una pregunta fácil de responder. |
| 2 · Seguimiento | +3 | Recordatorio | Mismo hilo ("Re:"), más corto y con un dato nuevo (coste del problema). |
| 3 · Caso | +4 | Credibilidad | Historia de un cliente parecido: antes, cambio y resultado. |
| 4 · Cierre | +5 | Respuesta | "¿Cierro el tema?". Libera presión y suele generar respuestas. |

**Reglas de copy:**
- 50–125 palabras. Una sola llamada a la acción.
- El asunto parece escrito por una persona: minúsculas, sin emojis ni signos de exclamación.
- La personalización va más allá del nombre: ciudad, sector y un dato del negocio.
- La primera línea habla del lead, no de nosotros.
- Siempre una forma clara de darse de baja.

## 4. Puntuación de leads

Se suman dos dimensiones, y el detalle es visible en cada lead:

- **Encaje** (quién es): cargo con capacidad de decisión, tamaño ideal y sector prioritario.
- **Interés** (qué ha hecho): aperturas, clics y respuestas.

Los leads **A (70+)** pasan a ventas o reciben un seguimiento personal por LinkedIn o teléfono. Los **B** siguen en la secuencia. Los **C** se nutren con contenido o se descartan.

## 5. Test A/B con rigor

- Una variable cada vez (asunto, primera línea o llamada a la acción).
- Reparto estable 50/50 por lead: LeadFlow usa un hash del email, así que cada lead ve siempre la misma variante.
- Solo se declara ganadora una variante con **p < 0,05** (prueba z de dos proporciones) y un mínimo de ~200 envíos por variante.
- **Ojo con la tasa de apertura:** desde la Protección de Privacidad de Mail de Apple (MPP), las aperturas están infladas. Para decidir, es mejor medir la **tasa de respuesta** y la de **respuestas positivas**.

## 6. Métricas y referencias

| Métrica | Saludable | Revisar |
| --- | --- | --- |
| Rebote | < 2 % | > 3 % |
| Respuesta | 3–8 % | < 1 % |
| Respuestas positivas / respuestas | 30–50 % | < 20 % |
| Reunión / respuesta positiva | 50–70 % | < 30 % |
| Quejas de spam | < 0,1 % | > 0,3 % |

El **simulador** de LeadFlow traduce estas tasas a reuniones, clientes, ingresos y ROI, y señala qué palanca mejorar primero.

## 7. Gestión de respuestas e integración

1. Clasificar las respuestas: interesado, más adelante, no interesado, baja y fuera de la oficina.
2. **Interesado:** responder en menos de 1 hora laborable y crear la oportunidad en el CRM (HubSpot, Pipedrive…).
3. **Baja:** se añade de inmediato a la lista de exclusión y se detiene toda comunicación.
4. Automatizar el traspaso con webhooks o n8n/Make: respuesta → CRM → aviso a ventas por Slack o email.

## 8. Marco legal (España / UE)

- **RGPD art. 6.1.f — interés legítimo** para prospección B2B a direcciones profesionales, con la ponderación documentada.
- **LSSI art. 21:** identificación del remitente y un medio sencillo y gratuito para oponerse.
- Informar del origen de los datos cuando se solicite (art. 14 RGPD).
- No usar direcciones personales ni listas compradas sin base legal.

*Nota: esto es una guía operativa, no asesoramiento jurídico.*
