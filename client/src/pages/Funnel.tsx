import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  Cell, PieChart, Pie, Legend,
} from "recharts";
import {
  TrendingDown, Users, CheckCircle, XCircle, ArrowDown,
  Filter, BarChart2,
} from "lucide-react";
import { AppShell } from "../components/layout/AppShell.js";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.js";
import { Badge } from "../components/ui/badge.js";
import { apiRequest } from "../lib/queryClient.js";
import { STAGE_LABELS } from "../lib/utils.js";

/* ── Stage order (exclude "lost" from the linear funnel) ────── */
const FUNNEL_STAGES = [
  "new", "contacted", "qualified", "demo", "interested", "payment", "admitted",
] as const;

/* ── Colour palette per stage ──────────────────────────────── */
const STAGE_FILL: Record<string, string> = {
  new:        "#64748b",
  contacted:  "#3b82f6",
  qualified:  "#6366f1",
  demo:       "#8b5cf6",
  interested: "#f59e0b",
  payment:    "#f97316",
  admitted:   "#22c55e",
  lost:       "#ef4444",
};

const SOURCE_COLORS = [
  "#1976D2","#2E7D32","#F57C00","#C2185B",
  "#7B1FA2","#0288D1","#5D4037","#455A64","#558B2F",
];

/* ── Small KPI card ─────────────────────────────────────────── */
function KpiCard({
  label, value, sub, icon: Icon, color,
}: {
  label: string; value: string | number; sub?: string;
  icon: React.ElementType; color: string;
}) {
  return (
    <Card className="border shadow-sm">
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
            <p className={`mt-1 text-2xl font-bold ${color}`}>{value}</p>
            {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
          </div>
          <div className={`rounded-lg p-2 ${color.replace("text-", "bg-").replace("-600", "-100").replace("-500", "-100")}`}>
            <Icon className={`h-5 w-5 ${color}`} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/* ── Conversion arrow between two bars ──────────────────────── */
function ConversionArrow({ pct, lost }: { pct: number; lost: number }) {
  const color = pct >= 70 ? "text-green-600" : pct >= 40 ? "text-amber-600" : "text-red-500";
  return (
    <div className="flex flex-col items-center gap-0.5 py-0.5">
      <span className={`text-[10px] font-bold ${color}`}>{pct.toFixed(1)}%</span>
      <ArrowDown className={`h-3 w-3 ${color}`} />
      {lost > 0 && (
        <span className="text-[9px] text-muted-foreground">-{lost} lost</span>
      )}
    </div>
  );
}

/* ── Main page ──────────────────────────────────────────────── */
export function FunnelPage() {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate]     = useState("");

  const qs = new URLSearchParams();
  if (fromDate) qs.set("fromDate", fromDate);
  if (toDate)   qs.set("toDate",   toDate);
  const qstr = qs.toString();

  const { data: funnelData, isLoading } = useQuery({
    queryKey: ["funnel", qstr],
    queryFn: () => apiRequest<any>("GET", `/api/reports/funnel${qstr ? `?${qstr}` : ""}`),
    staleTime: 30_000,
  });

  const { data: sourceData } = useQuery({
    queryKey: ["funnel-source", qstr],
    queryFn: () => apiRequest<any>("GET", `/api/reports/source${qstr ? `?${qstr}` : ""}`),
    staleTime: 30_000,
  });

  const stages: { stage: string; count: number; pct: number }[] =
    (funnelData?.data?.stages ?? []).map((s: any) => ({
      stage: s.stage as string,
      count: Number(s.count),
      pct:   Number(s.pct),
    }));
  const rawT = funnelData?.data?.totals;
  const totals = {
    active:   Number(rawT?.active   ?? 0),
    admitted: Number(rawT?.admitted ?? 0),
    lost:     Number(rawT?.lost     ?? 0),
    total:    Number(rawT?.total    ?? 0),
  };

  /* Build ordered funnel rows (only FUNNEL_STAGES order, include lost at end) */
  const stageMap = Object.fromEntries(stages.map((s) => [s.stage, s]));
  const funnelRows = FUNNEL_STAGES
    .map((s) => stageMap[s] ?? { stage: s, count: 0, pct: 0 })
    .filter((s) => s.count > 0 || s.stage === "new");
  const lostRow = stageMap["lost"];

  /* Max count for bar width scaling */
  const maxCount = Math.max(...funnelRows.map((r) => r.count), 1);

  /* Overall conversion % */
  const overallConv = totals.total > 0
    ? ((totals.admitted / totals.total) * 100).toFixed(1)
    : "0.0";

  /* Source pie data */
  const sourceRows: { source: string; total_leads: number; admissions: number; conversion_rate: number }[] =
    (sourceData?.data ?? []).map((s: any) => ({
      source:          s.source as string,
      total_leads:     Number(s.total_leads),
      admissions:      Number(s.admissions),
      conversion_rate: Number(s.conversion_rate),
    }));
  const sourcePieData = sourceRows
    .slice(0, 8)
    .map((s) => ({ name: s.source.replace(/_/g, " "), value: s.total_leads }));

  /* Bar chart data (horizontal count bars) */
  const barData = funnelRows.map((r) => ({
    stage: STAGE_LABELS[r.stage] ?? r.stage,
    count: r.count,
    fill: STAGE_FILL[r.stage],
  }));

  return (
    <AppShell title="Conversion Funnel">

      {/* ── Date filters ──────────────────────────────────────── */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Filter className="h-4 w-4 text-muted-foreground" />
        <div className="flex items-center gap-2">
          <label className="text-[12px] text-muted-foreground">From</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-[12px] text-muted-foreground">To</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        {(fromDate || toDate) && (
          <button
            onClick={() => { setFromDate(""); setToDate(""); }}
            className="text-[12px] text-blue-600 underline"
          >
            Clear
          </button>
        )}
      </div>

      {/* ── KPI cards ─────────────────────────────────────────── */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard
          label="Total Leads"
          value={totals.total.toLocaleString("en-IN")}
          icon={Users}
          color="text-blue-600"
        />
        <KpiCard
          label="Admitted"
          value={totals.admitted.toLocaleString("en-IN")}
          sub={`${overallConv}% of total`}
          icon={CheckCircle}
          color="text-green-600"
        />
        <KpiCard
          label="Lost"
          value={totals.lost.toLocaleString("en-IN")}
          sub={totals.total > 0 ? `${((totals.lost / totals.total) * 100).toFixed(1)}% of total` : undefined}
          icon={XCircle}
          color="text-red-500"
        />
        <KpiCard
          label="Overall Conv."
          value={`${overallConv}%`}
          sub="new → admitted"
          icon={TrendingDown}
          color="text-indigo-600"
        />
      </div>

      {/* ── Main layout: Funnel + Bar ─────────────────────────── */}
      <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-2">

        {/* Visual Funnel */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-[13px] font-semibold">Stage-by-Stage Funnel</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="py-16 text-center text-sm text-muted-foreground">Loading…</div>
            ) : (
              <div className="flex flex-col items-center gap-0">
                {funnelRows.map((row, i) => {
                  const widthPct = Math.max((row.count / maxCount) * 100, 8);
                  const nextRow = funnelRows[i + 1];
                  const convPct = nextRow && row.count > 0
                    ? (nextRow.count / row.count) * 100
                    : null;
                  const dropped = nextRow ? row.count - nextRow.count : 0;

                  return (
                    <div key={row.stage} className="flex w-full flex-col items-center">
                      {/* Stage bar */}
                      <div
                        className="relative flex items-center justify-center rounded-lg py-3 transition-all"
                        style={{
                          width: `${widthPct}%`,
                          background: STAGE_FILL[row.stage],
                          minWidth: "120px",
                        }}
                      >
                        <span className="text-[11px] font-bold text-white drop-shadow-sm">
                          {STAGE_LABELS[row.stage] ?? row.stage}
                        </span>
                        <span className="absolute right-3 text-[11px] font-semibold text-white/90">
                          {row.count.toLocaleString("en-IN")}
                        </span>
                        <span className="absolute left-3 text-[10px] text-white/70">
                          {row.pct.toFixed(0)}%
                        </span>
                      </div>
                      {/* Conversion arrow */}
                      {convPct !== null && (
                        <ConversionArrow pct={convPct} lost={dropped} />
                      )}
                    </div>
                  );
                })}

                {/* Lost row at the bottom as a separate indicator */}
                {lostRow && lostRow.count > 0 && (
                  <div className="mt-3 flex w-full items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-2">
                    <div className="flex items-center gap-2">
                      <XCircle className="h-4 w-4 text-red-500" />
                      <span className="text-[12px] font-semibold text-red-700">Lost</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[13px] font-bold text-red-700">
                        {lostRow.count.toLocaleString("en-IN")}
                      </span>
                      <span className="ml-1 text-[11px] text-red-400">({lostRow.pct.toFixed(1)}%)</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Horizontal bar chart */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-[13px] font-semibold">Lead Count by Stage</CardTitle>
          </CardHeader>
          <CardContent className="h-[360px]">
            {isLoading ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading…</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} layout="vertical" margin={{ left: 20, right: 30, top: 4, bottom: 4 }}>
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="stage" tick={{ fontSize: 11 }} width={72} />
                  <Tooltip
                    formatter={(v: any) => [v.toLocaleString("en-IN"), "Leads"]}
                    contentStyle={{ fontSize: 12, borderRadius: 8 }}
                  />
                  <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                    {barData.map((entry, i) => (
                      <Cell key={i} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Conversion table ──────────────────────────────────── */}
      <Card className="mb-6 border shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-[13px] font-semibold">Stage Conversion Rates</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/30">
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Stage</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Count</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">% of Total</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">→ Next Stage</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Drop-off</th>
              </tr>
            </thead>
            <tbody>
              {funnelRows.map((row, i) => {
                const next = funnelRows[i + 1];
                const toNext = next && row.count > 0
                  ? ((next.count / row.count) * 100).toFixed(1)
                  : "—";
                const dropOff = next ? row.count - next.count : 0;
                const convColor =
                  !next ? "" :
                  parseFloat(toNext as string) >= 70 ? "text-green-600" :
                  parseFloat(toNext as string) >= 40 ? "text-amber-600" : "text-red-500";

                return (
                  <tr key={row.stage} className="border-b last:border-0 hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-sm"
                          style={{ background: STAGE_FILL[row.stage] }}
                        />
                        <span className="font-medium">{STAGE_LABELS[row.stage] ?? row.stage}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {row.count.toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Badge variant="outline" className="text-[10px]">
                        {row.pct.toFixed(1)}%
                      </Badge>
                    </td>
                    <td className={`px-4 py-3 text-right font-semibold ${convColor}`}>
                      {toNext === "—" ? <span className="text-muted-foreground">—</span> : `${toNext}%`}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground text-[12px]">
                      {next && dropOff > 0 ? (
                        <span className="text-red-500">-{dropOff.toLocaleString("en-IN")}</span>
                      ) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* ── Source attribution ────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">

        {/* Source pie */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-[13px] font-semibold">Lead Sources</CardTitle>
          </CardHeader>
          <CardContent className="h-[280px]">
            {sourcePieData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No data</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={sourcePieData}
                    cx="50%"
                    cy="50%"
                    outerRadius={90}
                    dataKey="value"
                    label={({ name, percent }) =>
                      `${name} ${(percent * 100).toFixed(0)}%`
                    }
                    labelLine={false}
                  >
                    {sourcePieData.map((_, i) => (
                      <Cell key={i} fill={SOURCE_COLORS[i % SOURCE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v: any) => [v.toLocaleString("en-IN"), "Leads"]}
                    contentStyle={{ fontSize: 12, borderRadius: 8 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Source table */}
        <Card className="border shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-[13px] font-semibold flex items-center gap-2">
              <BarChart2 className="h-4 w-4 text-muted-foreground" />
              Source → Admission Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/30">
                  <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Source</th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Leads</th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Admitted</th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Conv. %</th>
                </tr>
              </thead>
              <tbody>
                {sourceRows.length === 0 && (
                  <tr><td colSpan={4} className="py-8 text-center text-xs text-muted-foreground">No data</td></tr>
                )}
                {sourceRows.map((s, i) => {
                  const convColor =
                    s.conversion_rate >= 30 ? "text-green-600" :
                    s.conversion_rate >= 15 ? "text-amber-600" : "text-red-500";
                  return (
                    <tr key={s.source} className="border-b last:border-0 hover:bg-muted/20">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-block h-2 w-2 rounded-full"
                            style={{ background: SOURCE_COLORS[i % SOURCE_COLORS.length] }}
                          />
                          <span className="capitalize">{s.source.replace(/_/g, " ")}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium">
                        {Number(s.total_leads).toLocaleString("en-IN")}
                      </td>
                      <td className="px-4 py-2.5 text-right text-green-700 font-medium">
                        {Number(s.admissions).toLocaleString("en-IN")}
                      </td>
                      <td className={`px-4 py-2.5 text-right font-semibold ${convColor}`}>
                        {s.conversion_rate}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>

    </AppShell>
  );
}
