import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Send, Lock } from "lucide-react";
import { AppShell } from "../components/layout/AppShell.js";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";
import { Badge } from "../components/ui/badge.js";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select.js";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../components/ui/dialog.js";
import { apiRequest } from "../lib/queryClient.js";
import { formatDateTime } from "../lib/utils.js";

const STATUSES = ["open", "pending", "resolved", "closed"];
const PRIORITIES = ["low", "medium", "high", "urgent"];

const STATUS_COLORS: Record<string, string> = {
  open: "bg-blue-100 text-blue-700",
  pending: "bg-amber-100 text-amber-700",
  resolved: "bg-green-100 text-green-700",
  closed: "bg-gray-100 text-gray-500",
};
const PRIORITY_COLORS: Record<string, string> = {
  low: "bg-gray-100 text-gray-600",
  medium: "bg-blue-100 text-blue-600",
  high: "bg-orange-100 text-orange-700",
  urgent: "bg-red-100 text-red-700",
};
const CHANNEL_LABELS: Record<string, string> = {
  manual: "Internal", whatsapp: "WhatsApp", portal: "Customer Portal", chatbot: "Chatbot",
};

export function TicketsPage() {
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [search, setSearch] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);

  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (priority) params.set("priority", priority);
  if (search) params.set("search", search);

  const { data, isLoading } = useQuery({
    queryKey: ["tickets", status, priority, search],
    queryFn: () => apiRequest<{ ok: true; data: any[]; meta: any }>("GET", `/api/tickets?${params}`),
  });
  const tickets = data?.data ?? [];

  return (
    <AppShell title="Tickets">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Input placeholder="Search subject, ticket #, requester…" className="max-w-xs" value={search}
          onChange={(e) => setSearch(e.target.value)} />

        <Select value={status || "all"} onValueChange={(v) => setStatus(v === "all" ? "" : v)}>
          <SelectTrigger className="w-36"><SelectValue placeholder="All statuses" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={priority || "all"} onValueChange={(v) => setPriority(v === "all" ? "" : v)}>
          <SelectTrigger className="w-36"><SelectValue placeholder="All priorities" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            {PRIORITIES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
          </SelectContent>
        </Select>

        <Button className="ml-auto" onClick={() => setShowNew(true)}><Plus className="h-4 w-4" /> New Ticket</Button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 text-left">
              {["Ticket #", "Subject", "Requester", "Channel", "Priority", "Status", "Assignee", "Updated"].map((h) => (
                <th key={h} className="px-4 py-3 font-medium text-gray-500">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={8} className="py-10 text-center text-gray-400">Loading…</td></tr>}
            {!isLoading && tickets.length === 0 && (
              <tr><td colSpan={8} className="py-10 text-center text-gray-400">No tickets found.</td></tr>
            )}
            {tickets.map((t) => (
              <tr key={t.id} className="cursor-pointer border-b border-gray-50 last:border-0 hover:bg-gray-50"
                onClick={() => setOpenTicketId(t.id)}>
                <td className="px-4 py-3 font-mono text-xs text-gray-500">{t.ticket_no}</td>
                <td className="px-4 py-3 font-medium text-gray-900">{t.subject}</td>
                <td className="px-4 py-3 text-gray-600">{t.requester_name ?? "—"}</td>
                <td className="px-4 py-3 text-gray-500">{CHANNEL_LABELS[t.channel] ?? t.channel}</td>
                <td className="px-4 py-3">
                  <Badge className={PRIORITY_COLORS[t.priority] ?? ""}>{t.priority}</Badge>
                </td>
                <td className="px-4 py-3">
                  <Badge className={STATUS_COLORS[t.status] ?? ""}>{t.status}</Badge>
                </td>
                <td className="px-4 py-3 text-gray-600">{t.assigned_to_name ?? "Unassigned"}</td>
                <td className="px-4 py-3 text-gray-400">{formatDateTime(t.updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showNew && <NewTicketDialog onClose={() => setShowNew(false)} />}
      {openTicketId && <TicketDrawer ticketId={openTicketId} onClose={() => setOpenTicketId(null)} />}
    </AppShell>
  );
}

function NewTicketDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("medium");
  const [requesterName, setRequesterName] = useState("");
  const [requesterPhone, setRequesterPhone] = useState("");
  const [requesterEmail, setRequesterEmail] = useState("");

  const create = useMutation({
    mutationFn: () => apiRequest("POST", "/api/tickets", {
      subject, description, priority, requesterName, requesterPhone, requesterEmail,
    }),
    onSuccess: () => {
      toast.success("Ticket created");
      qc.invalidateQueries({ queryKey: ["tickets"] });
      onClose();
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to create ticket"),
  });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>New Ticket</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <Input placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          <textarea placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)}
            className="min-h-24 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Requester name" value={requesterName} onChange={(e) => setRequesterName(e.target.value)} />
            <Select value={priority} onValueChange={setPriority}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
            </Select>
            <Input placeholder="Phone" value={requesterPhone} onChange={(e) => setRequesterPhone(e.target.value)} />
            <Input placeholder="Email" value={requesterEmail} onChange={(e) => setRequesterEmail(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={() => create.mutate()} disabled={!subject.trim() || create.isPending}>
              {create.isPending ? "Creating…" : "Create Ticket"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TicketDrawer({ ticketId, onClose }: { ticketId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [comment, setComment] = useState("");
  const [isInternal, setIsInternal] = useState(false);

  const { data } = useQuery({
    queryKey: ["ticket", ticketId],
    queryFn: () => apiRequest<{ ok: true; data: any }>("GET", `/api/tickets/${ticketId}`),
  });
  const ticket = data?.data;

  const { data: usersData } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => apiRequest<{ ok: true; data: any[] }>("GET", "/api/admin/users"),
  });
  const users = (usersData?.data ?? []).filter((u: any) => u.is_active);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["ticket", ticketId] });
    qc.invalidateQueries({ queryKey: ["tickets"] });
  };

  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiRequest("PATCH", `/api/tickets/${ticketId}`, body),
    onSuccess: invalidate,
    onError: () => toast.error("Failed to update ticket"),
  });

  const addComment = useMutation({
    mutationFn: () => apiRequest("POST", `/api/tickets/${ticketId}/comments`, { body: comment, isInternal }),
    onSuccess: () => { setComment(""); invalidate(); },
    onError: () => toast.error("Failed to add comment"),
  });

  if (!ticket) return null;

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="font-mono text-sm text-gray-400">{ticket.ticket_no}</span>
            {ticket.subject}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-wrap gap-3">
          <Select value={ticket.status} onValueChange={(v) => patch.mutate({ status: v })}>
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={ticket.priority} onValueChange={(v) => patch.mutate({ priority: v })}>
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={ticket.assigned_to ?? "none"} onValueChange={(v) => patch.mutate({ assignedTo: v === "none" ? "" : v })}>
            <SelectTrigger className="w-44"><SelectValue placeholder="Unassigned" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Unassigned</SelectItem>
              {users.map((u: any) => <SelectItem key={u.id} value={u.id}>{u.full_name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {ticket.description && (
          <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700 whitespace-pre-wrap">{ticket.description}</p>
        )}

        <div className="space-y-3 border-t border-gray-100 pt-3">
          {(ticket.comments ?? []).map((c: any) => (
            <div key={c.id} className={`rounded-lg p-3 text-sm ${c.is_internal ? "bg-amber-50 border border-amber-100" : "bg-gray-50"}`}>
              <div className="mb-1 flex items-center gap-2 text-xs text-gray-500">
                {c.is_internal && <Lock className="h-3 w-3" />}
                <span className="font-medium text-gray-700">{c.author_name ?? c.author_type}</span>
                <span>·</span>
                <span>{formatDateTime(c.created_at)}</span>
              </div>
              <p className="whitespace-pre-wrap text-gray-800">{c.body}</p>
            </div>
          ))}
          {!ticket.comments?.length && <p className="text-xs text-gray-400">No replies yet.</p>}
        </div>

        <div className="space-y-2 border-t border-gray-100 pt-3">
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a reply…"
            className="min-h-20 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs text-gray-500">
              <input type="checkbox" checked={isInternal} onChange={(e) => setIsInternal(e.target.checked)} />
              Internal note (not visible to customer)
            </label>
            <Button size="sm" onClick={() => addComment.mutate()} disabled={!comment.trim() || addComment.isPending}>
              <Send className="h-3.5 w-3.5" /> {isInternal ? "Add Note" : "Reply"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
