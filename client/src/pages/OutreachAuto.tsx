/** Outreach tabs for unattended work: today's summary and follow-up sequences. */
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";
import { Badge } from "../components/ui/badge.js";
import { Card, CardContent } from "../components/ui/card.js";
import { apiRequest } from "../lib/queryClient.js";
import { formatDateTime } from "../lib/utils.js";

const get = <T,>(path: string) => apiRequest<{ ok: true; data: T }>("GET", path).then((r) => r.data);
const onError = (e: Error) => toast.error(e.message);

const NUMBERS: Array<[string, string]> = [
  ["sent", "Sent"], ["delivered", "Delivered"], ["failed", "Failed"], ["replied", "Replied"],
  ["new_leads", "New leads"], ["won", "Won"], ["to_approve", "To approve"], ["waiting", "Waiting to send"],
];

export function Today() {
  const { data } = useQuery({
    queryKey: ["outreach-report"],
    queryFn: () => get<any>("/api/admin/outreach/report"),
    refetchInterval: 60_000,
  });
  if (!data) return null;
  const { today, history } = data;
  return (
    <div className="max-w-3xl space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {NUMBERS.map(([key, label]) => (
          <Card key={key}><CardContent className="pt-4 pb-4">
            <p className="text-2xl font-semibold">{today[key]}</p>
            <p className="text-xs text-gray-500">{label}</p>
          </CardContent></Card>
        ))}
      </div>
      <Card><CardContent className="space-y-2 pt-4 pb-4 text-sm">
        <p className="font-medium">Call these</p>
        {today.call_now.map((l: any) => (
          <div key={l.id} className="flex flex-wrap items-center gap-2">
            <a className="font-medium text-blue-700 hover:underline" href={`/leads/${l.id}`}>{l.company_name || l.full_name}</a>
            <span className="text-gray-500">{l.phone}</span>
            <Badge className="bg-green-100 text-green-700">{l.reply_intent}</Badge>
            <span className="ml-auto text-xs text-gray-400">{formatDateTime(l.last_reply_at)}</span>
          </div>
        ))}
        {!today.call_now.length && <p className="text-gray-400">No one is waiting for a call.</p>}
      </CardContent></Card>
      {history.length > 0 && (
        <Card><CardContent className="space-y-1 pt-4 pb-4 text-xs text-gray-600">
          <p className="text-sm font-medium text-gray-900">Earlier days</p>
          {history.map((h: any) => (
            <p key={h.date}>{h.date}: {h.data.sent} sent, {h.data.replied} replied, {h.data.won} won, {h.data.failed} failed</p>
          ))}
        </CardContent></Card>
      )}
    </div>
  );
}

export function Sequences({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["sequences"], queryFn: () => get<any>("/api/admin/outreach/sequences") });
  const [name, setName] = useState("");
  const [steps, setSteps] = useState<Array<{ template_id: string; delay_days: number }>>([{ template_id: "", delay_days: 0 }]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["sequences"] });
  const create = useMutation({
    mutationFn: () => apiRequest("POST", "/api/admin/outreach/sequences", { name, steps }),
    onSuccess: () => { toast.success("Sequence saved"); setName(""); setSteps([{ template_id: "", delay_days: 0 }]); refresh(); },
    onError,
  });
  const enroll = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      apiRequest<any>("POST", `/api/admin/outreach/sequences/${id}/enroll`, stage ? { stage } : {}),
    onSuccess: (r) => { toast.success(`${r.data.enrolled} lead(s) added`); refresh(); },
    onError,
  });
  const toggle = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) =>
      apiRequest("PATCH", `/api/admin/outreach/sequences/${id}`, { is_active }),
    onSuccess: refresh,
    onError,
  });
  if (!data) return null;
  const update = (i: number, patch: Partial<(typeof steps)[number]>) => setSteps(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <div className="max-w-3xl space-y-4">
      <p className="text-sm text-gray-500">
        A sequence sends approved templates days apart, only to leads who agreed to messages, and stops when they reply.
      </p>
      {isAdmin && (
        <Card><CardContent className="space-y-3 pt-4 pb-4">
          <Input placeholder="Sequence name, e.g. Medora follow-up" value={name} onChange={(e) => setName(e.target.value)} />
          {steps.map((s, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <span>Step {i + 1}: after</span>
              <Input type="number" min={0} max={90} className="w-20" value={s.delay_days}
                onChange={(e) => update(i, { delay_days: Number(e.target.value) })} />
              <span>day(s) send</span>
              <select className="rounded-md border border-gray-200 bg-white px-2 py-1.5" value={s.template_id}
                onChange={(e) => update(i, { template_id: e.target.value })}>
                <option value="">Choose a template</option>
                {data.templates.map((t: any) => <option key={t.id} value={t.id}>{t.meta_template_name}</option>)}
              </select>
            </div>
          ))}
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setSteps([...steps, { template_id: "", delay_days: 3 }])}>Add step</Button>
            <Button size="sm" disabled={!name.trim() || steps.some((s) => !s.template_id) || create.isPending} onClick={() => create.mutate()}>Save sequence</Button>
          </div>
          {!data.templates.length && <p className="text-xs text-red-600">No approved templates yet. Use WA Templates → Sync from Meta.</p>}
        </CardContent></Card>
      )}
      {data.sequences.map((s: any) => (
        <Card key={s.id}><CardContent className="space-y-2 pt-4 pb-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{s.name}</span>
            {!s.is_active && <Badge className="bg-gray-100 text-gray-500">paused</Badge>}
            <span className="ml-auto text-xs text-gray-500">{s.active} active · {s.replied} replied · {s.completed} finished</span>
          </div>
          <p className="text-xs text-gray-600">{s.steps.map((x: any, i: number) => `${i + 1}. ${x.template} (+${x.delay_days}d)`).join("  →  ")}</p>
          {isAdmin && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={!s.is_active || enroll.isPending}
                onClick={() => { if (window.confirm("Add every new lead who agreed to messages? Messages start at the first step.")) enroll.mutate({ id: s.id, stage: "new" }); }}>
                Add new leads
              </Button>
              <Button size="sm" variant="outline" onClick={() => toggle.mutate({ id: s.id, is_active: !s.is_active })}>
                {s.is_active ? "Pause" : "Resume"}
              </Button>
            </div>
          )}
        </CardContent></Card>
      ))}
    </div>
  );
}
