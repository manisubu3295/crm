// Shared deal-stage constants — used by both the Companies page (company-linked
// deals) and the top-level Deals kanban (any lead or company). Stages are
// hardcoded for now, not wired into the tenant-configurable pipeline_stages
// table (that table has no entity-type scoping yet).
export const DEAL_STAGES = ["prospect", "proposal", "negotiation", "won", "lost"];

export const DEAL_COLORS: Record<string, string> = {
  prospect: "bg-slate-100 text-slate-700",
  proposal: "bg-blue-100 text-blue-700",
  negotiation: "bg-amber-100 text-amber-700",
  won: "bg-green-100 text-green-700",
  lost: "bg-red-100 text-red-700",
};
