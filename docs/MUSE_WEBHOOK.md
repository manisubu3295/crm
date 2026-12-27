# Muse WhatsApp reply webhook

Configure this from **CRM → Webhooks & API → Outbound Webhooks**. Create a webhook for `whatsapp.reply.received`, enter Muse's HTTPS URL, and paste the shared secret Muse provided. The subscription can be paused or resumed from the webhook card. The Test button sends a signed sample through the normal delivery queue.

Every reply webhook sends JSON with `event`, `event_id`, `occurred_at`, `lead`, and `message` fields. It does not include an API key or phone number. Retries reuse the same event ID.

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

The request includes `X-Aadhirai-Signature: sha256=<hex>`, `X-Aadhirai-Event`, and `X-Aadhirai-Event-Id`. The signature is HMAC-SHA256 over the exact raw JSON request body, using the configured secret. Existing `X-CRM-*` signature headers are also sent for compatibility.

The CRM waits up to 10 seconds and treats any HTTP 2xx response as success. Failed replies are retried after 1 minute, 5 minutes, 15 minutes, and 1 hour. Delivery history shows final status, HTTP response, attempt number, and the latest response/error. Webhook delivery runs after the WhatsApp reply is saved and cannot block that save.

Other available events include `whatsapp.message.delivered`, `whatsapp.message.read`, `whatsapp.message.failed`, and `lead.opted_out`.
