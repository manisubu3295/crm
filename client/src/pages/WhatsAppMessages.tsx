import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, Phone, Pencil, Check, X, Ban, Send } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "../components/layout/AppShell.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import { Textarea } from "../components/ui/textarea.js";
import { apiRequest } from "../lib/queryClient.js";
import { formatDateTime } from "../lib/utils.js";

type MessageStatus = "all" | "pending_approval" | "approved" | "scheduled" | "sent" | "failed";
type WhatsAppMessage = {
  message_id: string;
  lead_id: string;
  lead_name: string;
  assigned_sales_name: string | null;
  destination: string | null;
  status: string;
  body: string;
  template_name: string | null;
  scheduled_for: string | null;
  created_at: string;
  approved_at: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  error_message: string | null;
  rejection_reason: string | null;
  content_hash: string;
  provider_message_id: string | null;
  simulated: boolean;
};

const STATUS_OPTIONS: Array<{ value: MessageStatus; label: string }> = [
  { value: "all", label: "All messages" },
  { value: "pending_approval", label: "Pending approval" },
  { value: "approved", label: "Approved" },
  { value: "scheduled", label: "Scheduled" },
  { value: "sent", label: "Sent" },
  { value: "failed", label: "Failed" },
];

const STATUS_STYLE: Record<string, string> = {
  pending_approval: "bg-amber-100 text-amber-700",
  approved: "bg-blue-100 text-blue-700",
  sent: "bg-emerald-100 text-emerald-700",
  delivered: "bg-emerald-100 text-emerald-700",
  read: "bg-emerald-100 text-emerald-700",
  replied: "bg-violet-100 text-violet-700",
  failed: "bg-red-100 text-red-700",
  cancelled: "bg-gray-100 text-gray-600",
  rejected: "bg-gray-100 text-gray-600",
};

export function WhatsAppMessagesPage() {
  const [status, setStatus] = useState<MessageStatus>("all");
  const [assignedTo, setAssignedTo] = useState("");
  const [offset, setOffset] = useState(0);
  const limit = 50;
  const assignees = useQuery({
    queryKey: ["whatsapp-message-assignees"],
    queryFn: () => apiRequest<{ ok: true; data: Array<{ id: string; full_name: string }> }>(
      "GET", "/api/admin/outreach/messages/assignees"
    ),
  });
  const { data, isLoading, error } = useQuery({
    queryKey: ["whatsapp-messages", status, assignedTo, offset],
    queryFn: () => apiRequest<{ ok: true; data: WhatsAppMessage[]; meta: { total: number; limit: number; offset: number } }>(
      "GET", `/api/admin/outreach/messages?status=${status}&channel=whatsapp&limit=${limit}&offset=${offset}${assignedTo ? `&assignedTo=${encodeURIComponent(assignedTo)}` : ""}`
    ),
    refetchInterval: 30_000,
  });
  const report = useQuery({
    queryKey: ["whatsapp-delivery-report"],
    queryFn: () => apiRequest<{ ok: true; data: { sent_today: number; delivered_today: number; read_today: number; failed_today: number } }>(
      "GET", "/api/admin/outreach/messages/report"
    ),
    refetchInterval: 30_000,
  });
  const messages = data?.data ?? [];
  const total = data?.meta.total ?? 0;

  const changeStatus = (next: MessageStatus) => {
    setStatus(next);
    setOffset(0);
  };

  return (
    <AppShell title="WhatsApp Messages">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: "Sent today", value: report.data?.data.sent_today },
          { label: "Delivered today", value: report.data?.data.delivered_today },
          { label: "Read today", value: report.data?.data.read_today },
          { label: "Failed today", value: report.data?.data.failed_today },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-gray-500">{item.label}</p>
            <p className="mt-1 text-2xl font-semibold text-gray-900">{item.value ?? "—"}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-500">Review message status and content without opening each lead.</p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by assigned sales user"
            value={assignedTo}
            onChange={(e) => { setAssignedTo(e.target.value); setOffset(0); }}
            className="h-9 rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-700"
          >
            <option value="">All sales users</option>
            <option value="unassigned">Unassigned leads</option>
            {(assignees.data?.data ?? []).map((person) => (
              <option key={person.id} value={person.id}>{person.full_name}</option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2">
            {STATUS_OPTIONS.map((option) => (
              <Button key={option.value} size="sm" variant={status === option.value ? "default" : "outline"}
                onClick={() => changeStatus(option.value)}>
                {option.label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{(error as Error).message}</p>}
      {isLoading ? (
        <div className="py-12 text-center text-sm text-gray-400">Loading WhatsApp messages…</div>
      ) : messages.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white py-12 text-center text-sm text-gray-500">
          No WhatsApp messages found.
        </div>
      ) : (
        <div className="space-y-3">
          {messages.map((message) => {
            const sentTime = message.sent_at ?? message.delivered_at;
            return <MessageCard key={message.message_id} message={message} />;
          })}
        </div>
      )}

      <div className="flex items-center justify-between border-t border-gray-200 pt-3 text-sm text-gray-500">
        <span>{total} WhatsApp messages</span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={offset === 0 || isLoading} onClick={() => setOffset(Math.max(0, offset - limit))}>Previous</Button>
          <Button size="sm" variant="outline" disabled={offset + limit >= total || isLoading} onClick={() => setOffset(offset + limit)}>Next</Button>
        </div>
      </div>
      {messages.length > 0 && (
        <p className="sr-only"><MessageSquare /> Showing messages {offset + 1} through {offset + messages.length}</p>
      )}
    </AppShell>
  );
}

function MessageCard({ message }: { message: WhatsAppMessage }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(message.body);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const action = useMutation({
    mutationFn: ({ method, path, payload }: { method: string; path: string; payload?: unknown }) =>
      apiRequest(method, `/api/admin/outreach/messages/${message.message_id}${path}`, payload),
    onSuccess: () => {
      toast.success("Message updated");
      setEditing(false);
      setRejecting(false);
      setReason("");
      qc.invalidateQueries({ queryKey: ["whatsapp-messages"] });
      qc.invalidateQueries({ queryKey: ["whatsapp-delivery-report"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const canManage = message.status === "pending_approval" || message.status === "approved";
  const sentTime = message.sent_at ?? message.delivered_at;

  return (
    <article className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/leads/${message.lead_id}`} className="font-semibold text-blue-700 hover:underline">
          {message.lead_name || "Unnamed lead"}
        </Link>
        <Badge className="bg-indigo-50 text-indigo-700">
          {message.assigned_sales_name ?? "Unassigned"}
        </Badge>
        <Badge className={STATUS_STYLE[message.status] ?? "bg-gray-100 text-gray-600"}>
          {message.status.replace(/_/g, " ")}
        </Badge>
        {message.template_name && <Badge className="bg-slate-100 text-slate-700">{message.template_name}</Badge>}
        {message.simulated && <Badge className="bg-amber-100 text-amber-800">Test</Badge>}
        <span className="ml-auto text-xs text-gray-500">Created {formatDateTime(message.created_at)}</span>
      </div>

      {editing ? (
        <div className="mt-3 space-y-2">
          <Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
          <p className="text-xs text-amber-700">Saving an edit returns the message to pending approval.</p>
          <div className="flex gap-2">
            <Button size="sm" disabled={!body.trim() || action.isPending}
              onClick={() => action.mutate({ method: "PATCH", path: "", payload: { body } })}>
              <Check className="h-4 w-4" /> Save edit
            </Button>
            <Button size="sm" variant="outline" onClick={() => { setBody(message.body); setEditing(false); }}>
              <X className="h-4 w-4" /> Cancel
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-3 whitespace-pre-wrap break-words text-sm text-gray-800">{message.body}</p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-500">
        {message.destination && (
          <a className="inline-flex items-center gap-1 hover:text-blue-700" href={`tel:${message.destination}`}>
            <Phone className="h-3.5 w-3.5" /> {message.destination}
          </a>
        )}
        {message.approved_at && <span>Approved {formatDateTime(message.approved_at)}</span>}
        {sentTime && <span>Sent {formatDateTime(sentTime)}</span>}
        {message.delivered_at && <span>Delivered {formatDateTime(message.delivered_at)}</span>}
        {message.read_at && <span>Read {formatDateTime(message.read_at)}</span>}
        {message.scheduled_for && <span>Scheduled {formatDateTime(message.scheduled_for)}</span>}
      </div>
      {message.provider_message_id && <p className="mt-2 break-all text-[11px] text-gray-400">Provider ID: {message.provider_message_id}</p>}
      {message.error_message && <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">Delivery error: {message.error_message}</p>}
      {message.rejection_reason && <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">Rejected: {message.rejection_reason}</p>}

      {canManage && !editing && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-gray-100 pt-3">
          {message.status === "pending_approval" && (
            <>
              <Button size="sm" disabled={action.isPending}
                onClick={() => action.mutate({ method: "POST", path: "/approve", payload: { content_hash: message.content_hash } })}>
                <Check className="h-4 w-4" /> Approve
              </Button>
              <Button size="sm" variant="outline" disabled={action.isPending}
                onClick={() => action.mutate({ method: "POST", path: "/approve", payload: { content_hash: message.content_hash, send_now: true } })}>
                <Send className="h-4 w-4" /> Approve &amp; Send
              </Button>
            </>
          )}
          {message.status === "approved" && (
            <Button size="sm" disabled={action.isPending} onClick={() => action.mutate({ method: "POST", path: "/send" })}>
              <Send className="h-4 w-4" /> Send now
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Edit</Button>
          <Button size="sm" variant="outline" onClick={() => setRejecting(!rejecting)}>
            <Ban className="h-4 w-4" /> Reject
          </Button>
        </div>
      )}
      {rejecting && canManage && (
        <div className="mt-3 space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <label className="text-sm font-medium text-gray-800" htmlFor={`reject-reason-${message.message_id}`}>Reason for rejection</label>
          <Textarea id={`reject-reason-${message.message_id}`} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Enter the reason" />
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={!reason.trim() || action.isPending}
              onClick={() => action.mutate({ method: "POST", path: "/reject", payload: { reason: reason.trim() } })}>
              Confirm rejection
            </Button>
            <Button size="sm" variant="outline" onClick={() => { setRejecting(false); setReason(""); }}>Cancel</Button>
          </div>
        </div>
      )}
    </article>
  );
}
