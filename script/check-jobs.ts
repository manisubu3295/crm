/**
 * Check: BullMQ failed jobs + communication_logs for CRM-2026-0018
 */
import pkg from "pg";
import { Queue } from "bullmq";

const { Pool } = pkg;
const pool = new Pool({ connectionString: "postgresql://postgres:admin123@localhost:5432/crmdb" });
const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6380";
const [host, portStr] = REDIS_URL.replace("redis://", "").split(":");
const conn = { host: host || "localhost", port: parseInt(portStr || "6380") };

// 1. BullMQ failed/completed jobs in both queues
for (const qName of ["crm-automation", "crm-communication"]) {
  const q = new Queue(qName, { connection: conn });
  const [failed, completed] = await Promise.all([
    q.getFailed(0, 9),
    q.getCompleted(0, 4),
  ]);
  console.log(`\n── ${qName} failed (${failed.length}) ─────────────`);
  for (const j of failed) {
    console.log(`  Job ${j.id}: ${j.name}`);
    console.log(`    data:`, JSON.stringify(j.data).slice(0, 200));
    console.log(`    error: ${j.failedReason}`);
  }
  console.log(`── ${qName} completed (${completed.length}) ─────────────`);
  for (const j of completed) {
    console.log(`  Job ${j.id}: ${j.name} | return:`, JSON.stringify(j.returnvalue).slice(0, 120));
  }
  await q.close();
}

// 2. Communication logs for CRM-2026-0018
const comms = await pool.query(`
  SELECT cl.channel, cl.status, cl.body, cl.external_id, cl.error_message,
         (cl.created_at AT TIME ZONE 'Asia/Kolkata')::text AS sent_ist
  FROM communication_logs cl
  JOIN leads l ON l.id = cl.lead_id
  WHERE l.lead_no = 'CRM-2026-0018'
  ORDER BY cl.created_at DESC
`);
console.log(`\n── communication_logs for CRM-2026-0018 (${comms.rows.length}) ──`);
comms.rows.length ? console.table(comms.rows) : console.log("  None");

// 3. Automation execution log
const exec = await pool.query(`
  SELECT ar.name, ael.status, ael.error_message,
         (ael.triggered_at AT TIME ZONE 'Asia/Kolkata')::text AS triggered_ist
  FROM automation_execution_log ael
  JOIN automation_rules ar ON ar.id = ael.rule_id
  JOIN leads l ON l.id = ael.lead_id
  WHERE l.lead_no = 'CRM-2026-0018'
  ORDER BY ael.triggered_at DESC
`);
console.log(`\n── automation_execution_log (${exec.rows.length}) ──`);
exec.rows.length ? console.table(exec.rows) : console.log("  None (worker has not completed yet, or failed before writing)");

await pool.end();
