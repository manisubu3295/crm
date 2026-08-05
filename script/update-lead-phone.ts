import pkg from "pg";
const { Pool } = pkg;
const pool = new Pool({ connectionString: "postgresql://postgres:admin123@localhost:5432/crmdb" });

const r = await pool.query(
  "UPDATE leads SET phone = $1 WHERE lead_no = $2 RETURNING lead_no, full_name, phone",
  ["+6590356479", "CRM-2026-0018"]
);
console.log("Updated:", r.rows[0]);
await pool.end();
