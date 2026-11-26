import { ArrowUpRight } from "lucide-react";
import { HubClient, HubEventSummary } from "@/lib/tenant-api";
import { resolveThemeByKey } from "@/themes/registry";
import { ClientLogo } from "@/themes/brand-marks";
import { navigateWithTransition, prefetchOrigin } from "@/components/layout/domain-transition";

interface EventRow {
  client: HubClient;
  event: HubEventSummary;
}

export function RecentEventsStrip({ clients }: { clients: HubClient[] }) {
  const rows: EventRow[] = clients.flatMap((client) =>
    client.recent_events.map((event) => ({ client, event }))
  );

  if (rows.length === 0) {
    return null;
  }

  return (
    <div className="mt-10 flex flex-col items-center gap-3">
      <span className="text-xs font-medium uppercase tracking-wider text-[#6E675F]">
        Álbuns disponíveis
      </span>

      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {rows.map(({ client, event }) => {
          const theme = resolveThemeByKey(client.theme_key);
          return (
            <a
              key={`${client.id}-${event.id}`}
              href={event.url}
              onMouseEnter={() => prefetchOrigin(event.url)}
              onClick={(clickEvent) => navigateWithTransition(clickEvent, event.url, theme.canvasBg)}
              className="group inline-flex items-center gap-2.5 min-h-[44px] pl-2.5 pr-4 py-1.5 rounded-full border border-[#211E1D]/12 bg-white text-sm text-[#211E1D] hover:border-[#211E1D]/30 hover:bg-[#FCF9F2] transition-colors shadow-[0_8px_24px_-16px_rgba(33,30,29,0.22)]"
            >
              <ClientLogo
                slug={client.slug}
                logoUrl={client.branding.logo_url}
                name={client.name}
                size={26}
                preferStatic
              />
              <span className="font-medium">{event.name}</span>
              <span className="text-xs text-[#6E675F]">
                {event.photo_count.toLocaleString("pt-BR")} fotos
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#6E675F] group-hover:text-[#E6511A] transition-colors" />
            </a>
          );
        })}
      </div>
    </div>
  );
}
