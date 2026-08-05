import { useState } from "react";
import { Link } from "wouter";
import { Search, Phone, MessageSquare, Mail, Mic, Users, Calendar } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "../components/layout/AppShell.js";
import { Input } from "../components/ui/input.js";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select.js";
import { Badge } from "../components/ui/badge.js";
import { apiRequest } from "../lib/queryClient.js";
import { useAuth } from "../lib/auth.js";
import { formatDateTime } from "../lib/utils.js";

const ACTIVITY_TYPES = ["call", "whatsapp", "email", "sms", "meeting", "demo", "follow_up", "visit", "other"];

const TYPE_META: Record<string, { icon: React.ElementType; color: string; label: string }> = {
  call:      { icon: Phone,        color: "bg-blue-100 text-blue-700",   label: "Call" },
  whatsapp:  { icon: MessageSquare,color: "bg-green-100 text-green-700", label: "WhatsApp" },
  email:     { icon: Mail,         color: "bg-purple-100 text-purple-700", label: "Email" },
  sms:       { icon: MessageSquare,color: "bg-yellow-100 text-yellow-700", label: "SMS" },
  meeting:   { icon: Users,        color: "bg-indigo-100 text-indigo-700", label: "Meeting" },
  demo:      { icon: Calendar,     color: "bg-teal-100 text-teal-700",   label: "Demo" },
  follow_up: { icon: Phone,        color: "bg-orange-100 text-orange-700", label: "Follow-up" },
  visit:     { icon: Users,        color: "bg-pink-100 text-pink-700",   label: "Visit" },
  other:     { icon: Mic,          color: "bg-gray-100 text-gray-600",   label: "Other" },
};

const OUTCOME_COLORS: Record<string, string> = {
  reached:          "bg-green-100 text-green-700",
  interested:       "bg-emerald-100 text-emerald-700",
  not_interested:   "bg-red-100 text-red-700",
  no_answer:        "bg-gray-100 text-gray-600",
  busy:             "bg-yellow-100 text-yellow-700",
  call_back:        "bg-blue-100 text-blue-700",
};

function fmtDuration(sec: number | null): string {
  if (!sec) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function ActivityLogPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user?.role === "manager";

  const [search, setSearch]   = useState("");
  const [typeFilter, setType] = useState("all");
  const [userFilter, setUser] = useState("all");
  const [page, setPage]       = useState(1);

  // Load users for the filter (admin/manager only)
  const { data: usersData } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => apiRequest<{ ok: true; data: any[] }>("GET", "/api/admin/users"),
    enabled: isAdmin,
  });
  const users = usersData?.data ?? [];

  const queryParams = new URLSearchParams({
    page: String(page),
    limit: "50",
    ...(typeFilter !== "all" ? { type: typeFilter } : {}),
    ...(userFilter !== "all" ? { userId: userFilter } : {}),
  });

  const { data, isLoading } = useQuery({
    queryKey: ["activities", typeFilter, userFilter, page],
    queryFn: () => apiRequest<{ ok: true; data: any[]; meta: any }>("GET", `/api/activities?${queryParams}`),
  });

  const rows = data?.data ?? [];
  const meta = data?.meta;

  // Client-side search on name columns
  const filtered = search
    ? rows.filter((r) =>
        r.counsellor_name?.toLowerCase().includes(search.toLowerCase()) ||
        r.lead_name?.toLowerCase().includes(search.toLowerCase()) ||
        r.notes?.toLowerCase().includes(search.toLowerCase())
      )
    : rows;

  return (
    <AppShell title="Activity Log">
      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            className="pl-9"
            placeholder="Search by agent, lead, notes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <Select value={typeFilter} onValueChange={(v) => { setType(v); setPage(1); }}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Activity type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {ACTIVITY_TYPES.map((t) => (
              <SelectItem key={t} value={t}>{TYPE_META[t]?.label ?? t}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {isAdmin && (
          <Select value={userFilter} onValueChange={(v) => { setUser(v); setPage(1); }}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder="All agents" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All agents</SelectItem>
              {users.map((u: any) => (
                <SelectItem key={u.id} value={u.id}>{u.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {meta && (
          <span className="ml-auto text-xs text-gray-400">{meta.total} activities</span>
        )}
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full min-w-[700px] text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 text-left">
              {["When", "Type", "Agent", "Lead", "Outcome", "Duration", "Notes"].map((h) => (
                <th key={h} className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-gray-400">Loading…</td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-gray-400">No activities found</td>
              </tr>
            ) : filtered.map((row) => {
              const meta = TYPE_META[row.activity_type] ?? TYPE_META["other"]!;
              const Icon = meta.icon;
              return (
                <tr key={row.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors">
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-gray-500">
                    {formatDateTime(row.created_at)}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${meta.color}`}>
                      <Icon className="h-3 w-3" />
                      {meta.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-gray-900">{row.counsellor_name}</td>
                  <td className="px-4 py-3">
                    {row.lead_id ? (
                      <Link href={`/leads/${row.lead_id}`}>
                        <span className="cursor-pointer text-blue-600 hover:underline">{row.lead_name ?? "—"}</span>
                      </Link>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {row.outcome ? (
                      <Badge className={`${OUTCOME_COLORS[row.outcome] ?? "bg-gray-100 text-gray-600"} text-xs border-0`}>
                        {row.outcome.replace(/_/g, " ")}
                      </Badge>
                    ) : "—"}
                  </td>
                  <td className="px-4 py-3 text-gray-600">{fmtDuration(row.duration_sec)}</td>
                  <td className="px-4 py-3 max-w-[260px]">
                    <p className="truncate text-gray-600" title={row.notes ?? ""}>{row.notes || "—"}</p>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {meta && meta.total > meta.limit && (
        <div className="mt-4 flex items-center justify-between text-sm text-gray-500">
          <span>Page {meta.page} of {Math.ceil(meta.total / meta.limit)}</span>
          <div className="flex gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-md border px-3 py-1.5 text-xs disabled:opacity-40 hover:bg-gray-50"
            >
              Previous
            </button>
            <button
              disabled={page >= Math.ceil(meta.total / meta.limit)}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-md border px-3 py-1.5 text-xs disabled:opacity-40 hover:bg-gray-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
