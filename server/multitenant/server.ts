import express, { type Express } from "express";
import { createServer, request as httpRequest } from "http";
import { Server as SocketIOServer } from "socket.io";
import crypto from "crypto";
import path from "path";
import { helmetMiddleware, corsMiddleware, apiRateLimit } from "./middleware/security.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { patchAsyncErrors } from "./middleware/patchAsyncErrors.js";

// Must run before any routes are registered
patchAsyncErrors();
import { env } from "./env.js";
import { setIo } from "./lib/ioRegistry.js";

import authRouter        from "./routes/auth.js";
import leadsRouter       from "./routes/leads.js";
import tasksRouter       from "./routes/tasks.js";
import communicationsRouter from "./routes/communications.js";
import campaignsRouter   from "./routes/campaigns.js";
import automationRouter  from "./routes/automation.js";
import reportsRouter     from "./routes/reports.js";
import adminRouter        from "./routes/admin.js";
import webhooksRouter     from "./routes/webhooks.js";
import chellaWebhookRouter from "./routes/chellaWebhook.js";
import reengagementRouter from "./routes/reengagement.js";
import notificationsRouter from "./routes/notifications.js";
import studentsRouter     from "./routes/students.js";
import pipelineRouter     from "./routes/pipeline.js";
import devToolsRouter     from "./routes/devTools.js";
import metaConsoleRouter  from "./routes/metaConsole.js";
import paymentsRouter     from "./routes/payments.js";
import companiesRouter    from "./routes/companies.js";
import dealsRouter        from "./routes/deals.js";
import batchesRouter      from "./routes/batches.js";
import targetsRouter      from "./routes/targets.js";
import quotationsRouter   from "./routes/quotations.js";
import attendanceRouter   from "./routes/attendance.js";
import demosRouter        from "./routes/demos.js";
import placementsRouter   from "./routes/placements.js";
import activitiesRouter   from "./routes/activities.js";
import npsRouter          from "./routes/nps.js";
import broadcastsRouter      from "./routes/broadcasts.js";
import publicEnquiryRouter   from "./routes/publicEnquiry.js";
import enquiriesRouter       from "./routes/enquiries.js";
import pipelineStagesRouter  from "./routes/pipelineStages.js";
import customFieldsRouter    from "./routes/customFields.js";
import integrationsRouter    from "./routes/integrations.js";
import webhookSubscriptionsRouter from "./routes/webhookSubscriptions.js";
import apiKeysRouter         from "./routes/apiKeys.js";
import apiV1Router           from "./routes/v1/index.js";
import outreachRouter        from "./routes/outreach.js";
import ticketsRouter          from "./routes/tickets.js";
import publicTicketsRouter    from "./routes/publicTickets.js";
import chatbotRouter          from "./routes/chatbot.js";
import { verifyToken } from "./auth/jwt.js";
import { TENANT_ID } from "./tenant/registry.js";

export function createApp(): {
  app: Express;
  httpServer: ReturnType<typeof createServer>;
  io: SocketIOServer;
} {
  const app = express();

  // Trust the first hop (Nginx) so req.hostname/req.protocol/req.secure reflect
  // the original client request, not the reverse proxy — needed for the
  // subdomain-based routing below and for secure-cookie/rate-limit correctness.
  app.set("trust proxy", 1);

  // ─── Security & Parsing ────────────────────────────────────
  app.use(helmetMiddleware);
  app.use(corsMiddleware);

  // Raw body capture for Meta webhook HMAC verification (Lead Ads + WhatsApp).
  // express.raw() marks req._body = true internally, which makes the later
  // global express.json() middleware silently SKIP re-parsing (body-parser
  // checks that flag and no-ops) — so req.body would otherwise stay a raw
  // Buffer instead of a parsed object. Parse it back to JSON ourselves here
  // so both the signature check (needs raw bytes) and the route handler
  // (needs a parsed object) get what they expect.
  const rawBodyCapture = (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    const buf = req.body as Buffer;
    (req as unknown as { rawBody: Buffer }).rawBody = buf;
    try {
      req.body = buf && buf.length ? JSON.parse(buf.toString("utf-8")) : {};
    } catch {
      req.body = {};
    }
    next();
  };
  app.use("/api/webhooks/meta", express.raw({ type: "application/json" }), rawBodyCapture);
  app.use("/api/webhooks/whatsapp", express.raw({ type: "application/json" }), rawBodyCapture);

  // Muse/Chella sends replies to this CRM-hosted endpoint. Preserve exact raw
  // JSON bytes so the receiver can verify the shared HMAC signature.
  app.use("/webhooks/chella-whatsapp-reply", express.raw({ type: "application/json", limit: "1mb" }), rawBodyCapture, chellaWebhookRouter);

  // Razorpay webhook — JSON body (signature verified inside handler)
  app.use("/api/webhooks/razorpay", express.raw({ type: "application/json" }), rawBodyCapture);

  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true }));

  // ─── API Rate Limiting ─────────────────────────────────────
  // /api/v1 has its own per-key limiter. Meta's signed webhooks must never be turned away.
  app.use("/api", (req, res, next) =>
    /^\/(v1\/|webhooks\/(whatsapp|meta)\b)/.test(req.path) ? next() : apiRateLimit(req, res, next));

  // ─── Routes ───────────────────────────────────────────────
  app.use("/api/auth",        authRouter);
  app.use("/api/leads",       leadsRouter);
  app.use("/api/tasks",       tasksRouter);
  app.use("/api/comms",       communicationsRouter);
  app.use("/api/campaigns",   campaignsRouter);
  app.use("/api/automation",  automationRouter);
  app.use("/api/reports",     reportsRouter);
  app.use("/api/tickets",     ticketsRouter);
  app.use("/api/admin",         adminRouter);
  app.use("/api/admin/pipeline-stages", pipelineStagesRouter);
  app.use("/api/admin/custom-fields",   customFieldsRouter);
  app.use("/api/admin/integrations",    integrationsRouter);
  app.use("/api/admin/webhooks",        webhookSubscriptionsRouter);
  app.use("/api/admin/chatbot",         chatbotRouter);
  app.use("/api/admin/api-keys",        apiKeysRouter);

  app.use("/api/admin/outreach",        outreachRouter);

  // External integration API — authenticated via API key instead of JWT
  app.use("/api/v1", apiV1Router);
  app.use("/api/reengagement",  reengagementRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/students",      studentsRouter);
  app.use("/api/pipeline",      pipelineRouter);
  app.use("/api/webhooks",      webhooksRouter);
  app.use("/api/payments",     paymentsRouter);
  app.use("/api/companies",    companiesRouter);
  app.use("/api/deals",        dealsRouter);
  app.use("/api/batches",      batchesRouter);
  app.use("/api/targets",      targetsRouter);
  app.use("/api/quotations",   quotationsRouter);
  app.use("/api/attendance",   attendanceRouter);
  app.use("/api/demos",        demosRouter);
  app.use("/api/placements",   placementsRouter);
  app.use("/api/activities",   activitiesRouter);
  app.use("/api/nps",          npsRouter);
  app.use("/api/broadcasts",    broadcastsRouter);

  // Public enquiry — no auth required (website contact form)
  app.use("/api/public/enquiry", publicEnquiryRouter);

  // Public ticket portal — no auth required (customer self-service, token-gated per ticket)
  app.use("/api/public/tickets", publicTicketsRouter);

  // Web enquiries — authenticated (CRM staff view)
  app.use("/api/enquiries", enquiriesRouter);

  // Dev tools — only available in development
  if (env.NODE_ENV === "development") {
    app.use("/api/dev", devToolsRouter);
    app.use("/api/internal/meta", metaConsoleRouter);
  }

  // Health check
  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "aadhirai-crm", ts: new Date().toISOString() });
  });

  // Serve React website + CRM app in production — one Node process answers both
  // aadhiraiinnovations.com (marketing site) and crm.aadhiraiinnovations.com (this
  // app), routed by hostname first, then by path for the root domain.
  //
  // Paths are resolved relative to process.cwd(), not import.meta.url: this file
  // is bundled by esbuild into a single flat dist/server.js at build time, so
  // import.meta.url at runtime points at the bundle itself (dist/), not this
  // file's original nested location (server/multitenant/) — an import.meta.url-
  // relative "../public"/"../../website/dist" would resolve one level too high.
  // process.cwd() is reliable here because the Dockerfile's CMD (and any bare
  // `node dist/server.js` invocation) always runs from the project root.
  if (env.NODE_ENV === "production") {
    const websiteDist = path.resolve(process.cwd(), "website/dist");
    const crmPublic   = path.resolve(process.cwd(), "dist/public");
    const isCrmHost = (req: express.Request) => req.hostname.startsWith("crm.");

    // Both apps ship /sw.js. Select the correct service worker by host first.
    app.get("/sw.js", (req, res, next) => {
      const serviceWorker = path.join(isCrmHost(req) ? crmPublic : websiteDist, "sw.js");
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.sendFile(serviceWorker, (err) => { if (err) next(err); });
    });

    // Serve website static assets (Vite build — hashed filenames, no collision)
    app.use(express.static(websiteDist, { index: false }));
    // Serve CRM static assets
    app.use(express.static(crmPublic, { index: false }));

    // The crm. subdomain always gets the CRM SPA, even on paths ("/", "/about", …)
    // that would otherwise match the marketing site's routes on the root domain.
    // Public website SPA routes → website React app (root domain only)
    const websiteRoutes = ["/", "/courses", "/certified", "/projects", "/products", "/about", "/contact"];
    for (const route of websiteRoutes) {
      app.get(route, (req, res) => {
        res.sendFile(path.join(isCrmHost(req) ? crmPublic : websiteDist, "index.html"));
      });
    }
    app.get("/courses/*", (req, res) => {
      res.sendFile(path.join(isCrmHost(req) ? crmPublic : websiteDist, "index.html"));
    });

    // All other non-API routes → CRM SPA (both hostnames)
    app.get("*", (_req, res) => {
      res.sendFile(path.join(crmPublic, "index.html"));
    });
  }

  // In development, mirror production routing:
  //   - known website SPA routes → website Vite dev server (port 5174)
  //   - everything else          → CRM Vite dev server    (port 5173)
  if (env.NODE_ENV !== "production") {
    const WEBSITE_DEV_PORT = 5174;
    const CRM_DEV_PORT     = 5173;

    // Same set as production websiteRoutes + prefix wildcards
    const WEBSITE_PATHS = new Set(["/", "/courses", "/certified", "/projects", "/products", "/about", "/contact"]);
    const isWebsitePath = (p: string) =>
      WEBSITE_PATHS.has(p) || p.startsWith("/courses/");

    app.use((req, res, next) => {
      if (req.path.startsWith("/api/") || req.path === "/health") { next(); return; }
      const port = isWebsitePath(req.path) ? WEBSITE_DEV_PORT : CRM_DEV_PORT;
      const label = port === WEBSITE_DEV_PORT ? "Website" : "CRM";
      const cmd   = port === WEBSITE_DEV_PORT ? "cd website && npm run dev" : "npm run dev:client";

      const proxyReq = httpRequest(
        {
          hostname: "::1",
          port,
          path: req.url,
          method: req.method,
          headers: { ...req.headers, host: `localhost:${port}` },
        },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode!, proxyRes.headers as any);
          proxyRes.pipe(res);
        }
      );
      proxyReq.on("error", () => {
        res.status(503).type("html").send(
          `<pre style="padding:2rem;font-family:monospace">${label} dev server not running on port ${port}.\nStart it: ${cmd}</pre>`
        );
      });
      proxyReq.end();
    });
  }

  // ─── Error Handler (must be last) ─────────────────────────
  app.use(errorHandler as any);

  // ─── HTTP + Socket.io ──────────────────────────────────────
  const httpServer = createServer(app);

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.CORS_ORIGINS.split(",").map((o) => o.trim()),
      credentials: true,
    },
    path: "/socket.io",
  });

  // Live updates only for signed-in users
  io.use((socket, next) => {
    try {
      const { sub } = verifyToken(String(socket.handshake.auth["token"] ?? ""));
      socket.join(`tenant:${TENANT_ID}`);
      socket.join(`user:${sub}`);
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  // Register io globally for services/workers
  setIo(io);

  // Attach io to app for use in route handlers
  (app as unknown as { io: SocketIOServer }).io = io;

  return { app, httpServer, io };
}
