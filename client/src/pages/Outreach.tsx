import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "../components/layout/AppShell.js";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";
import { Textarea } from "../components/ui/textarea.js";
import { Badge } from "../components/ui/badge.js";
import { Switch } from "../components/ui/switch.js";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.js";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../components/ui/tabs.js";
import { apiRequest } from "../lib/queryClient.js";
import { formatDateTime } from "../lib/utils.js";
import { useAuth } from "../lib/auth.js";
import { Today, Sequences } from "./OutreachAuto.js";

type Settings = {
  sending_enabled: boolean;
  test_mode: boolean;
  daily_message_limit: number;
  send_start_hour: number;
  send_end_hour: number;
  send_sundays: boolean;
  auto_approve: boolean;
  auto_daily_limit: number;
  providers: Record<string, { provider: string; connected: boolean }>;
  scopes: string[];
  default_scopes: string[];
};

const WEBHOOK_EVENTS = [
  "lead.created", "lead.updated", "lead.stage_changed",
  "message.approved", "message.sent", "message.delivered", "message.failed", "message.reply_received",
  "task.due", "task.completed",
];

const get = <T,>(path: string) => apiRequest<{ ok: true; data: T }>("GET", path).then((r) => r.data);
const onError = (e: Error) => toast.error(e.message);

export function OutreachPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const settings = useQuery({ queryKey: ["outreach-settings"], queryFn: () => get<Settings>("/api/admin/outreach/settings") });

  if (settings.error) {
    return <AppShell title="Outreach"><p className="text-sm text-gray-500">{(settings.error as Error).message}</p></AppShell>;
  }

  return (
    <AppShell title="Outreach">
      {settings.data?.test_mode && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Test mode is on. Sends are simulated and no customer receives anything.
        </div>
      )}
      <Tabs defaultValue="approvals">
        <TabsList className="mb-6">
          <TabsTrigger value="approvals">Approvals</TabsTrigger>
          <TabsTrigger value="today">Today</TabsTrigger>
          <TabsTrigger value="sequences">Sequences</TabsTrigger>
          {isAdmin && <TabsTrigger value="sending">Sending</TabsTrigger>}
          {isAdmin && <TabsTrigger value="keys">API Keys</TabsTrigger>}
          {isAdmin && <TabsTrigger value="webhooks">Webhooks</TabsTrigger>}
          {isAdmin && <TabsTrigger value="audit">Audit Log</TabsTrigger>}
        </TabsList>
        <TabsContent value="approvals"><Approvals /></TabsContent>
        <TabsContent value="today"><Today /></TabsContent>
        <TabsContent value="sequences"><Sequences isAdmin={isAdmin} /></TabsContent>
        {isAdmin && settings.data && (
          <>
            <TabsContent value="sending"><Sending settings={settings.data} /></TabsContent>
            <TabsContent value="keys"><Keys settings={settings.data} /></TabsContent>
            <TabsContent value="webhooks"><Webhooks /></TabsContent>
            <TabsContent value="audit"><AuditLog /></TabsContent>
          </>
        )}
      </Tabs>
    </AppShell>
  );
}

// ─── Approvals ──────────────────────────────────────────────

const STATUS_FILTERS = ["pending_approval", "approved", "scheduled", "sent", "failed", "all"];

function Approvals() {
  const [status, setStatus] = useState("pending_approval");
  const { data = [] } = useQuery({
    queryKey: ["outreach-messages", status],
    queryFn: () => get<any[]>(`/api/admin/outreach/messages?status=${status}`),
    refetchInterval: 30_000,
  });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((s) => (
          <Button key={s} size="sm" variant={status === s ? "default" : "outline"} onClick={() => setStatus(s)}>
            {s.replace(/_/g, " ")}
          </Button>
        ))}
      </div>
      {!data.length && <Card><CardContent className="py-10 text-center text-sm text-gray-400">No messages here.</CardContent></Card>}
      {data.map((m) => <MessageCard key={m.message_id} m={m} />)}
    </div>
  );
}

function MessageCard({ m }: { m: any }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(m.body);
  const refresh = () => qc.invalidateQueries({ queryKey: ["outreach-messages"] });
  const act = useMutation({
    mutationFn: ({ method, path, payload }: { method: string; path: string; payload?: unknown }) =>
      apiRequest(method, `/api/admin/outreach/messages/${m.message_id}${path}`, payload),
    onSuccess: () => { setEditing(false); toast.success("Done"); },
    onError,
    onSettled: refresh,
  });
  const open = m.status === "pending_approval" || m.status === "approved";

  return (
    <Card>
      <CardContent className="space-y-2 pt-4 pb-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <a href={`/leads/${m.lead_id}`} className="font-medium text-blue-700 hover:underline">
            {m.company_name || m.lead_name}
          </a>
          <Badge className="bg-gray-100 text-gray-700">{m.channel}</Badge>
          <Badge className="bg-blue-100 text-blue-700">{m.status.replace(/_/g, " ")}</Badge>
          {m.scheduled_for && (
            <Badge className="bg-purple-100 text-purple-700">
              Scheduled · {formatDateTime(m.scheduled_for)}
            </Badge>
          )}
          {(m.simulated || m.is_test) && <Badge className="bg-amber-100 text-amber-800">test</Badge>}
          <span className="text-gray-500">to {m.destination || "no destination"}</span>
          <span className="ml-auto text-xs text-gray-400">{m.created_by} · {formatDateTime(m.created_at)}</span>
        </div>
        {m.template_name && (
          <p className="text-xs text-gray-600">
            Template <b>{m.template_name}</b> ({m.language})
            {m.template_variables.length > 0 && ` · values: ${m.template_variables.join(" | ")}`}.
            WhatsApp sends the approved template text; the message below is only a preview.
          </p>
        )}
        {m.subject && <p className="text-sm font-medium">{m.subject}</p>}
        {editing
          ? <Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
          : <p className="whitespace-pre-wrap rounded-lg bg-gray-50 p-3 text-sm text-gray-800">{m.body}</p>}
        {m.error_message && <p className="text-xs text-red-600">{m.error_message}</p>}
        {m.approved_by && <p className="text-xs text-gray-400">Approved by {m.approved_by} · {formatDateTime(m.approved_at)}</p>}
        {open && (
          <div className="flex flex-wrap gap-2">
            {editing ? (
              <>
                <Button size="sm" onClick={() => act.mutate({ method: "PATCH", path: "", payload: { body } })} disabled={!body.trim() || act.isPending}>Save</Button>
                <Button size="sm" variant="outline" onClick={() => { setBody(m.body); setEditing(false); }}>Discard</Button>
              </>
            ) : (
              <>
                {m.status === "pending_approval" && (
                  <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ method: "POST", path: "/approve", payload: { content_hash: m.content_hash } })}>Approve</Button>
                )}
                {m.status === "approved" && (
                  <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ method: "POST", path: "/send" })}>Send now</Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Edit</Button>
                <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ method: "POST", path: "/reject" })}>Reject</Button>
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Sending controls ───────────────────────────────────────

function Sending({ settings }: { settings: Settings }) {
  const qc = useQueryClient();
  const [limit, setLimit] = useState(String(settings.daily_message_limit));
  const save = useMutation({
    mutationFn: (patch: Partial<Settings>) => apiRequest("PUT", "/api/admin/outreach/settings", patch),
    onSuccess: () => { toast.success("Saved"); qc.invalidateQueries({ queryKey: ["outreach-settings"] }); },
    onError,
  });
  const [auto, setAuto] = useState(String(settings.auto_daily_limit));
  const [from, setFrom] = useState(String(settings.send_start_hour));
  const [to, setTo] = useState(String(settings.send_end_hour));
  const testLead = useMutation({
    mutationFn: () => apiRequest<{ ok: true; data: { lead_id: string } }>("POST", "/api/admin/outreach/test-lead"),
    onSuccess: (r) => { window.location.href = `/leads/${r.data.lead_id}`; },
    onError,
  });

  return (
    <div className="max-w-2xl space-y-4">
      <Card>
        <CardContent className="space-y-4 pt-4 pb-4">
          <Row title="Outbound sending" hint="When off, no outreach, automation or broadcast message reaches a real customer.">
            <Switch checked={settings.sending_enabled} onCheckedChange={(v) => save.mutate({ sending_enabled: v })} />
          </Row>
          <Row title="Test mode" hint="Every send is simulated and marked as a test.">
            <Switch checked={settings.test_mode} onCheckedChange={(v) => save.mutate({ test_mode: v })} />
          </Row>
          <Row title="Daily message limit" hint="Real outreach messages per day (India time).">
            <div className="flex gap-2">
              <Input type="number" min={0} className="w-24" value={limit} onChange={(e) => setLimit(e.target.value)} />
              <Button size="sm" variant="outline" onClick={() => save.mutate({ daily_message_limit: Number(limit) })}>Save</Button>
            </div>
          </Row>
          <Row title="Sending hours" hint="Automatic messages go out only between these hours (India time).">
            <div className="flex items-center gap-2">
              <Input type="number" min={0} max={23} className="w-16" value={from} onChange={(e) => setFrom(e.target.value)} />
              <span className="text-sm">to</span>
              <Input type="number" min={1} max={24} className="w-16" value={to} onChange={(e) => setTo(e.target.value)} />
              <Button size="sm" variant="outline" onClick={() => save.mutate({ send_start_hour: Number(from), send_end_hour: Number(to) })}>Save</Button>
            </div>
          </Row>
          <Row title="Send on Sundays" hint="Off: automatic messages wait until Monday.">
            <Switch checked={settings.send_sundays} onCheckedChange={(v) => save.mutate({ send_sundays: v })} />
          </Row>
          <Row title="Autopilot" hint="Send the assistant's drafts without your approval: approved templates only, to leads who agreed.">
            <Switch checked={settings.auto_approve}
              onCheckedChange={(v) => { if (!v || window.confirm("Drafts that use an approved template will be sent without anyone reading them. Turn on?")) save.mutate({ auto_approve: v }); }} />
          </Row>
          <Row title="Autopilot daily limit" hint="The most autopilot may send in a day.">
            <div className="flex gap-2">
              <Input type="number" min={0} className="w-24" value={auto} onChange={(e) => setAuto(e.target.value)} />
              <Button size="sm" variant="outline" onClick={() => save.mutate({ auto_daily_limit: Number(auto) })}>Save</Button>
            </div>
          </Row>
          <Row title="Test lead" hint="A sandbox pharmacy lead whose messages are always simulated.">
            <Button size="sm" variant="outline" onClick={() => testLead.mutate()}>Create / open</Button>
          </Row>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Providers</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {Object.entries(settings.providers).map(([channel, p]) => (
            <div key={channel} className="flex justify-between">
              <span className="capitalize">{channel} · {p.provider}</span>
              <Badge className={p.connected ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}>
                {p.connected ? "Credentials saved" : "Not connected"}
              </Badge>
            </div>
          ))}
          <p className="text-xs text-gray-500">Add credentials under Settings → Integrations.</p>
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-gray-900">{title}</p>
        <p className="text-xs text-gray-500">{hint}</p>
      </div>
      {children}
    </div>
  );
}

// ─── API keys ───────────────────────────────────────────────

/** A secret the server will never show again. */
function ShownOnce({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
      <p className="text-sm font-medium text-amber-900">{label}. Copy it now — it will not be shown again.</p>
      <div className="mt-2 flex gap-2">
        <code className="flex-1 break-all rounded bg-white px-2 py-1.5 text-xs">{value}</code>
        <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(value); toast.success("Copied"); }}>Copy</Button>
      </div>
    </div>
  );
}

function Chips({ options, selected, onToggle }: { options: string[]; selected: string[]; onToggle: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onToggle(o)}
          className={`rounded-full border px-2.5 py-1 text-xs font-medium ${selected.includes(o) ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200 text-gray-500"}`}>
          {o}
        </button>
      ))}
    </div>
  );
}

const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function Keys({ settings }: { settings: Settings }) {
  const qc = useQueryClient();
  const [label, setLabel] = useState("");
  const [scopes, setScopes] = useState<string[]>(settings.default_scopes);
  const [newKey, setNewKey] = useState("");
  const { data = [] } = useQuery({ queryKey: ["api-keys"], queryFn: () => get<any[]>("/api/admin/api-keys") });
  const refresh = () => qc.invalidateQueries({ queryKey: ["api-keys"] });
  const create = useMutation({
    mutationFn: () => apiRequest<{ ok: true; data: { key: string } }>("POST", "/api/admin/api-keys", { label, scopes }),
    onSuccess: (r) => { setNewKey(r.data.key); setLabel(""); refresh(); },
    onError,
  });
  const revoke = useMutation({
    mutationFn: (id: string) => apiRequest("PATCH", `/api/admin/api-keys/${id}`, { isActive: false }),
    onSuccess: () => { toast.success("Key revoked"); refresh(); },
    onError,
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-3 pt-4 pb-4">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Key name, e.g. Chella" className="max-w-xs" />
          <Chips options={settings.scopes} selected={scopes} onToggle={(s) => setScopes(toggleIn(scopes, s))} />
          {scopes.includes("messages:approve") && (
            <p className="text-xs text-red-600">This key could approve its own drafts, so messages could go out with no person checking them.</p>
          )}
          <Button onClick={() => create.mutate()} disabled={!label.trim() || !scopes.length || create.isPending}>Create key</Button>
          {newKey && <ShownOnce label="New API key" value={newKey} />}
        </CardContent>
      </Card>
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-gray-50 text-left text-gray-500">
              {["Name", "Key", "Scopes", "Created", "Last used", ""].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.map((k) => (
              <tr key={k.id} className="border-b last:border-0">
                <td className="px-4 py-2">{k.label}</td>
                <td className="px-4 py-2 font-mono text-xs">••••{k.key_preview}</td>
                <td className="px-4 py-2 text-xs text-gray-500">{k.scopes.join(", ")}</td>
                <td className="px-4 py-2 text-gray-500">{formatDateTime(k.created_at)}</td>
                <td className="px-4 py-2 text-gray-500">{k.last_used_at ? formatDateTime(k.last_used_at) : "Never"}</td>
                <td className="px-4 py-2">
                  {k.is_active
                    ? <Button size="sm" variant="outline" onClick={() => revoke.mutate(k.id)}>Revoke</Button>
                    : <Badge className="bg-gray-100 text-gray-500">Revoked</Badge>}
                </td>
              </tr>
            ))}
            {!data.length && <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">No API keys yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Webhooks ───────────────────────────────────────────────

function Webhooks() {
  const qc = useQueryClient();
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>(WEBHOOK_EVENTS);
  const [secret, setSecret] = useState("");
  const { data = [] } = useQuery({ queryKey: ["webhook-subscriptions"], queryFn: () => get<any[]>("/api/admin/webhooks") });
  const create = useMutation({
    mutationFn: () => apiRequest<{ ok: true; data: { secret: string } }>("POST", "/api/admin/webhooks",
      { name: new URL(url).hostname, targetUrl: url, eventTypes: events }),
    onSuccess: (r) => { setSecret(r.data.secret); setUrl(""); qc.invalidateQueries({ queryKey: ["webhook-subscriptions"] }); },
    onError,
  });

  return (
    <div className="max-w-3xl space-y-4">
      <Card>
        <CardContent className="space-y-3 pt-4 pb-4">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://chella.example.com/hooks/crm" />
          <Chips options={WEBHOOK_EVENTS} selected={events} onToggle={(e) => setEvents(toggleIn(events, e))} />
          <Button onClick={() => create.mutate()} disabled={!/^https?:\/\/.+/.test(url) || !events.length || create.isPending}>Add webhook</Button>
          {secret && <ShownOnce label="Signing secret" value={secret} />}
          <p className="text-xs text-gray-500">Each delivery is signed in the X-CRM-Signature header (HMAC-SHA256 of the raw body).</p>
        </CardContent>
      </Card>
      {data.map((w) => (
        <Card key={w.id}>
          <CardContent className="flex flex-wrap items-center gap-2 pt-4 pb-4 text-sm">
            <span className="flex-1 truncate">{w.target_url}</span>
            <span className="text-xs text-gray-500">{w.delivery_count} sent · {w.failed_count} failed</span>
          </CardContent>
        </Card>
      ))}
      <a href="/webhooks" className="text-sm text-blue-600 hover:underline">Pause, delete, test or view delivery history →</a>
    </div>
  );
}

// ─── Audit ──────────────────────────────────────────────────

function AuditLog() {
  const { data = [] } = useQuery({ queryKey: ["outreach-audit"], queryFn: () => get<any[]>("/api/admin/outreach/audit") });
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-gray-50 text-left text-gray-500">
            {["When", "Who", "Action", "Record", "Details"].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.map((a) => (
            <tr key={a.id} className="border-b last:border-0 align-top">
              <td className="whitespace-nowrap px-4 py-2 text-gray-500">{formatDateTime(a.at)}</td>
              <td className="px-4 py-2">{a.actor_name} <span className="text-xs text-gray-400">({a.actor_type.replace("_", " ")})</span></td>
              <td className="px-4 py-2 font-mono text-xs">{a.action}</td>
              <td className="px-4 py-2 text-xs text-gray-500">{a.entity_type} {a.entity_id?.slice(0, 8)}</td>
              <td className="max-w-xs truncate px-4 py-2 text-xs text-gray-500">{JSON.stringify(a.details)}</td>
            </tr>
          ))}
          {!data.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-gray-400">Nothing logged yet.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
