import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, Legend,
} from "recharts";
import {
  Users, CheckSquare, TrendingUp, AlertTriangle, ArrowUpRight,
  ArrowDownRight, IndianRupee, Video, ChevronRight,
  Sparkles, Plus, ListTodo, CalendarClock, Loader2,
  BookOpen, UserCircle,
} from "lucide-react";
import { AppShell } from "../components/layout/AppShell.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";
import { Label } from "../components/ui/label.js";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select.js";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../components/ui/dialog.js";
import { Textarea } from "../components/ui/textarea.js";
import { apiRequest } from "../lib/queryClient.js";
import { toast } from "sonner";
import { useTaskSummary } from "../hooks/useFollowUps.js";
import { STAGE_COLORS, STAGE_LABELS, formatDateTime } from "../lib/utils.js";
import { useAuth } from "../lib/auth.js";

/* ─── Chart palette ──────────────────────────────────────────────────────── */
const TOOLTIP_STYLE = {
  background: "#fff",
  border: "1px solid #e5e7eb",
  borderRadius: 8,
  fontSize: 12,
  color: "#1e293b",
  boxShadow: "0 4px 16px rgba(0,0,0,0.08)",
};

/* ─── Pipeline stage config ──────────────────────────────────────────────── */
const PIPELINE_CFG: Record<string, { bg: string; text: string; bar: string; dot: string }> = {
  new:        { bg: "bg-blue-50",    text: "text-blue-700",   bar: "bg-blue-500",   dot: "bg-blue-400"   },
  contacted:  { bg: "bg-indigo-50",  text: "text-indigo-700", bar: "bg-indigo-500", dot: "bg-indigo-400" },
  qualified:  { bg: "bg-violet-50",  text: "text-violet-700", bar: "bg-violet-500", dot: "bg-violet-400" },
  demo:       { bg: "bg-amber-50",   text: "text-amber-700",  bar: "bg-amber-500",  dot: "bg-amber-400"  },
  interested: { bg: "bg-orange-50",  text: "text-orange-700", bar: "bg-orange-500", dot: "bg-orange-400" },
  payment:    { bg: "bg-teal-50",    text: "text-teal-700",   bar: "bg-teal-500",   dot: "bg-teal-400"   },
  admitted:   { bg: "bg-emerald-50", text: "text-emerald-700",bar: "bg-emerald-500",dot: "bg-emerald-400"},
  lost:       { bg: "bg-red-50",     text: "text-red-600",    bar: "bg-red-400",    dot: "bg-red-400"    },
};

/* ─── Animated counter ───────────────────────────────────────────────────── */
function AnimatedNumber({ value }: { value: string | number }) {
  const raw = String(value ?? "—");
  if (raw === "—" || raw === "" || raw === "undefined") return <>{raw}</>;

  const isRupee   = raw.startsWith("₹");
  const isPercent = raw.endsWith("%");
  const cleaned   = raw.replace(/[₹%,\s]/g, "");
  const num       = parseFloat(cleaned);

  const [count, setCount] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (isNaN(num) || num <= 0) { setCount(0); return; }
    const start    = performance.now();
    const duration = 1100;
    const animate  = (ts: number) => {
      const p     = Math.min((ts - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setCount(Math.round(eased * num));
      if (p < 1) rafRef.current = requestAnimationFrame(animate);
    };
    rafRef.current = requestAnimationFrame(animate);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [num]);

  if (isNaN(num)) return <>{raw}</>;
  const formatted = isRupee
    ? `₹${count.toLocaleString("en-IN")}`
    : isPercent ? `${count}%`
    : count.toLocaleString("en-IN");
  return <>{formatted}</>;
}

/* ─── Scroll-reveal wrapper ──────────────────────────────────────────────── */
function Section({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([e]) => { if (e?.isIntersecting) { setVisible(true); obs.disconnect(); } },
      { threshold: 0.06, rootMargin: "0px 0px -20px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div ref={ref} className={`transition-all duration-600 ease-out ${className ?? ""}`}
      style={{ opacity: visible ? 1 : 0, transform: visible ? "translateY(0)" : "translateY(16px)", transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

function SectionHeading({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex items-center gap-2.5">
      <div className="h-4 w-[3px] rounded-full bg-gradient-to-b from-blue-500 to-cyan-400" />
      <h2 className="text-[11px] font-bold tracking-[0.14em] text-slate-400 uppercase">{children}</h2>
    </div>
  );
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/* ─── KPI card — white with colored left-border accent ──────────────────── */
interface MetricCardProps {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ElementType;
  trend?: "up" | "down" | "neutral";
  borderColor: string;  // Tailwind class e.g. "border-l-blue-500"
  iconBg: string;
  iconColor: string;
  delay?: number;
}
function MetricCard({ label, value, sub, icon: Icon, trend, borderColor, iconBg, iconColor, delay = 0 }: MetricCardProps) {
  return (
    <div
      className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border border-l-4 ${borderColor} bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md`}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="mb-1.5 text-[10px] font-bold tracking-[0.12em] text-slate-400 uppercase truncate">{label}</p>
          <p className="text-[26px] font-extrabold leading-none tracking-tight text-slate-900">
            <AnimatedNumber value={value} />
          </p>
          {sub && (
            <p className="mt-1.5 flex items-center gap-0.5 text-[11px] text-slate-400">
              {trend === "up"   && <ArrowUpRight   className="h-3 w-3 text-emerald-500 shrink-0" />}
              {trend === "down" && <ArrowDownRight className="h-3 w-3 text-rose-500 shrink-0" />}
              <span className="truncate">{sub}</span>
            </p>
          )}
        </div>
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${iconBg}`}>
          <Icon className={`h-4 w-4 ${iconColor}`} />
        </div>
      </div>
    </div>
  );
}

/* ─── Pipeline strip ─────────────────────────────────────────────────────── */
function PipelineStrip({ stages }: { stages: any[] }) {
  const total = stages.reduce((s: number, r: any) => s + parseInt(r.count ?? 0), 0);
  if (total === 0 || stages.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-xl border bg-white py-8 shadow-sm">
        <p className="text-sm text-slate-400">No pipeline data yet</p>
      </div>
    );
  }

  const ORDER = ["new","contacted","demo","proposed","negotiation","admitted","lost"];
  const sorted = [...stages].sort((a, b) => ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage));

  return (
    <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
      {/* Header */}
      <div className="border-b px-5 py-3 flex items-center justify-between">
        <p className="text-xs font-semibold text-slate-600 tracking-wide">Lead Pipeline</p>
        <p className="text-xs text-slate-400">{total.toLocaleString("en-IN")} total leads</p>
      </div>

      {/* Stage segments */}
      <div className="flex items-stretch divide-x overflow-x-auto">
        {sorted.map((s: any, idx: number) => {
          const count = parseInt(s.count ?? 0);
          const pct   = total > 0 ? Math.round((count / total) * 100) : 0;
          const cfg   = PIPELINE_CFG[s.stage] ?? PIPELINE_CFG["new"]!;
          const label = STAGE_LABELS[s.stage] ?? s.stage;
          const isLast = idx === sorted.length - 1;

          return (
            <div
              key={s.stage}
              className={`flex min-w-[90px] flex-1 flex-col items-center gap-1.5 px-3 py-4 ${cfg.bg} relative group transition-colors hover:brightness-95`}
            >
              {/* Stage label */}
              <p className={`text-[10px] font-bold uppercase tracking-[0.1em] ${cfg.text} opacity-70`}>{label}</p>

              {/* Count */}
              <p className={`text-2xl font-extrabold leading-none ${cfg.text}`}>{count.toLocaleString("en-IN")}</p>

              {/* Percentage bar */}
              <div className="h-1 w-full rounded-full bg-black/5 mt-1">
                <div
                  className={`h-full rounded-full ${cfg.bar} transition-all duration-700`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              {/* Pct label */}
              <p className={`text-[11px] font-semibold ${cfg.text} opacity-60`}>{pct}%</p>

              {/* Chevron connector */}
              {!isLast && (
                <ChevronRight
                  className="absolute -right-3 top-1/2 -translate-y-1/2 z-10 h-5 w-5 text-slate-300 bg-white rounded-full shadow-sm border border-slate-100"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── Quick task dialog ──────────────────────────────────────────────────── */
const TASK_TYPES_QUICK = [
  { value: "call", label: "Call" }, { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "Email" }, { value: "meeting", label: "Meeting" },
  { value: "follow_up", label: "Follow-up" }, { value: "other", label: "Other" },
];

function QuickTaskDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ title: "", taskType: "call", dueAt: "", notes: "" });

  const create = useMutation({
    mutationFn: (body: object) => apiRequest("POST", "/api/tasks", body),
    onSuccess: () => {
      toast.success("Task created");
      qc.invalidateQueries({ queryKey: ["tasks"] });
      onClose();
      setForm({ title: "", taskType: "call", dueAt: "", notes: "" });
    },
    onError: () => toast.error("Failed to create task"),
  });

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Quick Task</DialogTitle></DialogHeader>
        <form
          onSubmit={(e) => { e.preventDefault(); if (!form.title.trim()) { toast.error("Title required"); return; } create.mutate(form); }}
          className="space-y-3 mt-2"
        >
          <div>
            <Label>Title *</Label>
            <Input className="mt-1" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="What needs to be done?" />
          </div>
          <div>
            <Label>Type</Label>
            <Select value={form.taskType} onValueChange={(v) => setForm((f) => ({ ...f, taskType: v }))}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>{TASK_TYPES_QUICK.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label>Due</Label>
            <Input type="datetime-local" className="mt-1" value={form.dueAt} onChange={(e) => setForm((f) => ({ ...f, dueAt: e.target.value }))} />
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea rows={2} className="mt-1" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create Task
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ─── Today's agenda sidebar card ───────────────────────────────────────── */
function TodaySidebar({ demos, summary, onNewTask }: { demos: any[]; summary: any; onNewTask: () => void }) {
  const todayDemos = demos.filter(
    (d: any) => new Date(d.scheduled_at).toDateString() === new Date().toDateString() && d.status === "scheduled"
  );
  const dueToday = parseInt(summary?.due_today ?? "0");
  const overdue  = parseInt(summary?.overdue ?? "0");

  return (
    <div className="flex flex-col gap-4">
      {/* Task pulse */}
      <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
        <div className="border-b px-4 py-3">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Task Status</p>
        </div>
        <div className="grid grid-cols-2 divide-x">
          <div className="flex flex-col items-center gap-0.5 py-4">
            <p className="text-2xl font-extrabold text-slate-900">{dueToday}</p>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-500">Due Today</p>
          </div>
          <div className="flex flex-col items-center gap-0.5 py-4">
            <p className={`text-2xl font-extrabold ${overdue > 0 ? "text-red-600" : "text-slate-900"}`}>{overdue}</p>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-400">Overdue</p>
          </div>
        </div>
      </div>

      {/* Today's demos */}
      <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
        <div className="border-b px-4 py-3 flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Today's Demos</p>
          <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-violet-100 px-1.5 text-[10px] font-bold text-violet-700">
            {todayDemos.length}
          </span>
        </div>
        <div className="max-h-[200px] overflow-y-auto">
          {todayDemos.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">No demos scheduled today</p>
          ) : (
            <div className="divide-y">
              {todayDemos.map((d: any) => (
                <div key={d.id} className="flex items-center justify-between px-4 py-2.5 hover:bg-slate-50">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">{d.lead_name ?? "—"}</p>
                    <p className="text-[11px] text-slate-400">
                      {new Date(d.scheduled_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                      {" · "}{d.mode ?? "offline"}
                    </p>
                  </div>
                  <span className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${d.mode === "online" ? "bg-blue-100 text-blue-700" : "bg-emerald-100 text-emerald-700"}`}>
                    {d.mode ?? "offline"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick actions */}
      <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
        <div className="border-b px-4 py-3">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Quick Actions</p>
        </div>
        <div className="flex flex-col gap-2 p-3">
          <Button size="sm" className="w-full justify-start gap-2 bg-amber-500 hover:bg-amber-600 text-white" onClick={onNewTask}>
            <ListTodo className="h-3.5 w-3.5" /> New Task
          </Button>
          <Link href="/demos">
            <Button size="sm" variant="outline" className="w-full justify-start gap-2 text-slate-700">
              <CalendarClock className="h-3.5 w-3.5 text-violet-500" /> Schedule Demo
            </Button>
          </Link>
          <Link href="/leads">
            <Button size="sm" variant="outline" className="w-full justify-start gap-2 text-slate-700">
              <Plus className="h-3.5 w-3.5 text-blue-500" /> New Lead
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════ */
export function DashboardPage() {
  const { user }             = useAuth();
  const [taskOpen, setTaskOpen] = useState(false);

  const { data: funnel }     = useQuery({ queryKey: ["report", "funnel"],   queryFn: () => apiRequest<any>("GET", "/api/reports/funnel") });
  const { data: trend }      = useQuery({ queryKey: ["report", "trend"],    queryFn: () => apiRequest<any>("GET", "/api/reports/conversion?period=7d") });
  const { data: taskSum }    = useTaskSummary();
  const { data: payStats }   = useQuery({ queryKey: ["payment-stats"],      queryFn: () => apiRequest<any>("GET", "/api/payments/stats"),                  staleTime: 60_000 });
  const { data: demosToday } = useQuery({ queryKey: ["demos-today"],        queryFn: () => apiRequest<any>("GET", "/api/demos?status=scheduled&limit=20"), staleTime: 60_000 });
  const { data: duesData }   = useQuery({ queryKey: ["dues-summary"],       queryFn: () => apiRequest<any>("GET", "/api/payments/dues?days=7"),            staleTime: 60_000 });
  const { data: recentLeads }= useQuery({
    queryKey: ["leads", { limit: 8 }],
    queryFn:  () => apiRequest<any>("GET", "/api/leads?limit=8&page=1"),
  });

  const stages    = funnel?.data?.stages ?? [];
  const totals    = funnel?.data?.totals;
  const trendData = trend?.data?.trend ?? [];
  const summary   = taskSum?.data;

  const conversionRate = totals
    ? Math.round((parseInt(totals["admitted"] ?? "0") / Math.max(parseInt(totals["total"] ?? "1"), 1)) * 100)
    : 0;

  const firstName = user?.fullName?.split(" ")[0] ?? "there";
  const todayDemos = (demosToday?.data ?? []).filter(
    (d: any) => new Date(d.scheduled_at).toDateString() === new Date().toDateString()
  );

  /* ── 6 primary KPI metrics ──────────────────────────────────── */
  const metrics: MetricCardProps[] = [
    {
      label: "Total Leads",
      value: totals?.["total"] ?? "—",
      sub: "all time",
      icon: Users,
      trend: "up",
      borderColor: "border-l-blue-500",
      iconBg: "bg-blue-50",
      iconColor: "text-blue-500",
    },
    {
      label: "Won",
      value: totals?.["admitted"] ?? "—",
      sub: "customers",
      icon: TrendingUp,
      trend: "up",
      borderColor: "border-l-emerald-500",
      iconBg: "bg-emerald-50",
      iconColor: "text-emerald-500",
    },
    {
      label: "Conversion Rate",
      value: `${conversionRate}%`,
      sub: "new → won",
      icon: ArrowUpRight,
      trend: conversionRate >= 10 ? "up" : "down",
      borderColor: "border-l-indigo-500",
      iconBg: "bg-indigo-50",
      iconColor: "text-indigo-500",
    },
    {
      label: "Tasks Due Today",
      value: summary?.["due_today"] ?? "—",
      sub: `${summary?.["overdue"] ?? 0} overdue`,
      icon: CheckSquare,
      trend: "neutral",
      borderColor: "border-l-amber-500",
      iconBg: "bg-amber-50",
      iconColor: "text-amber-500",
    },
    {
      label: "Collected Today",
      value: `₹${parseFloat(payStats?.data?.today ?? "0").toLocaleString("en-IN")}`,
      sub: `₹${parseFloat(payStats?.data?.this_month ?? "0").toLocaleString("en-IN")} this month`,
      icon: IndianRupee,
      trend: "up",
      borderColor: "border-l-teal-500",
      iconBg: "bg-teal-50",
      iconColor: "text-teal-500",
    },
    {
      label: "Overdue Dues",
      value: duesData?.meta?.overdueCount ?? "—",
      sub: duesData?.meta?.overdueAmt
        ? `₹${parseFloat(duesData.meta.overdueAmt).toLocaleString("en-IN")} pending`
        : "no pending dues",
      icon: AlertTriangle,
      trend: Number(duesData?.meta?.overdueCount ?? 0) > 0 ? "down" : "up",
      borderColor: "border-l-rose-500",
      iconBg: "bg-rose-50",
      iconColor: "text-rose-500",
    },
  ];

  return (
    <AppShell title="Dashboard">

      {/* ── Welcome banner ─────────────────────────────────────────────── */}
      <Section delay={0}>
        <div className="relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-r from-[#0B1121] via-[#0d1730] to-[#091529] px-6 py-5 shadow-lg">
          {/* subtle dot pattern */}
          <div
            className="pointer-events-none absolute inset-0 opacity-30"
            style={{ backgroundImage: "radial-gradient(circle, rgba(99,102,241,0.15) 1px, transparent 1px)", backgroundSize: "24px 24px" }}
          />
          {/* glow orb */}
          <div className="pointer-events-none absolute -right-10 top-1/2 h-48 w-48 -translate-y-1/2 rounded-full bg-blue-500/10 blur-3xl" />
          <div className="pointer-events-none absolute right-24 top-0 h-24 w-24 rounded-full bg-indigo-500/8 blur-2xl" />

          <div className="relative flex flex-wrap items-center justify-between gap-4">
            {/* Left: greeting */}
            <div>
              <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-blue-400/80">
                <Sparkles className="h-3 w-3" />
                {getGreeting()}, {firstName}
              </p>
              <h1 className="mt-0.5 text-xl font-bold tracking-tight text-white">Business Overview</h1>
              <p className="mt-0.5 text-[12px] text-slate-500">
                {new Date().toLocaleDateString("en-IN", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
              </p>
            </div>

            {/* Right: live stat chips */}
            <div className="flex items-center gap-2.5">
              {[
                { label: "Leads",    value: totals?.["total"] ?? "—",      color: "text-blue-300"   },
                { label: "Won", value: totals?.["admitted"] ?? "—",   color: "text-emerald-300"},
                { label: "Demos",    value: todayDemos.length,             color: "text-violet-300" },
                { label: "Today ₹",  value: `₹${parseFloat(payStats?.data?.today ?? "0").toLocaleString("en-IN")}`, color: "text-teal-300" },
              ].map(({ label, value, color }) => (
                <div key={label} className="rounded-lg border border-white/[0.07] bg-white/[0.05] px-3.5 py-2 text-center backdrop-blur-sm">
                  <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">{label}</p>
                  <p className={`mt-0.5 text-base font-bold leading-tight ${color}`}>{value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Section>

      {/* ── 6 KPI metric cards ─────────────────────────────────────────── */}
      <Section delay={60}>
        <SectionHeading>Key Metrics</SectionHeading>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {metrics.map((m, i) => (
            <MetricCard key={m.label} {...m} delay={i * 55} />
          ))}
        </div>
      </Section>

      {/* ── Pipeline strip ─────────────────────────────────────────────── */}
      <Section delay={140} className="mt-5">
        <SectionHeading>Pipeline</SectionHeading>
        <PipelineStrip stages={stages} />
      </Section>

      {/* ── Main: chart + today's sidebar ──────────────────────────────── */}
      <Section delay={220} className="mt-5">
        <SectionHeading>Analytics</SectionHeading>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">

          {/* Trend chart — 2/3 */}
          <div className="lg:col-span-2">
            <div className="h-full rounded-xl border bg-white shadow-sm overflow-hidden">
              <div className="border-b px-5 py-3.5 flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-700">7-Day Lead Trend</p>
                <div className="flex items-center gap-3 text-[11px] text-slate-400">
                  <span className="flex items-center gap-1"><span className="inline-block h-2 w-4 rounded bg-blue-500" /> New leads</span>
                  <span className="flex items-center gap-1"><span className="inline-block h-2 w-4 rounded bg-emerald-500" /> Won</span>
                </div>
              </div>
              <div className="p-4">
                <ResponsiveContainer width="100%" height={280}>
                  <LineChart data={trendData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11, fill: "#94a3b8" }}
                      tickFormatter={(d) => d.slice(5)}
                      axisLine={false} tickLine={false}
                    />
                    <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Line
                      type="monotone" dataKey="leads_created" stroke="#3b82f6" name="New Leads"
                      strokeWidth={2.5} dot={false} activeDot={{ r: 4, fill: "#3b82f6", strokeWidth: 0 }}
                    />
                    <Line
                      type="monotone" dataKey="admitted" stroke="#10b981" name="Won"
                      strokeWidth={2.5} dot={false} activeDot={{ r: 4, fill: "#10b981", strokeWidth: 0 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Today's agenda — 1/3 */}
          <div className="lg:col-span-1">
            <TodaySidebar demos={demosToday?.data ?? []} summary={summary} onNewTask={() => setTaskOpen(true)} />
          </div>
        </div>
      </Section>

      {/* ── Recent leads ───────────────────────────────────────────────── */}
      <Section delay={300} className="mt-5">
        <SectionHeading>Recent Leads</SectionHeading>
        <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b bg-slate-50/80">
                  {["Lead", "Stage", "Product", "Assigned To", "Score", "Created"].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {(recentLeads?.data ?? []).map((l: any, i: number) => {
                  const score = parseInt(l.lead_score ?? 0);
                  const scoreColor = score >= 75 ? "bg-emerald-500" : score >= 50 ? "bg-amber-400" : "bg-slate-300";
                  return (
                    <tr key={l.id} className="group hover:bg-blue-50/30 transition-colors">
                      {/* Lead */}
                      <td className="px-4 py-3.5">
                        <Link href={`/leads/${l.id}`}>
                          <div className="flex cursor-pointer items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-100 to-indigo-100 text-[11px] font-bold text-blue-700 group-hover:from-blue-200 group-hover:to-indigo-200 transition-colors">
                              {l.full_name?.charAt(0)?.toUpperCase() ?? "?"}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-800 group-hover:text-blue-700 transition-colors truncate">{l.full_name}</p>
                              <p className="text-[10px] text-slate-400 font-mono">{l.lead_no}</p>
                            </div>
                          </div>
                        </Link>
                      </td>

                      {/* Stage */}
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold ${STAGE_COLORS[l.stage] ?? "bg-gray-100 text-gray-600"}`}>
                          {STAGE_LABELS[l.stage] ?? l.stage}
                        </span>
                      </td>

                      {/* Course */}
                      <td className="px-4 py-3.5">
                        {(l.product_interest ?? l.course_name) ? (
                          <div className="flex items-center gap-1 text-xs text-slate-600">
                            <BookOpen className="h-3 w-3 text-slate-400 shrink-0" />
                            <span className="truncate max-w-[120px]">{l.product_interest ?? l.course_name}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>

                      {/* Assigned */}
                      <td className="px-4 py-3.5">
                        {l.assigned_to_name ? (
                          <div className="flex items-center gap-1 text-xs text-slate-600">
                            <UserCircle className="h-3 w-3 text-slate-400 shrink-0" />
                            <span className="truncate max-w-[100px]">{l.assigned_to_name}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-300">Unassigned</span>
                        )}
                      </td>

                      {/* Score */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <span className={`inline-block h-2 w-2 rounded-full ${scoreColor}`} />
                          <span className="text-xs text-slate-500">{score}</span>
                        </div>
                      </td>

                      {/* Created */}
                      <td className="px-4 py-3.5 text-[11px] text-slate-400">{formatDateTime(l.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!recentLeads?.data?.length && (
              <div className="py-14 text-center">
                <Users className="mx-auto mb-3 h-8 w-8 text-slate-200" />
                <p className="text-sm text-slate-400">No leads yet</p>
              </div>
            )}
          </div>

          {recentLeads?.data?.length > 0 && (
            <div className="border-t px-4 py-3">
              <Link href="/leads">
                <button className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 transition-colors">
                  View all leads <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </Link>
            </div>
          )}
        </div>
      </Section>

      <QuickTaskDialog open={taskOpen} onClose={() => setTaskOpen(false)} />
    </AppShell>
  );
}
