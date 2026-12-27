import { useState, useRef, useEffect } from "react";
import { Link } from "wouter";
import {
  Search, MessageSquare, ArrowUpRight, ArrowLeft, Send,
  CheckCheck, Phone, MoreVertical, ChevronDown, Inbox, FileText, Download, Paperclip, X,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "../components/layout/AppShell.js";
import { Button } from "../components/ui/button.js";
import { Badge } from "../components/ui/badge.js";
import { apiRequest, getAuthHeaders } from "../lib/queryClient.js";
import { STAGE_LABELS } from "../lib/utils.js";
import { cn } from "../lib/utils.js";

// ─── Helpers ──────────────────────────────────────────────────

/** Relative time: "just now", "5m", "2h", "Mon", "12 Jan" */
function relTime(raw: string | null | undefined): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (isNaN(d.getTime())) return "";
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60)  return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  if (diff < 604800) return d.toLocaleDateString("en-IN", { weekday: "short" });
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Full time for chat bubbles: "10:32 AM" */
function bubbleTime(raw: string | null | undefined): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

/** Date label for separators: "Today", "Yesterday", "Mon 12 Jan" */
function dateLabel(raw: string | null | undefined): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (isNaN(d.getTime())) return "";
  const today = new Date();
  const diff = Math.floor((today.setHours(0,0,0,0) - d.setHours(0,0,0,0)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return new Date(raw).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

/** Stable gradient per initial letter */
const AVATAR_GRADIENTS: Record<string, string> = {
  A:"from-rose-400 to-pink-500",    B:"from-orange-400 to-amber-500",
  C:"from-yellow-400 to-orange-400",D:"from-lime-400 to-green-500",
  E:"from-emerald-400 to-teal-500", F:"from-cyan-400 to-sky-500",
  G:"from-blue-400 to-indigo-500",  H:"from-violet-400 to-purple-500",
  I:"from-purple-400 to-fuchsia-500",J:"from-fuchsia-400 to-pink-500",
  K:"from-pink-400 to-rose-500",    L:"from-red-400 to-rose-500",
  M:"from-amber-400 to-yellow-400", N:"from-green-400 to-emerald-500",
  O:"from-teal-400 to-cyan-500",    P:"from-sky-400 to-blue-500",
  Q:"from-indigo-400 to-violet-500",R:"from-violet-400 to-indigo-500",
  S:"from-purple-400 to-violet-500",T:"from-pink-400 to-fuchsia-500",
  U:"from-rose-400 to-red-500",     V:"from-orange-400 to-red-500",
  W:"from-amber-400 to-orange-500", X:"from-lime-400 to-emerald-500",
  Y:"from-cyan-400 to-blue-500",    Z:"from-blue-400 to-cyan-500",
};
function avatarGradient(name?: string) {
  const ch = (name?.charAt(0)?.toUpperCase()) ?? "?";
  return AVATAR_GRADIENTS[ch] ?? "from-slate-400 to-slate-500";
}

function MediaAttachment({
  mediaId,
  mediaType,
  filename,
  isInbound,
}: {
  mediaId: string;
  mediaType: string;
  filename?: string | null;
  isInbound: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    fetch(`/api/comms/media/${encodeURIComponent(mediaId)}`, { headers: getAuthHeaders() })
      .then((r) => {
        if (!r.ok) throw new Error("Failed");
        return r.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [mediaId]);

  if (failed) {
    return (
      <p className={cn("mb-1 text-xs italic", isInbound ? "text-slate-400" : "text-white/70")}>
        Media unavailable ({mediaType})
      </p>
    );
  }
  if (!url) {
    return (
      <div className="mb-1.5 flex h-24 w-48 items-center justify-center rounded-lg bg-black/5 text-xs text-slate-400">
        Loading {mediaType}…
      </div>
    );
  }
  if (mediaType === "image" || mediaType === "sticker") {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="block mb-1.5">
        <img src={url} alt={filename || "WhatsApp image"} className="max-h-64 rounded-lg object-contain" />
      </a>
    );
  }
  if (mediaType === "video") {
    return <video src={url} controls className="mb-1.5 max-h-64 w-full rounded-lg bg-black" />;
  }
  if (mediaType === "audio") {
    return <audio src={url} controls className="mb-1.5 max-w-full" />;
  }
  return (
    <a
      href={url}
      download={filename || "document"}
      className={cn(
        "mb-1.5 flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium",
        isInbound ? "bg-slate-100 text-slate-700 hover:bg-slate-200" : "bg-white/15 text-white hover:bg-white/25"
      )}
    >
      <FileText className="h-4 w-4 shrink-0" />
      <span className="truncate max-w-[180px]">{filename || "Download file"}</span>
      <Download className="h-3.5 w-3.5 shrink-0 ml-auto" />
    </a>
  );
}

// ─── WhatsApp Inbox ───────────────────────────────────────────

export function WhatsAppInboxPage() {
  const [search, setSearch]       = useState("");
  const [filter, setFilter]       = useState<"all" | "unread">("all");
  const [selectedId, setSelected] = useState<string | null>(null);
  const messagesEndRef             = useRef<HTMLDivElement>(null);
  const [showScrollBtn, setScrollBtn] = useState(false);
  const qc = useQueryClient();

  // Conversation list
  const { data: inboxData, isLoading } = useQuery({
    queryKey: ["wa-inbox", search],
    queryFn: () =>
      apiRequest<{ ok: true; data: any[]; meta: any }>(
        "GET", `/api/comms/inbox?limit=50${search ? `&search=${encodeURIComponent(search)}` : ""}`
      ),
    refetchInterval: 15000,
  });
  const allConvos = inboxData?.data ?? [];
  const convos = filter === "unread"
    ? allConvos.filter((c: any) => c.unread_count > 0)
    : allConvos;
  const totalUnread = allConvos.reduce((s: number, c: any) => s + (c.unread_count ?? 0), 0);

  // Thread messages
  const { data: threadData } = useQuery({
    queryKey: ["wa-thread", selectedId],
    queryFn: () => apiRequest<{ ok: true; data: any[] }>("GET", `/api/comms/${selectedId}`),
    enabled: !!selectedId,
    refetchInterval: selectedId ? 10000 : false,
  });
  const messages = (threadData?.data ?? [])
    .filter((m: any) => m.channel === "whatsapp")
    .slice()
    .reverse();

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, selectedId]);

  // Mark as read
  const markRead = useMutation({
    mutationFn: (leadId: string) => apiRequest("POST", `/api/comms/inbox/${leadId}/read`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa-inbox"] }),
  });

  // Send reply (text or media)
  const [replyText, setReplyText] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sendReply = useMutation({
    mutationFn: async () => {
      if (attachment) {
        const form = new FormData();
        form.append("file", attachment);
        form.append("leadId", selectedId!);
        if (replyText.trim()) form.append("caption", replyText.trim());
        const res = await fetch("/api/comms/send-media", {
          method: "POST",
          headers: getAuthHeaders(),
          body: form,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.message || "Failed to send attachment");
        return json;
      }
      return apiRequest("POST", "/api/comms/send", {
        leadId: selectedId,
        channel: "whatsapp",
        body: replyText,
      });
    },
    onSuccess: () => {
      setReplyText("");
      setAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      qc.invalidateQueries({ queryKey: ["wa-thread", selectedId] });
    },
    onError: (e: Error) => toast.error(e.message || "Failed to send message"),
  });

  const openConvo = (id: string) => {
    setSelected(id);
    markRead.mutate(id);
  };

  const selectedLead = allConvos.find((c: any) => c.lead_id === selectedId);

  // Group messages by date for separators
  const groupedMessages: { date: string; msgs: any[] }[] = [];
  for (const msg of messages) {
    const lbl = dateLabel(msg.sent_at ?? msg.created_at);
    const last = groupedMessages[groupedMessages.length - 1];
    if (!last || last.date !== lbl) groupedMessages.push({ date: lbl, msgs: [msg] });
    else last.msgs.push(msg);
  }

  return (
    <AppShell title="WhatsApp Inbox" fullBleed>
      <div className="flex h-full min-h-0 w-full overflow-hidden">

        {/* ═══════════════════════════════════════════════
            LEFT — Conversation sidebar
        ═══════════════════════════════════════════════ */}
        <div className={cn(
          "flex min-w-0 w-full shrink-0 flex-col border-r border-slate-200 bg-white lg:w-[340px]",
          selectedId && "hidden lg:flex"
        )}>

          {/* Sidebar header */}
          <div className="border-b border-slate-100 bg-white px-4 pt-4 pb-3">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-green-400 to-emerald-600 shadow-sm shadow-green-500/30">
                  <MessageSquare className="h-3.5 w-3.5 text-white" />
                </div>
                <span className="text-[13px] font-bold text-slate-800">Conversations</span>
                {totalUnread > 0 && (
                  <span className="flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-green-500 px-1.5 text-[10px] font-bold text-white shadow-sm shadow-green-500/40">
                    {totalUnread}
                  </span>
                )}
              </div>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8.5 pr-3 text-[13px] text-slate-700 placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 transition-all"
                placeholder="Search conversations…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            {/* Filter tabs */}
            <div className="mt-2.5 flex gap-1 rounded-lg bg-slate-100 p-0.5">
              {(["all", "unread"] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setFilter(tab)}
                  className={cn(
                    "flex-1 rounded-md py-1.5 text-[11px] font-semibold tracking-wide transition-all",
                    filter === tab
                      ? "bg-white text-slate-800 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  {tab === "all" ? "All" : `Unread${totalUnread > 0 ? ` (${totalUnread})` : ""}`}
                </button>
              ))}
            </div>
          </div>

          {/* Conversation list */}
          <div className="flex-1 overflow-y-auto">
            {isLoading && (
              <div className="space-y-0">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-50">
                    <div className="h-10 w-10 shrink-0 rounded-full bg-slate-100 animate-pulse" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3 w-32 rounded bg-slate-100 animate-pulse" />
                      <div className="h-2.5 w-48 rounded bg-slate-100 animate-pulse" />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {!isLoading && convos.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100">
                  <Inbox className="h-7 w-7 text-slate-400" />
                </div>
                <p className="text-[13px] font-semibold text-slate-700">
                  {filter === "unread" ? "No unread messages" : "No conversations yet"}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {filter === "unread"
                    ? "All caught up! Switch to All to browse."
                    : "Inbound WhatsApp messages will appear here."}
                </p>
              </div>
            )}
            {convos.map((c: any) => {
              const isActive = selectedId === c.lead_id;
              const grad = avatarGradient(c.lead_name);
              return (
                <button
                  key={c.lead_id}
                  onClick={() => openConvo(c.lead_id)}
                  className={cn(
                    "group w-full border-b border-slate-50 px-4 py-3 text-left transition-all duration-150",
                    isActive
                      ? "border-l-[3px] border-l-blue-500 bg-blue-50/70"
                      : "border-l-[3px] border-l-transparent hover:bg-slate-50"
                  )}
                >
                  <div className="flex items-center gap-3">
                    {/* Avatar */}
                    <div className={cn(
                      "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-sm font-bold text-white shadow-sm",
                      grad
                    )}>
                      {c.lead_name?.charAt(0)?.toUpperCase() ?? "?"}
                      {c.unread_count > 0 && (
                        <span className="absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-white bg-green-500" />
                      )}
                    </div>

                    {/* Content */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className={cn(
                          "truncate text-[13px]",
                          c.unread_count > 0 ? "font-bold text-slate-900" : "font-medium text-slate-700"
                        )}>
                          {c.lead_name}
                        </p>
                        <span className={cn(
                          "shrink-0 text-[10px] tabular-nums",
                          c.unread_count > 0 ? "font-semibold text-green-600" : "text-slate-400"
                        )}>
                          {relTime(c.last_at)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p className={cn(
                          "truncate text-[12px]",
                          c.unread_count > 0 ? "font-medium text-slate-700" : "text-slate-400"
                        )}>
                          {c.direction !== "inbound" && (
                            <CheckCheck className="mr-0.5 inline h-3 w-3 shrink-0 text-blue-400" />
                          )}
                          {c.last_message}
                        </p>
                        {c.unread_count > 0 && (
                          <span className="flex h-4.5 min-w-[18px] shrink-0 items-center justify-center rounded-full bg-green-500 px-1.5 text-[10px] font-bold text-white">
                            {c.unread_count}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-400">{c.lead_phone}</p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ═══════════════════════════════════════════════
            RIGHT — Chat thread (or empty state)
        ═══════════════════════════════════════════════ */}
        {selectedId ? (
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#f0f2f5]">

            {/* Thread header */}
            <div className="flex min-w-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2.5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:px-5 sm:py-3">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  aria-label="Back to conversations"
                  onClick={() => setSelected(null)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-sm font-bold text-white shadow-sm",
                  avatarGradient(selectedLead?.lead_name)
                )}>
                  {selectedLead?.lead_name?.charAt(0)?.toUpperCase() ?? "?"}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-bold leading-tight text-slate-900">
                    {selectedLead?.lead_name}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">{selectedLead?.lead_phone}</p>
                </div>
                {selectedLead?.lead_stage && (
                  <Badge
                    variant="outline"
                    className="ml-1 hidden shrink-0 border border-slate-200 bg-slate-100 text-[10px] font-semibold text-slate-600 sm:inline-flex"
                  >
                    {STAGE_LABELS[selectedLead.lead_stage] ?? selectedLead.lead_stage}
                  </Badge>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
                <Link href={`/leads/${selectedId}`}>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-[12px] font-semibold text-slate-700 shadow-sm transition-all hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 sm:px-3"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">View Lead</span>
                  </Button>
                </Link>
                <button
                  type="button"
                  title={selectedLead?.lead_phone ? `Call ${selectedLead.lead_phone}` : "No phone number"}
                  onClick={() => {
                    if (!selectedLead?.lead_phone) { toast.error("No phone number"); return; }
                    window.location.href = `tel:${selectedLead.lead_phone}`;
                    apiRequest("POST", "/api/activities", {
                      lead_id: selectedId,
                      activity_type: "call",
                      notes: `Initiated call to ${selectedLead.lead_phone} from WhatsApp Inbox`,
                    }).catch(() => {});
                    toast.success(`Calling ${selectedLead.lead_phone}…`);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-green-600 transition-colors"
                >
                  <Phone className="h-4 w-4" />
                </button>
                <button className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors">
                  <MoreVertical className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Messages area */}
            <div
              className="relative min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-6 sm:py-5"
              onScroll={(e) => {
                const el = e.currentTarget;
                setScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 200);
              }}
            >
              {messages.length === 0 && (
                <div className="flex h-full items-center justify-center">
                  <div className="text-center">
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-sm">
                      <MessageSquare className="h-6 w-6 text-slate-300" />
                    </div>
                    <p className="text-[13px] font-medium text-slate-500">No WhatsApp messages yet</p>
                    <p className="mt-1 text-[11px] text-slate-400">Start the conversation below</p>
                  </div>
                </div>
              )}

              {groupedMessages.map(({ date, msgs }) => (
                <div key={date}>
                  {/* Date separator */}
                  <div className="my-4 flex items-center gap-3">
                    <div className="h-px flex-1 bg-slate-200/80" />
                    <span className="rounded-full bg-white px-3 py-1 text-[10px] font-semibold tracking-wide text-slate-500 shadow-sm ring-1 ring-slate-200">
                      {date}
                    </span>
                    <div className="h-px flex-1 bg-slate-200/80" />
                  </div>

                  {/* Messages */}
                  <div className="space-y-1.5">
                    {msgs.map((msg: any, i: number) => {
                      const isInbound  = msg.direction === "inbound";
                      const isLast     = i === msgs.length - 1;
                      const ts         = bubbleTime(msg.sent_at ?? msg.created_at);
                      return (
                        <div
                          key={msg.id}
                          className={cn(
                            "flex",
                            isInbound ? "justify-start" : "justify-end"
                          )}
                        >
                          <div className={cn(
                            "group relative max-w-[85%] rounded-2xl px-3 py-2.5 text-[13px] leading-relaxed sm:max-w-[62%] sm:px-4",
                            isInbound
                              ? "rounded-tl-sm bg-white text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.08)]"
                              : "rounded-tr-sm bg-gradient-to-br from-[#25D366] to-[#128C7E] text-white shadow-[0_1px_3px_rgba(18,140,126,0.35)]"
                          )}>
                            {/* Bubble tail */}
                            {isInbound && isLast && (
                              <span className="absolute -left-[6px] top-0 h-0 w-0 border-r-[6px] border-t-[6px] border-r-white border-t-transparent" />
                            )}
                            {!isInbound && isLast && (
                              <span className="absolute -right-[6px] top-0 h-0 w-0 border-l-[6px] border-t-[6px] border-l-[#25D366] border-t-transparent" />
                            )}

                            {msg.media_id && (
                              <MediaAttachment
                                mediaId={msg.media_id}
                                mediaType={msg.media_type || "document"}
                                filename={msg.media_filename}
                                isInbound={isInbound}
                              />
                            )}
                            {(!msg.media_id || (msg.body && msg.body !== `[${msg.media_type}]` && msg.body !== msg.media_filename)) && (
                              <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                            )}

                            {/* Time + status row */}
                            <div className={cn(
                              "mt-1 flex items-center justify-end gap-1 text-[10px]",
                              isInbound ? "text-slate-400" : "text-white/70"
                            )}>
                              <span>{ts}</span>
                              {!isInbound && (
                                <CheckCheck className="h-3 w-3 text-white/80" />
                              )}
                            </div>

                            {/* Sender name for outbound */}
                            {!isInbound && msg.sent_by_name && (
                              <p className="text-[10px] text-white/60 -mt-0.5">{msg.sent_by_name}</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Sending indicator */}
              {sendReply.isPending && (
                <div className="mt-1.5 flex justify-end">
                  <div className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 shadow-sm text-[11px] text-slate-400">
                    <span className="inline-flex gap-0.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-300 animate-bounce [animation-delay:0ms]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-300 animate-bounce [animation-delay:150ms]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-300 animate-bounce [animation-delay:300ms]" />
                    </span>
                    Sending…
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Scroll-to-bottom FAB */}
            {showScrollBtn && (
              <button
                onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })}
                className="absolute bottom-24 right-8 flex h-8 w-8 items-center justify-center rounded-full bg-white shadow-md ring-1 ring-slate-200 hover:bg-slate-50 transition-all"
              >
                <ChevronDown className="h-4 w-4 text-slate-500" />
              </button>
            )}

            {/* ── Reply composer ── */}
            <div className="border-t border-slate-200 bg-white px-2 py-2.5 shadow-[0_-1px_3px_rgba(15,23,42,0.04)] sm:px-4 sm:py-3">
              {attachment && (
                <div className="mb-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700">
                  <Paperclip className="h-3.5 w-3.5 text-green-600 shrink-0" />
                  <span className="truncate font-medium">{attachment.name}</span>
                  <span className="text-slate-400 shrink-0">({Math.max(1, Math.round(attachment.size / 1024))} KB)</span>
                  <button
                    type="button"
                    onClick={() => { setAttachment(null); if (fileInputRef.current) fileInputRef.current.value = ""; }}
                    className="ml-auto rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <div className="flex items-end gap-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx"
                  className="hidden"
                  onChange={(e) => setAttachment(e.target.files?.[0] ?? null)}
                />
                <button
                  type="button"
                  title="Attach image, video, audio, or document"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                >
                  <Paperclip className="h-4 w-4" />
                </button>
                <div className="relative flex-1">
                  <textarea
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if ((replyText.trim() || attachment) && !sendReply.isPending) sendReply.mutate();
                      }
                    }}
                    placeholder={attachment ? "Add a caption (optional)…" : "Type a message…"}
                    rows={2}
                    maxLength={4096}
                    className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 pr-14 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-green-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-green-100 transition-all"
                  />
                  {replyText.length > 0 && (
                    <span className="absolute bottom-2.5 right-3 text-[10px] text-slate-400 tabular-nums">
                      {replyText.length}/4096
                    </span>
                  )}
                </div>
                <button
                  onClick={() => { if ((replyText.trim() || attachment) && !sendReply.isPending) sendReply.mutate(); }}
                  disabled={(!replyText.trim() && !attachment) || sendReply.isPending}
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all duration-200",
                    (replyText.trim() || attachment)
                      ? "bg-gradient-to-br from-[#25D366] to-[#128C7E] text-white shadow-md shadow-green-500/30 hover:shadow-green-500/50 hover:scale-105"
                      : "bg-slate-100 text-slate-400 cursor-not-allowed"
                  )}
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1.5 text-[10px] text-slate-400">
                Enter to send · Shift+Enter for new line · Templates required outside 24h window
              </p>
            </div>
          </div>

        ) : (
          /* ── Empty state ── */
          <div className="hidden min-w-0 flex-1 flex-col items-center justify-center bg-[#f0f2f5] lg:flex">
            <div className="text-center">
              <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-white shadow-[0_4px_24px_rgba(15,23,42,0.08)]">
                <MessageSquare className="h-9 w-9 text-green-500" />
              </div>
              <p className="text-[15px] font-bold text-slate-700">WhatsApp Inbox</p>
              <p className="mt-1.5 text-[13px] text-slate-400 max-w-xs">
                Select a conversation from the left panel to view messages and reply.
              </p>
              <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-slate-400">
                <span className="inline-block h-2 w-2 rounded-full bg-green-400 animate-pulse" />
                Live updates every 15 seconds
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
