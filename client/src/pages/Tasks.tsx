import { useState } from "react";
import { Link } from "wouter";
import {
  Plus, CheckCircle2, Clock, AlertTriangle, Phone,
  MessageSquare, Mail, Users, CalendarClock, Loader2,
  ListTodo, X, ChevronDown,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "../components/layout/AppShell.js";
import { Button } from "../components/ui/button.js";
import { Badge } from "../components/ui/badge.js";
import { Card, CardContent } from "../components/ui/card.js";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../components/ui/dialog.js";
import { Input } from "../components/ui/input.js";
import { Label } from "../components/ui/label.js";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select.js";
import { Textarea } from "../components/ui/textarea.js";
import { apiRequest } from "../lib/queryClient.js";
import { useAuth } from "../lib/auth.js";
import { formatDateTime } from "../lib/utils.js";
import { cn } from "../lib/utils.js";

// ─── Constants ──────────────────────────────────────────────────────────────

const TASK_TYPES = [
  { value: "call",      label: "Call",       icon: Phone },
  { value: "whatsapp",  label: "WhatsApp",   icon: MessageSquare },
  { value: "email",     label: "Email",      icon: Mail },
  { value: "meeting",   label: "Meeting",    icon: Users },
  { value: "demo",      label: "Demo",       icon: CalendarClock },
  { value: "follow_up", label: "Follow-up",  icon: Clock },
  { value: "other",     label: "Other",      icon: ListTodo },
];

const PRIORITIES = [
  { value: "urgent", label: "Urgent",  cls: "bg-red-100 text-red-700"    },
  { value: "high",   label: "High",    cls: "bg-orange-100 text-orange-700" },
  { value: "medium", label: "Medium",  cls: "bg-blue-100 text-blue-700"  },
  { value: "low",    label: "Low",     cls: "bg-gray-100 text-gray-600"  },
];

const PRIORITY_BAR: Record<string, string> = {
  urgent: "bg-red-500", high: "bg-orange-400", medium: "bg-blue-400", low: "bg-gray-300",
};

const STATUS_CLS: Record<string, string> = {
  pending:     "bg-amber-100 text-amber-700",
  in_progress: "bg-blue-100 text-blue-700",
  done:        "bg-emerald-100 text-emerald-700",
  overdue:     "bg-red-100 text-red-700",
  cancelled:   "bg-gray-100 text-gray-500",
};

const TABS = [
  { key: "all",      label: "All",       query: {} },
  { key: "today",    label: "Due Today", query: { dueToday: "true" } },
  { key: "overdue",  label: "Overdue",   query: { overdue: "true" } },
  { key: "done",     label: "Done",      query: { status: "done" } },
];

// ─── Helpers ────────────────────────────────────────────────────────────────

function buildQs(q: Record<string, string>) {
  const p = new URLSearchParams(q);
  return p.toString() ? `?${p.toString()}` : "";
}

// ─── Main Page ──────────────────────────────────────────────────────────────

export function TasksPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState("all");
  const [showNew, setShowNew] = useState(false);

  const tabQuery = TABS.find((t) => t.key === tab)?.query ?? {};
  const qs = buildQs(tabQuery as Record<string, string>);

  const { data, isLoading } = useQuery({
    queryKey: ["tasks", tab],
    queryFn: () => apiRequest<any>("GET", `/api/tasks${qs}`),
    staleTime: 20_000,
  });

  const { data: summary } = useQuery({
    queryKey: ["tasks-summary"],
    queryFn: () => apiRequest<any>("GET", "/api/tasks/today-summary"),
    staleTime: 30_000,
  });

  const updateTask = useMutation({
    mutationFn: ({ id, ...body }: Record<string, unknown>) =>
      apiRequest<any>("PATCH", `/api/tasks/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["tasks-summary"] });
    },
  });

  const cancelTask = useMutation({
    mutationFn: (id: string) => apiRequest<any>("DELETE", `/api/tasks/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["tasks-summary"] });
      toast.success("Task cancelled");
    },
  });

  const tasks: any[] = data?.data ?? [];
  const sum = summary?.data ?? {};

  const markDone = async (id: string) => {
    try {
      await updateTask.mutateAsync({ id, status: "done" });
      toast.success("Marked done");
    } catch {
      toast.error("Failed to update task");
    }
  };

  return (
    <AppShell title="Tasks">
      {/* ─── Summary KPIs ─── */}
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { label: "Due Today",      value: sum.due_today        ?? 0, icon: Clock,          color: "text-blue-600",   bg: "bg-blue-50"   },
          { label: "Overdue",        value: sum.overdue           ?? 0, icon: AlertTriangle,  color: "text-red-600",    bg: "bg-red-50"    },
          { label: "Done Today",     value: sum.completed_today  ?? 0, icon: CheckCircle2,   color: "text-emerald-600",bg: "bg-emerald-50"},
          { label: "Reminders Due",  value: sum.reminders_due    ?? 0, icon: CalendarClock,  color: "text-amber-600",  bg: "bg-amber-50"  },
        ].map(({ label, value, icon: Icon, color, bg }) => (
          <Card key={label} className="border-0 shadow-sm">
            <CardContent className="flex items-center gap-3 p-4">
              <div className={cn("rounded-lg p-2", bg)}>
                <Icon className={cn("h-4 w-4", color)} />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="text-xl font-bold">{value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* ─── Toolbar ─── */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {/* Tabs */}
        <div className="flex rounded-lg border bg-muted/40 p-1 gap-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                tab === t.key
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="ml-auto">
          <Button onClick={() => setShowNew(true)}>
            <Plus className="h-4 w-4" /> New Task
          </Button>
        </div>
      </div>

      {/* ─── Table ─── */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : tasks.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <ListTodo className="mb-3 h-12 w-12 text-muted-foreground/30" />
          <p>No tasks found for this filter.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40">
              <tr>
                {["Priority", "Task", "Lead", "Type", "Assigned To", "Due", "Status", ""].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {tasks.map((t) => {
                const TypeIcon = TASK_TYPES.find((tt) => tt.value === t.task_type)?.icon ?? ListTodo;
                const priCls   = PRIORITIES.find((p) => p.value === t.priority)?.cls ?? "";
                const isDone   = t.status === "done" || t.status === "cancelled";
                return (
                  <tr key={t.id} className={cn("transition-colors hover:bg-muted/20", isDone && "opacity-60")}>
                    {/* Priority bar */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className={cn("h-5 w-1 rounded-full", PRIORITY_BAR[t.priority] ?? "bg-gray-300")} />
                        <Badge variant="outline" className={cn("text-xs capitalize", priCls)}>
                          {t.priority}
                        </Badge>
                      </div>
                    </td>
                    {/* Title */}
                    <td className="max-w-[220px] px-4 py-3">
                      <p className={cn("font-medium truncate", isDone && "line-through text-muted-foreground")}>
                        {t.title}
                      </p>
                      {t.description && (
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">{t.description}</p>
                      )}
                    </td>
                    {/* Lead */}
                    <td className="px-4 py-3">
                      <Link href={`/leads/${t.lead_id}`}>
                        <span className="cursor-pointer text-blue-600 hover:underline">{t.lead_name}</span>
                      </Link>
                      <p className="text-xs text-muted-foreground">{t.lead_phone}</p>
                    </td>
                    {/* Type */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <TypeIcon className="h-4 w-4" />
                        <span className="capitalize text-xs">{t.task_type?.replace(/_/g, " ")}</span>
                      </div>
                    </td>
                    {/* Assigned to */}
                    <td className="px-4 py-3 text-muted-foreground">{t.assigned_to_name ?? "—"}</td>
                    {/* Due */}
                    <td className={cn("px-4 py-3 text-xs", t.status === "overdue" ? "text-red-600 font-semibold" : "text-muted-foreground")}>
                      {formatDateTime(t.due_at)}
                    </td>
                    {/* Status */}
                    <td className="px-4 py-3">
                      <Badge className={cn("text-xs capitalize", STATUS_CLS[t.status] ?? "bg-gray-100 text-gray-600")}>
                        {t.status?.replace(/_/g, " ")}
                      </Badge>
                    </td>
                    {/* Actions */}
                    <td className="px-4 py-3">
                      {!isDone && (
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm" variant="ghost"
                            className="h-7 px-2 text-xs text-emerald-700 hover:bg-emerald-50"
                            onClick={() => markDone(t.id)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm" variant="ghost"
                            className="h-7 px-2 text-xs text-red-500 hover:bg-red-50"
                            onClick={() => cancelTask.mutate(t.id)}
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ─── Create Task Dialog ─── */}
      {showNew && (
        <NewTaskDialog
          onClose={() => setShowNew(false)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["tasks"] });
            qc.invalidateQueries({ queryKey: ["tasks-summary"] });
          }}
        />
      )}
    </AppShell>
  );
}

// ─── New Task Dialog ─────────────────────────────────────────────────────────

function NewTaskDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth();

  const [form, setForm] = useState({
    taskType:    "call",
    title:       "",
    description: "",
    priority:    "medium",
    dueAt:       "",
    reminderAt:  "",
    assignedTo:  user?.id ?? "",
  });

  const [leadSearch, setLeadSearch]   = useState("");
  const [selectedLead, setSelectedLead] = useState<{ id: string; full_name: string; phone: string } | null>(null);

  const { data: leadsData } = useQuery({
    queryKey: ["lead-search-tasks", leadSearch],
    queryFn: () => apiRequest<any>("GET", `/api/leads?search=${encodeURIComponent(leadSearch)}&limit=10`),
    enabled: leadSearch.length > 1,
    staleTime: 10_000,
  });
  const leads: any[] = leadsData?.data ?? [];

  const { data: usersData } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => apiRequest<any>("GET", "/api/admin/users"),
    staleTime: 60_000,
  });
  const users: any[] = usersData?.data ?? [];

  const create = useMutation({
    mutationFn: (body: any) => apiRequest<any>("POST", "/api/tasks", body),
    onSuccess: () => {
      toast.success("Task created");
      onSaved();
      onClose();
    },
    onError: () => toast.error("Failed to create task"),
  });

  const handleSubmit = () => {
    if (!selectedLead) { toast.error("Select a lead"); return; }
    if (!form.title.trim()) { toast.error("Enter a title"); return; }
    if (!form.dueAt) { toast.error("Set a due date"); return; }
    if (!form.assignedTo) { toast.error("Assign to someone"); return; }

    create.mutate({
      leadId:      selectedLead.id,
      taskType:    form.taskType,
      title:       form.title.trim(),
      description: form.description.trim() || undefined,
      priority:    form.priority,
      dueAt:       new Date(form.dueAt).toISOString(),
      reminderAt:  form.reminderAt ? new Date(form.reminderAt).toISOString() : undefined,
      assignedTo:  form.assignedTo,
    });
  };

  const set = (k: keyof typeof form, v: string) => setForm((p) => ({ ...p, [k]: v }));

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Create Task</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Lead search */}
          <div>
            <Label>Lead *</Label>
            {selectedLead ? (
              <div className="mt-1 flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                <span>
                  <span className="font-medium">{selectedLead.full_name}</span>
                  <span className="ml-2 text-muted-foreground">{selectedLead.phone}</span>
                </span>
                <button onClick={() => setSelectedLead(null)} className="text-muted-foreground hover:text-foreground">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="relative mt-1">
                <Input
                  placeholder="Search by name or phone…"
                  value={leadSearch}
                  onChange={(e) => setLeadSearch(e.target.value)}
                />
                {leads.length > 0 && (
                  <div className="absolute z-50 mt-1 w-full rounded-lg border bg-background shadow-lg">
                    {leads.map((l) => (
                      <button
                        key={l.id}
                        className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-muted/60 text-left"
                        onClick={() => { setSelectedLead(l); setLeadSearch(""); }}
                      >
                        <span className="font-medium">{l.full_name}</span>
                        <span className="text-muted-foreground">{l.phone}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Type + Priority row */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Type</Label>
              <Select value={form.taskType} onValueChange={(v) => set("taskType", v)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TASK_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Priority</Label>
              <Select value={form.priority} onValueChange={(v) => set("priority", v)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map((p) => (
                    <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Title */}
          <div>
            <Label>Title *</Label>
            <Input
              className="mt-1"
              placeholder="e.g. Follow up on admission enquiry"
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </div>

          {/* Description */}
          <div>
            <Label>Notes</Label>
            <Textarea
              className="mt-1"
              rows={2}
              placeholder="Optional notes…"
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </div>

          {/* Due + Reminder */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Due Date/Time *</Label>
              <Input
                className="mt-1"
                type="datetime-local"
                value={form.dueAt}
                onChange={(e) => set("dueAt", e.target.value)}
              />
            </div>
            <div>
              <Label>Reminder (optional)</Label>
              <Input
                className="mt-1"
                type="datetime-local"
                value={form.reminderAt}
                onChange={(e) => set("reminderAt", e.target.value)}
              />
            </div>
          </div>

          {/* Assigned to */}
          <div>
            <Label>Assign To *</Label>
            <Select value={form.assignedTo} onValueChange={(v) => set("assignedTo", v)}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Select staff…" /></SelectTrigger>
              <SelectContent>
                {users.filter((u) => u.is_active !== false).map((u) => (
                  <SelectItem key={u.id} value={u.id}>{u.full_name ?? u.username}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={create.isPending}>
            {create.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating…</> : "Create Task"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
