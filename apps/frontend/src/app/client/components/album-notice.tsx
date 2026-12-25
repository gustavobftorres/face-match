import { ArrowRight, Instagram, RefreshCw } from "lucide-react";
import { navigateWithTransition, prefetchOrigin } from "@/components/layout/domain-transition";
import { participantDirectoryUrl } from "@/lib/host";
import { Tenant } from "@/lib/tenant-api";
import { ClientLogo } from "@/themes/brand-marks";
import { ClientThemeConfig } from "@/themes/types";

const messages = {
  empty: {
    title: "Por enquanto, nenhum clique por aqui.",
    body: "Quando um álbum for publicado, as fotos vão aparecer aqui.",
  },
  unavailable: {
    title: "Este evento não está disponível.",
    body: "Não há outros álbuns disponíveis nesta página.",
  },
  missing: {
    title: "Página não encontrada.",
    body: "Confira se o endereço que você recebeu está correto.",
  },
  failed: {
    title: "Não conseguimos carregar as fotos.",
    body: "Confira sua conexão e tente novamente.",
  },
};

interface AlbumNoticeProps {
  tenant: Tenant | null;
  theme: ClientThemeConfig;
  reason: keyof typeof messages;
}

export function AlbumNotice({ tenant, theme, reason }: AlbumNoticeProps) {
  const directory = participantDirectoryUrl(tenant?.hub_url);
  const { title, body } = messages[reason];
  const buttonClass = `inline-flex items-center justify-center gap-2 px-6 h-12 text-sm font-semibold hover:opacity-90 ${theme.buttonRadiusClass}`;
  const buttonStyle = { backgroundColor: theme.primary, color: theme.primaryText };

  return (
    <section className="mx-auto flex max-w-xl flex-col items-center px-5 py-16 text-center sm:py-24">
      {tenant && (
        <div className="relative mb-9 flex h-28 w-28 items-center justify-center" aria-hidden>
          <div className="absolute inset-0 -rotate-12 rounded-2xl" style={{ backgroundColor: theme.accent }} />
          <div className="absolute inset-0 rotate-12 rounded-2xl" style={{ backgroundColor: theme.primary }} />
          <div
            className="relative grid size-full place-items-center rounded-2xl border shadow-md"
            style={{ backgroundColor: theme.surfaceBg, borderColor: theme.border }}
          >
            <ClientLogo slug={tenant.slug} logoUrl={tenant.branding.logo_url} size={80} />
          </div>
        </div>
      )}
      <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
      <p className="mt-4 mb-7 max-w-sm text-pretty" style={{ color: theme.inkMuted }}>{body}</p>
      {reason === "failed" ? (
        <button type="button" onClick={() => window.location.reload()} className={buttonClass} style={buttonStyle}>
          <RefreshCw size={17} /> Tentar novamente
        </button>
      ) : directory && (
        <a
          href={directory}
          onMouseEnter={() => prefetchOrigin(directory)}
          onClick={(event) => navigateWithTransition(event, directory, "#F7F8FA")}
          className={buttonClass}
          style={buttonStyle}
        >
          Explorar outros eventos <ArrowRight size={17} />
        </a>
      )}
      {tenant?.instagram_url && (
        <a
          href={tenant.instagram_url}
          target="_blank"
          rel="noreferrer"
          className="mt-5 inline-flex max-w-full items-center gap-2 text-sm font-medium hover:underline"
        >
          <Instagram className="size-4 shrink-0" />
          <span className="break-words">Acompanhe {tenant.name} no Instagram</span>
        </a>
      )}
    </section>
  );
}
