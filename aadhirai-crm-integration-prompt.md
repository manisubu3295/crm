# Prompt to set up Aadhirai CRM integration for Chella

Copy everything inside the box below and give it to your developer or coding AI.

```text
Build a secure external API in our existing Aadhirai CRM so my AI assistant, Chella, can manage sales leads and approved customer outreach.

IMPORTANT RULES
1. Do not break or redesign the existing CRM. Add this as a separate API module.
2. Never send a WhatsApp, SMS or email message automatically just because a lead is created or imported.
3. Every outbound message must first be saved as a draft with status "pending_approval". It can be sent only after an authorised user approves the exact message in the CRM, or through an explicit approved-send API request.
4. Respect do_not_contact=true and opt-out status at all times. The API must reject sending to those leads.
5. Use HTTPS only. Authenticate API requests with a revocable API key using:
   Authorization: Bearer <API_KEY>
6. Store only a hashed API key in the database. Show the full key only once when it is created. Add key name, scopes, created date, last-used date and revoke option.
7. Give the API key limited scopes, for example:
   leads:read, leads:write, activities:write, messages:draft, messages:send_approved, tasks:write
8. Add rate limiting, request validation, audit logs and clear JSON error responses.
9. All dates/times must use ISO 8601 with timezone. Business timezone is Asia/Kolkata.
10. Phone and WhatsApp numbers must be stored in international format, for example +918508716957.
11. Support idempotency keys on create/send requests so retrying a request does not create duplicate leads or send duplicate messages.

LEAD FIELDS
Each lead must support:
- id
- company_name
- contact_name
- phone
- whatsapp_number
- email
- city
- address
- product_interest (example: Medora+, Aadhirai Billing, Moi Puththagam, AI Course)
- lead_source
- priority (high, medium, low)
- stage
- tags (array)
- current_software
- counters_or_billing_systems
- main_problem
- demo_at
- quotation_amount
- next_follow_up_at
- do_not_contact (boolean)
- opt_out (boolean)
- notes
- source_url
- created_at
- updated_at
- last_contacted_at
- last_reply_at

PIPELINE STAGES
new_lead
contacted
replied
demo_booked
demo_done
quotation_sent
won
lost
not_interested
do_not_contact

API ENDPOINTS TO BUILD
Use base path /api/v1

1. GET /health
   Returns service status and API version. No customer data.

2. GET /leads
   Query filters: stage, product_interest, city, priority, tag, search, updated_after, page, limit.
   Return paginated leads.

3. POST /leads
   Create one lead.
   Prevent duplicates using whatsapp_number + product_interest when WhatsApp exists; otherwise phone + company_name.
   If duplicate exists, return HTTP 409 with the existing lead ID.

4. POST /leads/import
   Accept an array of leads for bulk import.
   Return created, updated/skipped and failed counts with row-level errors.
   Importing must never send messages.

5. GET /leads/{lead_id}
   Return the lead, recent activities, messages and open tasks.

6. PATCH /leads/{lead_id}
   Update allowed lead fields, stage, follow-up date, demo date, notes and do_not_contact/opt_out status.

7. POST /leads/{lead_id}/activities
   Add an activity: note, call, whatsapp_reply, email_reply, demo, quotation, stage_change or follow_up.
   Fields: type, title, description, occurred_at, created_by.

8. POST /leads/{lead_id}/tasks
   Create a follow-up task.
   Fields: title, description, due_at, assigned_to, priority, status.

9. GET /tasks
   Filters: status, assigned_to, due_before, due_after, lead_id.

10. PATCH /tasks/{task_id}
    Update task status, due date, assignee or notes.

11. POST /leads/{lead_id}/messages/draft
    Create an outbound message draft. Do not send it.
    Fields: channel (whatsapp, sms, email), template_name (optional), subject (email only), body, language, scheduled_for (optional).
    Return message_id and status=pending_approval.

12. GET /messages
    Filters: lead_id, channel, status, created_after.
    Statuses: pending_approval, approved, queued, sent, delivered, read, replied, failed, cancelled, rejected.

13. POST /messages/{message_id}/approve
    Mark the exact draft approved. Record approved_by and approved_at.
    Approval alone should not send unless send_now=true is explicitly included.

14. POST /messages/{message_id}/send
    Send only if:
    - message status is approved
    - lead do_not_contact=false
    - lead opt_out=false
    - destination number/email exists
    - an idempotency key is supplied
    After successful queue/send, update lead stage to contacted and last_contacted_at.
    Save provider message ID and delivery status.

15. POST /messages/{message_id}/cancel
    Cancel a pending or approved message that has not been sent.

WHATSAPP REQUIREMENTS
- Use only an official WhatsApp Business Platform/provider already approved for our business. Do not use unofficial WhatsApp automation or browser automation.
- Support approved WhatsApp template messages for first contact where required by WhatsApp policy, plus normal session replies inside the allowed customer-service window.
- Store template name, language and template variables with the draft.
- Receive provider webhooks for sent, delivered, read, failed and incoming replies.
- When an incoming WhatsApp reply arrives:
  - match it to the lead by WhatsApp number
  - save the full message and timestamp
  - update last_reply_at
  - move stage to replied unless the lead is won/lost/do_not_contact
  - create a follow-up task for a human/AI review
- If a customer replies STOP, unsubscribe, remove me, or clearly asks not to be contacted, set opt_out=true, do_not_contact=true and cancel pending messages.

WEBHOOKS FROM CRM TO CHELLA
Add configurable outbound webhooks with a signing secret and HMAC signature header.
Events:
- lead.created
- lead.updated
- lead.stage_changed
- message.approved
- message.sent
- message.delivered
- message.failed
- message.reply_received
- task.due
- task.completed
Each webhook payload must include event_id, event_type, occurred_at and the relevant lead/message/task IDs. Do not include API keys or passwords.

ADMIN SETTINGS PAGE
Add a simple CRM settings page where an admin can:
- create/revoke API keys and choose scopes
- view last API use and audit logs
- configure webhook URL and signing secret
- enable/disable outbound sending globally
- set a daily outbound message limit
- view pending message approvals and approve/reject/edit them

TEST MODE
- Add a test/sandbox mode or a test lead flag.
- In test mode, message sending must be simulated and clearly marked; no real customer should receive a message.
- Provide one test lead and example API requests.

DOCUMENTATION TO RETURN
When finished, give me:
1. CRM login URL
2. API base URL, for example https://crm.aadhiraiinnovations.com/api/v1
3. API documentation URL or OpenAPI/Swagger file
4. Authentication method and available scopes
5. Whether WhatsApp sending is connected, and which official provider is used
6. Whether incoming WhatsApp replies and delivery webhooks work
7. Test-mode instructions
8. Example requests/responses for health check, create lead, import leads, create draft, approve and send
9. Any limitations

Do not put the real API key, webhook secret, passwords or provider credentials in documentation, code, screenshots or chat. I will enter secrets through a secure connection screen.

ACCEPTANCE TESTS
Confirm all of these work:
- Health endpoint works with a valid API key and fails without one.
- Importing the same pharmacy lead twice does not create a duplicate.
- Importing leads sends zero messages.
- A draft cannot be sent before approval.
- An approved message to a test lead is simulated in test mode.
- A do_not_contact or opted-out lead cannot be messaged.
- Repeating a send request with the same idempotency key does not send twice.
- Incoming reply updates the lead and creates a follow-up task.
- Audit log shows who/what created, approved and sent each message.
```

## After setup, send Chella only these details

1. CRM login URL
2. API base URL
3. API documentation/OpenAPI link or file
4. Is WhatsApp sending connected? Which official provider?
5. Do incoming replies and delivery-status webhooks work?
6. Is test mode ready?

Do **not** send the API key, webhook secret or password in chat. Chella will provide a secure entry screen for those.
