import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, Instagram, Images } from "lucide-react";
import { HubClient } from "@/lib/tenant-api";
import { resolveThemeByKey } from "@/themes/registry";
import { ClientBrandMark } from "@/themes/brand-marks";
import { springs, staggerContainer, staggerItem } from "@/lib/animations";

function extractInstagramHandle(url: string | null): string | null {
  if (!url) return null;
  const cleaned = url.replace(/\/+$/, "");
  const segment = cleaned.split("/").pop();
  return segment ? `@${segment}` : null;
}

function ClientBrandBanner({ client }: { client: HubClient }) {
  const theme = resolveThemeByKey(client.theme_key);
  if (client.theme_key === "anyclub") {
    return (
      <div
        className="h-24 w-full relative overflow-hidden flex items-end px-5 pb-3"
        style={{
          background: "linear-gradient(125deg, #FF3B8B 0%, #FF6F4A 55%, #FFD23F 100%)",
        }}
      >
        <div className="flex items-center gap-2.5 bg-white/95 backdrop-blur-xs px-3 py-1.5 rounded-full shadow-xs">
          <ClientBrandMark themeKey="anyclub" size={20} />
          <span className="text-xs font-semibold tracking-wide text-[#1C1917] uppercase">ANYCLUB</span>
        </div>
      </div>
    );
  }
  if (client.theme_key === "apogee") {
    return (
      <div
        className="h-24 w-full relative overflow-hidden flex items-end px-5 pb-3"
        style={{
          backgroundColor: "#0B1020",
          backgroundImage:
            "radial-gradient(circle at 85% 20%, rgba(0, 87, 255, 0.45), transparent 55%)",
        }}
      >
        <div className="flex items-center gap-2.5 bg-[#F5F2EB] px-3 py-1.5 rounded-lg">
          <ClientBrandMark themeKey="apogee" size={20} />
          <span className="text-xs font-mono font-semibold tracking-wider text-[#0B1020] uppercase">APOGEE</span>
        </div>
      </div>
    );
  }
  if (client.theme_key === "siqui") {
    return (
      <div
        className="h-24 w-full relative overflow-hidden flex items-end px-5 pb-3"
        style={{
          background: "linear-gradient(125deg, #FCF9F2 0%, #F7B519 42%, #E6511A 78%, #6D238E 100%)",
        }}
      >
        <div className="flex items-center gap-2.5 bg-[#FCF9F2] px-3 py-1.5 rounded-full border border-[#211E1D]/15">
          <ClientBrandMark themeKey="siqui" size={20} />
          <span className="text-xs font-semibold tracking-tight text-[#211E1D]">Siqui</span>
        </div>
      </div>
    );
  }
  return (
    <div
      className="h-24 w-full relative overflow-hidden flex items-end px-5 pb-3"
      style={{ backgroundColor: theme.primary }}
    >
      <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-full">
        <ClientBrandMark themeKey={client.theme_key} size={20} />
        <span className="text-xs font-semibold text-[#0F1115]">{client.name}</span>
      </div>
    </div>
  );
}

export function ClientShowcaseGrid({
  clients,
  isLoading,
}: {
  clients: HubClient[];
  isLoading: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {[1, 2, 3].map((item) => (
          <div
            key={item}
            className="h-72 rounded-2xl border border-[#0F1115]/8 bg-white overflow-hidden animate-pulse"
          >
            <div className="h-24 bg-[#ECEFF4]" />
            <div className="p-5 space-y-3">
              <div className="h-5 w-32 bg-[#ECEFF4] rounded" />
              <div className="h-4 w-48 bg-[#F3F5F8] rounded" />
              <div className="h-10 w-full bg-[#F3F5F8] rounded-xl mt-6" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (clients.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#0F1115]/15 bg-white p-10 text-center">
        <p className="text-base font-medium text-[#0F1115]">Nenhum cliente encontrado para esse filtro.</p>
        <p className="mt-1 text-sm text-[#5A6070]">Limpe a busca para visualizar todos os espaços ativos.</p>
      </div>
    );
  }

  return (
    <motion.div
      variants={prefersReducedMotion ? undefined : staggerContainer}
      initial={prefersReducedMotion ? false : "hidden"}
      animate="visible"
      className="grid grid-cols-1 md:grid-cols-3 gap-5"
    >
      {clients.map((client) => {
        const theme = resolveThemeByKey(client.theme_key);
        const handle = extractInstagramHandle(client.instagram_url);
        const totalPhotos = client.recent_events.reduce((acc, ev) => acc + (ev.photo_count || 0), 0);

        return (
          <motion.article
            key={client.id}
            variants={prefersReducedMotion ? undefined : staggerItem}
            whileHover={prefersReducedMotion ? undefined : { y: -4 }}
            transition={springs.snappy}
            className="group flex flex-col rounded-2xl border border-[#0F1115]/10 bg-white overflow-hidden shadow-[0_12px_36px_-24px_rgba(15,17,21,0.18)] hover:border-[#0F1115]/22 transition-colors"
          >
            <ClientBrandBanner client={client} />

            <div className="flex flex-1 flex-col justify-between p-5 gap-5">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#0F1115]">
                      {client.name}
                    </h2>
                    <p className="text-xs font-mono text-[#6B7280] mt-0.5">{client.hostname}</p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium shrink-0 ${
                      client.published_event_count > 0
                        ? "bg-[#E6F7F5] text-[#0F766E]"
                        : "bg-[#F1F3F6] text-[#5A6070]"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        client.published_event_count > 0 ? "bg-[#0D9488]" : "bg-[#9CA3AF]"
                      }`}
                    />
                    {client.published_event_count}{" "}
                    {client.published_event_count === 1 ? "evento" : "eventos"}
                  </span>
                </div>

                <p className="text-sm text-[#5A6070] leading-relaxed">
                  {client.tagline || theme.defaultTagline}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[#5A6070]">
                  {handle && client.instagram_url && (
                    <a
                      href={client.instagram_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 hover:text-[#0F1115] transition-colors"
                    >
                      <Instagram className="h-3.5 w-3.5" />
                      <span>{handle}</span>
                    </a>
                  )}
                  {totalPhotos > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <Images className="h-3.5 w-3.5" />
                      <span>{totalPhotos.toLocaleString("pt-BR")} fotos</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-[#0F1115]/8">
                <a
                  href={client.url}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-[#0F1115] text-white text-sm font-medium hover:bg-[#232730] transition-colors whitespace-nowrap"
                >
                  <span>Abrir hub</span>
                  <ArrowUpRight className="h-4 w-4" />
                </a>
                <a
                  href={`${client.url}/painel`}
                  className="inline-flex items-center justify-center h-10 px-3.5 rounded-xl border border-[#0F1115]/12 text-xs font-medium text-[#5A6070] hover:text-[#0F1115] hover:bg-[#F4F6F8] transition-colors whitespace-nowrap"
                >
                  Painel
                </a>
              </div>
            </div>
          </motion.article>
        );
      })}
    </motion.div>
  );
}
