import { useState } from "react";
import { Link } from "wouter";
import {
  Plus, Loader2, Award, Send, Search, CheckCircle2,
  Clock, MailCheck, MessageSquare, Printer,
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
import { cn } from "../lib/utils.js";

// ─── Types ───────────────────────────────────────────────────────────────────

interface Certificate {
  id: string;
  lead_id: string;
  enrollment_id: string | null;
  cert_no: string;
  course_name: string;
  issued_at: string;
  dispatched_at: string | null;
  dispatch_mode: string;
  notes: string | null;
  created_at: string;
  student_name: string;
  student_phone: string;
}

interface Lead {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const DISPATCH_MODES = [
  { value: "email",     label: "Email",     icon: MailCheck },
  { value: "whatsapp",  label: "WhatsApp",  icon: MessageSquare },
  { value: "physical",  label: "Physical",  icon: Printer },
];

// ─── Issue Certificate Dialog ─────────────────────────────────────────────────

function IssueCertDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [form, setForm] = useState({
    course_name: "",
    issued_at: new Date().toISOString().split("T")[0],
    dispatch_mode: "email",
    notes: "",
  });

  const { data: leads, isFetching: searchingLeads } = useQuery<{ data: Lead[] }>({
    queryKey: ["cert-lead-search", search],
    queryFn: () => apiRequest("GET", `/api/leads?search=${encodeURIComponent(search)}&limit=8`),
    enabled: search.length >= 2,
    staleTime: 10_000,
  });

  const issue = useMutation({
    mutationFn: (body: object) => apiRequest("POST", "/api/attendance/certificates", body),
    onSuccess: () => {
      toast.success("Certificate issued!");
      qc.invalidateQueries({ queryKey: ["certificates"] });
      handleClose();
    },
    onError: () => toast.error("Failed to issue certificate"),
  });

  function handleClose() {
    setSearch("");
    setSelectedLead(null);
    setForm({ course_name: "", issued_at: new Date().toISOString().split("T")[0], dispatch_mode: "email", notes: "" });
    onClose();
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLead) { toast.error("Select a student"); return; }
    if (!form.course_name.trim()) { toast.error("Course name required"); return; }
    issue.mutate({ lead_id: selectedLead.id, ...form });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Issue Certificate</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          {/* Lead search */}
          <div>
            <Label>Student *</Label>
            {selectedLead ? (
              <div className="mt-1 flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2 text-sm">
                <span className="font-medium">{selectedLead.full_name}</span>
                <button type="button" className="text-muted-foreground hover:text-destructive text-xs" onClick={() => setSelectedLead(null)}>
                  Change
                </button>
              </div>
            ) : (
              <div className="relative mt-1">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search student name or phone…"
                  className="pl-8 text-sm"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search.length >= 2 && (
                  <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover shadow-md">
                    {searchingLeads ? (
                      <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" /> Searching…
                      </div>
                    ) : (leads?.data ?? []).length === 0 ? (
                      <div className="px-3 py-2 text-xs text-muted-foreground">No results</div>
                    ) : (
                      (leads?.data ?? []).map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          className="flex w-full flex-col px-3 py-2 text-left hover:bg-muted/60 text-sm"
                          onClick={() => { setSelectedLead(l); setSearch(""); }}
                        >
                          <span className="font-medium">{l.full_name}</span>
                          <span className="text-xs text-muted-foreground">{l.phone}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Course name */}
          <div>
            <Label htmlFor="cert-course">Course / Program Name *</Label>
            <Input
              id="cert-course"
              className="mt-1"
              placeholder="e.g. Full Stack Web Development"
              value={form.course_name}
              onChange={(e) => setForm((f) => ({ ...f, course_name: e.target.value }))}
            />
          </div>

          {/* Issued date */}
          <div>
            <Label htmlFor="cert-issued">Issue Date</Label>
            <Input
              id="cert-issued"
              type="date"
              className="mt-1"
              value={form.issued_at}
              onChange={(e) => setForm((f) => ({ ...f, issued_at: e.target.value }))}
            />
          </div>

          {/* Dispatch mode */}
          <div>
            <Label>Dispatch Mode</Label>
            <Select value={form.dispatch_mode} onValueChange={(v) => setForm((f) => ({ ...f, dispatch_mode: v }))}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DISPATCH_MODES.map((m) => (
                  <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Notes */}
          <div>
            <Label htmlFor="cert-notes">Notes</Label>
            <Textarea
              id="cert-notes"
              rows={2}
              className="mt-1"
              placeholder="Optional notes…"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={handleClose}>Cancel</Button>
            <Button type="submit" disabled={issue.isPending}>
              {issue.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Issue Certificate
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Dispatch Dialog ──────────────────────────────────────────────────────────

function DispatchDialog({
  cert,
  onClose,
}: {
  cert: Certificate | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState(cert?.dispatch_mode ?? "email");

  const dispatch = useMutation({
    mutationFn: (body: object) =>
      apiRequest("PATCH", `/api/attendance/certificates/${cert!.id}/dispatch`, body),
    onSuccess: () => {
      toast.success("Marked as dispatched");
      qc.invalidateQueries({ queryKey: ["certificates"] });
      onClose();
    },
    onError: () => toast.error("Failed to mark as dispatched"),
  });

  return (
    <Dialog open={!!cert} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Mark Certificate as Dispatched</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          <p className="text-sm text-muted-foreground">
            Cert <span className="font-mono font-semibold">{cert?.cert_no}</span> — {cert?.student_name}
          </p>
          <div>
            <Label>Dispatch Mode</Label>
            <Select value={mode} onValueChange={setMode}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DISPATCH_MODES.map((m) => (
                  <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button
              onClick={() => dispatch.mutate({ dispatch_mode: mode })}
              disabled={dispatch.isPending}
            >
              {dispatch.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirm Dispatch
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export function CertificatesPage() {
  const [tab, setTab] = useState<"all" | "pending" | "dispatched">("all");
  const [search, setSearch] = useState("");
  const [issueOpen, setIssueOpen] = useState(false);
  const [dispatchTarget, setDispatchTarget] = useState<Certificate | null>(null);

  const { data, isLoading } = useQuery<{ data: Certificate[] }>({
    queryKey: ["certificates"],
    queryFn: () => apiRequest("GET", "/api/attendance/certificates/list"),
    refetchInterval: 30_000,
  });

  const all = data?.data ?? [];

  // Client-side filter
  const filtered = all
    .filter((c) => {
      if (tab === "pending")    return !c.dispatched_at;
      if (tab === "dispatched") return !!c.dispatched_at;
      return true;
    })
    .filter((c) => {
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        c.student_name.toLowerCase().includes(q) ||
        c.cert_no.toLowerCase().includes(q) ||
        c.course_name.toLowerCase().includes(q) ||
        c.student_phone.includes(q)
      );
    });

  const totalIssued    = all.length;
  const totalDispatched = all.filter((c) => !!c.dispatched_at).length;
  const totalPending    = all.filter((c) => !c.dispatched_at).length;

  const TABS = [
    { key: "all",        label: "All",        count: totalIssued    },
    { key: "pending",    label: "Pending",     count: totalPending   },
    { key: "dispatched", label: "Dispatched",  count: totalDispatched },
  ] as const;

  return (
    <AppShell title="Certificates">
      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 mb-5">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="rounded-lg bg-violet-100 p-2.5"><Award className="h-5 w-5 text-violet-600" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Total Issued</p>
              <p className="text-xl font-bold">{totalIssued}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="rounded-lg bg-amber-100 p-2.5"><Clock className="h-5 w-5 text-amber-600" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Pending Dispatch</p>
              <p className="text-xl font-bold">{totalPending}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="rounded-lg bg-emerald-100 p-2.5"><CheckCircle2 className="h-5 w-5 text-emerald-600" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Dispatched</p>
              <p className="text-xl font-bold">{totalDispatched}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex gap-1 rounded-lg border bg-muted/40 p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                tab === t.key
                  ? "bg-background shadow-sm text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
              <span className={cn(
                "rounded-full px-1.5 py-0.5 text-xs font-semibold",
                tab === t.key ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
              )}>
                {t.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-9 w-52 text-sm"
            />
          </div>
          <Button size="sm" onClick={() => setIssueOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            Issue Certificate
          </Button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-xs text-muted-foreground uppercase tracking-wide">
              <th className="px-4 py-3 text-left">Student</th>
              <th className="px-4 py-3 text-left">Course</th>
              <th className="px-4 py-3 text-left">Cert No.</th>
              <th className="px-4 py-3 text-left">Issued</th>
              <th className="px-4 py-3 text-left">Dispatch</th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} className="py-16 text-center">
                  <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-16 text-center text-muted-foreground">
                  <Award className="mx-auto h-10 w-10 opacity-20 mb-2" />
                  <p className="text-sm">No certificates found</p>
                </td>
              </tr>
            ) : (
              filtered.map((c) => {
                const dispatched = !!c.dispatched_at;
                const dispatchMode = DISPATCH_MODES.find((m) => m.value === c.dispatch_mode);
                const DispatchIcon = dispatchMode?.icon ?? Send;
                return (
                  <tr key={c.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                    {/* Student */}
                    <td className="px-4 py-3">
                      <Link
                        href={`/leads/${c.lead_id}`}
                        className="font-medium hover:text-primary transition-colors"
                      >
                        {c.student_name}
                      </Link>
                      <div className="text-xs text-muted-foreground">{c.student_phone}</div>
                    </td>

                    {/* Course */}
                    <td className="px-4 py-3">
                      <span className="line-clamp-1 max-w-[180px]">{c.course_name}</span>
                    </td>

                    {/* Cert No */}
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs bg-muted rounded px-1.5 py-0.5">{c.cert_no}</span>
                    </td>

                    {/* Issued */}
                    <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">
                      {c.issued_at ? new Date(c.issued_at).toLocaleDateString("en-IN") : "—"}
                    </td>

                    {/* Dispatch mode */}
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <DispatchIcon className="h-3.5 w-3.5" />
                        {dispatchMode?.label ?? c.dispatch_mode}
                      </span>
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3">
                      {dispatched ? (
                        <Badge className="bg-emerald-100 text-emerald-700 border-0 text-xs">
                          <CheckCircle2 className="mr-1 h-3 w-3" />
                          Dispatched
                        </Badge>
                      ) : (
                        <Badge className="bg-amber-100 text-amber-700 border-0 text-xs">
                          <Clock className="mr-1 h-3 w-3" />
                          Pending
                        </Badge>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3 text-right">
                      {!dispatched && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs gap-1"
                          onClick={() => setDispatchTarget(c)}
                        >
                          <Send className="h-3 w-3" />
                          Mark Dispatched
                        </Button>
                      )}
                      {dispatched && (
                        <span className="text-xs text-muted-foreground">
                          {c.dispatched_at
                            ? new Date(c.dispatched_at).toLocaleDateString("en-IN")
                            : "—"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Dialogs */}
      <IssueCertDialog open={issueOpen} onClose={() => setIssueOpen(false)} />
      <DispatchDialog cert={dispatchTarget} onClose={() => setDispatchTarget(null)} />
    </AppShell>
  );
}
