# WhatsApp notifications for employees

Employees receive a WhatsApp message when:

| Event | Trigger | Template |
|---|---|---|
| Salaries paid | Pagat → month → **Pagat u paguan** (date) | `pagapro_salary_paid` |
| Leave approved | Pushimet → Mirato (single or bulk) | `pagapro_leave_approved` |
| Leave rejected | Pushimet → Refuzo | `pagapro_leave_rejected` |

All companies send from **one PagaPRO WhatsApp number**. Every message starts
with the employer's name (trade name, else legal name), so the employee knows
who is writing. Messages never contain amounts.

## Who receives a message

All three must hold, otherwise the outbox row is written as `SKIPPED` with the
reason, so HR can see who was not told:

1. Company switch **Konfigurime → Njoftimet → Për punonjësit → Njoftime me WhatsApp** is on (off by default).
2. The employee's consent is recorded on the profile (**Njoftime WhatsApp → Shëno pëlqimin**). The employer collects consent from the employee; PagaPRO stores the date and who recorded it (audit row `WHATSAPP_CONSENT_RECORDED` / `_WITHDRAWN`).
3. The phone number is a mobile number. `toWhatsAppNumber` turns free text into E.164: `044 123 456` → `+38344123456`; Kosovo landlines (`038 …`) are rejected; foreign numbers with a country code are accepted.

## Flow

```
action (salary paid / leave decided)
  → queueEmployeeWhatsApp()        one row per employee in notification_outbox
                                   (PENDING or SKIPPED; dedupeKey = one message per event + person)
  → after(): processWhatsAppOutbox({ companyId })   sends right after the response
  → /api/cron/whatsapp-outbox (daily 06:45 UTC)    retries and leftovers
```

- **Idempotent:** `dedupeKey` is unique (`salary_paid:<payrollId>:<employeeId>`, `leave_approved:<leaveId>`). Changing the paid date or pressing the button again sends nothing new.
- **Claiming:** a row is claimed with a conditional update before sending, so the immediate run and the cron cannot both send it.
- **Retries:** timeouts, 429 and 5xx retry after 1, 5, 30 and 120 minutes (5 attempts). Template, number or permission errors fail at once (`FAILED`, error in `lastError`).
- **Best effort:** a queueing failure is logged and never blocks the payroll or leave action.
- Code: `src/modules/notifications/` (phone, templates, sender, queue, processor), `src/modules/payroll/salary-payment/`.

## Sender

`getWhatsAppSender()` picks:

- **Test sender** (default): sends nothing, logs `[pagapro] whatsapp(fake) → +383…: <text>` and marks the row `SENT`. Use it until Meta is connected.
- **Meta Cloud API**: when both `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` are set. Calls `POST https://graph.facebook.com/v23.0/<phone-number-id>/messages` with a template message.

**In production the test sender is never used:** until both variables are set, nothing is queued (the company switch can be on; the payroll strip simply does not mention WhatsApp). In local development (`npm run dev`) the test sender runs. Vercel preview builds count as production.

## Meta setup checklist (PagaPRO's side)

1. Meta Business portfolio for PagaPRO; complete **business verification** (raises the sending limit from ~250 to ~1,000 people a day).
2. A dedicated phone number that can receive an SMS or call once (not a personal number, not used in the WhatsApp app). Display name: **PagaPRO**.
3. Create a WhatsApp Business Account and an app; generate a **permanent (system user) access token** with `whatsapp_business_messaging`.
4. Submit the three templates below (category **Utility**, language **Albanian (sq)**). Names must match exactly.
5. Set `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` in Vercel (Production). Allow `graph.facebook.com` outbound where needed.
6. Pilot with one company and two or three consenting employees.

### Templates to submit

**`pagapro_salary_paid`**

> {{1}}: Paga juaj për {{2}} u pagua më {{3}}. Njoftim automatik nga PagaPRO.

Sample: `Driloni Sportswear` · `dhjetor 2026` · `10.01.2027`

**`pagapro_leave_approved`**

> {{1}}: Kërkesa juaj për {{2}} ({{3}}) u miratua. Njoftim automatik nga PagaPRO.

Sample: `Driloni Sportswear` · `pushim vjetor` · `11–12 jan 2027`

**`pagapro_leave_rejected`**

> {{1}}: Kërkesa juaj për {{2}} ({{3}}) nuk u miratua. Për arsyen, drejtohuni te punëdhënësi. Njoftim automatik nga PagaPRO.

Sample: `Driloni Sportswear` · `pushim vjetor` · `11–12 jan 2027`

The texts live in `src/modules/notifications/whatsapp/templates.ts`; if Meta asks for wording changes, update both.

## Not built yet

- Delivery receipts (Meta webhook → delivered / read / failed per message).
- A per-employee message history on the profile and a company-wide delivery report.
- Employee self-service opt-out by replying "STOP".
