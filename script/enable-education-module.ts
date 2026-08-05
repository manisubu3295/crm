// One-time: turn on the "education" module for an existing training-institution tenant
// so Students/Batches/Attendance/Certificates/Placements/NPS stay visible after the
// generic-CRM pipeline-stages migration (035) — new tenants start without it.
//
//   npx tsx script/enable-education-module.ts <db-connection-string>
import pkg from "pg";
const { Pool } = pkg;

const dbUrl = process.argv[2];
if (!dbUrl) {
  console.error("Usage: npx tsx script/enable-education-module.ts <db-connection-string>");
  process.exit(1);
}

const pool = new Pool({ connectionString: dbUrl });
await pool.query(
  `INSERT INTO app_settings (key, value) VALUES ('enabled_modules', '["education"]')
   ON CONFLICT (key) DO UPDATE SET value = '["education"]', updated_at = now()`
);
console.log("✓ education module enabled");
await pool.end();
