import pg from "pg";
import bcrypt from "bcryptjs";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const password = process.env.ADMIN_PASSWORD;
if (!password || password.length < 10) throw new Error("Set ADMIN_PASSWORD (at least 10 characters)");
const hash = await bcrypt.hash(password, 12);
await pool.query("UPDATE users SET password_hash=$1 WHERE username='admin'", [hash]);
console.log("Password reset");
await pool.end();
