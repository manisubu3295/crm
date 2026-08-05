import { Link } from "wouter";
import { Users, Trophy, CheckCircle, Gift, ArrowUpRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "../components/layout/AppShell.js";
import { Badge } from "../components/ui/badge.js";
import { apiRequest } from "../lib/queryClient.js";

interface ReferrerRow {
  id: string;
  full_name: string;
  phone: string;
  total_referrals: number;
  admitted_referrals: number;
  rewards_sent: number;
}

export function ReferralsPage() {
  const { data, isLoading } = useQuery<{ ok: true; data: ReferrerRow[] }>({
    queryKey: ["referral-stats"],
    queryFn: () => apiRequest("GET", "/api/leads/referral-stats"),
    staleTime: 60_000,
  });

  const rows = data?.data ?? [];
  const totalReferrals  = rows.reduce((s, r) => s + r.total_referrals, 0);
  const totalAdmitted   = rows.reduce((s, r) => s + r.admitted_referrals, 0);
  const totalRewarded   = rows.reduce((s, r) => s + r.rewards_sent, 0);
  const convRate = totalReferrals > 0 ? Math.round((totalAdmitted / totalReferrals) * 100) : 0;

  return (
    <AppShell title="Referral Analytics">
      {/* ── KPI strip ─────────────────────────────── */}
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <KpiCard icon={Users}        color="blue"   label="Total Referrals" value={totalReferrals} />
        <KpiCard icon={CheckCircle}  color="green"  label="Admitted"        value={totalAdmitted} />
        <KpiCard icon={Trophy}       color="amber"  label="Conversion"      value={`${convRate}%`} />
        <KpiCard icon={Gift}         color="purple" label="Rewards Sent"    value={totalRewarded} />
      </div>

      {/* ── Leaderboard table ─────────────────────── */}
      <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
        <div className="border-b px-5 py-3">
          <p className="text-sm font-semibold text-gray-700">Top Referrers</p>
        </div>

        {isLoading ? (
          <div className="py-16 text-center text-sm text-gray-400">Loading…</div>
        ) : rows.length === 0 ? (
          <div className="py-16 text-center text-sm text-gray-400">
            <Users className="mx-auto mb-3 h-10 w-10 text-gray-200" />
            No referrals recorded yet.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 w-10">#</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500">Referrer</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500">Referrals</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500">Admitted</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500">Conv %</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500">Rewards Sent</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y bg-white">
              {rows.map((r, idx) => {
                const conv = r.total_referrals > 0
                  ? Math.round((r.admitted_referrals / r.total_referrals) * 100)
                  : 0;
                return (
                  <tr key={r.id} className="hover:bg-gray-50/50">
                    <td className="px-4 py-3 text-gray-400 font-medium text-xs">
                      {idx === 0 && <Trophy className="h-4 w-4 text-amber-400" />}
                      {idx === 1 && <Trophy className="h-4 w-4 text-slate-400" />}
                      {idx === 2 && <Trophy className="h-4 w-4 text-orange-400" />}
                      {idx > 2 && <span className="pl-1">{idx + 1}</span>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{r.full_name}</p>
                      <p className="text-xs text-gray-400">{r.phone}</p>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold">{r.total_referrals}</td>
                    <td className="px-4 py-3 text-center">
                      <Badge className="bg-green-100 text-green-700 text-xs">{r.admitted_referrals}</Badge>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`text-xs font-semibold ${conv >= 50 ? "text-green-600" : conv >= 25 ? "text-amber-600" : "text-gray-500"}`}>
                        {conv}%
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      {r.rewards_sent > 0
                        ? <Badge className="bg-purple-100 text-purple-700 text-xs">{r.rewards_sent}</Badge>
                        : <span className="text-xs text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/leads/${r.id}`}>
                        <button className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-indigo-600 hover:bg-indigo-50 transition-colors">
                          View <ArrowUpRight className="h-3 w-3" />
                        </button>
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </AppShell>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────

const COLOR_MAP = {
  blue:   { bg: "bg-blue-50",   icon: "text-blue-500",   text: "text-blue-700"   },
  green:  { bg: "bg-green-50",  icon: "text-green-500",  text: "text-green-700"  },
  amber:  { bg: "bg-amber-50",  icon: "text-amber-500",  text: "text-amber-700"  },
  purple: { bg: "bg-purple-50", icon: "text-purple-500", text: "text-purple-700" },
};

function KpiCard({ icon: Icon, color, label, value }: {
  icon: React.ElementType;
  color: keyof typeof COLOR_MAP;
  label: string;
  value: string | number;
}) {
  const c = COLOR_MAP[color];
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <div className={`mb-2 inline-flex h-8 w-8 items-center justify-center rounded-lg ${c.bg}`}>
        <Icon className={`h-4 w-4 ${c.icon}`} />
      </div>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      <p className="mt-0.5 text-xs text-gray-500">{label}</p>
    </div>
  );
}
