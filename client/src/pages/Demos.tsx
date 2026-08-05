import { useState } from "react";
import { Link } from "wouter";
import {
  Plus, Loader2, Video, MapPin, CalendarClock,
  CheckCircle2, X, UserX, BarChart2, Eye,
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

const STATUS_CLS: Record<string, string> = {
  scheduled:  "bg-blue-100 text-blue-700",
  completed:  "bg-emerald-100 text-emerald-700",
  no_show:    "bg-red-100 text-red-700",
  cancelled:  "bg-gray-100 text-gray-500",
};

const OUTCOME_CLS: Record<string, string> = {
  interested:      "bg-amber-100 text-amber-700",
  not_interested:  "bg-gray-100 text-gray-500",
  enrolled:        "bg-emerald-100 text-emerald-700",
  follow_up:       "bg-blue-100 text-blue-700",
};

const TABS = [
  { key: "upcoming", label: "Upcoming" },
  { key: "all",      label: "All" },
  { key: "today",    label: "Today" },
];

// ─── Main Page ──────────────────────────────────────────────────────────────

export function DemosPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("upcoming");
  const [showNew, setShowNew] = useState(false);
  const [outcomeDemo, setOutcomeDemo] = useState<any | null>(null);

  const queryParams =
    tab === "upcoming" ? "?upcoming=1"
    : tab === "today"  ? "?status=scheduled"
    : "";

  const { data, isLoading } = useQuery({
    queryKey: ["demos", tab],
    queryFn: () => apiRequest<any>("GET", `/api/demos${queryParams}`),
    staleTime: 20_000,
  });

  const { data: statsData } = useQuery({
    queryKey: ["demos-stats"],
    queryFn: () => apiRequest<any>("GET", "/api/demos/stats"),
    staleTime: 30_000,
  });

  const patch = useMutation({
    mutationFn: ({ id, ...body }: Record<string, unknown>) =>
      apiRequest<any>("PATCH", `/api/demos/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["demos"] });
      qc.invalidateQueries({ queryKey: ["demos-stats"] });
    },
  });

  const cancel = useMutation({
    mutationFn: (id: string) => apiRequest<any>("DELETE", `/api/demos/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["demos"] });
      qc.invalidateQueries({ queryKey: ["demos-stats"] });
      toast.success("Demo cancelled");
    },
  });

  const demos: any[] = data?.data ?? [];
  const stats = statsData?.data ?? {};

  const markShowed = async (id: string) => {
    try {
      await patch.mutateAsync({ id, status: "completed" });
      setOutcomeDemo(demos.find((d) => d.id === id) ?? null);
    } catch { toast.error("Failed to update"); }
  };

  const markNoShow = async (id: string) => {
    try {
      await patch.mutateAsync({ id, status: "no_show" });
      toast.success("Marked as no-show");
    } catch { toast.error("Failed to update"); }
  };

  return (
    <AppShell title="Demo Sessions">
      {/* ─── Stats ─── */}
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-5">
        {[
          { label: "Upcoming",        value: stats.upcoming        ?? 0, color: "text-blue-600",   bg: "bg-blue-50"   },
          { label: "Completed",       value: stats.completed       ?? 0, color: "text-emerald-600",bg: "bg-emerald-50"},
          { label: "No-shows",        value: stats.no_shows        ?? 0, color: "text-red-600",    bg: "bg-red-50"    },
          { label: "Show Rate",       value: `${stats.show_rate ?? 0}%`,    color: "text-purple-600",  bg: "bg-purple-50" },
          { label: "Conversion Rate", value: `${stats.conversion_rate ?? 0}%`, color: "text-amber-600",   bg: "bg-amber-50"  },
        ].map(({ label, value, color, bg }) => (
          <Card key={label} className="border-0 shadow-sm">
            <CardContent className="flex items-center gap-3 p-4">
              <div className={cn("rounded-lg p-2", bg)}>
                <BarChart2 className={cn("h-4 w-4", color)} />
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
            <Plus className="h-4 w-4" /> Schedule Demo
          </Button>
        </div>
      </div>

      {/* ─── Table ─── */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : demos.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <CalendarClock className="mb-3 h-12 w-12 text-muted-foreground/30" />
          <p>No demos found. Schedule one to get started.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border shadow-sm">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40">
              <tr>
                {["Lead", "Scheduled", "Mode", "Counsellor", "Trainer", "Batch", "Status", "Outcome", ""].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {demos.map((d) => {
                const isScheduled = d.status === "scheduled";
                return (
                  <tr key={d.id} className="transition-colors hover:bg-muted/20">
                    {/* Lead */}
                    <td className="px-4 py-3">
                      <Link href={`/leads/${d.lead_id}`}>
                        <span className="cursor-pointer font-medium text-blue-600 hover:underline">
                          {d.lead_name}
                        </span>
                      </Link>
                      <p className="text-xs text-muted-foreground">{d.lead_phone}</p>
                    </td>
                    {/* Time */}
                    <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                      {formatDateTime(d.scheduled_at)}
                      <p className="text-muted-foreground/70">{d.duration_min} min</p>
                    </td>
                    {/* Mode */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        {d.mode === "online"
                          ? <Video className="h-3.5 w-3.5 text-blue-500" />
                          : <MapPin className="h-3.5 w-3.5 text-gray-500" />}
                        <span className="text-xs capitalize">{d.mode}</span>
                      </div>
                      {d.location && (
                        <p className="mt-0.5 max-w-[120px] truncate text-xs text-muted-foreground/70" title={d.location}>
                          {d.location}
                        </p>
                      )}
                    </td>
                    {/* Counsellor */}
                    <td className="px-4 py-3 text-muted-foreground">{d.counsellor_name ?? "—"}</td>
                    {/* Trainer */}
                    <td className="px-4 py-3 text-muted-foreground">{d.trainer_name ?? "—"}</td>
                    {/* Batch */}
                    <td className="px-4 py-3 text-muted-foreground text-xs">{d.batch_name ?? "—"}</td>
                    {/* Status */}
                    <td className="px-4 py-3">
                      <Badge className={cn("text-xs capitalize", STATUS_CLS[d.status] ?? "bg-gray-100 text-gray-600")}>
                        {d.status?.replace(/_/g, " ")}
                      </Badge>
                    </td>
                    {/* Outcome */}
                    <td className="px-4 py-3">
                      {d.outcome ? (
                        <Badge className={cn("text-xs capitalize", OUTCOME_CLS[d.outcome] ?? "bg-gray-100 text-gray-600")}>
                          {d.outcome?.replace(/_/g, " ")}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground/50">—</span>
                      )}
                    </td>
                    {/* Actions */}
                    <td className="px-4 py-3">
                      {isScheduled && (
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm" variant="ghost"
                            className="h-7 px-2 text-xs text-emerald-700 hover:bg-emerald-50"
                            title="Mark showed"
                            onClick={() => markShowed(d.id)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm" variant="ghost"
                            className="h-7 px-2 text-xs text-orange-500 hover:bg-orange-50"
                            title="Mark no-show"
                            onClick={() => markNoShow(d.id)}
                          >
                            <UserX className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm" variant="ghost"
                            className="h-7 px-2 text-xs text-red-500 hover:bg-red-50"
                            title="Cancel demo"
                            onClick={() => cancel.mutate(d.id)}
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                      {d.status === "completed" && !d.outcome && (
                        <Button
                          size="sm" variant="ghost"
                          className="h-7 px-2 text-xs text-blue-600 hover:bg-blue-50"
                          onClick={() => setOutcomeDemo(d)}
                        >
                          <Eye className="h-3.5 w-3.5 mr-1" /> Outcome
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ─── Schedule Demo Dialog ─── */}
      {showNew && (
        <ScheduleDemoDialog
          onClose={() => setShowNew(false)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["demos"] });
            qc.invalidateQueries({ queryKey: ["demos-stats"] });
          }}
        />
      )}

      {/* ─── Set Outcome Dialog ─── */}
      {outcomeDemo && (
        <OutcomeDialog
          demo={outcomeDemo}
          onClose={() => setOutcomeDemo(null)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["demos"] });
            qc.invalidateQueries({ queryKey: ["demos-stats"] });
            setOutcomeDemo(null);
          }}
        />
      )}
    </AppShell>
  );
}

// ─── Schedule Demo Dialog ────────────────────────────────────────────────────

function ScheduleDemoDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth();

  const [form, setForm] = useState({
    scheduled_at:  "",
    duration_min:  "60",
    mode:          "offline",
    location:      "",
    counsellor_id: user?.id ?? "",
    trainer_id:    "",
    batch_id:      "",
    notes:         "",
  });

  const [leadSearch, setLeadSearch]     = useState("");
  const [selectedLead, setSelectedLead] = useState<{ id: string; full_name: string; phone: string } | null>(null);

  const { data: leadsData } = useQuery({
    queryKey: ["lead-search-demo", leadSearch],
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

  const { data: batchesData } = useQuery({
    queryKey: ["batches-list"],
    queryFn: () => apiRequest<any>("GET", "/api/batches?limit=100"),
    staleTime: 60_000,
  });
  const batches: any[] = batchesData?.data ?? [];

  const create = useMutation({
    mutationFn: (body: any) => apiRequest<any>("POST", "/api/demos", body),
    onSuccess: () => {
      toast.success("Demo scheduled — reminders queued");
      onSaved();
      onClose();
    },
    onError: () => toast.error("Failed to schedule demo"),
  });

  const handleSubmit = () => {
    if (!selectedLead)      { toast.error("Select a lead"); return; }
    if (!form.scheduled_at) { toast.error("Set the demo date/time"); return; }

    create.mutate({
      lead_id:       selectedLead.id,
      scheduled_at:  new Date(form.scheduled_at).toISOString(),
      duration_min:  parseInt(form.duration_min) || 60,
      mode:          form.mode,
      location:      form.location.trim() || undefined,
      counsellor_id: form.counsellor_id || undefined,
      trainer_id:    form.trainer_id    || undefined,
      batch_id:      form.batch_id      || undefined,
      notes:         form.notes.trim()  || undefined,
    });
  };

  const set = (k: keyof typeof form, v: string) => setForm((p) => ({ ...p, [k]: v }));

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="flex max-h-[90vh] max-w-lg flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle>Schedule Demo Session</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
          {/* Lead */}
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
                  placeholder="Search lead by name or phone…"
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

          {/* Date + Duration */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Date & Time *</Label>
              <Input className="mt-1" type="datetime-local" value={form.scheduled_at}
                onChange={(e) => set("scheduled_at", e.target.value)} />
            </div>
            <div>
              <Label>Duration (min)</Label>
              <Input className="mt-1" type="number" min="15" step="15" value={form.duration_min}
                onChange={(e) => set("duration_min", e.target.value)} />
            </div>
          </div>

          {/* Mode + Location */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Mode</Label>
              <Select value={form.mode} onValueChange={(v) => set("mode", v)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="offline">Offline (in-person)</SelectItem>
                  <SelectItem value="online">Online (video call)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>{form.mode === "online" ? "Meeting Link" : "Location / Room"}</Label>
              <Input className="mt-1"
                placeholder={form.mode === "online" ? "https://meet.google.com/…" : "Room 3 / Main Hall"}
                value={form.location}
                onChange={(e) => set("location", e.target.value)} />
            </div>
          </div>

          {/* Counsellor + Trainer */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Counsellor</Label>
              <Select value={form.counsellor_id || "none"} onValueChange={(v) => set("counsellor_id", v === "none" ? "" : v)}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select…" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— None —</SelectItem>
                  {users.filter((u) => u.is_active !== false).map((u) => (
                    <SelectItem key={u.id} value={u.id}>{u.full_name ?? u.username}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Trainer</Label>
              <Select value={form.trainer_id || "none"} onValueChange={(v) => set("trainer_id", v === "none" ? "" : v)}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select…" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— None —</SelectItem>
                  {users.filter((u) => u.is_active !== false).map((u) => (
                    <SelectItem key={u.id} value={u.id}>{u.full_name ?? u.username}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Batch */}
          <div>
            <Label>Batch (optional)</Label>
            <Select value={form.batch_id || "none"} onValueChange={(v) => set("batch_id", v === "none" ? "" : v)}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Link to a batch…" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— None —</SelectItem>
                {batches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Notes */}
          <div>
            <Label>Notes</Label>
            <Textarea className="mt-1" rows={2} placeholder="Any additional notes…"
              value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          </div>
        </div>

        <div className="shrink-0 flex justify-end gap-2 border-t pt-4">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={create.isPending}>
            {create.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Scheduling…</> : "Schedule Demo"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Outcome Dialog ──────────────────────────────────────────────────────────

function OutcomeDialog({ demo, onClose, onSaved }: { demo: any; onClose: () => void; onSaved: () => void }) {
  const [outcome, setOutcome] = useState(demo.outcome ?? "");
  const [notes, setNotes]     = useState(demo.notes   ?? "");

  const save = useMutation({
    mutationFn: () => apiRequest<any>("PATCH", `/api/demos/${demo.id}`, { outcome, notes: notes || undefined }),
    onSuccess: () => { toast.success("Outcome saved"); onSaved(); },
    onError:   () => toast.error("Failed to save outcome"),
  });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Set Demo Outcome</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground mb-3">
          <span className="font-medium">{demo.lead_name}</span> · {formatDateTime(demo.scheduled_at)}
        </p>
        <div className="space-y-3">
          <div>
            <Label>Outcome *</Label>
            <Select value={outcome || "none"} onValueChange={(v) => setOutcome(v === "none" ? "" : v)}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Select outcome…" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— Select —</SelectItem>
                <SelectItem value="interested">Interested</SelectItem>
                <SelectItem value="enrolled">Enrolled</SelectItem>
                <SelectItem value="follow_up">Needs Follow-up</SelectItem>
                <SelectItem value="not_interested">Not Interested</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea className="mt-1" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)}
              placeholder="Feedback from the session…" />
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!outcome || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
