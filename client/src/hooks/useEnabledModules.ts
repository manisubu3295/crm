import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "../lib/queryClient.js";

/** Optional vertical-specific feature sets a tenant can turn on (e.g. "education" for
 * training institutions — courses/batches/certificates/placements/NPS). Off by default
 * so a new, non-training tenant gets a purely generic CRM. */
export function useEnabledModules(): string[] {
  const { data } = useQuery({
    queryKey: ["admin-settings"],
    queryFn: () => apiRequest<{ ok: true; data: Record<string, string> }>("GET", "/api/admin/settings"),
    staleTime: 60_000,
  });

  const raw = data?.data?.["enabled_modules"];
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
