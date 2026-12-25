import { useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import type { HubClient, TenantCategory } from "@/lib/tenant-api";
import { resolveClientTheme } from "@/themes/registry";
import { ClientLogo } from "@/themes/brand-marks";
import { navigateWithTransition, prefetchOrigin } from "@/components/layout/domain-transition";

const CATEGORY_LABELS: Record<TenantCategory, string> = {
  festas: "Festas",
  esportes: "Esportes",
  comunidades: "Comunidades",
  corporativo: "Corporativo",
};

const DIRECTORY_SHORTCUTS: { category: TenantCategory; label: string }[] = [
  { category: "festas", label: "Festas" },
  { category: "esportes", label: "Esportes" },
  { category: "comunidades", label: "Comunidades" },
];

interface LandingHubSectionProps {
  clients: HubClient[];
  isLoading: boolean;
  searchQuery: string;
  onClearSearch: () => void;
  onPreloadHub: () => void;
  visible: boolean;
  sectionRef: (node: HTMLElement | null) => void;
}

export function LandingHubSection({
  clients,
  isLoading,
  searchQuery,
  onClearSearch,
  onPreloadHub,
  visible,
  sectionRef,
}: LandingHubSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<TenantCategory | null>(null);

  const availableCategories = useMemo(() => {
    const present = new Set<TenantCategory>();
    for (const client of clients) {
      if (client.category) present.add(client.category);
    }
    return (Object.keys(CATEGORY_LABELS) as TenantCategory[]).filter((cat) => present.has(cat));
  }, [clients]);

  const filteredClients = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return clients
      .filter((client) => {
        if (selectedCategory && client.category !== selectedCategory) return false;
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
      })
      .slice(0, 6);
  }, [clients, searchQuery, selectedCategory]);

  const directoryPath = useMemo(() => {
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set("q", searchQuery.trim());
    if (selectedCategory) params.set("categoria", selectedCategory);
    const qs = params.toString();
    return qs ? `/app?${qs}` : "/app";
  }, [searchQuery, selectedCategory]);

  const showSkeleton = isLoading && clients.length === 0;
  const showPortalFallback = !isLoading && clients.length === 0;

  return (
    <section
      id="eventos"
      ref={sectionRef}
      className="eu-hub-band"
      data-visible={visible}
      aria-labelledby="eu-hub-heading"
    >
      <div className="eu-wrap">
        <div className="eu-hub-head">
          <div>
            <p className="eu-eyebrow">Eventos e marcas</p>
            <h2 id="eu-hub-heading">Escolha o evento e abra o álbum.</h2>
          </div>

          <Link
            to={directoryPath}
            viewTransition
            className="eu-button eu-button-outline"
            onMouseEnter={onPreloadHub}
            onFocus={onPreloadHub}
          >
            Ver diretório completo <ArrowUpRight size={15} />
          </Link>
        </div>

        {availableCategories.length > 1 && (
          <div className="eu-hub-tabs" role="tablist" aria-label="Filtrar eventos por categoria">
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === null}
              className={selectedCategory === null ? "eu-hub-tab is-active" : "eu-hub-tab"}
              onClick={() => setSelectedCategory(null)}
            >
              Todas <span>{clients.length}</span>
            </button>
            {availableCategories.map((category) => {
              const count = clients.filter((client) => client.category === category).length;
              const isSelected = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={isSelected ? "eu-hub-tab is-active" : "eu-hub-tab"}
                  onClick={() => setSelectedCategory(isSelected ? null : category)}
                >
                  {CATEGORY_LABELS[category]} <span>{count}</span>
                </button>
              );
            })}
          </div>
        )}

        {showSkeleton ? (
          <div className="eu-hub-grid" aria-busy="true">
            {[0, 1, 2].map((index) => (
              <div key={index} className="eu-hub-card eu-hub-skeleton" aria-hidden="true">
                <div className="eu-skel-row">
                  <div className="eu-skel-avatar" />
                  <div className="eu-skel-lines">
                    <div className="eu-skel-title" />
                    <div className="eu-skel-sub" />
                  </div>
                </div>
                <div className="eu-skel-pill" />
              </div>
            ))}
          </div>
        ) : showPortalFallback ? (
          <div className="eu-hub-portal">
            <div className="eu-hub-portal-tags">
              {DIRECTORY_SHORTCUTS.map(({ category, label }) => (
                <Link
                  key={category}
                  to={`/app?categoria=${category}`}
                  viewTransition
                  className="eu-hub-shortcut"
                  onMouseEnter={onPreloadHub}
                  onFocus={onPreloadHub}
                >
                  <span>{label}</span>
                  <ArrowUpRight size={14} />
                </Link>
              ))}
            </div>
            <Link
              to="/app"
              viewTransition
              className="eu-button"
              onMouseEnter={onPreloadHub}
              onFocus={onPreloadHub}
            >
              Abrir diretório de eventos <ArrowUpRight size={16} />
            </Link>
          </div>
        ) : filteredClients.length === 0 ? (
          <div className="eu-hub-empty">
            <p>Nenhum evento encontrado para &ldquo;{searchQuery.trim()}&rdquo;.</p>
            <div className="eu-hub-empty-actions">
              <button
                type="button"
                className="eu-button eu-button-outline"
                onClick={() => {
                  setSelectedCategory(null);
                  onClearSearch();
                }}
              >
                Limpar filtro
              </button>
              <Link
                to={directoryPath}
                viewTransition
                className="eu-button"
                onMouseEnter={onPreloadHub}
                onFocus={onPreloadHub}
              >
                Buscar no diretório <ArrowUpRight size={15} />
              </Link>
            </div>
          </div>
        ) : (
          <div className="eu-hub-grid">
            {filteredClients.map((client, index) => {
              const theme = resolveClientTheme(client);
              const totalPhotos = client.recent_events.reduce(
                (acc, event) => acc + (event.photo_count || 0),
                0,
              );
              const categoryLabel = client.category ? CATEGORY_LABELS[client.category] : null;
              const statusLine =
                client.published_event_count > 0
                  ? `${client.published_event_count} ${
                      client.published_event_count === 1 ? "álbum" : "álbuns"
                    }${totalPhotos > 0 ? ` · ${totalPhotos.toLocaleString("pt-BR")} fotos` : ""}`
                  : "Sem álbuns disponíveis";
              const latestEvent = client.recent_events[0];

              return (
                <article
                  key={client.id}
                  className="eu-hub-card"
                  style={{ "--card-index": index } as CSSProperties}
                  onMouseEnter={() => prefetchOrigin(client.url)}
                >
                  <a
                    href={client.url}
                    className="eu-hub-card-main"
                    onFocus={() => prefetchOrigin(client.url)}
                    onClick={(event) => navigateWithTransition(event, client.url, theme.canvasBg)}
                  >
                    <div className="eu-hub-card-top">
                      <div className="eu-hub-logo">
                        <ClientLogo
                          slug={client.slug}
                          logoUrl={client.branding.logo_url}
                          name={client.name}
                          size={48}
                          preferStatic
                        />
                      </div>
                      <div className="eu-hub-meta">
                        <div className="eu-hub-title-row">
                          <h3>{client.name}</h3>
                          {categoryLabel && <span className="eu-hub-cat">{categoryLabel}</span>}
                        </div>
                        <p className={client.published_event_count > 0 ? "is-live" : ""}>
                          {statusLine}
                        </p>
                      </div>
                      <span className="eu-hub-arrow" aria-hidden="true">
                        <ArrowUpRight size={15} />
                      </span>
                    </div>
                  </a>

                  {latestEvent && (
                    <a
                      href={latestEvent.url}
                      className="eu-hub-event-chip"
                      onFocus={() => prefetchOrigin(latestEvent.url)}
                      onClick={(event) =>
                        navigateWithTransition(event, latestEvent.url, theme.canvasBg)
                      }
                    >
                      <span className="eu-hub-event-dot" aria-hidden="true" />
                      <span className="eu-hub-event-name">{latestEvent.name}</span>
                      <ArrowUpRight size={13} />
                    </a>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
