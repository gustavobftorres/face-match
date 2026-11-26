import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { RefreshCw } from "lucide-react";
import { getHubClients, HubClient } from "@/lib/tenant-api";
import { HubHeader } from "./components/hub-header";
import { HubHero } from "./components/hub-hero";
import { ClientShowcaseGrid } from "./components/client-showcase-grid";
import { RecentEventsStrip } from "./components/recent-events-strip";

export default function HubPage() {
  const prefersReducedMotion = useReducedMotion();
  const [clients, setClients] = useState<HubClient[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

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
    document.title = "Face Match";
    void loadClients();
  }, [loadClients]);

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="min-h-[100dvh] flex flex-col bg-[#FCF9F2] text-[#211E1D]"
    >
      <HubHeader />

      <main className="flex-1 w-full pb-20">
        <HubHero />

        <section className="mx-auto max-w-4xl px-4 sm:px-6">
          {hasError ? (
            <div className="rounded-[28px] border border-[#211E1D]/10 bg-white p-8 text-center">
              <p className="text-sm font-medium text-[#211E1D]">
                Não foi possível carregar os clientes agora.
              </p>
              <button
                type="button"
                onClick={() => void loadClients()}
                className="mt-4 inline-flex items-center gap-2 h-10 px-5 rounded-full bg-[#211E1D] text-[#FCF9F2] text-xs font-medium hover:bg-[#383331] transition-colors cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Tentar novamente</span>
              </button>
            </div>
          ) : (
            <>
              <ClientShowcaseGrid clients={clients} isLoading={isLoading} />
              <RecentEventsStrip clients={clients} />
            </>
          )}
        </section>
      </main>

      <footer className="py-8 text-center text-xs text-[#6E675F]">
        Face Match
      </footer>
    </motion.div>
  );
}
