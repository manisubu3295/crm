import pkg from "pg";
const { Pool } = pkg;
const pool = new Pool({ connectionString: "postgresql://postgres:admin123@localhost:5432/crmdb" });
await pool.query("ALTER TYPE channel ADD VALUE IF NOT EXISTS 'twilio_whatsapp'");
console.log("✓ channel ENUM updated — twilio_whatsapp added");
await pool.end();
