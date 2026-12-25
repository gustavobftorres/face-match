import {
  ArrowUpRight,
  Briefcase,
  Footprints,
  LayoutGrid,
  PartyPopper,
  Sparkles,
  Users,
} from "lucide-react";
import { HubClient, TenantCategory } from "@/lib/tenant-api";
import { resolveClientTheme } from "@/themes/registry";
import { ClientLogo } from "@/themes/brand-marks";
import { navigateWithTransition, prefetchOrigin } from "@/components/layout/domain-transition";

const CATEGORY_ITEMS: {
  value: TenantCategory | null;
  label: string;
  Icon: typeof LayoutGrid;
}[] = [
  { value: null, label: "Todas", Icon: LayoutGrid },
  { value: "festas", label: "Festas", Icon: PartyPopper },
  { value: "esportes", label: "Esportes", Icon: Footprints },
  { value: "comunidades", label: "Comunidades", Icon: Users },
  { value: "corporativo", label: "Corporativo", Icon: Briefcase },
];

interface HubSidebarProps {
  allClients: HubClient[];
  selectedCategory: TenantCategory | null;
  onSelectCategory: (category: TenantCategory | null) => void;
  onlyWithEvents: boolean;
  onToggleOnlyWithEvents: () => void;
}

export function HubSidebar({
  allClients,
  selectedCategory,
  onSelectCategory,
  onlyWithEvents,
  onToggleOnlyWithEvents,
}: HubSidebarProps) {
  const countFor = (cat: TenantCategory | null) =>
    cat === null
      ? allClients.length
      : allClients.filter((client) => client.category === cat).length;

  const suggestedClients = [...allClients]
    .sort((a, b) => (b.published_event_count || 0) - (a.published_event_count || 0))
    .slice(0, 5);

  return (
    <>
      <div className="lg:hidden space-y-3 w-full">
        <div
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
          role="tablist"
          aria-label="Categorias"
        >
          {CATEGORY_ITEMS.map(({ value, label, Icon }) => {
            const active = selectedCategory === value;
            return (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectCategory(value)}
                className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                  active
                    ? "bg-[#0F1115] text-white"
                    : "bg-white border border-zinc-200 text-[#0F1115]/80 hover:border-zinc-300"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                <span className="opacity-65">{countFor(value)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <aside className="hidden lg:block w-64 shrink-0">
        <div className="sticky top-22 space-y-4">
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-[0_8px_24px_-18px_rgba(15,17,21,0.16)] space-y-3">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[#5C6470]">
              Categorias
            </p>
            <nav className="space-y-1" aria-label="Categorias">
              {CATEGORY_ITEMS.map(({ value, label, Icon }) => {
                const active = selectedCategory === value;
                const count = countFor(value);
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => onSelectCategory(value)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-[#0F1115] text-white"
                        : "text-[#0F1115]/85 hover:bg-[#F7F8FA]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{label}</span>
                    </span>
                    <span
                      className={`text-xs tabular-nums ${
                        active ? "text-white/70" : "text-[#5C6470]"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="pt-2.5 border-t border-zinc-100">
              <label className="flex items-center justify-between gap-2 px-2 py-1 text-xs text-[#0F1115] cursor-pointer">
                <span>Só com fotos disponíveis</span>
                <input
                  type="checkbox"
                  checked={onlyWithEvents}
                  onChange={onToggleOnlyWithEvents}
                  className="h-4 w-4 rounded accent-[#0F1115]"
                />
              </label>
            </div>
          </div>

          {suggestedClients.length > 0 && (
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-[0_8px_24px_-18px_rgba(15,17,21,0.16)] space-y-3">
              <div className="flex items-center gap-1.5 px-2">
                <Sparkles className="h-3.5 w-3.5 text-[#FF4D1C]" />
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6470]">
                  Sugestões
                </p>
              </div>

              <div className="space-y-1">
                {suggestedClients.map((client) => {
                  const theme = resolveClientTheme(client);
                  const subtitle =
                    client.published_event_count > 0
                      ? `${client.published_event_count} ${
                          client.published_event_count === 1 ? "álbum" : "álbuns"
                        }`
                      : "Sem álbuns disponíveis";
                  return (
                    <a
                      key={client.id}
                      href={client.url}
                      onMouseEnter={() => prefetchOrigin(client.url)}
                      onClick={(clickEvent) => navigateWithTransition(clickEvent, client.url, theme.canvasBg)}
                      className="group flex items-center gap-2.5 rounded-xl p-2 hover:bg-[#F7F8FA] transition-colors"
                    >
                      <ClientLogo
                        slug={client.slug}
                        logoUrl={client.branding.logo_url}
                        name={client.name}
                        size={32}
                        preferStatic
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[#0F1115] truncate">
                          {client.name}
                        </p>
                        <p className="text-[11px] text-[#5C6470]">
                          {subtitle}
                        </p>
                      </div>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#5C6470] group-hover:text-[#0F1115] transition-colors" />
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}