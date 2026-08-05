import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "../lib/queryClient.js";
import { applyPipelineStages } from "../lib/utils.js";
import type { ApiSuccess } from "@shared/types.js";

export type PipelineStage = {
  id: string;
  key: string;
  label: string;
  sort_order: number;
  is_won: boolean;
  is_lost: boolean;
  color: string | null;
  is_active: boolean;
};

const FALLBACK_STAGES: PipelineStage[] = [
  { id: "new",        key: "new",        label: "New",        sort_order: 1, is_won: false, is_lost: false, color: "#64748b", is_active: true },
  { id: "contacted",  key: "contacted",  label: "Contacted",  sort_order: 2, is_won: false, is_lost: false, color: "#3b82f6", is_active: true },
  { id: "qualified",  key: "qualified",  label: "Qualified",  sort_order: 3, is_won: false, is_lost: false, color: "#8b5cf6", is_active: true },
  { id: "demo",       key: "demo",       label: "Demo",       sort_order: 4, is_won: false, is_lost: false, color: "#f59e0b", is_active: true },
  { id: "interested", key: "interested", label: "Interested", sort_order: 5, is_won: false, is_lost: false, color: "#eab308", is_active: true },
  { id: "payment",    key: "payment",    label: "Payment",    sort_order: 6, is_won: false, is_lost: false, color: "#f97316", is_active: true },
  { id: "admitted",   key: "admitted",   label: "Won",        sort_order: 7, is_won: true,  is_lost: false, color: "#22c55e", is_active: true },
  { id: "lost",       key: "lost",       label: "Lost",       sort_order: 8, is_won: false, is_lost: true,  color: "#ef4444", is_active: true },
];

/** Tenant's configurable pipeline stages, ordered. Falls back to the CRM defaults
 * while loading or if the request fails, so Kanban/filters never render empty. */
export function usePipelineStages() {
  const query = useQuery({
    queryKey: ["admin-pipeline-stages"],
    queryFn: () => apiRequest<ApiSuccess<PipelineStage[]>>("GET", "/api/admin/pipeline-stages"),
    staleTime: 60_000,
  });

  const stages = query.data?.data?.length ? query.data.data : FALLBACK_STAGES;

  // Keep the legacy STAGE_LABELS/STAGE_COLORS maps (used by pages not yet rewritten
  // to consume this hook directly) in sync with tenant customizations.
  useEffect(() => {
    if (query.data?.data?.length) applyPipelineStages(query.data.data);
  }, [query.data]);

  return { ...query, stages };
}
