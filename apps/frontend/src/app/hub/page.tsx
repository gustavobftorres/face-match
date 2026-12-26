import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { HubClient, TenantCategory } from "@/lib/tenant-api";
import { loadHubClients, readCachedHubClients } from "./hub-clients-cache";
import { HubHeader } from "./components/hub-header";
import { HubHero } from "./components/hub-hero";
import { HubSidebar } from "./components/hub-sidebar";
import { HubFooter } from "./components/hub-footer";
import { ClientShowcaseGrid } from "./components/client-showcase-grid";

const VALID_CATEGORIES = new Set<TenantCategory>([
  "festas",
  "esportes",
  "comunidades",
  "corporativo",
]);

let landingChunkPreloaded = false;

function preloadLandingPage() {
  if (landingChunkPreloaded) return;
  landingChunkPreloaded = true;
  void import("./landing");
}

function parseCategoryParam(value: string | null): TenantCategory | null {
  if (!value) return null;
  return VALID_CATEGORIES.has(value as TenantCategory) ? (value as TenantCategory) : null;
}

export default function HubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [allClients, setAllClients] = useState<HubClient[]>(() => readCachedHubClients() ?? []);
  const [selectedCategory, setSelectedCategory] = useState<TenantCategory | null>(() =>
    parseCategoryParam(searchParams.get("categoria")),
  );
  const [onlyWithEvents, setOnlyWithEvents] = useState(false);
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("q") ?? "");
  const [isLoading, setIsLoading] = useState(() => readCachedHubClients() === null);
  const [hasError, setHasError] = useState(false);

  const loadClients = useCallback(async (background = false) => {
    if (!background) setIsLoading(true);
    setHasError(false);
    try {
      const clients = await loadHubClients();
      setAllClients(clients);
    } catch {
      if (!background) setHasError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = "euaki";
    const hasCache = readCachedHubClients() !== null;
    void loadClients(hasCache);
  }, [loadClients]);

  const filteredClients = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return allClients.filter((client) => {
      if (selectedCategory && client.category !== selectedCategory) return false;
      if (onlyWithEvents && client.published_event_count === 0) return false;
      if (!query) return true;
      const matchesEvent = client.recent_events.some((event) =>
        event.name.toLowerCase().includes(query),
      );
      return (
        matchesEvent ||
        client.name.toLowerCase().includes(query) ||
        client.slug.toLowerCase().includes(query) ||
        (client.tagline || "").toLowerCase().includes(query)
      );
    });
  }, [allClients, onlyWithEvents, searchQuery, selectedCategory]);

  const quickTerms = useMemo(() => {
    const terms: string[] = [];
    for (const client of allClients) {
      if (client.published_event_count > 0) terms.push(client.name);
    }
    for (const client of allClients) {
      if (!terms.includes(client.name)) terms.push(client.name);
    }
    return terms.slice(0, 4);
  }, [allClients]);

  const hasActiveFilters = Boolean(selectedCategory || onlyWithEvents || searchQuery.trim());

  const clearFilters = () => {
    setSelectedCategory(null);
    setOnlyWithEvents(false);
    setSearchQuery("");
    if (searchParams.size > 0) {
      setSearchParams({}, { replace: true });
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#F7F8FA] text-[#0F1115]">
      <HubHeader
        variant="directory"
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onPreloadLanding={preloadLandingPage}
      />

      <main className="flex-1 w-full pb-12">
        <HubHero
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          quickTerms={quickTerms}
        />

        <section id="clientes" className="mx-auto max-w-6xl px-4 sm:px-6 pt-8 sm:pt-10 scroll-mt-20">
          {hasError ? (
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-8 text-center">
              <p className="text-sm font-medium text-[#0F1115]">
                Não foi possível carregar os eventos agora.
              </p>
              <button
                type="button"
                onClick={() => void loadClients(false)}
                className="mt-4 inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#0F1115] text-white text-xs font-medium hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Tentar novamente</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start">
              <HubSidebar
                allClients={allClients}
                selectedCategory={selectedCategory}
                onSelectCategory={setSelectedCategory}
                onlyWithEvents={onlyWithEvents}
                onToggleOnlyWithEvents={() => setOnlyWithEvents((prev) => !prev)}
              />

              <div className="flex-1 min-w-0 w-full space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-[#5C6470]">
                    Eventos e marcas
                  </h2>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="text-xs font-medium text-[#5C6470] hover:text-[#0F1115] underline cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>

                {!isLoading && filteredClients.length === 0 ? (
                  <div className="rounded-2xl border border-zinc-200/80 bg-white p-10 text-center space-y-3">
                    <p className="text-sm font-medium text-[#0F1115]">
                      Nenhum resultado encontrado.
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="inline-flex items-center h-9 px-4 rounded-xl border border-zinc-200 text-xs font-medium text-[#0F1115] hover:bg-zinc-50 cursor-pointer"
                      >
                        Limpar filtros
                      </button>
                    )}
                  </div>
                ) : (
                  <ClientShowcaseGrid clients={filteredClients} isLoading={isLoading} />
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      <HubFooter onPreloadLanding={preloadLandingPage} />
    </div>
  );
}