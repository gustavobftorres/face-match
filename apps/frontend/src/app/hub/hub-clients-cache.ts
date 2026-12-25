import { getHubClients, type HubClient } from "@/lib/tenant-api";

const HUB_CACHE_KEY = "fm_hub_clients_v1";

let inflightRequest: Promise<HubClient[]> | null = null;

export function sortHubClients(clients: HubClient[]): HubClient[] {
  return [...clients].sort((a, b) => {
    const diff = (b.published_event_count || 0) - (a.published_event_count || 0);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name, "pt-BR");
  });
}

export function readCachedHubClients(): HubClient[] | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(HUB_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as HubClient[]) : null;
  } catch {
    return null;
  }
}

export function writeCachedHubClients(clients: HubClient[]) {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(HUB_CACHE_KEY, JSON.stringify(clients));
  } catch {
    return;
  }
}

export function loadHubClients(): Promise<HubClient[]> {
  if (!inflightRequest) {
    inflightRequest = getHubClients()
      .then((data) => {
        const sorted = sortHubClients(data.clients);
        writeCachedHubClients(sorted);
        return sorted;
      })
      .finally(() => {
        inflightRequest = null;
      });
  }
  return inflightRequest;
}
