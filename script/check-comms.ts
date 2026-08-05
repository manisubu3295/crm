import pkg from "pg";
import { Queue } from "bullmq";

const { Pool } = pkg;
const pool = new Pool({ connectionString: "postgresql://postgres:admin123@localhost:5432/crmdb" });
const conn = { host: "localhost", port: 6380 };

const q = new Queue("crm-communication", { connection: conn });

// All states
const [waiting, active, delayed, failed, completed] = await Promise.all([
  q.getWaiting(0, 9),
  q.getActive(0, 9),
  q.getDelayed(0, 9),
  q.getFailed(0, 19),   // get more in case new ones appended
  q.getCompleted(0, 9),
]);

console.log(`waiting:${waiting.length} active:${active.length} delayed:${delayed.length} failed:${failed.length} completed:${completed.length}`);

// Show only jobs 34+ (new ones)
const allJobs = [...waiting, ...active, ...delayed, ...failed, ...completed]
  .filter(j => Number(j.id) >= 35)
  .sort((a, b) => Number(a.id) - Number(b.id));

if (allJobs.length) {
  console.log("\nNew dispatch jobs (ID >= 35):");
  for (const j of allJobs) {
    console.log(`  Job ${j.id}: ${j.name}`);
    console.log(`  data:`, JSON.stringify(j.data).slice(0, 300));
    if (j.failedReason) console.log(`  error: ${j.failedReason}`);
    if (j.returnvalue) console.log(`  return: ${JSON.stringify(j.returnvalue)}`);
  }
} else {
  console.log("\nNo new dispatch jobs found — the communication was NOT enqueued.");
}

await q.close();

// Communication logs for CRM-2026-0018
const comms = await pool.query(`
  SELECT cl.channel, cl.status, cl.body,
         (cl.created_at AT TIME ZONE 'Asia/Kolkata')::text AS sent_ist
  FROM communication_logs cl
  JOIN leads l ON l.id = cl.lead_id
  WHERE l.lead_no = 'CRM-2026-0018'
  ORDER BY cl.created_at DESC
`);
console.log(`\ncommunication_logs for CRM-2026-0018 (${comms.rows.length}):`);
comms.rows.length ? console.table(comms.rows) : console.log("  None");

await pool.end();
