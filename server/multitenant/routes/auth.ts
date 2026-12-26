import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { tenantFromHeader, authAndTenantGuard } from "../auth/tenantGuard.js";
import { signToken } from "../auth/jwt.js";
import { authRateLimit } from "../middleware/security.js";
import { loginSchema } from "../../../shared/types.js";
import { emailService } from "../services/emailService.js";
import { smsService } from "../services/smsService.js";
import { integrationSettingsService } from "../services/integrationSettingsService.js";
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
        "Password Reset — Aadhirai CRM",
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
        `Aadhirai CRM password reset token (valid 1 hr): ${token}  Do not share this with anyone.`,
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

export default router;
