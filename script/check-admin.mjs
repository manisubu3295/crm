import pg from "pg";
import bcrypt from "bcryptjs";
const pool = new pg.Pool({ connectionString: "postgresql://postgres:admin123@localhost:5432/crmdb" });
const r = await pool.query("SELECT username, password_hash, is_active FROM users WHERE username='admin'");
const u = r.rows[0];
if (!u) { console.log("NO USER FOUND"); process.exit(1); }
const password = process.env.ADMIN_PASSWORD;
if (!password || password.length < 10) throw new Error("Set ADMIN_PASSWORD (at least 10 characters)");
const ok = await bcrypt.compare(password, u.password_hash);
console.log("is_active:", u.is_active, "| password match:", ok);
await pool.end();
