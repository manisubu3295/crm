/**
 * Manually re-trigger the lead_created automation for CRM-2026-0018.
 * Use this when Redis was offline at creation time and the automation missed firing.
 */
import pkg from "pg";
import { Queue } from "bullmq";

const { Pool } = pkg;

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6380";
const DB_URL = "postgresql://postgres:admin123@localhost:5432/crmdb";
const LEAD_NO = "CRM-2026-0018";
const TENANT_ID = "aadhirai"; // default tenant

const pool = new Pool({ connectionString: DB_URL });

// 1. Fetch lead
const leadRes = await pool.query(
  `SELECT id FROM leads WHERE lead_no = $1`,
  [LEAD_NO]
);
if (!leadRes.rows.length) throw new Error(`Lead ${LEAD_NO} not found`);
const leadId: string = leadRes.rows[0].id;
console.log(`Lead ID: ${leadId}`);

// 2. Fetch active lead_created automation rules
const rulesRes = await pool.query(
  `SELECT id, name, actions, delay_minutes
   FROM automation_rules
   WHERE trigger_event = 'lead_created' AND is_active = TRUE
   ORDER BY created_at ASC`
);
if (!rulesRes.rows.length) {
  console.log("No active lead_created rules found.");
  await pool.end();
  process.exit(0);
}
console.log(`Found ${rulesRes.rows.length} rule(s):`);

// 3. Connect directly to BullMQ (bypasses the server's _redisAvailable flag)
const [host, portStr] = REDIS_URL.replace("redis://", "").split(":");
const connection = { host: host || "localhost", port: parseInt(portStr || "6380") };

const queue = new Queue("crm-automation", { connection });

// 4. Enqueue each rule
for (const rule of rulesRes.rows) {
  const job = await queue.add(
    "execute-rule",
    {
      tenantId: TENANT_ID,
      ruleId: rule.id,
      leadId,
      actions: rule.actions,
      context: { source: "website", manualRetrigger: true },
    },
    {
      delay: 0, // fire immediately regardless of original delay_minutes
      attempts: 3,
      backoff: { type: "exponential" as const, delay: 5000 },
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 500 },
    }
  );
  console.log(`  ✓ Enqueued rule "${rule.name}" — Job ID: ${job.id}`);
}

await pool.end();
await queue.close();
console.log("\nDone. The automation worker will pick up the job(s) momentarily.");
