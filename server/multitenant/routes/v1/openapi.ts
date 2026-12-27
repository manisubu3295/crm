type Op = [method: string, path: string, summary: string, scope: string | null, body?: Record<string, string> | null, query?: string[]];

const LEAD_BODY: Record<string, string> = {
  company_name: "string", contact_name: "string", phone: "string", whatsapp_number: "string", email: "string",
  city: "string", address: "string", product_interest: "string", lead_source: "string", priority: "high|medium|low",
  stage: "new_lead|contacted|replied|demo_booked|demo_done|quotation_sent|won|lost|not_interested|do_not_contact",
  tags: "array", current_software: "string", counters_or_billing_systems: "string", main_problem: "string",
  demo_at: "date-time", quotation_amount: "number", next_follow_up_at: "date-time", do_not_contact: "boolean",
  opt_out: "boolean", notes: "string", source_url: "string", assigned_to: "string", is_test: "boolean",
};

const OPS: Op[] = [
  ["get", "/health", "Service status, version, test mode and provider status", null],
  ["get", "/webhooks/chella-whatsapp-reply/events", "List received Chella WhatsApp reply events", "webhooks:read", null, ["status", "limit"]],
  ["post", "/webhooks/chella-whatsapp-reply/events/{event_id}/processed", "Mark a received Chella webhook event as processed", "webhooks:process"],
  ["get", "/leads", "List leads", "leads:read", null, ["stage", "product_interest", "city", "priority", "tag", "search", "updated_after", "page", "limit"]],
  ["post", "/leads", "Create a lead (409 with existing_lead_id on duplicate)", "leads:write", LEAD_BODY],
  ["post", "/leads/import", "Bulk import up to 500 leads; never sends messages", "leads:write", { leads: "array", update_existing: "boolean" }],
  ["get", "/leads/{lead_id}", "Lead with activities, messages, replies and open tasks", "leads:read"],
  ["patch", "/leads/{lead_id}", "Update a lead", "leads:write", LEAD_BODY],
  ["post", "/leads/{lead_id}/activities", "Add an activity", "activities:write", { type: "note|call|whatsapp_reply|email_reply|demo|quotation|stage_change|follow_up", title: "string", description: "string", occurred_at: "date-time", created_by: "string" }],
  ["post", "/leads/{lead_id}/tasks", "Create a follow-up task", "tasks:write", { title: "string", description: "string", due_at: "date-time", assigned_to: "string", priority: "low|medium|high|urgent", status: "pending|in_progress|done|overdue|cancelled" }],
  ["get", "/tasks", "List tasks", "leads:read", null, ["status", "assigned_to", "due_before", "due_after", "lead_id", "page", "limit"]],
  ["patch", "/tasks/{task_id}", "Update a task", "tasks:write", { status: "pending|in_progress|done|overdue|cancelled", due_at: "date-time", assigned_to: "string", notes: "string" }],
  ["post", "/leads/{lead_id}/messages/draft", "Draft a message (status pending_approval, nothing is sent)", "messages:draft", { channel: "whatsapp|sms|email", template_name: "string", template_variables: "array", language: "string", subject: "string", body: "string", scheduled_for: "date-time" }],
  ["get", "/messages", "List messages", "leads:read", null, ["lead_id", "channel", "status", "created_after", "page", "limit"]],
  ["post", "/messages/{message_id}/approve", "Approve a draft; sends only with send_now=true", "messages:approve", { send_now: "boolean", content_hash: "string" }],
  ["post", "/messages/{message_id}/send", "Send an approved message; Idempotency-Key required", "messages:send_approved"],
  ["post", "/messages/{message_id}/cancel", "Cancel a pending or approved message", "messages:draft"],
  ["get", "/templates", "List message templates and their Meta approval status", "leads:read", null, ["approval_status", "channel", "search", "page", "limit"]],
  ["get", "/templates/{template_id}", "Get a single template and its approval status", "leads:read"],
  ["post", "/templates", "Save a template as a draft in the CRM for admin review and Meta submission", "messages:draft", { name: "string", meta_name: "string", channel: "whatsapp|sms|email", language: "string", category: "MARKETING|UTILITY", header: "string", body: "string", footer: "string", subject: "string", trigger_event: "string" }],
];

function schema(type: string) {
  if (type === "date-time") return { type: "string", format: "date-time" };
  if (type === "array") return { type: "array", items: {} };
  if (["string", "number", "boolean"].includes(type)) return { type };
  return { type: "string", enum: type.split("|") };
}

const paths: Record<string, Record<string, unknown>> = {};
for (const [method, path, summary, scope, body, query] of OPS) {
  const takesKey = method === "post" && !/approve|cancel/.test(path);
  const params = [
    ...[...path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string", format: "uuid" } })),
    ...(query ?? []).map((name) => ({ name, in: "query", required: false, schema: { type: "string" } })),
    ...(takesKey ? [{ name: "Idempotency-Key", in: "header", required: path.endsWith("/send"), schema: { type: "string" } }] : []),
  ];
  (paths[path] ??= {})[method] = {
    summary,
    description: scope ? `Requires scope \`${scope}\`.` : "Any valid API key.",
    parameters: params,
    ...(body && {
      requestBody: {
        content: { "application/json": { schema: { type: "object", properties: Object.fromEntries(Object.entries(body).map(([k, t]) => [k, schema(t)])) } } },
      },
    }),
    responses: {
      "200": { description: "{ ok: true, data }" },
      default: { description: "{ ok: false, code, message, errors? }" },
    },
  };
}

export const openapi = {
  openapi: "3.0.3",
  info: { title: "Aadhirai CRM API", version: "1.0.0", description: "Dates are ISO 8601 with timezone (business timezone Asia/Kolkata). Numbers are E.164." },
  servers: [{ url: "/api/v1" }],
  security: [{ apiKey: [] }],
  components: { securitySchemes: { apiKey: { type: "http", scheme: "bearer" } } },
  paths,
};
