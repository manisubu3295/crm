/**
 * Fix the "Welcome Message on New Lead" automation rule:
 * 1. Switch channel from "whatsapp" (Meta) to "twilio_whatsapp"
 * 2. Add a body so the message isn't skipped
 * Then re-enqueue for CRM-2026-0018.
 */
import pkg from "pg";
import { Queue } from "bullmq";

const { Pool } = pkg;
const pool = new Pool({ connectionString: "postgresql://postgres:admin123@localhost:5432/crmdb" });
const LEAD_NO = "CRM-2026-0018";
const TENANT_ID = "marcellotech";
const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6380";

// 1. Update the automation rule actions
const updated = await pool.query(`
  UPDATE automation_rules
  SET actions = '[
    {
      "type": "send_message",
      "channel": "twilio_whatsapp",
      "body": "Hi {full_name}, welcome to Aadhirai! Your enquiry has been received and our team will contact you shortly. Reference: {lead_no}"
    },
    {
      "type": "assign_task",
      "taskType": "call",
      "title": "Initial call to new lead",
      "dueHours": 1,
      "priority": "urgent"
    }
  ]'::jsonb
  WHERE trigger_event = 'lead_created' AND is_active = TRUE
  RETURNING name, actions
`);
console.log("Updated rule:", updated.rows[0]?.name);
console.log("New actions:", JSON.stringify(updated.rows[0]?.actions, null, 2));

// 2. Fetch lead
const leadRes = await pool.query(
  `SELECT l.id, l.full_name, l.phone, l.lead_no
   FROM leads l WHERE lead_no = $1`,
  [LEAD_NO]
);
if (!leadRes.rows.length) throw new Error(`Lead ${LEAD_NO} not found`);
const lead = leadRes.rows[0];
console.log(`\nLead: ${lead.full_name} | ${lead.phone}`);

// 3. Fetch updated rules
const rulesRes = await pool.query(
  `SELECT id, name, actions, delay_minutes
   FROM automation_rules
   WHERE trigger_event = 'lead_created' AND is_active = TRUE`
);

// 4. Enqueue directly into BullMQ
const [host, portStr] = REDIS_URL.replace("redis://", "").split(":");
const queue = new Queue("crm-automation", {
  connection: { host: host || "localhost", port: parseInt(portStr || "6380") },
});

for (const rule of rulesRes.rows) {
  // Resolve {placeholders} in body
  const resolvedActions = rule.actions.map((a: any) => {
    if (a.type === "send_message" && a.body) {
      return {
        ...a,
        body: a.body
          .replace("{full_name}", lead.full_name ?? "")
          .replace("{lead_no}", lead.lead_no ?? ""),
        phone: lead.phone,
      };
    }
    return a;
  });

  const job = await queue.add(
    "execute-rule",
    {
      tenantId: TENANT_ID,
      ruleId: rule.id,
      leadId: lead.id,
      actions: resolvedActions,
      context: { source: "website" },
    },
    {
      delay: 0,
      attempts: 3,
      backoff: { type: "exponential" as const, delay: 5000 },
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 500 },
    }
  );
  console.log(`\nEnqueued job ID: ${job.id} for rule "${rule.name}"`);
}

await pool.end();
await queue.close();
console.log("\nDone. Check server logs for the WhatsApp send via Twilio.");
