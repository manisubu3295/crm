import { useState } from "react";
import { useRoute, useLocation } from "wouter";
import { toast } from "sonner";
import { Loader2, LifeBuoy, Check, Copy } from "lucide-react";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";

export function PublicTicketNewPage() {
  const [, params] = useRoute("/support/:tenantId/new");
  const tenantId = params?.tenantId ?? "";
  const [, navigate] = useLocation();

  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [requesterName, setRequesterName] = useState("");
  const [requesterPhone, setRequesterPhone] = useState("");
  const [requesterEmail, setRequesterEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ ticketNo: string; token: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const canSubmit = subject.trim() && (requesterPhone.trim() || requesterEmail.trim());

  const onSubmit = async () => {
    if (!canSubmit) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/public/tickets/${tenantId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, description, requesterName, requesterPhone, requesterEmail }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.message ?? "Failed to submit ticket");
      setResult(json.data);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const portalUrl = result
    ? `${window.location.origin}/support/${tenantId}/${result.ticketNo}?token=${result.token}`
    : "";

  if (result) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
        <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
            <Check className="h-6 w-6 text-green-600" />
          </div>
          <h1 className="text-xl font-bold text-gray-900">Ticket submitted</h1>
          <p className="mt-1 text-sm text-gray-500">Your reference number is</p>
          <p className="mt-1 font-mono text-lg font-semibold text-gray-900">{result.ticketNo}</p>

          <p className="mt-4 text-xs text-gray-500">
            Save this link to check your ticket's status and reply — it won't be shown again:
          </p>
          <div className="mt-2 flex items-center gap-2 rounded-lg bg-gray-50 p-2">
            <code className="flex-1 truncate text-left text-xs text-gray-700">{portalUrl}</code>
            <button
              onClick={() => { navigator.clipboard.writeText(portalUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
              className="shrink-0 text-gray-400 hover:text-gray-700"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>

          <Button className="mt-6 w-full" onClick={() => navigate(`/support/${tenantId}/${result.ticketNo}?token=${result.token}`)}>
            View my ticket
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50">
            <LifeBuoy className="h-5 w-5 text-blue-600" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-900">Contact Support</h1>
            <p className="text-xs text-gray-500">We'll get back to you as soon as possible</p>
          </div>
        </div>

        <div className="space-y-3">
          <Input placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          <textarea placeholder="Describe your issue…" value={description} onChange={(e) => setDescription(e.target.value)}
            className="min-h-24 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          <Input placeholder="Your name" value={requesterName} onChange={(e) => setRequesterName(e.target.value)} />
          <Input placeholder="Phone" value={requesterPhone} onChange={(e) => setRequesterPhone(e.target.value)} />
          <Input placeholder="Email" type="email" value={requesterEmail} onChange={(e) => setRequesterEmail(e.target.value)} />
          <p className="text-[11px] text-gray-400">Provide at least a phone or email so we can reach you.</p>

          <Button className="w-full" onClick={onSubmit} disabled={!canSubmit || loading}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Submit Ticket
          </Button>
        </div>
      </div>
    </div>
  );
}
