import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { getHubClients, HubClient } from "@/lib/tenant-api";
import { HubHeader } from "./components/hub-header";
import { HubHero } from "./components/hub-hero";
import { ClientShowcaseGrid } from "./components/client-showcase-grid";
import { RecentEventsStrip } from "./components/recent-events-strip";

export default function HubPage() {
  const [clients, setClients] = useState<HubClient[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [query, setQuery] = useState("");

  const loadClients = useCallback(async () => {
    setIsLoading(true);
    setHasError(false);
    try {
      const data = await getHubClients();
      setClients(data.clients);
    } catch {
      setHasError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = "Face Match · Clientes e Eventos";
    void loadClients();
  }, [loadClients]);

  const filteredClients = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return clients;
    return clients.filter((client) => {
      if (
        client.name.toLowerCase().includes(normalized) ||
        client.slug.toLowerCase().includes(normalized) ||
        (client.tagline || "").toLowerCase().includes(normalized)
      ) {
        return true;
      }
      return client.recent_events.some((ev) => ev.name.toLowerCase().includes(normalized));
    });
  }, [clients, query]);

  const totalEvents = useMemo(
    () => clients.reduce((sum, item) => sum + item.published_event_count, 0),
    [clients]
  );

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#F8F9FA] text-[#0F1115]">
      <HubHeader clientCount={clients.length} eventCount={totalEvents} />

      <main className="flex-1 w-full pb-20">
        <HubHero query={query} onQueryChange={setQuery} />

        {hasError ? (
          <section className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="rounded-2xl border border-[#0F1115]/10 bg-white p-8 text-center">
              <p className="text-base font-medium text-[#0F1115]">
                Não foi possível carregar os clientes agora.
              </p>
              <button
                type="button"
                onClick={() => void loadClients()}
                className="mt-4 inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#0F1115] text-white text-sm font-medium hover:bg-[#232730] transition-colors cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Tentar novamente</span>
              </button>
            </div>
          </section>
        ) : (
          <>
            <section id="clientes" className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="flex items-baseline justify-between mb-5">
                <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.025em] text-[#0F1115]">
                  Clientes
                </h2>
                <span className="text-xs font-mono text-[#5A6070]">
                  {filteredClients.length} {filteredClients.length === 1 ? "espaço" : "espaços"}
                </span>
              </div>
              <ClientShowcaseGrid clients={filteredClients} isLoading={isLoading} />
            </section>

            <section id="eventos" className="mx-auto max-w-6xl px-4 sm:px-6 mt-14">
              <div className="flex items-baseline justify-between mb-5">
                <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.025em] text-[#0F1115]">
                  Eventos publicados
                </h2>
                <span className="text-xs text-[#5A6070]">Busca aberta por selfie</span>
              </div>
              <RecentEventsStrip clients={filteredClients} />
            </section>
          </>
        )}
      </main>

      <footer className="border-t border-[#0F1115]/8 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#5A6070]">
          <span>Face Match · Reconhecimento facial para eventos</span>
          <span>Acesse o subdomínio de cada cliente para gerenciar seus álbuns</span>
        </div>
      </footer>
    </div>
  );
}
