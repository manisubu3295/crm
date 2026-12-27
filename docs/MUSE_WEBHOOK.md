# Muse WhatsApp reply webhook

The CRM hosts the receiver, so Muse does not need to expose a public receiver URL. Configure the CRM outbound webhook target as:

```text
https://crm.aadhiraiinnovations.com/webhooks/chella-whatsapp-reply
```

This endpoint is outside `/api/v1` API-key authentication. It verifies `X-Aadhirai-Signature` as HMAC-SHA256 of the exact raw JSON request body, using `CHELLA_WEBHOOK_SECRET`, then stores the event by its UUID `event_id`. Duplicate event IDs return HTTP 200 without creating another row. Invalid signatures return 401; malformed events return 400.

## Configure the shared signing secret

Generate a random secret on the server (do not put it in chat):

```bash
openssl rand -hex 32
```

Put the value in `.env.production` as `CHELLA_WEBHOOK_SECRET=<secret>`, and use the same value in the CRM webhook's **Webhook secret** field. Use the exact same secret in both places. Rebuild/restart the app with the production env file so the setting reaches the container:

```bash
docker compose --env-file .env.production up -d --build app
```

Create an outbound webhook in **Webhooks & API → Outbound Webhooks** with the target URL above and the `whatsapp.reply.received` event. The webhook can then POST back to the receiver, which stores the event and responds 200.

## Read and acknowledge events

Create a CRM API key with `webhooks:read` and `webhooks:process` scopes. Keep its value secret.

```http
GET /api/v1/webhooks/chella-whatsapp-reply/events?status=pending
Authorization: Bearer <API_KEY>
```

The response contains `data`, an array of event records with `event_id`, `event_type`, `payload`, `status`, `received_at`, and `processed_at`. Pending events are returned oldest first. The `limit` query parameter is optional and defaults to 100 (maximum 200).

After handling an event:

```http
POST /api/v1/webhooks/chella-whatsapp-reply/events/{event_id}/processed
Authorization: Bearer <API_KEY>
```

The acknowledgement is idempotent. The API key is used only to read/acknowledge stored events; it is never included in webhook delivery requests. No phone number or API key is included in the event payload.

## Example stored payload

```json
{
  "event": "whatsapp.reply.received",
  "event_id": "unique-uuid",
  "event_type": "whatsapp.reply.received",
  "occurred_at": "2026-12-27T10:07:13.000Z",
  "lead": {
    "id": "lead-uuid",
    "company_name": "SVS Transport",
    "product_interest": "Custom Software",
    "stage": "replied",
    "city": "Muthupet"
  },
  "message": {
    "id": "provider-message-id",
    "channel": "whatsapp",
    "body": "Tell me about Pharmacy Billing Software",
    "received_at": "2026-12-27T04:37:13.000Z"
  }
}
```
