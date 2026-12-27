import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, X, RefreshCw, Copy, Check, ChevronDown, ChevronUp, Key, Webhook as WebhookIcon } from "lucide-react";
import { AppShell } from "../components/layout/AppShell.js";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";
import { Badge } from "../components/ui/badge.js";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.js";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../components/ui/dialog.js";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../components/ui/tabs.js";
import { apiRequest } from "../lib/queryClient.js";
import { formatDateTime } from "../lib/utils.js";

const EVENT_TYPES = [
  "whatsapp.reply.received", "whatsapp.message.delivered", "whatsapp.message.read", "whatsapp.message.failed", "lead.opted_out",
  "lead_created", "lead_stage_changed", "lead_assigned", "lead_source_changed",
  "no_response_24h", "no_response_48h", "demo_scheduled", "demo_completed",
  "payment_link_sent", "payment_pending_24h", "payment_received",
  "task_overdue", "sla_breach", "lead_re_entered_pipeline",
  "enrollment_completed", "batch_assigned", "nps_submitted",
];

export function WebhooksPage() {
  return (
    <AppShell title="Webhooks & API">
      <Tabs defaultValue="webhooks">
        <TabsList className="mb-6">
          <TabsTrigger value="webhooks">Outbound Webhooks</TabsTrigger>
          <TabsTrigger value="keys">API Keys</TabsTrigger>
          <TabsTrigger value="docs">Documentation</TabsTrigger>
        </TabsList>
        <TabsContent value="webhooks"><WebhookSubscriptions /></TabsContent>
        <TabsContent value="keys"><ApiKeys /></TabsContent>
        <TabsContent value="docs"><Docs /></TabsContent>
      </Tabs>
    </AppShell>
  );
}

// ─── Outbound Webhooks ──────────────────────────────────────────

function WebhookSubscriptions() {
  const qc = useQueryClient();
  const [showNew, setShowNew] = useState(false);

  const { data } = useQuery({
    queryKey: ["webhook-subscriptions"],
    queryFn: () => apiRequest<{ ok: true; data: any[] }>("GET", "/api/admin/webhooks"),
  });
  const subs = data?.data ?? [];

  const invalidate = () => qc.invalidateQueries({ queryKey: ["webhook-subscriptions"] });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">
          Notify external systems (Zapier, Make, your own backend) whenever something happens in the CRM.
        </p>
        <Button onClick={() => setShowNew(true)}><Plus className="h-4 w-4" /> New Webhook</Button>
      </div>

      {subs.length === 0 && (
        <Card><CardContent className="py-10 text-center text-sm text-gray-400">
          No webhooks yet. Add one to start sending events to an external URL.
        </CardContent></Card>
      )}

      {subs.map((sub) => (
        <WebhookCard key={sub.id} sub={sub} onChanged={invalidate} />
      ))}

      {showNew && <NewWebhookDialog onClose={() => setShowNew(false)} onCreated={invalidate} />}
    </div>
  );
}

function WebhookCard({ sub, onChanged }: { sub: any; onChanged: () => void }) {
  const [expanded, setExpanded] = useState(false);

  const toggle = useMutation({
    mutationFn: () => apiRequest("PATCH", `/api/admin/webhooks/${sub.id}`, { isActive: !sub.is_active }),
    onSuccess: onChanged,
    onError: () => toast.error("Failed to update"),
  });

  const remove = useMutation({
    mutationFn: () => apiRequest("DELETE", `/api/admin/webhooks/${sub.id}`),
    onSuccess: () => { toast.success("Webhook removed"); onChanged(); },
    onError: () => toast.error("Failed to remove"),
  });

  const regenerate = useMutation({
    mutationFn: () => apiRequest<{ ok: true; data: { secret: string } }>("POST", `/api/admin/webhooks/${sub.id}/regenerate-secret`),
    onSuccess: (res: any) => { toast.success(`New secret: ${res.data.secret}`); onChanged(); },
    onError: () => toast.error("Failed to regenerate secret"),
  });

  const test = useMutation({
    mutationFn: () => apiRequest("POST", `/api/admin/webhooks/${sub.id}/test`),
    onSuccess: () => toast.success("Test event sent — check delivery history below"),
    onError: () => toast.error("Failed to send test event"),
  });

  return (
    <Card>
      <CardContent className="pt-4 pb-4">
        <div className="flex items-start gap-3">
          <span className="mt-1 text-xl">🔗</span>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium text-gray-900">{sub.name}</p>
              <Badge className={sub.is_active ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}>
                {sub.is_active ? "Active" : "Paused"}
              </Badge>
              {Number(sub.failed_count) > 0 && (
                <Badge className="bg-red-100 text-red-700">{sub.failed_count} failed</Badge>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-gray-500">{sub.target_url}</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {sub.event_types.map((e: string) => (
                <span key={e} className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">{e}</span>
              ))}
            </div>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <Button size="sm" variant="outline" onClick={() => test.mutate()} disabled={test.isPending}>Test</Button>
            <Button size="sm" variant="outline" onClick={() => toggle.mutate()}>{sub.is_active ? "Pause" : "Resume"}</Button>
            <Button size="sm" variant="outline" onClick={() => setExpanded((v) => !v)}>
              {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {expanded && (
          <div className="mt-4 space-y-3 border-t border-gray-100 pt-4">
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => regenerate.mutate()} disabled={regenerate.isPending}>
                <RefreshCw className="h-3.5 w-3.5" /> Regenerate Secret
              </Button>
              <Button size="sm" variant="outline" onClick={() => remove.mutate()} disabled={remove.isPending}>
                Delete
              </Button>
            </div>
            <DeliveryHistory subscriptionId={sub.id} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DeliveryHistory({ subscriptionId }: { subscriptionId: string }) {
  const { data } = useQuery({
    queryKey: ["webhook-deliveries", subscriptionId],
    queryFn: () => apiRequest<{ ok: true; data: any[] }>("GET", `/api/admin/webhooks/${subscriptionId}/deliveries`),
  });
  const deliveries = data?.data ?? [];
  const [openPayload, setOpenPayload] = useState<string | null>(null);

  if (!deliveries.length) return <p className="text-xs text-gray-400">No deliveries yet.</p>;

  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50 text-left">
            {["Event", "Status", "HTTP", "Attempt", "When", ""].map((h) => (
              <th key={h} className="px-3 py-2 font-medium text-gray-500">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {deliveries.map((d) => (
            <tr key={d.id} className="border-b border-gray-50 last:border-0">
              <td className="px-3 py-2 font-mono">{d.event_type}</td>
              <td className="px-3 py-2">
                <Badge className={
                  d.status === "success" ? "bg-green-100 text-green-700"
                  : d.status === "failed" ? "bg-red-100 text-red-700"
                  : "bg-amber-100 text-amber-700"
                }>{d.status}</Badge>
              </td>
              <td className="px-3 py-2">{d.response_status ?? "—"}</td>
              <td className="px-3 py-2">{d.attempt}</td>
              <td className="px-3 py-2 text-gray-500">{formatDateTime(d.created_at)}</td>
              <td className="px-3 py-2">
                <button className="text-blue-600 hover:underline" onClick={() => setOpenPayload(openPayload === d.id ? null : d.id)}>
                  {openPayload === d.id ? "Hide" : "View"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {openPayload && (
        <pre className="max-h-48 overflow-auto border-t border-gray-100 bg-gray-50 p-3 text-[11px] text-gray-700">
          {deliveries.find((d) => d.id === openPayload)?.response_body || "(no response body)"}
        </pre>
      )}
    </div>
  );
}

function NewWebhookDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [createdSecret, setCreatedSecret] = useState("");
  const [created, setCreated] = useState(false);
  const [events, setEvents] = useState<string[]>(["whatsapp.reply.received"]);

  const create = useMutation({
    mutationFn: () => apiRequest<{ ok: true; data: { secret: string } }>("POST", "/api/admin/webhooks", {
      name, targetUrl, eventTypes: events, ...(secret.trim() ? { secret: secret.trim() } : {}),
    }),
    onSuccess: (result) => {
      setCreated(true);
      if (!secret.trim()) setCreatedSecret(result.data.secret);
      toast.success("Webhook created");
      onCreated();
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to create webhook"),
  });

  const toggleEvent = (e: string) =>
    setEvents((prev) => (prev.includes(e) ? prev.filter((x) => x !== e) : [...prev, e]));

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>New Webhook</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Slack alerts" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">Target URL</label>
            <Input value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} placeholder="https://your-app.com/hooks/crm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">Webhook secret</label>
            <Input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Paste the secret from Muse, or leave blank to generate one" />
            <p className="mt-1 text-xs text-gray-500">Keep this secret private. The CRM uses it to sign every delivery.</p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">Events</label>
            <div className="flex flex-wrap gap-1.5">
              {EVENT_TYPES.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => toggleEvent(e)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    events.includes(e) ? "border-blue-500 bg-blue-50 text-blue-700" : "border-gray-200 text-gray-500 hover:border-gray-300"
                  }`}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
          {createdSecret && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="text-xs font-semibold text-amber-900">Copy this generated secret now. It won’t be shown again.</p>
              <div className="mt-2 flex gap-2">
                <code className="min-w-0 flex-1 break-all rounded bg-white p-2 text-xs">{createdSecret}</code>
                <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(createdSecret); toast.success("Secret copied"); }}>
                  <Copy className="h-4 w-4" /> Copy
                </Button>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            {created ? (
              <Button onClick={onClose}>Done</Button>
            ) : (
              <Button onClick={() => create.mutate()} disabled={!name || !targetUrl || !events.length || create.isPending}>
                {create.isPending ? "Creating…" : "Create Webhook"}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── API Keys ────────────────────────────────────────────────────

function ApiKeys() {
  const qc = useQueryClient();
  const [label, setLabel] = useState("");
  const [revealed, setRevealed] = useState<{ label: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const { data } = useQuery({
    queryKey: ["api-keys"],
    queryFn: () => apiRequest<{ ok: true; data: any[] }>("GET", "/api/admin/api-keys"),
  });
  const keys = data?.data ?? [];

  const create = useMutation({
    mutationFn: () => apiRequest<{ ok: true; data: { key: string; label: string } }>("POST", "/api/admin/api-keys", { label }),
    onSuccess: (res: any) => {
      setRevealed({ label: res.data.label, key: res.data.key });
      setLabel("");
      qc.invalidateQueries({ queryKey: ["api-keys"] });
    },
    onError: () => toast.error("Failed to create API key"),
  });

  const revoke = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/admin/api-keys/${id}`),
    onSuccess: () => { toast.success("API key revoked"); qc.invalidateQueries({ queryKey: ["api-keys"] }); },
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">
        API keys let external apps pull leads/data from <code>/api/v1/*</code> and push leads into{" "}
        <code>/api/webhooks/inbound/&#123;tenantId&#125;</code>. <code>/api/v1</code> takes <code>Authorization: Bearer</code>;
        the inbound webhook takes <code>X-Api-Key</code>. Scopes are chosen under Outreach → API Keys.
      </p>

      <div className="flex gap-2">
        <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Key label, e.g. Zapier integration" className="max-w-xs" />
        <Button onClick={() => create.mutate()} disabled={!label || create.isPending}>
          <Key className="h-4 w-4" /> Generate Key
        </Button>
      </div>

      {revealed && (
        <Card className="border-amber-200 bg-amber-50">
          <CardContent className="pt-4 pb-4">
            <p className="text-sm font-medium text-amber-900">Copy this key now — it won't be shown again</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 truncate rounded bg-white px-2 py-1.5 text-xs">{revealed.key}</code>
              <Button size="sm" variant="outline" onClick={() => {
                navigator.clipboard.writeText(revealed.key);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}>
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 text-left">
              {["Label", "Key", "Status", "Last Used", ""].map((h) => (
                <th key={h} className="px-4 py-3 font-medium text-gray-500">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k.id} className="border-b border-gray-50 last:border-0">
                <td className="px-4 py-3">{k.label}</td>
                <td className="px-4 py-3 font-mono text-xs text-gray-500">••••{k.key_preview}</td>
                <td className="px-4 py-3">
                  <Badge className={k.is_active ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}>
                    {k.is_active ? "Active" : "Revoked"}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-gray-500">{k.last_used_at ? formatDateTime(k.last_used_at) : "Never"}</td>
                <td className="px-4 py-3">
                  {k.is_active && (
                    <button onClick={() => revoke.mutate(k.id)} className="text-gray-400 hover:text-red-500">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {keys.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-gray-400">No API keys yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Docs ──────────────────────────────────────────────────────

function Docs() {
  const tenantId = localStorage.getItem("crm_tenant") ?? "your-tenant-id";
  return (
    <div className="max-w-3xl space-y-6 text-sm text-gray-700">
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><WebhookIcon className="h-4 w-4" /> Receiving webhook events</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p>Every delivery is a signed <code>POST</code> with this body:</p>
          <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3 text-xs text-gray-100">
{`{
  "event": "lead_stage_changed",
  "data": { "leadId": "...", "fromStage": "new", "toStage": "contacted" },
  "timestamp": "2026-08-04T12:00:00.000Z"
}`}
          </pre>
          <p>Verify it came from us using the <code>X-CRM-Signature</code> header (HMAC-SHA256 of the raw body, using your webhook's secret):</p>
          <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3 text-xs text-gray-100">
{`const expected = "sha256=" + crypto
  .createHmac("sha256", secret)
  .update(rawBody)
  .digest("hex");
if (expected !== req.headers["x-crm-signature"]) reject();`}
          </pre>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Pushing a lead in</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3 text-xs text-gray-100">
{`curl -X POST https://your-crm-domain/api/webhooks/inbound/${tenantId} \\
  -H "X-Api-Key: crm_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{"fullName":"Jane Doe","phone":"+911234567890","email":"jane@example.com","source":"manual"}'`}
          </pre>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Pulling data out</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          <pre className="overflow-x-auto rounded-lg bg-gray-900 p-3 text-xs text-gray-100">
{`curl https://your-crm-domain/api/v1/leads \\
  -H "Authorization: Bearer crm_live_..."`}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}
