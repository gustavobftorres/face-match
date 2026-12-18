import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { getHubClients, HubClient, TenantCategory } from "@/lib/tenant-api";
import { HubHeader } from "./components/hub-header";
import { HubHero } from "./components/hub-hero";
import { HubFooter } from "./components/hub-footer";
import { ClientShowcaseGrid } from "./components/client-showcase-grid";
import { RecentEventsStrip } from "./components/recent-events-strip";

const CATEGORY_FILTERS: { value: TenantCategory | null; label: string }[] = [
  { value: null, label: "Todos" },
  { value: "festas", label: "Festas" },
  { value: "esportes", label: "Esportes" },
  { value: "comunidades", label: "Comunidades" },
  { value: "corporativo", label: "Corporativo" },
];

export default function HubPage() {
  const [clients, setClients] = useState<HubClient[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<TenantCategory | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  const loadClients = useCallback(async (category: TenantCategory | null) => {
    setIsLoading(true);
    setHasError(false);
    try {
      const data = await getHubClients(category);
      setClients(data.clients);
    } catch {
      setHasError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = "Face Match";
    void loadClients(selectedCategory);
  }, [loadClients, selectedCategory]);

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#FCF9F2] text-[#211E1D]">
      <HubHeader />

      <main className="flex-1 w-full pb-20">
        <HubHero />

        <section className="mx-auto max-w-4xl px-4 sm:px-6 space-y-6">
          <div className="flex flex-wrap items-center justify-center gap-2" role="tablist" aria-label="Filtrar por categoria">
            {CATEGORY_FILTERS.map((item) => {
              const active = selectedCategory === item.value;
              return (
                <button
                  key={item.label}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(item.value)}
                  className={`h-9 px-4 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-[#211E1D] text-[#FCF9F2]"
                      : "bg-white border border-[#211E1D]/12 text-[#211E1D]/80 hover:border-[#211E1D]/30"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {hasError ? (
            <div className="rounded-[28px] border border-[#211E1D]/10 bg-white p-8 text-center">
              <p className="text-sm font-medium text-[#211E1D]">
                Não foi possível carregar os clientes agora.
              </p>
              <button
                type="button"
                onClick={() => void loadClients(selectedCategory)}
                className="mt-4 inline-flex items-center gap-2 h-10 px-5 rounded-full bg-[#211E1D] text-[#FCF9F2] text-xs font-medium hover:bg-[#383331] transition-colors cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Tentar novamente</span>
              </button>
            </div>
          ) : !isLoading && clients.length === 0 ? (
            <div className="rounded-[28px] border border-[#211E1D]/10 bg-white p-10 text-center space-y-3">
              <p className="text-sm font-medium text-[#211E1D]">
                Nenhum cliente listado nesta categoria ainda.
              </p>
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  className="inline-flex items-center h-9 px-4 rounded-full border border-[#211E1D]/15 text-xs font-medium text-[#211E1D] hover:border-[#211E1D]/35 cursor-pointer"
                >
                  Ver todos os clientes
                </button>
              )}
            </div>
          ) : (
            <>
              <ClientShowcaseGrid clients={clients} isLoading={isLoading} />
              <RecentEventsStrip clients={clients} />
            </>
          )}
        </section>
      </main>

      <HubFooter />
    </div>
  );
}
