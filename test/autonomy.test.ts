/**
 * Checks the rules that protect customers when the CRM sends by itself.
 * Needs TEST_DATABASE_URL pointing at a PostgreSQL server; a throwaway database is made and removed.
 *   TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/postgres npm test
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const server = process.env["TEST_DATABASE_URL"];
if (!server) throw new Error("Set TEST_DATABASE_URL");
const name = `crm_test_${process.pid}`;
const url = new URL(server);
url.pathname = `/${name}`;
Object.assign(process.env, {
  DATABASE_URL: url.toString(), LOG_LEVEL: "fatal", JWT_SECRET: "t".repeat(40),
  META_ACCESS_TOKEN: "fake", META_PHONE_NUMBER_ID: "1", META_WABA_ID: "2",
});

const admin = new pg.Client({ connectionString: server });
await admin.connect();
await admin.query(`CREATE DATABASE ${name}`);
const db = new pg.Pool({ connectionString: url.toString() });
let failed = 0;

const test = async (title: string, fn: () => Promise<void>) => {
  try { await fn(); console.log("PASS", title); }
  catch (err) { failed++; console.log("FAIL", title, "-", (err as Error).message); }
};

try {
  const dir = path.resolve("server/multitenant/migrations");
  for (const file of fs.readdirSync(dir).sort()) await db.query(fs.readFileSync(path.join(dir, file), "utf8"));

  // Stands in for Meta: nothing leaves this machine.
  const { default: axios } = await import("axios");
  const sentToMeta: any[] = [];
  axios.defaults.adapter = async (config: any) => {
    sentToMeta.push(JSON.parse(config.data ?? "null"));
    return { status: 200, statusText: "", headers: {}, config, data: { messages: [{ id: `wamid.${sentToMeta.length}` }] } };
  };

  const { sendAutomated, sendWaiting, autoApprove } = await import("../server/multitenant/services/outreach/auto.js");
  const { messageService } = await import("../server/multitenant/services/outreach/messageService.js");
  const { applyInboundReply } = await import("../server/multitenant/services/outreach/inbound.js");
  const { enroll, runSequences } = await import("../server/multitenant/services/outreach/sequences.js");
  const { classifyReply } = await import("../server/multitenant/services/outreach/replyIntent.js");
  const { nextSendingTime, withinSendingHours } = await import("../server/multitenant/services/outreach/schedule.js");
  const { fireTimedTriggers, syncMetaTemplatesIfDue } = await import("../server/multitenant/services/outreach/scheduler.js");
  const { waTemplateService } = await import("../server/multitenant/services/waTemplateService.js");
  const { dailyReport } = await import("../server/multitenant/services/outreach/report.js");

  const one = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];
  let n = 0;
  const lead = async (consent = "opted_in") =>
    (await one("INSERT INTO leads (full_name, phone, source, consent_status) VALUES ($1,$2,'manual',$3) RETURNING id",
      [`Lead ${++n}`, `+9190000000${String(n).padStart(2, "0")}`, consent])).id as string;
  const hours = (start: number, end: number) =>
    db.query("UPDATE outreach_settings SET send_start_hour=$1, send_end_hour=$2, send_sundays=TRUE", [start, end]);

  await db.query("UPDATE outreach_settings SET is_enabled=TRUE, sending_enabled=TRUE, test_mode=FALSE");
  await hours(0, 24);
  const template = (await one(
    `INSERT INTO message_templates (name, channel, body, approval_status, meta_template_id, meta_template_name, meta_language)
     VALUES ('Intro','whatsapp','Hello {{1}}, demo?','approved','111','intro','en') RETURNING id`)).id as string;

  await test("template message reaches a consenting lead", async () => {
    const r = await sendAutomated(db, "main", { leadId: await lead(), origin: "automation", templateId: template });
    assert.equal(r.status, "sent", r.reason);
    assert.equal(sentToMeta.at(-1).template.name, "intro");
  });

  await test("nothing is sent without consent", async () => {
    const before = sentToMeta.length;
    const r = await sendAutomated(db, "main", { leadId: await lead("unknown"), origin: "broadcast", templateId: template });
    assert.equal(r.status, "failed");
    assert.equal(sentToMeta.length, before);
  });

  await test("free text is refused outside the 24-hour window", async () => {
    const r = await sendAutomated(db, "main", { leadId: await lead(), origin: "automation", body: "hi there" });
    assert.match(r.reason ?? "", /template/i);
  });

  await test("the sending switch holds automatic messages", async () => {
    await db.query("UPDATE outreach_settings SET sending_enabled=FALSE");
    const before = sentToMeta.length;
    const r = await sendAutomated(db, "main", { leadId: await lead(), origin: "automation", templateId: template });
    await db.query("UPDATE outreach_settings SET sending_enabled=TRUE");
    assert.equal(r.status, "waiting", r.reason);
    assert.equal(sentToMeta.length, before);
  });

  await test("outside sending hours a message waits, then goes", async () => {
    await db.query("UPDATE outreach_messages SET status='cancelled' WHERE status='approved'");
    const hour = new Date(Date.now() + 330 * 60_000).getUTCHours();
    await hours(hour >= 12 ? 0 : 13, hour >= 12 ? 11 : 24);
    const r = await sendAutomated(db, "main", { leadId: await lead(), origin: "reminder", templateId: template });
    assert.equal(r.status, "waiting", r.reason);
    await hours(0, 24);
    await db.query("UPDATE outreach_messages SET scheduled_for=now() WHERE id=$1", [r.messageId]);
    await sendWaiting(db, "main");
    assert.equal((await one("SELECT status FROM outreach_messages WHERE id=$1", [r.messageId])).status, "sent");
  });

  await test("sending hours respect Sunday", async () => {
    const h = { send_start_hour: 10, send_end_hour: 18, send_sundays: false };
    const sunday = new Date("2026-12-27T06:00:00Z");
    assert.equal(withinSendingHours(h, sunday), false);
    assert.equal(nextSendingTime(h, sunday).toISOString(), "2026-12-28T04:30:00.000Z");
  });

  await test("STOP blocks everything afterwards", async () => {
    const id = await lead();
    await applyInboundReply(db, "main", { leadIds: [id], text: "STOP", at: new Date(), createReviewTask: true });
    const r = await sendAutomated(db, "main", { leadId: id, origin: "automation", templateId: template });
    assert.equal(r.status, "skipped");
    assert.equal((await one("SELECT consent_status FROM leads WHERE id=$1", [id])).consent_status, "refused");
  });

  await test("replies are sorted", async () => {
    assert.equal(classifyReply("Not interested"), "not_interested");
    assert.equal(classifyReply("can I see a demo"), "demo");
    assert.equal(classifyReply("price evlo"), "price");
    assert.equal(classifyReply("Yes, tell me more"), "interested");
  });

  await test("a sequence stops when the customer replies", async () => {
    const id = await lead();
    const seq = (await one("INSERT INTO sequences (name) VALUES ('s') RETURNING id")).id as string;
    for (const step of [1, 2]) await db.query("INSERT INTO sequence_steps VALUES ($1,$2,0,$3)", [seq, step, template]);
    assert.equal(await enroll(db, seq, { leadIds: [id] }), 1);
    await runSequences(db, "main");
    await applyInboundReply(db, "main", { leadIds: [id], text: "ok", at: new Date(), createReviewTask: false });
    const before = sentToMeta.length;
    await runSequences(db, "main");
    assert.equal(sentToMeta.length, before);
    assert.equal((await one("SELECT status FROM sequence_enrollments WHERE lead_id=$1", [id])).status, "stopped");
  });

  await test("autopilot is off by default and needs consent and an approved template", async () => {
    const actor = { type: "api_key" as const, id: null, name: "test" };
    const draft = (leadId: string) => messageService.draft(db, leadId,
      { channel: "whatsapp", template_name: "intro", template_variables: ["A"], language: "en", body: "anything" }, actor);
    const first = await draft(await lead());
    assert.equal(first.body, "Hello A, demo?", "preview must show the approved wording");
    assert.equal(await autoApprove(db, "main", first.message_id), false);
    await db.query("UPDATE outreach_settings SET auto_approve=TRUE, auto_daily_limit=1");
    assert.equal(await autoApprove(db, "main", (await draft(await lead("unknown"))).message_id), false);
    assert.equal(await autoApprove(db, "main", first.message_id), true);
    const second = await draft(await lead());
    await autoApprove(db, "main", second.message_id);
    await sendWaiting(db, "main");
    const r = await one("SELECT count(*)::int AS sent FROM outreach_messages WHERE origin='autopilot' AND status='sent'");
    assert.equal(r.sent, 1, "daily autopilot limit");
  });

  await test("a quiet lead triggers follow-up only once", async () => {
    const id = await lead();
    await db.query("UPDATE leads SET last_contacted_at = now() - interval '30 hours' WHERE id=$1", [id]);
    await fireTimedTriggers(db, "main");
    await fireTimedTriggers(db, "main");
    const r = await one("SELECT count(*)::int AS n FROM trigger_log WHERE key=$1", [`no_response_24h:${id}`]);
    assert.equal(r.n, 1);
  });

  await test("daily report is written once, after 6 PM", async () => {
    assert.equal(await dailyReport(db, "main", new Date("2026-12-28T06:00:00Z")), false);
    assert.equal(await dailyReport(db, "main", new Date("2026-12-28T13:00:00Z")), true);
    assert.equal(await dailyReport(db, "main", new Date("2026-12-28T14:00:00Z")), false);
  });

  await test("unapproved WhatsApp templates cannot be drafted", async () => {
    const actor = { type: "api_key" as const, id: null, name: "muse" };
    await db.query(
      `INSERT INTO message_templates (name, channel, body, approval_status, meta_template_name, meta_language)
       VALUES ('Draft Only','whatsapp','Hi {{1}}','draft','draft_only','en')`
    );
    await assert.rejects(
      () => messageService.draft(db, await lead(),
        { channel: "whatsapp", template_name: "draft_only", template_variables: ["A"], language: "en", body: "Hi A" }, actor),
      (err: any) => err?.code === "TEMPLATE_NOT_APPROVED"
    );
  });

  await test("Meta sync updates status, notifies admins, and runs every 15 minutes", async () => {
    const adminUser = (await one(
      "INSERT INTO users (username, email, password_hash, full_name, role) VALUES ('admin1','a@b.c','x','Admin','admin') RETURNING id"
    )).id as string;
    await db.query(
      `INSERT INTO integration_settings (provider, is_enabled, config_encrypted)
       VALUES ('meta_whatsapp', TRUE, $1)
       ON CONFLICT (provider) DO UPDATE SET is_enabled = TRUE, config_encrypted = EXCLUDED.config_encrypted`,
      [JSON.stringify({ accessToken: "fake", phoneNumberId: "1" })]
    );
    await db.query(
      `INSERT INTO message_templates (name, channel, body, approval_status, meta_template_id, meta_template_name, meta_language)
       VALUES ('Pending Promo','whatsapp','Hello {{1}}','pending','222','pending_promo','en'),
              ('Pending Bad','whatsapp','Buy {{1}}','pending','333','pending_bad','en')`
    );

    const prevAdapter = axios.defaults.adapter;
    axios.defaults.adapter = async (config: any) => {
      if (config.method === "get") {
        return {
          status: 200, statusText: "", headers: {}, config,
          data: {
            data: [
              { id: "111", name: "intro", language: "en", status: "APPROVED", category: "MARKETING", components: [{ type: "BODY", text: "Hello {{1}}, demo?" }] },
              { id: "222", name: "pending_promo", language: "en", status: "APPROVED", category: "MARKETING", components: [{ type: "BODY", text: "Hello {{1}}" }] },
              { id: "333", name: "pending_bad", language: "en", status: "REJECTED", category: "MARKETING", rejected_reason: "PROMOTIONAL_CONTENT", components: [{ type: "BODY", text: "Buy {{1}}" }] },
            ],
          },
        };
      }
      return prevAdapter!(config);
    };
    try {
      const t0 = 1_700_000_000_000;
      assert.equal(await syncMetaTemplatesIfDue(db, "main", t0), true);
      assert.equal(await syncMetaTemplatesIfDue(db, "main", t0 + 5 * 60_000), false);
      assert.equal(await syncMetaTemplatesIfDue(db, "main", t0 + 15 * 60_000), true);

      const promo = await one("SELECT approval_status FROM message_templates WHERE meta_template_id='222'");
      const bad = await one("SELECT approval_status, rejection_reason FROM message_templates WHERE meta_template_id='333'");
      assert.equal(promo.approval_status, "approved");
      assert.equal(bad.approval_status, "rejected");
      assert.equal(bad.rejection_reason, "PROMOTIONAL_CONTENT");

      const notifs = await db.query("SELECT type, title FROM notifications WHERE user_id=$1 ORDER BY created_at", [adminUser]);
      assert.equal(notifs.rows.some((r) => r.type === "template_approved"), true);
      assert.equal(notifs.rows.some((r) => r.type === "template_rejected"), true);

      await waTemplateService.sync(db, "main");
    } finally {
      axios.defaults.adapter = prevAdapter;
    }
  });

  await test("scheduled approved message is sent by scheduler when due", async () => {
    const actor = { type: "api_key" as const, id: null, name: "muse" };
    const past = new Date(Date.now() - 60_000).toISOString();
    const drafted = await messageService.draft(db, await lead(), {
      channel: "whatsapp", template_name: "intro", template_variables: ["Scheduled"], language: "en",
      body: "Hello Scheduled, demo?", scheduled_for: past,
    }, actor);
    await messageService.approve(db, "main", drafted.message_id, { type: "user", id: null, name: "sales" });
    await sendWaiting(db, "main");
    assert.equal((await one("SELECT status FROM outreach_messages WHERE id=$1", [drafted.message_id])).status, "sent");
  });
} finally {
  await db.end();
  await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
  await admin.end();
}

console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
