import { motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { HubClient, TenantCategory } from "@/lib/tenant-api";
import { resolveClientTheme } from "@/themes/registry";
import { ClientLogo } from "@/themes/brand-marks";
import { navigateWithTransition, prefetchOrigin } from "@/components/layout/domain-transition";
import { springs, staggerContainer, staggerItem } from "@/lib/animations";

const CATEGORY_LABELS: Record<TenantCategory, string> = {
  festas: "Festas",
  esportes: "Esportes",
  comunidades: "Comunidades",
  corporativo: "Corporativo",
};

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
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5">
        {[1, 2, 3].map((item) => (
          <div
            key={item}
            className="h-56 rounded-[28px] border border-[#211E1D]/8 bg-white p-7 animate-pulse flex flex-col items-center justify-center gap-4"
          >
            <div className="h-20 w-20 rounded-full bg-[#F4EFE3]" />
            <div className="h-5 w-24 rounded-full bg-[#F4EFE3]" />
            <div className="h-3.5 w-32 rounded-full bg-[#F8F4EC]" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <motion.div
      variants={prefersReducedMotion ? undefined : staggerContainer}
      initial={prefersReducedMotion ? false : "hidden"}
      animate="visible"
      className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5"
    >
      {clients.map((client) => {
        const theme = resolveClientTheme(client);
        const totalPhotos = client.recent_events.reduce((acc, ev) => acc + (ev.photo_count || 0), 0);
        const categoryLabel = client.category ? CATEGORY_LABELS[client.category] : null;
        const statusLine =
          client.published_event_count > 0
            ? `${client.published_event_count} ${client.published_event_count === 1 ? "álbum" : "álbuns"}${
                totalPhotos > 0 ? ` · ${totalPhotos.toLocaleString("pt-BR")} fotos` : ""
              }`
            : "Em breve";

        return (
          <motion.a
            key={client.id}
            href={client.url}
            variants={prefersReducedMotion ? undefined : staggerItem}
            whileHover={prefersReducedMotion ? undefined : { y: -4 }}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
            transition={springs.snappy}
            onMouseEnter={() => prefetchOrigin(client.url)}
            onFocus={() => prefetchOrigin(client.url)}
            onClick={(event) => navigateWithTransition(event, client.url, theme.canvasBg)}
            className="group relative flex flex-col items-center justify-between text-center rounded-[28px] border border-[#211E1D]/10 bg-white px-6 py-8 shadow-[0_24px_70px_-34px_rgba(33,30,29,0.16)] hover:border-[#211E1D]/24 transition-colors"
          >
            {categoryLabel && (
              <span className="absolute top-4 left-4 inline-flex items-center rounded-full bg-[#FCF9F2] border border-[#211E1D]/10 px-2.5 py-0.5 text-[10px] font-medium text-[#6E675F]">
                {categoryLabel}
              </span>
            )}

            <span className="absolute top-4 right-4 inline-flex h-8 w-8 items-center justify-center rounded-full text-[#6E675F] group-hover:text-[#211E1D] group-hover:bg-[#FCF9F2] transition-colors">
              <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>

            <div className="flex h-24 w-24 items-center justify-center mb-4 mt-2 transition-transform duration-200 group-hover:scale-[1.04]">
              <ClientLogo
                slug={client.slug}
                logoUrl={client.branding.logo_url}
                name={client.name}
                size={84}
                preferStatic
              />
            </div>

            <div className="space-y-1">
              <h2 className="text-lg font-medium tracking-[-0.02em] text-[#211E1D]">
                {client.name}
              </h2>
              <p
                className={`text-xs ${
                  client.published_event_count > 0 ? "text-[#211E1D]/75 font-medium" : "text-[#6E675F]"
                }`}
              >
                {statusLine}
              </p>
            </div>
          </motion.a>
        );
      })}
    </motion.div>
  );
}
