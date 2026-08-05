// One-time: mark all current users as email-verified for an existing tenant that
// predates the self-service-signup email-verification feature (038_email_verification.sql
// defaults new rows to unverified, which would otherwise put a "verify your email" nag
// in front of established accounts that never needed to verify anything).
//
//   npx tsx script/verify-existing-users.ts <db-connection-string>
import pkg from "pg";
const { Pool } = pkg;

const dbUrl = process.argv[2];
if (!dbUrl) {
  console.error("Usage: npx tsx script/verify-existing-users.ts <db-connection-string>");
  process.exit(1);
}

const pool = new Pool({ connectionString: dbUrl });
const result = await pool.query("UPDATE users SET email_verified = TRUE WHERE email_verified = FALSE");
console.log(`✓ marked ${result.rowCount} existing user(s) as verified`);
await pool.end();
