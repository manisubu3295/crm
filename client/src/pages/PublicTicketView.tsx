import { useState } from "react";
import { useRoute } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, LifeBuoy, Send } from "lucide-react";
import { Button } from "../components/ui/button.js";
import { formatDateTime } from "../lib/utils.js";

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  open:     { label: "Open",     cls: "bg-blue-100 text-blue-700" },
  pending:  { label: "Pending",  cls: "bg-amber-100 text-amber-700" },
  resolved: { label: "Resolved", cls: "bg-green-100 text-green-700" },
  closed:   { label: "Closed",   cls: "bg-gray-100 text-gray-500" },
};

export function PublicTicketViewPage() {
  const [, params] = useRoute("/support/:tenantId/:ticketNo");
  const tenantId = params?.tenantId ?? "";
  const ticketNo = params?.ticketNo ?? "";
  const token = new URLSearchParams(window.location.search).get("token") ?? "";
  const qc = useQueryClient();

  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["public-ticket", tenantId, ticketNo, token],
    queryFn: async () => {
      const res = await fetch(`/api/public/tickets/${tenantId}/${ticketNo}?token=${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.message ?? "Failed to load ticket");
      return json.data;
    },
    enabled: !!tenantId && !!ticketNo && !!token,
    retry: false,
  });

  const sendReply = async () => {
    if (!reply.trim()) return;
    setSending(true);
    try {
      const res = await fetch(`/api/public/tickets/${tenantId}/${ticketNo}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, body: reply.trim() }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.message ?? "Failed to send reply");
      setReply("");
      qc.invalidateQueries({ queryKey: ["public-ticket", tenantId, ticketNo, token] });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 p-6 text-center text-sm text-gray-500">
        Missing access link. Use the link you were given when the ticket was created.
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 p-6 text-center text-sm text-gray-500">
        Couldn't find that ticket — check the link and try again.
      </div>
    );
  }

  const status = STATUS_LABELS[data.status] ?? { label: data.status, cls: "bg-gray-100 text-gray-500" };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="mx-auto max-w-xl">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50">
            <LifeBuoy className="h-5 w-5 text-blue-600" />
          </div>
          <div>
            <p className="font-mono text-xs text-gray-400">{data.ticket_no}</p>
            <h1 className="text-lg font-bold text-gray-900">{data.subject}</h1>
          </div>
          <span className={`ml-auto rounded-full px-2.5 py-1 text-xs font-medium ${status.cls}`}>{status.label}</span>
        </div>

        {data.description && (
          <p className="mb-4 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-700 whitespace-pre-wrap">
            {data.description}
          </p>
        )}

        <div className="space-y-3">
          {(data.comments ?? []).map((c: any, i: number) => (
            <div key={i} className={`rounded-xl border p-3 text-sm ${
              c.author_type === "customer" ? "border-blue-100 bg-blue-50 ml-8" : "border-gray-200 bg-white mr-8"
            }`}>
              <div className="mb-1 flex items-center gap-2 text-xs text-gray-500">
                <span className="font-medium text-gray-700">{c.author_name ?? (c.author_type === "customer" ? "You" : "Support")}</span>
                <span>·</span>
                <span>{formatDateTime(c.created_at)}</span>
              </div>
              <p className="whitespace-pre-wrap text-gray-800">{c.body}</p>
            </div>
          ))}
          {!data.comments?.length && <p className="text-center text-xs text-gray-400">No replies yet.</p>}
        </div>

        {data.status !== "closed" && (
          <div className="mt-4 rounded-xl border border-gray-200 bg-white p-3">
            <textarea value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Add a reply…"
              className="min-h-20 w-full rounded-md border-0 text-sm focus:outline-none focus:ring-0" />
            <div className="flex justify-end">
              <Button size="sm" onClick={sendReply} disabled={!reply.trim() || sending}>
                <Send className="h-3.5 w-3.5" /> {sending ? "Sending…" : "Send"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
