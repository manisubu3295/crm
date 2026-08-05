import pkg from "pg";
const { Pool } = pkg;
const pool = new Pool({ connectionString: "postgresql://postgres:admin123@localhost:5432/crmdb" });

const lead = await pool.query(`
  SELECT id FROM leads WHERE lead_no = 'CRM-2026-0018'
`);
const leadId = lead.rows[0]?.id;

const [history, tasks, automations] = await Promise.all([
  pool.query(`
    SELECT from_stage, to_stage, changed_by,
           (changed_at AT TIME ZONE 'Asia/Kolkata')::text AS changed_ist,
           note
    FROM lead_stage_history WHERE lead_id = $1 ORDER BY changed_at ASC
  `, [leadId]),
  pool.query(`
    SELECT task_type, title, status, priority,
           (due_at AT TIME ZONE 'Asia/Kolkata')::text AS due_ist,
           u.full_name AS assigned_to
    FROM tasks t LEFT JOIN users u ON u.id = t.assigned_to
    WHERE t.lead_id = $1 ORDER BY t.created_at ASC
  `, [leadId]),
  pool.query(`
    SELECT name AS rule_name, trigger_event, is_active,
           (created_at AT TIME ZONE 'Asia/Kolkata')::text AS created_ist
    FROM automation_rules WHERE trigger_event = 'lead_created' AND is_active = TRUE
  `),
]);

console.log("\n── Stage History ─────────────────────────────");
history.rows.length ? console.table(history.rows) : console.log("  None");

console.log("\n── Tasks created ─────────────────────────────");
tasks.rows.length ? console.table(tasks.rows) : console.log("  None");

console.log("\n── Active automation rules for lead_created ──");
automations.rows.length ? console.table(automations.rows) : console.log("  None configured");

// Check execution log
const execLog = await pool.query(`
  SELECT ar.name AS rule_name, ael.status, ael.actions_taken, ael.error_message,
         (ael.triggered_at AT TIME ZONE 'Asia/Kolkata')::text AS triggered_ist
  FROM automation_execution_log ael
  JOIN automation_rules ar ON ar.id = ael.rule_id
  WHERE ael.lead_id = $1
  ORDER BY ael.triggered_at ASC
`, [leadId]);

console.log("\n── Automation execution log ──────────────────");
execLog.rows.length ? console.table(execLog.rows) : console.log("  No execution recorded (Redis was offline when lead was created)");

await pool.end();


// 9:03 AM IST = 03:33 UTC — query ±10 min window
const res = await pool.query(`
  SELECT
    l.lead_no,
    l.full_name,
    l.phone,
    l.stage,
    l.source,
    l.lead_score,
    l.is_duplicate,
    u.full_name AS assigned_to_name,
    (l.created_at AT TIME ZONE 'Asia/Kolkata')::text AS created_ist
  FROM leads l
  LEFT JOIN users u ON u.id = l.assigned_to
  WHERE l.created_at BETWEEN '2026-05-17 03:23:00Z' AND '2026-05-17 03:43:00Z'
  ORDER BY l.created_at ASC
`);

if (!res.rows.length) {
  console.log("No leads found in the 9:03 AM window. Checking nearest leads...");
  const near = await pool.query(`
    SELECT
      l.lead_no, l.full_name, l.phone, l.stage, l.source, l.lead_score, l.is_duplicate,
      (l.created_at AT TIME ZONE 'Asia/Kolkata')::text AS created_ist
    FROM leads l
    WHERE DATE(l.created_at AT TIME ZONE 'Asia/Kolkata') = '2026-05-17'
    ORDER BY l.created_at ASC
  `);
  console.log(`All leads on May 17: ${near.rows.length}`);
  console.table(near.rows);
} else {
  console.log(`Found ${res.rows.length} lead(s) around 9:03 AM IST:`);
  console.table(res.rows);

  // Get communication logs for these leads
  const ids = res.rows.map((r: any) => r.lead_no).join(", ");
  const leadIds = res.rows.map((_: any, i: number) => `$${i + 1}`).join(",");
  const comms = await pool.query(`
    SELECT cl.channel, cl.status, cl.body,
           (cl.created_at AT TIME ZONE 'Asia/Kolkata')::text AS sent_ist
    FROM communication_logs cl
    JOIN leads l ON l.id = cl.lead_id
    WHERE l.lead_no IN (${res.rows.map((_: any, i: number) => `$${i + 1}`).join(",")})
    ORDER BY cl.created_at ASC
  `, res.rows.map((r: any) => r.lead_no));

  console.log(`\nCommunications sent for these leads:`);
  comms.rows.length ? console.table(comms.rows) : console.log("  None");
}

await pool.end();
