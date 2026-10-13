import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../lib/queryClient.js";
import type { ApiSuccess } from "@shared/types.js";

export interface Deal {
  id: string;
  company_id: string | null;
  lead_id: string | null;
  name: string;
  course_id: string | null;
  total_value: number;
  trainees_count: number;
  stage: string;
  probability: number;
  expected_close_date: string | null;
  notes: string | null;
  assigned_to: string | null;
  won_at: string | null;
  lost_reason: string | null;
  created_at: string;
  updated_at: string;
  company_name?: string | null;
  lead_name?: string | null;
  lead_phone?: string | null;
  course_name?: string | null;
  assigned_to_name?: string | null;
}

type DealsResponse = ApiSuccess<Deal[]> & { meta: { total: number; page: number; limit: number } };

export function useDeals(filters?: Record<string, string | number>) {
  return useQuery({
    queryKey: ["deals", filters],
    queryFn: () => {
      const params = new URLSearchParams(filters as Record<string, string> ?? {});
      return apiRequest<DealsResponse>("GET", `/api/deals?${params}`);
    },
  });
}

export function useDeal(id: string) {
  return useQuery({
    queryKey: ["deal", id],
    queryFn: () => apiRequest<ApiSuccess<Deal>>("GET", `/api/deals/${id}`),
    enabled: !!id,
  });
}

export function useDealsByLead(leadId: string) {
  return useQuery({
    queryKey: ["deals-by-lead", leadId],
    queryFn: () => apiRequest<ApiSuccess<Deal[]>>("GET", `/api/deals/by-lead/${leadId}`),
    enabled: !!leadId,
  });
}

export function useCreateDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: unknown) => apiRequest("POST", "/api/deals", data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deals"] });
      qc.invalidateQueries({ queryKey: ["deals-by-lead"] });
    },
  });
}

export function useUpdateDealStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      apiRequest("PATCH", `/api/deals/${id}`, { stage }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["deals"] });
      qc.invalidateQueries({ queryKey: ["deal", vars.id] });
      qc.invalidateQueries({ queryKey: ["deals-by-lead"] });
    },
  });
}

export function useUpdateDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string } & Record<string, unknown>) =>
      apiRequest("PATCH", `/api/deals/${id}`, patch),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["deals"] });
      qc.invalidateQueries({ queryKey: ["deal", vars.id] });
      qc.invalidateQueries({ queryKey: ["deals-by-lead"] });
    },
  });
}

export function useDeleteDeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/deals/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deals"] });
      qc.invalidateQueries({ queryKey: ["deals-by-lead"] });
    },
  });
}
