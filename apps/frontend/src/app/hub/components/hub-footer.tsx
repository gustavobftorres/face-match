import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowUpRight, Check, Copy, Mail, ShieldCheck } from "lucide-react";
import { EuakiMark } from "@/themes/brand-marks";

export const CONTACT_EMAIL = "euakicontato@gmail.com";
export const CONTACT_SUBJECT = "Contato — euaki";
export const CONTACT_MAILTO = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(CONTACT_SUBJECT)}`;
export const CONTACT_GMAIL_URL = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(CONTACT_EMAIL)}&su=${encodeURIComponent(CONTACT_SUBJECT)}`;

interface HubFooterProps {
  onPreloadHub?: () => void;
  onPreloadLanding?: () => void;
}

export function HubFooter({ onPreloadHub, onPreloadLanding }: HubFooterProps) {
  const { pathname } = useLocation();
  const isLanding = pathname === "/";
  const isDirectory = pathname === "/app";
  const currentYear = new Date().getFullYear();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const scrollToClients = () => {
    const target = document.getElementById("clientes");
    if (target) {
      target.scrollIntoView({ behavior: "smooth" });
    } else {
      scrollToTop();
    }
  };

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <footer className="border-t border-zinc-200/80 bg-white text-[#0F1115]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 sm:py-12 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 sm:gap-10">
          <div className="md:col-span-5 space-y-3.5">
            <Link
              to="/"
              viewTransition={!isLanding}
              onClick={isLanding ? scrollToTop : undefined}
              onMouseEnter={!isLanding ? onPreloadLanding : undefined}
              className="inline-flex items-center gap-2.5 text-[#0F1115] hover:opacity-80 transition-opacity"
            >
              <EuakiMark size={24} />
              <span className="text-base font-semibold tracking-[-0.03em]">euaki</span>
            </Link>

            <p className="text-xs sm:text-[13px] leading-relaxed text-[#5C6470] max-w-sm">
              Encontre suas fotos de festas, corridas e eventos em segundos usando apenas uma selfie — sem login obrigatório e sem precisar olhar o álbum inteiro.
            </p>

            <div className="inline-flex items-start gap-2 rounded-xl border border-zinc-200/80 bg-[#F7F8FA] px-3 py-2 text-[11.5px] leading-snug text-[#5C6470] max-w-sm">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#0F1115] mt-0.5" />
              <span>
                Privacidade (LGPD): sua selfie é usada apenas durante a busca e nunca fica armazenada.
              </span>
            </div>
          </div>

          <div className="md:col-span-3 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5C6470]">
              Navegação
            </p>
            <nav aria-label="Navegação do rodapé" className="flex flex-col items-start gap-2.5 text-sm">
              {isLanding ? (
                <button
                  type="button"
                  onClick={scrollToTop}
                  className="font-medium text-[#0F1115] hover:opacity-70 transition-opacity cursor-pointer"
                >
                  Página inicial
                </button>
              ) : (
                <Link
                  to="/"
                  viewTransition
                  onMouseEnter={onPreloadLanding}
                  onFocus={onPreloadLanding}
                  className="font-medium text-[#0F1115] hover:opacity-70 transition-opacity"
                >
                  Página inicial
                </Link>
              )}

              {isDirectory ? (
                <button
                  type="button"
                  onClick={scrollToClients}
                  className="font-medium text-[#0F1115] hover:opacity-70 transition-opacity cursor-pointer"
                >
                  Hub
                </button>
              ) : (
                <Link
                  to="/app"
                  viewTransition
                  onMouseEnter={onPreloadHub}
                  onFocus={onPreloadHub}
                  className="font-medium text-[#0F1115] hover:opacity-70 transition-opacity"
                >
                  Hub
                </Link>
              )}
            </nav>
          </div>

          <div className="md:col-span-4 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5C6470]">
              Contato
            </p>
            <p className="text-xs sm:text-[13px] leading-relaxed text-[#5C6470]">
              Dúvidas, suporte, solicitações de privacidade ou proposta para levar a euaki ao seu evento:
            </p>

            <div className="space-y-2.5 pt-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={CONTACT_MAILTO}
                  className="inline-flex items-center gap-2 text-xs sm:text-[13px] font-mono font-medium text-[#0F1115] underline underline-offset-4 decoration-zinc-300 hover:decoration-[#0F1115] transition-colors"
                >
                  <Mail className="h-3.5 w-3.5 text-[#5C6470] shrink-0" />
                  <span>{CONTACT_EMAIL}</span>
                </a>

                <button
                  type="button"
                  onClick={() => void copyEmail()}
                  aria-label="Copiar endereço de e-mail"
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-zinc-200 bg-[#F7F8FA] text-[11.5px] font-medium text-[#0F1115] hover:border-zinc-300 hover:bg-zinc-100 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-700" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3 text-[#5C6470]" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>

              <div>
                <a
                  href={CONTACT_GMAIL_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#5C6470] hover:text-[#0F1115] transition-colors"
                >
                  <span>Abrir direto no Gmail</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#5C6470]">
          <span>© {currentYear} euaki · Todos os direitos reservados</span>
          <span>Florianópolis, SC · Brasil</span>
        </div>
      </div>
    </footer>
  );
}
