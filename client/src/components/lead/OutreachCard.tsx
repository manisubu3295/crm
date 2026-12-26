import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "../ui/button.js";
import { Textarea } from "../ui/textarea.js";
import { Badge } from "../ui/badge.js";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card.js";
import { apiRequest } from "../../lib/queryClient.js";
import { formatDateTime } from "../../lib/utils.js";
import { useAuth } from "../../lib/auth.js";

const FIELDS: Array<[string, string]> = [
  ["company_name", "Company"], ["whatsapp_number", "WhatsApp"], ["product_interest", "Product"],
  ["priority", "Priority"], ["current_software", "Current software"],
  ["counters_or_billing_systems", "Counters / billing"], ["main_problem", "Main problem"],
  ["quotation_amount", "Quotation ₹"], ["demo_at", "Demo at"], ["next_follow_up_at", "Next follow-up"],
  ["last_reply_at", "Last reply"], ["address", "Address"], ["source_url", "Source URL"], ["notes", "Notes"],
];

/** Sales fields, consent switch, API activity and message drafting for one lead. */
export function OutreachCard({ leadId }: { leadId: string }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const canApprove = user?.role === "admin" || user?.role === "manager" || user?.role === "counsellor";
  const [draft, setDraft] = useState("");
  const key = ["outreach-lead", leadId];
  const { data } = useQuery({
    queryKey: key,
    queryFn: () => apiRequest<{ ok: true; data: any }>("GET", `/api/admin/outreach/leads/${leadId}`).then((r) => r.data),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["lead", leadId] });
  };
  const consent = useMutation({
    mutationFn: (do_not_contact: boolean) => apiRequest("PATCH", `/api/admin/outreach/leads/${leadId}/consent`, { do_not_contact }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const optIn = useMutation({
    mutationFn: (source: string) => apiRequest("POST", `/api/admin/outreach/leads/${leadId}/opt-in`, { source }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  if (!data) return null;
  const { lead, messages, activities } = data;
  const suppressed = lead.do_not_contact || lead.opt_out;
  const shown = FIELDS.filter(([f]) => lead[f] !== null && lead[f] !== "");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          Outreach
          {lead.is_test && <Badge className="bg-amber-100 text-amber-800">test lead</Badge>}
          {suppressed && <Badge className="bg-red-100 text-red-700">{lead.opt_out ? "opted out" : "do not contact"}</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {shown.map(([f, label]) => (
          <div key={f} className="flex justify-between gap-3">
            <span className="text-gray-500">{label}</span>
            <span className="break-words text-right text-gray-900">
              {f.endsWith("_at") ? formatDateTime(lead[f]) : String(lead[f])}
            </span>
          </div>
        ))}

        <div className="flex justify-between gap-3">
          <span className="text-gray-500">Agreed to messages</span>
          <span className="text-right text-gray-900">
            {lead.consent_status === "opted_in" ? `Yes · ${lead.consent_source ?? ""}` : lead.consent_status === "refused" ? "No" : "Not recorded"}
          </span>
        </div>
        {canApprove && !suppressed && lead.consent_status !== "opted_in" && (
          <Button size="sm" variant="outline" disabled={optIn.isPending}
            onClick={() => {
              const source = window.prompt("How did they agree to WhatsApp messages? (for example: asked on a phone call)");
              if (source && source.trim().length >= 3) optIn.mutate(source.trim());
            }}>
            Record that they agreed
          </Button>
        )}

        {canApprove && (
          <Button size="sm" variant="outline" disabled={consent.isPending}
            onClick={() => {
              if (suppressed && !window.confirm("Only do this if the customer has asked to be contacted again. Continue?")) return;
              consent.mutate(!suppressed);
            }}>
            {suppressed ? "Allow contact again" : "Mark do not contact"}
          </Button>
        )}

        {messages.length > 0 && (
          <div className="space-y-1 border-t pt-3">
            <p className="font-medium">Messages</p>
            {messages.slice(0, 5).map((m: any) => (
              <div key={m.message_id} className="flex justify-between gap-2 text-xs">
                <span className="truncate text-gray-600">{m.body}</span>
                <a href="/outreach" className="shrink-0 text-blue-600">{m.status.replace(/_/g, " ")}{m.simulated ? " (test)" : ""}</a>
              </div>
            ))}
          </div>
        )}

        {activities.length > 0 && (
          <div className="space-y-1 border-t pt-3">
            <p className="font-medium">Activities</p>
            {activities.slice(0, 5).map((a: any) => (
              <p key={a.id} className="text-xs text-gray-600">
                {formatDateTime(a.occurred_at)} · {a.type.replace(/_/g, " ")} · {a.title}
              </p>
            ))}
          </div>
        )}

        {!suppressed && <DraftBox leadId={leadId} value={draft} onChange={setDraft} onSaved={refresh} />}
      </CardContent>
    </Card>
  );
}

/** Staff-written drafts go through the same approval queue as Chella's. */
function DraftBox({ leadId, value, onChange, onSaved }: { leadId: string; value: string; onChange: (v: string) => void; onSaved: () => void }) {
  const save = useMutation({
    mutationFn: () => apiRequest("POST", `/api/admin/outreach/leads/${leadId}/messages`, { channel: "whatsapp", body: value }),
    onSuccess: () => { toast.success("Draft saved for approval"); onChange(""); onSaved(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="space-y-2 border-t pt-3">
      <Textarea rows={3} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Draft a WhatsApp message for approval" />
      <Button size="sm" variant="outline" disabled={!value.trim() || save.isPending} onClick={() => save.mutate()}>Save draft</Button>
    </div>
  );
}
