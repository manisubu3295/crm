import { useState } from "react";
import type React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus, Zap, Play, Pause, Trash2, ChevronDown, ChevronUp,
  MessageSquare, CheckSquare, ArrowRight, Users, X, GripVertical,
  Clock, Loader2, CheckCircle2, XCircle, RefreshCw,
  FileText, Edit2, Bell, Tag,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "../components/layout/AppShell.js";
import { Button } from "../components/ui/button.js";
import { Badge } from "../components/ui/badge.js";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.js";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../components/ui/dialog.js";
import { Input } from "../components/ui/input.js";
import { apiRequest } from "../lib/queryClient.js";
import { timeAgo, STAGE_LABELS } from "../lib/utils.js";

// ─── Constants ────────────────────────────────────────────────

const TRIGGER_LABELS: Record<string, string> = {
  lead_created:             "New lead created",
  lead_stage_changed:       "Lead stage changed",
  lead_assigned:            "Lead assigned",
  no_response_24h:          "No response for 24 hours",
  no_response_48h:          "No response for 48 hours",
  demo_scheduled:           "Demo scheduled",
  demo_completed:           "Demo completed",
  payment_link_sent:        "Payment link sent",
  payment_pending_24h:      "Payment pending 24 hours",
  task_overdue:             "Task overdue",
  sla_breach:               "SLA breach",
  lead_re_entered_pipeline: "Lead re-entered pipeline",
  payment_received:         "Payment received",
  enrollment_completed:     "Enrollment completed",
  batch_assigned:           "Assigned to batch",
  nps_submitted:            "NPS score submitted",
  lead_source_changed:      "Lead source changed",
};

const CHANNELS = [
  { value: "whatsapp", label: "WhatsApp",  color: "text-green-600",  bg: "bg-green-50" },
  { value: "email",    label: "Email",     color: "text-blue-600",   bg: "bg-blue-50" },
  { value: "sms",      label: "SMS",       color: "text-purple-600", bg: "bg-purple-50" },
  { value: "ivr",      label: "IVR Call",  color: "text-orange-600", bg: "bg-orange-50" },
];

const ACTION_TYPES = [
  { value: "send_message",      label: "Send Message",       icon: MessageSquare },
  { value: "assign_task",       label: "Assign Task",        icon: CheckSquare },
  { value: "change_stage",      label: "Change Stage",       icon: ArrowRight },
  { value: "escalate",          label: "Escalate",           icon: Users },
  { value: "add_note",          label: "Add Note",           icon: FileText },
  { value: "update_field",      label: "Update Field",       icon: Edit2 },
  { value: "send_notification", label: "Send Notification",  icon: Bell },
  { value: "add_tag",           label: "Add Tag",            icon: Tag },
];

const TASK_TYPES = ["call", "follow_up", "demo", "email", "whatsapp", "meeting", "other"];
const PRIORITIES = ["low", "medium", "high", "urgent"];
const STAGES = Object.entries(STAGE_LABELS).map(([v, l]) => ({ value: v, label: l }));

const LEAD_SOURCES = [
  { value: "meta_ads",     label: "Meta Ads" },
  { value: "website",      label: "Website" },
  { value: "manual",       label: "Manual Entry" },
  { value: "excel_import", label: "Excel Import" },
  { value: "walk_in",      label: "Walk-in" },
  { value: "phone",        label: "Phone" },
  { value: "referral",     label: "Referral" },
];

// ─── Types ────────────────────────────────────────────────────

type ActionStep = {
  id: string;
  type: "send_message" | "assign_task" | "change_stage" | "escalate" | "add_note" | "update_field" | "send_notification" | "add_tag";
  // send_message
  channel?: string;
  templateId?: string;
  // assign_task
  taskType?: string;
  title?: string;
  dueHours?: number;
  priority?: string;
  // change_stage
  toStage?: string;
  // escalate
  toUserId?: string;
  message?: string;
  // add_note
  noteBody?: string;
  // update_field
  fieldName?: string;
  fieldValue?: string;
  // send_notification
  notifTitle?: string;
  notifBody?: string;
  // add_tag
  tag?: string;
};

function makeAction(): ActionStep {
  return { id: crypto.randomUUID(), type: "assign_task", taskType: "call", title: "", dueHours: 24, priority: "high" };
}

// ─── Main Page ────────────────────────────────────────────────

export function AutomationPage() {
  const [showNew, setShowNew]         = useState(false);
  const [editRule, setEditRule]         = useState<any>(null);
  const [showBulkTrigger, setShowBulkTrigger] = useState(false);
  const qc = useQueryClient();

  const { data: rules }     = useQuery({ queryKey: ["automation-rules"],    queryFn: () => apiRequest<any>("GET", "/api/automation/rules") });
  const { data: logs }      = useQuery({ queryKey: ["automation-logs"],     queryFn: () => apiRequest<any>("GET", "/api/automation/logs"), refetchInterval: 10_000 });
  const { data: templates } = useQuery({ queryKey: ["comms-templates"],     queryFn: () => apiRequest<any>("GET", "/api/comms/templates") });
  const { data: users }     = useQuery({ queryKey: ["admin-users"],         queryFn: () => apiRequest<any>("GET", "/api/admin/users") });
  const { data: qStats }    = useQuery({ queryKey: ["automation-queue-stats"], queryFn: () => apiRequest<any>("GET", "/api/automation/queue/stats"), refetchInterval: 5_000 });
  const { data: courses }   = useQuery({ queryKey: ["admin-courses"],       queryFn: () => apiRequest<any>("GET", "/api/admin/courses") });
  const { data: batches }   = useQuery({ queryKey: ["batches-list"],        queryFn: () => apiRequest<any>("GET", "/api/batches") });

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiRequest("PATCH", `/api/automation/rules/${id}`, { isActive }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["automation-rules"] }); toast.success("Rule updated"); },
  });

  const remove = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/automation/rules/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["automation-rules"] }); toast.success("Rule removed"); },
  });

  const ruleList   = rules?.data   ?? [];
  const logList    = logs?.data    ?? [];
  const tmplList   = templates?.data ?? [];
  const userList   = users?.data   ?? [];
  const courseList = courses?.data ?? [];
  const batchList  = batches?.data ?? [];
  const stats      = qStats?.data  ?? { waiting: 0, active: 0, delayed: 0, failed: 0, completed: 0 };

  return (
    <AppShell title="Automation Engine">
      <div className="mb-5 flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {ruleList.filter((r: any) => r.is_active).length} active of {ruleList.length} rules
        </p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowBulkTrigger(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Bulk Re-trigger
          </Button>
          <Button onClick={() => setShowNew(true)} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            <Plus className="h-4 w-4" /> New Rule
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Rules */}
        <div className="space-y-3 lg:col-span-2">
          {ruleList.length === 0 && (
            <Card className="border-dashed border-2">
              <CardContent className="py-16 text-center">
                <Zap className="mx-auto mb-3 h-10 w-10 text-muted-foreground/30" />
                <p className="font-medium text-muted-foreground">No automation rules yet</p>
                <p className="mt-1 text-sm text-muted-foreground/70">Create your first rule to automate follow-ups</p>
                <Button className="mt-4 bg-indigo-600 hover:bg-indigo-700 text-white" size="sm" onClick={() => setShowNew(true)}>
                  <Plus className="h-3.5 w-3.5" /> New Rule
                </Button>
              </CardContent>
            </Card>
          )}

          {ruleList.map((rule: any) => (
            <RuleCard
              key={rule.id}
              rule={rule}
              tmplList={tmplList}
              courseList={courseList}
              userList={userList}
              onToggle={() => toggle.mutate({ id: rule.id, isActive: !rule.is_active })}
              onDelete={() => remove.mutate(rule.id)}
              onEdit={() => setEditRule(rule)}
            />
          ))}
        </div>

        {/* Right column: Queue Status + Execution log */}
        <div className="space-y-4">
          {/* Queue Status */}
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center justify-between">
                Queue Status
                <span className="text-[10px] font-normal text-muted-foreground">live · 5s</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="pb-4">
              <div className="grid grid-cols-2 gap-2">
                <QueueStatTile icon={<Loader2 className="h-3.5 w-3.5 text-blue-500 animate-spin" />}  label="Active"   value={stats.active}    color="text-blue-600" />
                <QueueStatTile icon={<Clock className="h-3.5 w-3.5 text-amber-500" />}                label="Delayed"  value={stats.delayed}   color="text-amber-600" />
                <QueueStatTile icon={<RefreshCw className="h-3.5 w-3.5 text-slate-400" />}            label="Waiting"  value={stats.waiting}   color="text-slate-600" />
                <QueueStatTile icon={<XCircle className="h-3.5 w-3.5 text-red-500" />}                label="Failed"   value={stats.failed}    color="text-red-600" />
              </div>
              {stats.completed > 0 && (
                <p className="mt-2 text-center text-[10px] text-muted-foreground">
                  <CheckCircle2 className="inline h-3 w-3 text-emerald-500 mr-1" />
                  {stats.completed.toLocaleString()} completed (last 1000 kept)
                </p>
              )}
            </CardContent>
          </Card>

          {/* Execution log */}
          <Card className="border-0 shadow-sm">
            <CardHeader><CardTitle className="text-sm">Recent Executions</CardTitle></CardHeader>
            <CardContent className="p-0">
              {logList.length === 0 && (
                <p className="py-8 text-center text-xs text-muted-foreground">No executions yet</p>
              )}
              {logList.slice(0, 30).map((log: any) => (
                <div key={log.id} className="flex items-start gap-2.5 border-b px-4 py-2.5 last:border-0">
                  <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                    log.status === "success" ? "bg-emerald-500" : log.status === "failed" ? "bg-red-500" : "bg-slate-300"
                  }`} />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-foreground">{log.rule_name}</p>
                    <p className="truncate text-xs text-muted-foreground">{log.lead_name}</p>
                    <p className="text-[10px] text-muted-foreground/60">{timeAgo(log.triggered_at)}</p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      <BulkTriggerDialog
        open={showBulkTrigger}
        onClose={() => setShowBulkTrigger(false)}
        courseList={courseList}
        batchList={batchList}
        userList={userList}
      />

      <RuleBuilderDialog
        open={showNew || !!editRule}
        editData={editRule}
        tmplList={tmplList}
        userList={userList}
        courseList={courseList}
        onClose={() => { setShowNew(false); setEditRule(null); }}
        onSaved={() => qc.invalidateQueries({ queryKey: ["automation-rules"] })}
      />
    </AppShell>
  );
}

// ─── Rule Card ────────────────────────────────────────────────

function RuleCard({ rule, tmplList, courseList, userList, onToggle, onDelete, onEdit }: {
  rule: any; tmplList: any[]; courseList: any[]; userList: any[];
  onToggle: () => void; onDelete: () => void; onEdit: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const actions: ActionStep[] = rule.actions ?? [];

  return (
    <Card className="border-0 shadow-sm overflow-hidden">
      <CardContent className="p-0">
        {/* Header row */}
        <div className="flex items-start gap-3 p-4">
          <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${rule.is_active ? "bg-indigo-50" : "bg-muted"}`}>
            <Zap className={`h-4 w-4 ${rule.is_active ? "text-indigo-600" : "text-muted-foreground"}`} />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-semibold text-[13px] text-foreground">{rule.name}</p>
              <Badge variant={rule.is_active ? "indigo" : "default"} className="text-[10px]">
                {rule.is_active ? "Active" : "Paused"}
              </Badge>
              {rule.delay_minutes > 0 && (
                <Badge variant="warning" className="text-[10px]">
                  Delay {rule.delay_minutes}m
                </Badge>
              )}
              {rule.trigger_conditions && Object.keys(rule.trigger_conditions).length > 0 && (
                <Badge variant="outline" className="text-[10px] border-amber-200 bg-amber-50 text-amber-700">
                  {Object.keys(rule.trigger_conditions).length} condition{Object.keys(rule.trigger_conditions).length > 1 ? "s" : ""}
                </Badge>
              )}
            </div>
            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {TRIGGER_LABELS[rule.trigger_event] ?? rule.trigger_event}
              </span>
              <span className="text-[10px] text-muted-foreground">→ {actions.length} action{actions.length !== 1 ? "s" : ""}</span>
              <span className="text-[10px] text-muted-foreground">· Ran {rule.execution_count}×</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button onClick={() => setExpanded(e => !e)} className="rounded-lg p-1.5 hover:bg-muted transition-colors">
              {expanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
            </button>
            <button onClick={onEdit} className="rounded-lg p-1.5 hover:bg-muted transition-colors text-[11px] font-medium text-indigo-600">
              Edit
            </button>
            <button onClick={onToggle} className="rounded-lg p-1.5 hover:bg-muted transition-colors" title={rule.is_active ? "Pause" : "Activate"}>
              {rule.is_active
                ? <Pause className="h-4 w-4 text-amber-500" />
                : <Play  className="h-4 w-4 text-emerald-500" />}
            </button>
            <button onClick={onDelete} className="rounded-lg p-1.5 hover:bg-muted transition-colors">
              <Trash2 className="h-4 w-4 text-red-400" />
            </button>
          </div>
        </div>

        {/* Expanded action steps */}
        {expanded && (
          <div className="border-t bg-muted/30 px-4 py-3 space-y-2">
            {rule.trigger_conditions && Object.keys(rule.trigger_conditions).length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pb-1">
                <span className="text-[10px] font-bold uppercase text-muted-foreground">Only if:</span>
                {rule.trigger_conditions.course_id && (
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">
                    Course: {courseList.find((c: any) => c.id === rule.trigger_conditions.course_id)?.name ?? "(unknown)"}
                  </span>
                )}
                {rule.trigger_conditions.assigned_to && (
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">
                    Agent: {userList.find((u: any) => u.id === rule.trigger_conditions.assigned_to)?.full_name ?? "(unknown)"}
                  </span>
                )}
                {rule.trigger_conditions.stage && (
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">
                    Stage: {STAGE_LABELS[rule.trigger_conditions.stage as string] ?? rule.trigger_conditions.stage}
                  </span>
                )}
                {rule.trigger_conditions.source && (
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">
                    Source: {LEAD_SOURCES.find(s => s.value === rule.trigger_conditions.source)?.label ?? rule.trigger_conditions.source}
                  </span>
                )}
              </div>
            )}
            {actions.map((a, i) => (
              <ActionBadge key={i} action={a} tmplList={tmplList} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function QueueStatTile({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2">
      {icon}
      <div>
        <p className={`text-sm font-semibold leading-none ${color}`}>{value.toLocaleString()}</p>
        <p className="text-[10px] text-muted-foreground mt-0.5">{label}</p>
      </div>
    </div>
  );
}

function ActionBadge({ action, tmplList }: { action: ActionStep; tmplList: any[] }) {
  const channel = CHANNELS.find(c => c.value === action.channel);
  const tmpl    = tmplList.find((t: any) => t.id === action.templateId);

  return (
    <div className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-xs">
      <span className="font-semibold text-foreground capitalize">{action.type.replace(/_/g, " ")}</span>
      {action.type === "send_message" && channel && (
        <span className={`font-medium ${channel.color}`}>via {channel.label}</span>
      )}
      {action.type === "send_message" && tmpl && (
        <span className="text-muted-foreground truncate max-w-[200px]">"{tmpl.name}"</span>
      )}
      {action.type === "assign_task" && (
        <span className="text-muted-foreground">{action.title} · due in {action.dueHours}h · {action.priority}</span>
      )}
      {action.type === "change_stage" && (
        <span className="text-muted-foreground">→ {STAGE_LABELS[action.toStage ?? ""] ?? action.toStage}</span>
      )}
      {action.type === "escalate" && (
        <span className="text-muted-foreground">{action.message ?? "Escalate to manager"}</span>
      )}
    </div>
  );
}

// ─── Bulk Re-trigger Dialog ──────────────────────────────────

const TRIGGER_EVENT_OPTIONS = [
  { value: "lead_created",          label: "New Lead Created" },
  { value: "lead_stage_changed",    label: "Lead Stage Changed" },
  { value: "lead_assigned",         label: "Lead Assigned" },
  { value: "no_response_24h",       label: "No Response 24h" },
  { value: "no_response_48h",       label: "No Response 48h" },
  { value: "demo_scheduled",        label: "Demo Scheduled" },
  { value: "demo_completed",        label: "Demo Completed" },
  { value: "payment_link_sent",     label: "Payment Link Sent" },
  { value: "payment_pending_24h",   label: "Payment Pending 24h" },
  { value: "task_overdue",          label: "Task Overdue" },
  { value: "sla_breach",            label: "SLA Breach" },
];

const STAGE_OPTIONS = Object.entries(STAGE_LABELS).map(([v, l]) => ({ value: v, label: l }));

function BulkTriggerDialog({ open, onClose, courseList, batchList, userList }: {
  open: boolean; onClose: () => void;
  courseList: any[]; batchList: any[]; userList: any[];
}) {
  const [event, setEvent]       = useState("");
  const [since, setSince]       = useState("");
  const [until, setUntil]       = useState("");
  const [stage, setStage]       = useState("");
  const [courseId, setCourseId] = useState("");
  const [batchId, setBatchId]   = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [skipDone, setSkipDone] = useState(true);
  const [preview, setPreview]   = useState<number | null>(null);
  const [loading, setLoading]   = useState(false);
  const [triggering, setTriggering] = useState(false);

  function reset() {
    setEvent(""); setSince(""); setUntil(""); setStage("");
    setCourseId(""); setBatchId(""); setAssignedTo("");
    setSkipDone(true); setPreview(null);
  }

  async function handlePreview() {
    if (!event) { toast.error("Select an event first"); return; }
    setLoading(true);
    try {
      const r = await apiRequest<any>("POST", "/api/automation/trigger-bulk-filter", {
        event, since: since || undefined, until: until || undefined,
        stage: stage || undefined,
        courseId: courseId || undefined, batchId: batchId || undefined,
        assignedTo: assignedTo || undefined,
        skipAlreadyTriggered: skipDone, dryRun: true,
      });
      setPreview(r.wouldTrigger);
    } catch { toast.error("Preview failed"); }
    finally { setLoading(false); }
  }

  async function handleTrigger() {
    if (!event) return;
    setTriggering(true);
    try {
      const r = await apiRequest<any>("POST", "/api/automation/trigger-bulk-filter", {
        event, since: since || undefined, until: until || undefined,
        stage: stage || undefined,
        courseId: courseId || undefined, batchId: batchId || undefined,
        assignedTo: assignedTo || undefined,
        skipAlreadyTriggered: skipDone, dryRun: false,
      });
      toast.success(`Automation queued for ${r.triggered.toLocaleString()} leads`);
      reset();
      onClose();
    } catch { toast.error("Trigger failed"); }
    finally { setTriggering(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { reset(); onClose(); } }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Bulk Re-trigger Automation</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Event */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Event *</label>
            <select
              value={event}
              onChange={(e) => { setEvent(e.target.value); setPreview(null); }}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">Select an event…</option>
              {TRIGGER_EVENT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          {/* Date range */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Created from</label>
              <Input type="date" value={since} onChange={(e) => { setSince(e.target.value); setPreview(null); }} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Created until</label>
              <Input type="date" value={until} onChange={(e) => { setUntil(e.target.value); setPreview(null); }} />
            </div>
          </div>

          {/* Stage filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Stage filter (optional)</label>
            <select
              value={stage}
              onChange={(e) => { setStage(e.target.value); setPreview(null); }}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All stages</option>
              {STAGE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          {/* Course filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Course (optional)</label>
            <select
              value={courseId}
              onChange={(e) => { setCourseId(e.target.value); setPreview(null); }}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All courses</option>
              {courseList.map((c: any) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* Batch filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Batch (optional)</label>
            <select
              value={batchId}
              onChange={(e) => { setBatchId(e.target.value); setPreview(null); }}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All batches</option>
              {batchList.map((b: any) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>

          {/* Agent filter */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Agent (optional)</label>
            <select
              value={assignedTo}
              onChange={(e) => { setAssignedTo(e.target.value); setPreview(null); }}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All agents</option>
              {userList.filter((u: any) => u.role === "counsellor").map((u: any) => (
                <option key={u.id} value={u.id}>{u.full_name}</option>
              ))}
            </select>
          </div>

          {/* Skip toggle */}
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={skipDone}
              onChange={(e) => { setSkipDone(e.target.checked); setPreview(null); }}
              className="h-4 w-4 rounded border-muted-foreground accent-indigo-600"
            />
            <span className="text-sm text-foreground">Skip leads already successfully triggered</span>
          </label>

          {/* Preview result */}
          {preview !== null && (
            <div className={`rounded-lg px-4 py-3 text-sm font-medium ${
              preview === 0 ? "bg-muted text-muted-foreground" : "bg-indigo-50 text-indigo-700"
            }`}>
              {preview === 0
                ? "No matching leads found"
                : `${preview.toLocaleString()} lead${preview !== 1 ? "s" : ""} will be queued`}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => { reset(); onClose(); }}>Cancel</Button>
          <Button variant="outline" onClick={handlePreview} disabled={!event || loading}>
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Preview count"}
          </Button>
          <Button
            className="bg-indigo-600 hover:bg-indigo-700 text-white"
            onClick={handleTrigger}
            disabled={!event || triggering || preview === 0}
          >
            {triggering ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Trigger"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Rule Builder Dialog ──────────────────────────────────────

function RuleBuilderDialog({ open, editData, tmplList, userList, courseList, onClose, onSaved }: {
  open: boolean;
  editData: any;
  tmplList: any[];
  userList: any[];
  courseList: any[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!editData;

  const [name, setName]           = useState(editData?.name ?? "");
  const [description, setDesc]    = useState(editData?.description ?? "");
  const [trigger, setTrigger]     = useState(editData?.trigger_event ?? "lead_created");
  const [delay, setDelay]         = useState<number>(editData?.delay_minutes ?? 0);
  const [conditions, setConditions] = useState<Record<string, string>>(editData?.trigger_conditions ?? {});
  const [actions, setActions]     = useState<ActionStep[]>(
    editData?.actions?.length ? editData.actions.map((a: any) => ({ id: crypto.randomUUID(), ...a })) : [makeAction()]
  );
  const [saving, setSaving]       = useState(false);

  // Reset when dialog reopens
  const handleOpen = (o: boolean) => { if (!o) onClose(); };

  const addAction = () => setActions(prev => [...prev, makeAction()]);
  const removeAction = (id: string) => setActions(prev => prev.filter(a => a.id !== id));
  const updateAction = (id: string, patch: Partial<ActionStep>) =>
    setActions(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a));

  const save = async () => {
    if (!name.trim()) { toast.error("Rule name is required"); return; }
    if (!actions.length) { toast.error("Add at least one action"); return; }

    // Validate send_message actions have channel + template or body
    for (const a of actions) {
      if (a.type === "send_message" && !a.channel) {
        toast.error("Select a channel for each Send Message action"); return;
      }
      if (a.type === "send_message" && !a.templateId) {
        toast.error("Select a template for each Send Message action"); return;
      }
      if (a.type === "assign_task" && !a.title?.trim()) {
        toast.error("Task title is required"); return;
      }
      if (a.type === "change_stage" && !a.toStage) {
        toast.error("Select a target stage"); return;
      }
      if (a.type === "add_note" && !a.noteBody?.trim()) {
        toast.error("Note body is required"); return;
      }
      if (a.type === "update_field" && (!a.fieldName || !a.fieldValue?.trim())) {
        toast.error("Field name and value are required for Update Field"); return;
      }
      if (a.type === "send_notification" && (!a.notifTitle?.trim() || !a.notifBody?.trim())) {
        toast.error("Title and body required for Send Notification"); return;
      }
      if (a.type === "add_tag" && !a.tag?.trim()) {
        toast.error("Tag is required"); return;
      }
    }

    const triggerConditions = Object.fromEntries(
      Object.entries(conditions).filter(([, v]) => Boolean(v))
    );
    const payload = {
      name: name.trim(),
      description: description.trim() || undefined,
      triggerEvent: trigger,
      delayMinutes: delay,
      triggerConditions: Object.keys(triggerConditions).length ? triggerConditions : undefined,
      actions: actions.map(({ id: _id, ...rest }) => rest),
    };

    setSaving(true);
    try {
      if (isEdit) {
        await apiRequest("PATCH", `/api/automation/rules/${editData.id}`, payload);
        toast.success("Rule updated");
      } else {
        await apiRequest("POST", "/api/automation/rules", payload);
        toast.success("Rule created");
      }
      onSaved();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  // Templates filtered per channel
  const tmplsFor = (ch: string) => tmplList.filter((t: any) => t.channel === ch);

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Automation Rule" : "New Automation Rule"}</DialogTitle>
        </DialogHeader>

        <div className="mt-2 space-y-5">
          {/* Name + description */}
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-foreground">Rule Name *</label>
              <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Welcome message on new lead" />
            </div>
            <div className="col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-foreground">Description</label>
              <Input value={description} onChange={e => setDesc(e.target.value)} placeholder="Optional description" />
            </div>
          </div>

          {/* Trigger + delay */}
          <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
            <p className="text-xs font-bold text-foreground uppercase tracking-wide">When this happens (Trigger)</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 sm:col-span-1">
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Event *</label>
                <select
                  value={trigger} onChange={e => setTrigger(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {Object.entries(TRIGGER_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Execute after (minutes)</label>
                <Input
                  type="number" min={0} step={5} value={delay}
                  onChange={e => setDelay(parseInt(e.target.value, 10) || 0)}
                  placeholder="0 = immediately"
                />
              </div>
            </div>
          </div>

          {/* Conditions */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-foreground uppercase tracking-wide">Only if (Conditions)</p>
              <span className="text-[10px] text-muted-foreground">Leave blank = applies to all leads</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Course</label>
                <select
                  value={conditions.course_id ?? ""}
                  onChange={e => setConditions(c => { const n = { ...c }; if (e.target.value) n.course_id = e.target.value; else delete n.course_id; return n; })}
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">Any course</option>
                  {courseList.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Agent</label>
                <select
                  value={conditions.assigned_to ?? ""}
                  onChange={e => setConditions(c => { const n = { ...c }; if (e.target.value) n.assigned_to = e.target.value; else delete n.assigned_to; return n; })}
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">Any agent</option>
                  {userList.filter((u: any) => ["counsellor", "manager"].includes(u.role)).map((u: any) => (
                    <option key={u.id} value={u.id}>{u.full_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Stage</label>
                <select
                  value={conditions.stage ?? ""}
                  onChange={e => setConditions(c => { const n = { ...c }; if (e.target.value) n.stage = e.target.value; else delete n.stage; return n; })}
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">Any stage</option>
                  {STAGES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">Lead Source</label>
                <select
                  value={conditions.source ?? ""}
                  onChange={e => setConditions(c => { const n = { ...c }; if (e.target.value) n.source = e.target.value; else delete n.source; return n; })}
                  className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">Any source</option>
                  {LEAD_SOURCES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-foreground uppercase tracking-wide">Do these actions</p>
              <button
                onClick={addAction}
                className="flex items-center gap-1 rounded-lg border border-dashed border-indigo-300 px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 transition-colors"
              >
                <Plus className="h-3 w-3" /> Add action
              </button>
            </div>

            {actions.map((action, idx) => (
              <ActionEditor
                key={action.id}
                action={action}
                index={idx}
                tmplsFor={tmplsFor}
                userList={userList}
                onChange={patch => updateAction(action.id, patch)}
                onRemove={() => removeAction(action.id)}
                canRemove={actions.length > 1}
              />
            ))}
          </div>

          {/* Save */}
          <div className="flex justify-end gap-2 pt-1 border-t">
            <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button onClick={save} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              {saving ? "Saving…" : isEdit ? "Save Changes" : "Create Rule"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Single Action Editor ─────────────────────────────────────

function ActionEditor({ action, index, tmplsFor, userList, onChange, onRemove, canRemove }: {
  action: ActionStep;
  index: number;
  tmplsFor: (ch: string) => any[];
  userList: any[];
  onChange: (patch: Partial<ActionStep>) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const ActionIcon = ACTION_TYPES.find(a => a.value === action.type)?.icon ?? Zap;

  return (
    <div className="rounded-xl border border-border bg-background shadow-sm overflow-hidden">
      {/* Action header */}
      <div className="flex items-center gap-2 border-b bg-muted/30 px-3 py-2">
        <GripVertical className="h-4 w-4 text-muted-foreground/40 shrink-0" />
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-700">
          {index + 1}
        </span>

        {/* Action type selector */}
        <select
          value={action.type}
          onChange={e => onChange({ type: e.target.value as ActionStep["type"], channel: undefined, templateId: undefined, toStage: undefined })}
          className="flex-1 rounded-md border border-input bg-background px-2 py-1 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-ring"
        >
          {ACTION_TYPES.map(t => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>

        {canRemove && (
          <button onClick={onRemove} className="rounded p-0.5 text-muted-foreground hover:text-red-500 transition-colors">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Action body */}
      <div className="grid grid-cols-2 gap-3 p-3">
        {action.type === "send_message" && (
          <>
            {/* Channel */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Channel *</label>
              <div className="flex flex-wrap gap-1.5">
                {CHANNELS.map(ch => (
                  <button
                    key={ch.value}
                    type="button"
                    onClick={() => onChange({ channel: ch.value, templateId: undefined })}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                      action.channel === ch.value
                        ? `${ch.bg} ${ch.color} border-current`
                        : "border-border text-muted-foreground hover:border-slate-300"
                    }`}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Template */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                Template * {action.channel ? `(${action.channel})` : ""}
              </label>
              <select
                value={action.templateId ?? ""}
                onChange={e => onChange({ templateId: e.target.value || undefined })}
                disabled={!action.channel}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-xs focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
              >
                <option value="">— Select template —</option>
                {tmplsFor(action.channel ?? "").map((t: any) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              {action.channel && tmplsFor(action.channel).length === 0 && (
                <p className="mt-1 text-[10px] text-amber-600">
                  No {action.channel} templates yet. Create one in Settings → Templates.
                </p>
              )}
            </div>
          </>
        )}

        {action.type === "assign_task" && (
          <>
            <div className="col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Task Title *</label>
              <Input
                value={action.title ?? ""}
                onChange={e => onChange({ title: e.target.value })}
                placeholder="e.g. Follow-up call with lead"
                className="text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Task Type</label>
              <select
                value={action.taskType ?? "call"}
                onChange={e => onChange({ taskType: e.target.value })}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              >
                {TASK_TYPES.map(t => <option key={t} value={t} className="capitalize">{t.replace(/_/g, " ")}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Priority</label>
              <select
                value={action.priority ?? "high"}
                onChange={e => onChange({ priority: e.target.value })}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              >
                {PRIORITIES.map(p => <option key={p} value={p} className="capitalize">{p}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Due in (hours)</label>
              <Input
                type="number" min={1} value={action.dueHours ?? 24}
                onChange={e => onChange({ dueHours: parseInt(e.target.value, 10) || 24 })}
                className="text-xs"
              />
            </div>
          </>
        )}

        {action.type === "change_stage" && (
          <div className="col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Move lead to stage *</label>
            <select
              value={action.toStage ?? ""}
              onChange={e => onChange({ toStage: e.target.value })}
              className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">— Select stage —</option>
              {STAGES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
        )}

        {action.type === "escalate" && (
          <>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Escalate to (optional)</label>
              <select
                value={action.toUserId ?? ""}
                onChange={e => onChange({ toUserId: e.target.value || undefined })}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">— Auto (manager/admin) —</option>
                {userList.filter((u: any) => ["admin", "manager"].includes(u.role)).map((u: any) => (
                  <option key={u.id} value={u.id}>{u.full_name} ({u.role})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Escalation note</label>
              <Input
                value={action.message ?? ""}
                onChange={e => onChange({ message: e.target.value })}
                placeholder="e.g. Lead unresponsive for 48h"
                className="text-xs"
              />
            </div>
          </>
        )}

        {action.type === "add_note" && (
          <div className="col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Note body *</label>
            <Input
              value={action.noteBody ?? ""}
              onChange={e => onChange({ noteBody: e.target.value })}
              placeholder="e.g. Lead enrolled automatically via WhatsApp campaign"
              className="text-xs"
            />
          </div>
        )}

        {action.type === "update_field" && (
          <>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Field *</label>
              <select
                value={action.fieldName ?? ""}
                onChange={e => onChange({ fieldName: e.target.value })}
                className="flex h-9 w-full rounded-lg border border-input bg-background px-3 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">— Select field —</option>
                <option value="city">City</option>
                <option value="qualification">Qualification</option>
                <option value="sub_stage">Sub-stage</option>
                <option value="objection_notes">Objection Notes</option>
                <option value="source">Source</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Value *</label>
              <Input
                value={action.fieldValue ?? ""}
                onChange={e => onChange({ fieldValue: e.target.value })}
                placeholder="New value"
                className="text-xs"
              />
            </div>
          </>
        )}

        {action.type === "send_notification" && (
          <>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Title *</label>
              <Input
                value={action.notifTitle ?? ""}
                onChange={e => onChange({ notifTitle: e.target.value })}
                placeholder="e.g. Payment received"
                className="text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Body *</label>
              <Input
                value={action.notifBody ?? ""}
                onChange={e => onChange({ notifBody: e.target.value })}
                placeholder="e.g. Lead has paid ₹20,000 — follow up for admission"
                className="text-xs"
              />
            </div>
          </>
        )}

        {action.type === "add_tag" && (
          <div className="col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Tag *</label>
            <Input
              value={action.tag ?? ""}
              onChange={e => onChange({ tag: e.target.value })}
              placeholder="e.g. hot-lead, needs-followup, payment-done"
              className="text-xs"
            />
          </div>
        )}
      </div>
    </div>
  );
}
