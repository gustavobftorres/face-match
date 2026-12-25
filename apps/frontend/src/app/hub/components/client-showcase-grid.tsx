import { ArrowUpRight } from "lucide-react";
import { HubClient, TenantCategory } from "@/lib/tenant-api";
import { resolveClientTheme } from "@/themes/registry";
import { ClientLogo } from "@/themes/brand-marks";
import { navigateWithTransition, prefetchOrigin } from "@/components/layout/domain-transition";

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
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {[1, 2, 3].map((item) => (
          <div
            key={item}
            className="h-52 rounded-2xl border border-zinc-200/80 bg-white p-6 animate-pulse flex flex-col items-center justify-center gap-4"
          >
            <div className="h-18 w-18 rounded-full bg-zinc-100" />
            <div className="h-4 w-24 rounded-md bg-zinc-100" />
            <div className="h-3 w-32 rounded-md bg-zinc-100" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
      {clients.map((client) => {
        const theme = resolveClientTheme(client);
        const totalPhotos = client.recent_events.reduce((acc, ev) => acc + (ev.photo_count || 0), 0);
        const categoryLabel = client.category ? CATEGORY_LABELS[client.category] : null;
        const statusLine =
          client.published_event_count > 0
            ? `${client.published_event_count} ${client.published_event_count === 1 ? "álbum" : "álbuns"}${
                totalPhotos > 0 ? ` · ${totalPhotos.toLocaleString("pt-BR")} fotos` : ""
              }`
            : "Sem álbuns disponíveis";

        return (
          <a
            key={client.id}
            href={client.url}
            onMouseEnter={() => prefetchOrigin(client.url)}
            onFocus={() => prefetchOrigin(client.url)}
            onClick={(event) => navigateWithTransition(event, client.url, theme.canvasBg)}
            className="group relative flex flex-col items-center justify-between text-center rounded-2xl border border-zinc-200/80 bg-white px-5 py-7 shadow-[0_8px_24px_-18px_rgba(15,17,21,0.16)] hover:border-zinc-300 hover:-translate-y-0.5 active:scale-[0.985] transition-all duration-150"
          >
            {categoryLabel && (
              <span className="absolute top-3.5 left-3.5 inline-flex items-center rounded-md bg-[#F7F8FA] border border-zinc-200/70 px-2 py-0.5 text-[10px] font-medium text-[#5C6470]">
                {categoryLabel}
              </span>
            )}

            <span className="absolute top-3.5 right-3.5 inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#5C6470] group-hover:text-white group-hover:bg-[#0F1115] transition-colors">
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>

            <div className="flex h-20 w-20 items-center justify-center mb-4 mt-3 transition-transform duration-200 group-hover:scale-[1.04]">
              <ClientLogo
                slug={client.slug}
                logoUrl={client.branding.logo_url}
                name={client.name}
                size={76}
                preferStatic
              />
            </div>

            <div className="space-y-1">
              <h3 className="text-base font-semibold tracking-[-0.02em] text-[#0F1115]">
                {client.name}
              </h3>
              <p
                className={`text-xs ${
                  client.published_event_count > 0 ? "text-[#0F1115]/75 font-medium" : "text-[#5C6470]"
                }`}
              >
                {statusLine}
              </p>
            </div>
          </a>
        );
      })}
    </div>
  );
}