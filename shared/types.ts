import { z } from "zod";

// ─── API Response Envelope ───────────────────────────────────

export type ApiSuccess<T> = {
  ok: true;
  data: T;
  meta?: { total: number; page: number; limit: number };
};

export type ApiError = {
  ok: false;
  code: string;
  message: string;
  details?: string;
};

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

// ─── Auth ────────────────────────────────────────────────────

export const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export type LoginPayload = z.infer<typeof loginSchema>;

export type AuthResponse = {
  ok: true;
  token: string;
  tenantId: string;
  user: {
    id: string;
    username: string;
    fullName: string;
    role: string;
    email?: string | null;
    emailVerified?: boolean;
  };
};

// ─── JWT Payload ─────────────────────────────────────────────

export type JwtPayload = {
  sub: string;         // userId
  tenantId: string;
  role: "admin" | "manager" | "counsellor" | "viewer";
  iat: number;
  exp: number;
};

// ─── Lead Query Filters ──────────────────────────────────────

export const leadQuerySchema = z.object({
  // Free-text stage key — validated against the tenant's pipeline_stages table, not a
  // fixed list, so any business can filter by its own custom stages.
  stage: z.string().min(1).optional(),
  source: z
    .enum(["meta_ads", "website", "manual", "excel_import", "walk_in", "phone", "referral", "whatsapp"])
    .optional(),
  assignedTo: z.string().uuid().optional(),
  campaignId: z.string().uuid().optional(),
  search: z.string().optional(),         // name / phone / email
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type LeadQuery = z.infer<typeof leadQuerySchema>;

// ─── Task Query Filters ──────────────────────────────────────

export const taskQuerySchema = z.object({
  assignedTo: z.string().uuid().optional(),
  status: z.enum(["pending", "in_progress", "done", "overdue", "cancelled"]).optional(),
  dueToday: z.coerce.boolean().optional(),
  overdue: z.coerce.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type TaskQuery = z.infer<typeof taskQuerySchema>;

// ─── Automation ──────────────────────────────────────────────

export type TriggerEvent =
  | "lead_created"
  | "lead_stage_changed"
  | "lead_assigned"
  | "no_response_24h"
  | "no_response_48h"
  | "demo_scheduled"
  | "demo_completed"
  | "payment_link_sent"
  | "payment_pending_24h"
  | "task_overdue"
  | "sla_breach"
  | "lead_re_entered_pipeline"
  | "payment_received"
  | "enrollment_completed"
  | "batch_assigned"
  | "nps_submitted"
  | "lead_source_changed"
  | "deal_created"
  | "deal_stage_changed"
  | "deal_won"
  | "deal_lost";

export type AutomationAction =
  | { type: "send_message"; channel: string; templateId?: string; body?: string; subject?: string }
  | { type: "assign_task"; taskType: string; title: string; dueHours: number; priority?: string }
  | { type: "escalate"; toUserId?: string; message?: string }
  | { type: "change_stage"; toStage: string }
  | { type: "reassign"; toUserId: string }
  | { type: "add_note"; noteBody: string }
  | { type: "update_field"; fieldName: string; fieldValue: string }
  | { type: "send_notification"; notifTitle: string; notifBody: string }
  | { type: "add_tag"; tag: string }
  | { type: "webhook"; url: string };

// ─── Communication Send Request ──────────────────────────────

export const sendMessageSchema = z.object({
  leadId: z.string().uuid(),
  channel: z.enum(["whatsapp", "email", "sms", "ivr", "manual_call"]),
  templateId: z.string().uuid().optional(),
  subject: z.string().optional(),
  body: z.string().min(1),
  taskId: z.string().uuid().optional(),
});

export type SendMessagePayload = z.infer<typeof sendMessageSchema>;

// ─── Lead Score Breakdown ────────────────────────────────────

export type LeadScoreBreakdown = {
  sourceScore: number;
  responseScore: number;
  engagementScore: number;
  profileScore: number;
  stageScore: number;
  recencyScore: number;
  total: number;
  label: "cold" | "warm" | "hot" | "very_hot";
};

// ─── Real-time Socket Events ──────────────────────────────────

export type SocketEvent =
  | { event: "lead:created"; payload: { leadId: string; leadNo: string } }
  | { event: "lead:stage_changed"; payload: { leadId: string; from: string; to: string } }
  | { event: "lead:assigned"; payload: { leadId: string; toUserId: string } }
  | { event: "task:created"; payload: { taskId: string; leadId: string } }
  | { event: "task:overdue"; payload: { taskId: string; leadId: string } }
  | { event: "message:delivered"; payload: { leadId: string; messageId: string } }
  | { event: "message:replied"; payload: { leadId: string; messageId: string; body: string } }
  | { event: "sla:breached"; payload: { leadId: string; taskId?: string } }
  | { event: "notification"; payload: { type: string; message: string; severity: "info" | "warning" | "error" } }
  | { event: "deal:created"; payload: { dealId: string; companyId?: string; leadId?: string; stage: string } }
  | { event: "deal:stage_changed"; payload: { dealId: string; from: string; to: string; companyId?: string; leadId?: string } }
  | { event: "deal:updated"; payload: { dealId: string; companyId?: string; leadId?: string } }
  | { event: "deal:deleted"; payload: { dealId: string } };

// ─── Duplicate Detection Result ──────────────────────────────

export type DuplicateCheckResult = {
  isDuplicate: boolean;
  matchedLeadId?: string;
  matchedLeadNo?: string;
  confidence: "exact_phone" | "exact_email" | "fuzzy_name" | "none";
};

// ─── Report Export Request ───────────────────────────────────

export const reportExportSchema = z.object({
  type: z.enum(["funnel", "counsellor", "campaign_roi", "conversion", "all_leads", "pipeline_value"]),
  format: z.enum(["pdf", "excel"]),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  counsellorId: z.string().uuid().optional(),
  campaignId: z.string().uuid().optional(),
});

export type ReportExportPayload = z.infer<typeof reportExportSchema>;
