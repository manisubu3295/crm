import { useState } from "react";
import { Link } from "wouter";
import { Plus, Search, GripVertical, Building2, User, X } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  useDraggable,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import { AppShell } from "../components/layout/AppShell.js";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";
import { Badge } from "../components/ui/badge.js";
import { Label } from "../components/ui/label.js";
import { Textarea } from "../components/ui/textarea.js";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../components/ui/dialog.js";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select.js";
import { useDeals, useCreateDeal, useUpdateDealStage, type Deal } from "../hooks/useDeals.js";
import { apiRequest } from "../lib/queryClient.js";
import { DEAL_STAGES, DEAL_COLORS } from "../lib/dealConstants.js";

function fmt(n: unknown) { const v = parseFloat(String(n ?? 0)); return isNaN(v) ? "0" : v.toLocaleString("en-IN"); }

export function DealsPage() {
  const [search, setSearch] = useState("");
  const [showNew, setShowNew] = useState(false);

  const { data, isLoading } = useDeals({ ...(search ? { search } : {}), limit: 200 });
  const deals = data?.data ?? [];

  const { data: statsData } = useQuery({
    queryKey: ["deal-stats"],
    queryFn: () => apiRequest<any>("GET", "/api/deals/stats"),
  });
  const stats = statsData?.data;

  return (
    <AppShell title="Deals">
      {/* KPI tiles */}
      {stats && (
        <div className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: "Active Deals", value: stats.active_deals, color: "text-gray-900" },
            { label: "Won", value: stats.won_deals, color: "text-emerald-600" },
            { label: "Won Value", value: `₹${fmt(stats.won_value)}`, color: "text-emerald-600" },
            { label: "Pipeline Value", value: `₹${fmt(stats.pipeline_value)}`, color: "text-indigo-600" },
          ].map(({ label, value, color }) => (
            <div key={label} className="rounded-xl border border-gray-200 bg-white p-4 text-center shadow-sm">
              <p className={`text-2xl font-bold ${color}`}>{value}</p>
              <p className="mt-1 text-xs text-gray-500">{label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Toolbar */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
          <Input placeholder="Search deals…" className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button onClick={() => setShowNew(true)}>
          <Plus className="h-4 w-4" /> New Deal
        </Button>
      </div>

      {isLoading ? (
        <p className="py-12 text-center text-gray-400">Loading…</p>
      ) : (
        <KanbanView deals={deals} />
      )}

      <NewDealDialog open={showNew} onClose={() => setShowNew(false)} />
    </AppShell>
  );
}

// ─── Kanban View ──────────────────────────────────────────────

function KanbanView({ deals }: { deals: Deal[] }) {
  const updateStage = useUpdateDealStage();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [stageOverrides, setStageOverrides] = useState<Record<string, string>>({});

  const effectiveDeals = deals.map((d) =>
    stageOverrides[d.id] ? { ...d, stage: stageOverrides[d.id]! } : d
  );

  const byStage = DEAL_STAGES.reduce<Record<string, Deal[]>>((acc, s) => {
    acc[s] = effectiveDeals.filter((d) => d.stage === s);
    return acc;
  }, {});

  const activeDeal = activeId ? deals.find((d) => d.id === activeId) : null;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );

  const handleDragStart = (e: DragStartEvent) => setActiveId(e.active.id as string);

  const handleDragEnd = async (e: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;
    const newStage = over.id as string;
    const dealId = active.id as string;
    const deal = deals.find((d) => d.id === dealId);
    if (!deal || deal.stage === newStage) return;

    setStageOverrides((prev) => ({ ...prev, [dealId]: newStage }));
    try {
      await updateStage.mutateAsync({ id: dealId, stage: newStage });
    } catch {
      setStageOverrides((prev) => { const n = { ...prev }; delete n[dealId]; return n; });
      toast.error("Failed to move deal");
    }
  };

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="flex gap-4 overflow-x-auto pb-4">
        {DEAL_STAGES.map((stage) => (
          <KanbanColumn key={stage} stage={stage} deals={byStage[stage] ?? []} isDragging={!!activeId} />
        ))}
      </div>
      <DragOverlay>
        {activeDeal && <KanbanCard deal={activeDeal} overlay />}
      </DragOverlay>
    </DndContext>
  );
}

function KanbanColumn({ stage, deals, isDragging }: { stage: string; deals: Deal[]; isDragging: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const total = deals.reduce((s, d) => s + parseFloat(String(d.total_value ?? 0)), 0);

  return (
    <div
      ref={setNodeRef}
      className={`flex w-64 shrink-0 flex-col rounded-xl border transition-colors ${
        isOver ? "border-blue-400 bg-blue-50" : "border-gray-200 bg-gray-50"
      }`}
    >
      <div className={`flex items-center justify-between rounded-t-xl px-3 py-2.5 ${DEAL_COLORS[stage] ?? "bg-slate-100 text-slate-700"}`}>
        <span className="text-xs font-semibold capitalize">{stage}</span>
        <span className="text-xs font-medium opacity-70">{deals.length}</span>
      </div>
      <div className="px-3 py-1 text-[11px] text-gray-500">₹{fmt(total)}</div>
      <div className={`flex flex-col gap-2 overflow-y-auto p-2 max-h-[calc(100vh-320px)] min-h-[80px] ${
        isDragging && isOver ? "ring-1 ring-blue-300 ring-inset rounded-b-xl" : ""
      }`}>
        {deals.map((deal) => <KanbanCard key={deal.id} deal={deal} />)}
        {deals.length === 0 && (
          <p className={`py-4 text-center text-xs ${isOver ? "text-blue-400" : "text-gray-400"}`}>
            {isOver ? "Drop here" : "Empty"}
          </p>
        )}
      </div>
    </div>
  );
}

function KanbanCard({ deal, overlay }: { deal: Deal; overlay?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: deal.id });
  const ownerName = deal.company_name ?? deal.lead_name ?? "—";
  const ownerHref = deal.lead_id ? `/leads/${deal.lead_id}` : undefined;

  const card = (
    <div
      ref={setNodeRef}
      {...attributes}
      className={`group relative rounded-lg border border-gray-200 bg-white p-3 shadow-sm transition-all ${
        isDragging ? "opacity-40 shadow-none" : "hover:shadow-md"
      } ${overlay ? "rotate-1 shadow-xl ring-2 ring-blue-300" : ""}`}
    >
      <div
        {...listeners}
        className="absolute right-2 top-2 cursor-grab text-gray-300 opacity-0 group-hover:opacity-100 active:cursor-grabbing"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </div>
      <div className="cursor-pointer pr-4">
        <p className="text-sm font-medium text-gray-900 truncate">{deal.name}</p>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 truncate">
          {deal.company_id ? <Building2 className="h-3 w-3" /> : <User className="h-3 w-3" />}
          {ownerName}
        </p>
        {deal.course_name && <p className="mt-1 text-xs text-blue-600 truncate">{deal.course_name}</p>}
        <div className="mt-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-emerald-700">₹{fmt(deal.total_value)}</span>
          <span className="text-xs text-gray-400">{deal.probability}%</span>
        </div>
        {deal.assigned_to_name && <p className="mt-1 text-[11px] text-gray-400 truncate">{deal.assigned_to_name}</p>}
      </div>
    </div>
  );

  return ownerHref ? <Link href={ownerHref}>{card}</Link> : card;
}

// ─── New Deal Dialog ──────────────────────────────────────────

function NewDealDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const createDeal = useCreateDeal();
  const [ownerType, setOwnerType] = useState<"lead" | "company">("lead");
  const [ownerId, setOwnerId] = useState("");
  const [ownerLabel, setOwnerLabel] = useState("");
  const [ownerSearch, setOwnerSearch] = useState("");
  const [f, setF] = useState({ name: "", course_id: "", total_value: "", probability: "0", stage: "prospect", expected_close_date: "", notes: "" });
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));

  const { data: coursesData } = useQuery({ queryKey: ["courses"], queryFn: () => apiRequest<any>("GET", "/api/admin/courses"), enabled: open });
  const courses: any[] = coursesData?.data ?? [];

  const { data: ownerResults } = useQuery({
    queryKey: ["deal-owner-search", ownerType, ownerSearch],
    queryFn: () => ownerType === "lead"
      ? apiRequest<any>("GET", `/api/leads?search=${encodeURIComponent(ownerSearch)}&limit=8`)
      : apiRequest<any>("GET", `/api/companies?search=${encodeURIComponent(ownerSearch)}&limit=8`),
    enabled: open && ownerSearch.length >= 2,
  });
  const results: any[] = ownerResults?.data ?? [];

  const reset = () => {
    setOwnerId(""); setOwnerLabel(""); setOwnerSearch("");
    setF({ name: "", course_id: "", total_value: "", probability: "0", stage: "prospect", expected_close_date: "", notes: "" });
  };

  const handleClose = () => { reset(); onClose(); };

  const handleSave = async () => {
    if (!f.name || !ownerId) return;
    try {
      await createDeal.mutateAsync({
        [ownerType === "lead" ? "lead_id" : "company_id"]: ownerId,
        name: f.name,
        course_id: f.course_id || undefined,
        total_value: f.total_value ? parseFloat(f.total_value) : undefined,
        probability: f.probability ? parseInt(f.probability) : undefined,
        stage: f.stage,
        expected_close_date: f.expected_close_date || undefined,
        notes: f.notes || undefined,
      });
      toast.success("Deal created");
      qc.invalidateQueries({ queryKey: ["deal-stats"] });
      handleClose();
    } catch (err) {
      toast.error((err as Error).message ?? "Failed to create deal");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>New Deal</DialogTitle></DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <Label>Attach to</Label>
            <div className="mt-1 flex rounded-lg border border-gray-200 overflow-hidden w-fit">
              {(["lead", "company"] as const).map((t) => (
                <button key={t} type="button"
                  onClick={() => { setOwnerType(t); setOwnerId(""); setOwnerLabel(""); setOwnerSearch(""); }}
                  className={`px-3 py-1.5 text-sm capitalize ${ownerType === t ? "bg-blue-600 text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}>
                  {t}
                </button>
              ))}
            </div>
          </div>

          {ownerId ? (
            <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-3 py-2">
              <span className="text-sm font-medium text-blue-800">{ownerLabel}</span>
              <button onClick={() => { setOwnerId(""); setOwnerLabel(""); }} className="text-blue-400 hover:text-blue-700">
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div>
              <Label>Search {ownerType === "lead" ? "leads" : "companies"} *</Label>
              <Input className="mt-1" placeholder="Type name or phone…" value={ownerSearch} onChange={(e) => setOwnerSearch(e.target.value)} />
              {results.length > 0 && (
                <div className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-sm">
                  {results.map((r) => (
                    <button key={r.id} type="button"
                      onClick={() => { setOwnerId(r.id); setOwnerLabel(ownerType === "lead" ? `${r.full_name} (${r.phone})` : r.name); }}
                      className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-50">
                      {ownerType === "lead" ? `${r.full_name} — ${r.phone}` : r.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div><Label>Deal Name *</Label><Input className="mt-1" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Full Stack course enrollment" /></div>

          <div className="grid grid-cols-2 gap-3">
            <div><Label>Course</Label>
              <Select value={f.course_id || "none"} onValueChange={(v) => set("course_id", v === "none" ? "" : v)}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select course" /></SelectTrigger>
                <SelectContent>{courses.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Stage</Label>
              <Select value={f.stage} onValueChange={(v) => set("stage", v)}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>{DEAL_STAGES.map((s) => <SelectItem key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div><Label>Total Value (₹)</Label><Input className="mt-1" type="number" value={f.total_value} onChange={(e) => set("total_value", e.target.value)} /></div>
            <div><Label>Probability (%)</Label><Input className="mt-1" type="number" min="0" max="100" value={f.probability} onChange={(e) => set("probability", e.target.value)} /></div>
          </div>
          <div><Label>Expected Close</Label><Input className="mt-1" type="date" value={f.expected_close_date} onChange={(e) => set("expected_close_date", e.target.value)} /></div>
          <div><Label>Notes</Label><Textarea className="mt-1" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={createDeal.isPending || !f.name || !ownerId}>
            {createDeal.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
