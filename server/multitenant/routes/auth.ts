import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import type { Pool } from "pg";
import { tenantFromHeader, authAndTenantGuard } from "../auth/tenantGuard.js";
import { signToken } from "../auth/jwt.js";
import { authRateLimit } from "../middleware/security.js";
import { loginSchema } from "../../../shared/types.js";
import { emailService } from "../services/emailService.js";
import { smsService } from "../services/smsService.js";
import { integrationSettingsService } from "../services/integrationSettingsService.js";
import { provisionTenantDb, isAutoProvisioningEnabled, validateSlug } from "../tenant/provisionDb.js";
import { getPool } from "../tenant/dbPool.js";
import { getRegistry } from "../tenant/registry.js";
import { env } from "../env.js";
import logger from "../logger.js";
import type { TenantRequest } from "../types.js";

const router = Router();

// POST /api/auth/login
router.post("/login", authRateLimit, tenantFromHeader as any, async (req: TenantRequest, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: "Invalid input" });
    return;
  }

  const { username, password } = parsed.data;
  const result = await req.db.query(
    "SELECT * FROM users WHERE username = $1 AND is_active = TRUE",
    [username]
  );

  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    res.status(401).json({ ok: false, code: "INVALID_CREDENTIALS", message: "Invalid username or password" });
    return;
  }

  const token = signToken({ sub: user.id, tenantId: req.tenantId, role: user.role });

  res.json({
    ok: true,
    token,
    tenantId: req.tenantId,
    user: {
      id: user.id,
      username: user.username,
      fullName: user.full_name,
      role: user.role,
      email: user.email,
      emailVerified: user.email_verified ?? true,
    },
  });
});

// POST /api/auth/forgot-password
router.post("/forgot-password", authRateLimit, tenantFromHeader as any, async (req: TenantRequest, res) => {
  const { username } = req.body as { username?: string };
  if (!username?.trim()) {
    res.status(400).json({ ok: false, message: "username required" });
    return;
  }

  const result = await req.db.query(
    "SELECT id, email, full_name FROM users WHERE username = $1 AND is_active = TRUE",
    [username.trim()]
  );

  // Always respond 200 — prevent user enumeration
  res.json({ ok: true, message: "If that account exists, a reset token has been sent." });

  const user = result.rows[0];
  if (!user) return;

  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  await req.db.query(
    "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
    [user.id, tokenHash, expiresAt]
  );

  const emailConfig = await integrationSettingsService.getConfig(req.db, "sendgrid_email");
  const smsConfig = await integrationSettingsService.getConfig(req.db, "msg91_sms");

  if ((emailConfig?.apiKey || env.SENDGRID_API_KEY) && user.email) {
    try {
      await emailService.send(
        user.email,
        "Password Reset — Marcellotech CRM",
        `<p>Hi ${user.full_name ?? username},</p>
         <p>You requested a password reset. Use the token below on the login page within <strong>1 hour</strong>:</p>
         <p style="font-family:monospace;font-size:1.3em;letter-spacing:0.08em;background:#f3f4f6;padding:12px 16px;border-radius:6px">${token}</p>
         <p style="color:#6b7280;font-size:0.85em">If you did not request this, you can safely ignore this email.</p>`,
        user.full_name,
        emailConfig ?? undefined
      );
    } catch (err) {
      logger.warn({ err }, "Failed to send password reset email");
    }
  } else if ((smsConfig?.authKey || env.MSG91_AUTH_KEY) && user.phone) {
    try {
      await smsService.send(
        user.phone,
        `Marcellotech CRM password reset token (valid 1 hr): ${token}  Do not share this with anyone.`,
        smsConfig ?? undefined
      );
    } catch (err) {
      logger.warn({ err }, "Failed to send password reset SMS");
    }
  } else {
    // Dev fallback — visible in server console
    logger.info({ token, userId: user.id, username }, "── PASSWORD RESET TOKEN (dev/no-email/no-phone) ──");
  }
});

// POST /api/auth/reset-password
router.post("/reset-password", authRateLimit, tenantFromHeader as any, async (req: TenantRequest, res) => {
  const { token, newPassword } = req.body as { token?: string; newPassword?: string };
  if (!token || !newPassword || newPassword.length < 8) {
    res.status(400).json({ ok: false, message: "token and newPassword (min 8 chars) required" });
    return;
  }

  const tokenHash = crypto.createHash("sha256").update(token.trim()).digest("hex");

  const result = await req.db.query(
    "SELECT * FROM password_reset_tokens WHERE token_hash = $1 AND used = FALSE AND expires_at > now()",
    [tokenHash]
  );

  const row = result.rows[0];
  if (!row) {
    res.status(400).json({ ok: false, code: "INVALID_TOKEN", message: "Invalid or expired reset token" });
    return;
  }

  const hash = await bcrypt.hash(newPassword, 12);
  await Promise.all([
    req.db.query("UPDATE users SET password_hash = $1 WHERE id = $2", [hash, row.user_id]),
    req.db.query("UPDATE password_reset_tokens SET used = TRUE WHERE id = $1", [row.id]),
  ]);

  res.json({ ok: true, message: "Password updated. You can now sign in." });
});

// PATCH /api/auth/profile  (any authenticated user — updates own profile)
router.patch(
  "/profile",
  tenantFromHeader as any,
  authAndTenantGuard as any,
  async (req: TenantRequest, res) => {
    const { fullName, email, phone, currentPassword, newPassword } =
      req.body as { fullName?: string; email?: string; phone?: string; currentPassword?: string; newPassword?: string };

    const userId = req.user!.sub;

    if (newPassword) {
      if (!currentPassword) {
        res.status(400).json({ ok: false, message: "currentPassword required" });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({ ok: false, message: "newPassword must be at least 8 characters" });
        return;
      }
      const userRow = await req.db.query("SELECT password_hash FROM users WHERE id = $1", [userId]);
      if (!userRow.rows[0]) { res.status(404).json({ ok: false, message: "User not found" }); return; }
      const valid = await bcrypt.compare(currentPassword, userRow.rows[0].password_hash);
      if (!valid) { res.status(401).json({ ok: false, message: "Current password is incorrect" }); return; }
    }

    const sets: string[] = [];
    const params: unknown[] = [userId];
    let p = 2;
    if (fullName !== undefined) { sets.push(`full_name = $${p++}`);     params.push(fullName); }
    if (email !== undefined)    { sets.push(`email = $${p++}`);          params.push(email); }
    if (phone !== undefined)    { sets.push(`phone = $${p++}`);          params.push(phone); }
    if (newPassword)            { sets.push(`password_hash = $${p++}`);  params.push(await bcrypt.hash(newPassword, 12)); }

    if (!sets.length) { res.json({ ok: true }); return; }

    const result = await req.db.query(
      `UPDATE users SET ${sets.join(", ")} WHERE id = $1
       RETURNING id, username, full_name, email, phone, role`,
      params
    );
    res.json({ ok: true, data: result.rows[0] });
  }
);

// GET /api/auth/me
router.get(
  "/me",
  tenantFromHeader as any,
  authAndTenantGuard as any,
  async (req: TenantRequest, res) => {
    const result = await req.db.query(
      "SELECT id, username, full_name, email, phone, role, email_verified FROM users WHERE id = $1",
      [req.user!.sub]
    );
    if (!result.rows[0]) {
      res.status(404).json({ ok: false, code: "NOT_FOUND", message: "User not found" });
      return;
    }
    res.json({ ok: true, data: result.rows[0] });
  }
);

// POST /api/auth/resend-verification (any authenticated user — re-sends their own verification email)
router.post(
  "/resend-verification",
  tenantFromHeader as any,
  authAndTenantGuard as any,
  async (req: TenantRequest, res) => {
    const result = await req.db.query(
      "SELECT id, email, full_name, email_verified FROM users WHERE id = $1",
      [req.user!.sub]
    );
    const user = result.rows[0];
    if (!user) { res.status(404).json({ ok: false, message: "User not found" }); return; }
    if (user.email_verified) { res.json({ ok: true, message: "Already verified" }); return; }
    if (!user.email) { res.status(400).json({ ok: false, message: "No email on file" }); return; }

    await sendVerificationEmail(req.db, user.id, user.email, user.full_name, req.tenantId);
    res.json({ ok: true, message: "Verification email sent" });
  }
);

// GET /api/auth/signup/check-slug?slug=acme
router.get("/signup/check-slug", (req, res) => {
  const slug = String(req.query["slug"] ?? "").trim().toLowerCase();
  if (!slug) { res.json({ ok: true, available: false, reason: "Enter a workspace ID" }); return; }
  try {
    validateSlug(slug);
  } catch (err: any) {
    res.json({ ok: true, available: false, reason: err.message });
    return;
  }
  const taken = !!getRegistry().tenants[slug];
  res.json({ ok: true, available: !taken, reason: taken ? "Already taken" : undefined });
});

// POST /api/auth/signup — provisions a brand-new tenant + admin account, returns a token
router.post("/signup", authRateLimit, async (req, res) => {
  const { businessName, tenantSlug, adminName, adminEmail, password } = req.body as {
    businessName?: string; tenantSlug?: string; adminName?: string; adminEmail?: string; password?: string;
  };

  if (!businessName?.trim() || !tenantSlug?.trim() || !adminName?.trim() || !adminEmail?.trim() || !password) {
    res.status(400).json({ ok: false, message: "businessName, tenantSlug, adminName, adminEmail, password required" });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ ok: false, message: "Password must be at least 8 characters" });
    return;
  }
  if (!isAutoProvisioningEnabled()) {
    res.status(503).json({ ok: false, message: "Self-service signup is not available on this server" });
    return;
  }

  const slug = tenantSlug.trim().toLowerCase();

  try {
    await provisionTenantDb(slug, businessName.trim());
  } catch (err: any) {
    res.status(400).json({ ok: false, message: err?.message ?? "Signup failed" });
    return;
  }

  try {
    const db = await getPool(slug);
    const hash = await bcrypt.hash(password, 12);

    // The migrations seed a default "admin" user (001_core.sql) — replace its
    // placeholder credentials with the real ones from the signup form.
    const userResult = await db.query(
      `UPDATE users SET password_hash = $1, full_name = $2, email = $3
       WHERE username = 'admin' RETURNING id, username, full_name, email, role`,
      [hash, adminName.trim(), adminEmail.trim()]
    );
    const user = userResult.rows[0];

    sendVerificationEmail(db, user.id, adminEmail.trim(), adminName.trim(), slug)
      .catch((err) => logger.warn({ err, slug }, "Signup verification email failed"));

    const token = signToken({ sub: user.id, tenantId: slug, role: user.role });
    logger.info({ slug, businessName }, "New tenant signed up");

    res.status(201).json({
      ok: true,
      token,
      tenantId: slug,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.full_name,
        role: user.role,
        email: user.email,
        emailVerified: false,
      },
    });
  } catch (err) {
    logger.error({ err, slug }, "Post-provisioning admin setup failed — tenant DB exists but admin credentials may be default");
    res.status(500).json({ ok: false, message: "Account created but setup failed — contact support" });
  }
});

// GET /api/auth/verify-email?tenant=slug&token=... — link clicked from the welcome email
router.get("/verify-email", async (req, res) => {
  const tenantId = String(req.query["tenant"] ?? "");
  const token = String(req.query["token"] ?? "");
  const html = (title: string, body: string) =>
    `<!doctype html><html><body style="font-family:sans-serif;max-width:480px;margin:80px auto;text-align:center">
       <h2>${title}</h2><p>${body}</p></body></html>`;

  if (!tenantId || !token || !getRegistry().tenants[tenantId]) {
    res.status(400).send(html("Invalid link", "This verification link is invalid."));
    return;
  }

  const db = await getPool(tenantId);
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const row = await db.query(
    "SELECT * FROM email_verification_tokens WHERE token_hash = $1 AND used = FALSE AND expires_at > now()",
    [tokenHash]
  );
  if (!row.rows[0]) {
    res.status(400).send(html("Link expired", "This verification link is invalid or has expired."));
    return;
  }

  await Promise.all([
    db.query("UPDATE users SET email_verified = TRUE WHERE id = $1", [row.rows[0].user_id]),
    db.query("UPDATE email_verification_tokens SET used = TRUE WHERE id = $1", [row.rows[0].id]),
  ]);

  res.send(html("Email verified", "You can close this tab and return to the CRM."));
});

async function sendVerificationEmail(db: Pool, userId: string, email: string, name: string, tenantId: string) {
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await db.query(
    "INSERT INTO email_verification_tokens (user_id, token_hash, expires_at) VALUES ($1,$2,$3)",
    [userId, tokenHash, expiresAt]
  );

  if (!env.PLATFORM_SENDGRID_API_KEY) {
    logger.info({ token, email, tenantId }, "── EMAIL VERIFICATION TOKEN (dev/no platform email configured) ──");
    return;
  }

  const verifyUrl = `${env.APP_PUBLIC_URL}/api/auth/verify-email?tenant=${encodeURIComponent(tenantId)}&token=${token}`;
  await emailService.send(
    email,
    "Verify your email — CRM",
    `<p>Hi ${name},</p>
     <p>Welcome! Please verify your email address:</p>
     <p><a href="${verifyUrl}">${verifyUrl}</a></p>`,
    name,
    { apiKey: env.PLATFORM_SENDGRID_API_KEY, fromEmail: env.PLATFORM_EMAIL_FROM, fromName: env.PLATFORM_EMAIL_FROM_NAME }
  );
}

export default router;
