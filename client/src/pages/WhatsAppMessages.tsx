import { useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { MessageSquare, Phone } from "lucide-react";
import { AppShell } from "../components/layout/AppShell.js";
import { Badge } from "../components/ui/badge.js";
import { Button } from "../components/ui/button.js";
import { apiRequest } from "../lib/queryClient.js";
import { formatDateTime } from "../lib/utils.js";

type MessageStatus = "all" | "approved" | "sent" | "failed";
type WhatsAppMessage = {
  message_id: string;
  lead_id: string;
  lead_name: string;
  destination: string | null;
  status: string;
  body: string;
  template_name: string | null;
  scheduled_for: string | null;
  created_at: string;
  approved_at: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  error_message: string | null;
  simulated: boolean;
};

const STATUS_OPTIONS: Array<{ value: MessageStatus; label: string }> = [
  { value: "all", label: "All messages" },
  { value: "approved", label: "Approved" },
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
  const [offset, setOffset] = useState(0);
  const limit = 50;
  const { data, isLoading, error } = useQuery({
    queryKey: ["whatsapp-messages", status, offset],
    queryFn: () => apiRequest<{ ok: true; data: WhatsAppMessage[]; meta: { total: number; limit: number; offset: number } }>(
      "GET", `/api/admin/outreach/messages?status=${status}&channel=whatsapp&limit=${limit}&offset=${offset}`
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-500">Review message status and content without opening each lead.</p>
        <div className="flex flex-wrap gap-2">
          {STATUS_OPTIONS.map((option) => (
            <Button key={option.value} size="sm" variant={status === option.value ? "default" : "outline"}
              onClick={() => changeStatus(option.value)}>
              {option.label}
            </Button>
          ))}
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
            return (
              <article key={message.message_id} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/leads/${message.lead_id}`} className="font-semibold text-blue-700 hover:underline">
                    {message.lead_name || "Unnamed lead"}
                  </Link>
                  <Badge className={STATUS_STYLE[message.status] ?? "bg-gray-100 text-gray-600"}>
                    {message.status.replace(/_/g, " ")}
                  </Badge>
                  {message.template_name && <Badge className="bg-slate-100 text-slate-700">{message.template_name}</Badge>}
                  {message.simulated && <Badge className="bg-amber-100 text-amber-800">Test</Badge>}
                  <span className="ml-auto text-xs text-gray-500">{formatDateTime(message.created_at)}</span>
                </div>

                <p className="mt-3 whitespace-pre-wrap break-words text-sm text-gray-800">{message.body}</p>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-500">
                  {message.destination && (
                    <a className="inline-flex items-center gap-1 hover:text-blue-700" href={`tel:${message.destination}`}>
                      <Phone className="h-3.5 w-3.5" /> {message.destination}
                    </a>
                  )}
                  {message.approved_at && <span>Approved {formatDateTime(message.approved_at)}</span>}
                  {sentTime && <span>Sent {formatDateTime(sentTime)}</span>}
                  {message.scheduled_for && <span>Scheduled {formatDateTime(message.scheduled_for)}</span>}
                </div>

                {message.error_message && (
                  <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{message.error_message}</p>
                )}
              </article>
            );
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
