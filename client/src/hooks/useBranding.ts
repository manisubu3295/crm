import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "../lib/queryClient.js";

/** Tenant's display name (Settings > General > Institution Name), for authenticated
 * pages that used to hardcode "Marcellotech CRM". Shares the ["admin-settings"] query
 * cache with useEnabledModules/GeneralSettings — no extra network request. */
export function useBranding(): string {
  const { data } = useQuery({
    queryKey: ["admin-settings"],
    queryFn: () => apiRequest<{ ok: true; data: Record<string, string> }>("GET", "/api/admin/settings"),
    staleTime: 60_000,
  });
  return data?.data?.["institution_name"] || "CRM";
}
