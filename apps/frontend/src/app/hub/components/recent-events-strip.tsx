import { ArrowUpRight, Camera } from "lucide-react";
import { HubClient, HubEventSummary } from "@/lib/tenant-api";
import { ClientBrandMark } from "@/themes/brand-marks";

interface EventRow {
  client: HubClient;
  event: HubEventSummary;
}

export function RecentEventsStrip({ clients }: { clients: HubClient[] }) {
  const rows: EventRow[] = clients.flatMap((client) =>
    client.recent_events.map((event) => ({ client, event }))
  );

  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-[#0F1115]/10 bg-white p-8 text-center">
        <p className="text-sm font-medium text-[#0F1115]">Nenhum evento publicado ainda.</p>
        <p className="mt-1 text-xs text-[#5A6070]">
          Assim que os clientes publicarem seus álbuns, eles ficarão disponíveis aqui.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {rows.map(({ client, event }) => (
        <a
          key={`${client.id}-${event.id}`}
          href={event.url}
          className="group flex items-center justify-between gap-4 rounded-2xl border border-[#0F1115]/10 bg-white p-4 sm:p-5 hover:border-[#0D9488] transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F8F9FA] border border-[#0F1115]/8">
              <ClientBrandMark themeKey={client.theme_key} size={24} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#5A6070]">{client.name}</p>
              <h3 className="text-sm sm:text-base font-semibold text-[#0F1115] truncate">
                {event.name}
              </h3>
              <div className="mt-1 flex items-center gap-3 text-xs text-[#5A6070]">
                <span className="inline-flex items-center gap-1">
                  <Camera className="h-3.5 w-3.5 text-[#0D9488]" />
                  {event.photo_count.toLocaleString("pt-BR")} fotos
                </span>
                {event.faces_count > 0 && (
                  <span className="font-mono text-[11px] text-[#6B7280]">
                    {event.faces_count.toLocaleString("pt-BR")} rostos
                  </span>
                )}
              </div>
            </div>
          </div>

          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F4F6F8] text-[#0F1115] group-hover:bg-[#0D9488] group-hover:text-white transition-colors">
            <ArrowUpRight className="h-4 w-4" />
          </span>
        </a>
      ))}
    </div>
  );
}
