# Aadhirai CRM API (for Chella)

| Item | Value |
|---|---|
| CRM login | `https://crm.aadhiraiinnovations.com/login` (after deployment) |
| API base URL | `https://crm.aadhiraiinnovations.com/api/v1` (after deployment) |
| OpenAPI file | `GET /api/v1/openapi.json` |
| Authentication | `Authorization: Bearer <API_KEY>` |
| WhatsApp provider | Meta WhatsApp Business Cloud API |

Never put a real key or webhook secret in this file or in chat.

## Keys and scopes

Create keys in **Outreach → API Keys**. A key is shown once; only its hash is stored.

`leads:read`, `leads:write`, `activities:write`, `tasks:write`, `messages:draft`, `messages:approve`, `messages:send_approved`

`messages:approve` is off by default. Only grant it to a trusted agent such as Muse when you want it to approve its own drafts. Add `messages:send_approved` as well to let the agent send immediately; the approve endpoint accepts `{"send_now":true}` and requires an `Idempotency-Key`. Without `messages:approve`, a CRM user must approve the message first.

## Rules the API enforces

- Creating or importing a lead sends nothing. Leads created by the API are also excluded from automation, campaigns, reminders and the chatbot.
- A message is sent only after that exact text is approved. Editing it needs a new approval.
- `do_not_contact` and `opt_out` leads are refused on every send path. The API can set these flags but cannot clear them.
- Dates are ISO 8601 with timezone. Numbers are stored as E.164; a bare 10-digit mobile is treated as Indian.
- Limit: 120 requests per minute per key.

## Going live

1. Deploy over HTTPS. Set `META_APP_SECRET` and `META_VERIFY_TOKEN` on the server.
2. Save WhatsApp credentials in **Settings → Integrations**.
3. In Meta's dashboard, point the WhatsApp webhook at `https://<crm-domain>/api/webhooks/whatsapp` and subscribe to `messages`.
4. Create the API key and webhook under **Outreach**.
5. Try the test lead, then turn **Test mode** off and **Outbound sending** on.

## Test mode

**Outreach → Sending**: test mode is on by default, so every send is simulated (`"simulated": true`, `"provider": "simulator"`). "Create / open" makes a sandbox lead (`is_test: true`) whose messages stay simulated even after test mode is off.

## Examples

```bash
BASE=https://crm.aadhiraiinnovations.com/api/v1
AUTH="Authorization: Bearer $CRM_API_KEY"
```

### Health

```bash
curl "$BASE/health" -H "$AUTH"
```
```json
{ "ok": true, "status": "ok", "version": "1.0.0", "time": "2026-12-26T20:30:00+05:30",
  "test_mode": true, "sending_enabled": false,
  "providers": { "whatsapp": { "provider": "Meta WhatsApp Business Cloud API", "connected": false } } }
```

### Create a lead

```bash
curl -X POST "$BASE/leads" -H "$AUTH" -H "Content-Type: application/json" -H "Idempotency-Key: lead-001" \
  -d '{"company_name":"Sri Murugan Medicals","contact_name":"Ravi","whatsapp_number":"+918508716957","product_interest":"Medora+","city":"Salem","priority":"high"}'
```
```json
{ "ok": true, "data": { "id": "<lead_id>", "stage": "new_lead", "phone": "+918508716957" } }
```
Duplicate (HTTP 409):
```json
{ "ok": false, "code": "DUPLICATE_LEAD", "message": "A matching lead already exists", "existing_lead_id": "<lead_id>" }
```

### Import

```bash
curl -X POST "$BASE/leads/import" -H "$AUTH" -H "Content-Type: application/json" \
  -d '{"update_existing":false,"leads":[{"company_name":"Anbu Pharmacy","phone":"9840012345","product_interest":"Medora+"},{"company_name":"No number"}]}'
```
```json
{ "ok": true, "data": { "created": 1, "updated": 0, "skipped": 0, "failed": 1, "messages_sent": 0,
  "results": [{ "row": 0, "result": "created", "lead_id": "<lead_id>" }],
  "errors": [{ "row": 1, "code": "VALIDATION_ERROR", "errors": [{ "field": "phone", "message": "phone or whatsapp_number is required" }] }] } }
```

### Draft

```bash
curl -X POST "$BASE/leads/<lead_id>/messages/draft" -H "$AUTH" -H "Content-Type: application/json" \
  -d '{"channel":"whatsapp","template_name":"demo_invite","language":"en","template_variables":["Ravi"],"body":"Hi Ravi, shall we book a Medora+ demo?"}'
```
```json
{ "ok": true, "data": { "message_id": "<message_id>", "status": "pending_approval", "content_hash": "<hash>" } }
```

### Approve

In the CRM: **Outreach → Approvals**. By API (needs `messages:approve`):

```bash
curl -X POST "$BASE/messages/<message_id>/approve" -H "$AUTH" -H "Content-Type: application/json" -d '{}'
```
Add `"send_now": true` to send at once; that also needs `messages:send_approved` and an `Idempotency-Key`.

### Send

```bash
curl -X POST "$BASE/messages/<message_id>/send" -H "$AUTH" -H "Idempotency-Key: send-001"
```
```json
{ "ok": true, "data": { "message_id": "<message_id>", "status": "sent", "simulated": true, "provider": "simulator" } }
```

Refusal codes: `NOT_APPROVED`, `LEAD_SUPPRESSED`, `SENDING_DISABLED`, `DAILY_LIMIT_REACHED`, `TEMPLATE_REQUIRED`, `PROVIDER_NOT_CONNECTED`, `NOT_DUE`, `NO_DESTINATION`, `PROVIDER_ERROR`.

## Webhooks to Chella

Events: `lead.created`, `lead.updated`, `lead.stage_changed`, `message.approved`, `message.sent`, `message.delivered`, `message.failed`, `message.reply_received`, `task.due`, `task.completed`.

```json
{ "event_id": "<uuid>", "event_type": "message.sent", "occurred_at": "2026-12-26T20:30:00+05:30", "lead_id": "<lead_id>", "message_id": "<message_id>" }
```

Verify `X-CRM-Signature: sha256=<hex>`, the HMAC-SHA256 of the raw body using the signing secret. Ignore an `event_id` you have already handled.

## Limitations

- `scheduled_for` does not send by itself. It only stops an earlier send; call send when due.
- A failed send is not retried. A timeout can mean the message was delivered, so check before drafting again.
- For template messages WhatsApp sends Meta's approved template text with your variables. `body` is only the preview, so keep it matching. Only body variables are supported (no header or button variables).
- Incoming replies and delivery receipts are handled for WhatsApp only, not SMS or email.
- MSG91 SMS needs a registered (DLT) template in the MSG91 account; free text may be rejected.
- Without Redis, a webhook is tried once. With Redis, five times with back-off.
- Stages `qualified`, `interested` and `payment` from the existing CRM can also appear in `stage`.
