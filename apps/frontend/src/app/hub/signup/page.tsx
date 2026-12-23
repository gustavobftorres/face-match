import { FormEvent, useEffect, useState } from "react";
import { ArrowUpRight, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  ApiError,
  HubSignupResponse,
  signupHubTenant,
  TenantCategory,
} from "@/lib/tenant-api";
import { HubHeader } from "../components/hub-header";
import { HubFooter } from "../components/hub-footer";

const CATEGORY_OPTIONS: { value: TenantCategory; label: string }[] = [
  { value: "festas", label: "Festas & Eventos" },
  { value: "esportes", label: "Esportes & Corridas" },
  { value: "comunidades", label: "Comunidades & Encontros" },
  { value: "corporativo", label: "Corporativo & Conferências" },
];

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function previewBaseDomain(): string {
  if (typeof window === "undefined") return "localhost:3000";
  const host = window.location.hostname.toLowerCase();
  const port = window.location.port ? `:${window.location.port}` : "";
  if (host === "localhost" || host === "127.0.0.1") {
    return `localhost${port}`;
  }
  const clean = host.startsWith("www.") ? host.slice(4) : host;
  return `${clean}${port}`;
}

export default function HubSignupPage() {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [category, setCategory] = useState<TenantCategory>("festas");
  const [listedOnHub, setListedOnHub] = useState(true);
  const [ownerEmail, setOwnerEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<HubSignupResponse | null>(null);

  useEffect(() => {
    document.title = "Criar espaço · Face Match";
  }, []);

  const baseDomain = previewBaseDomain();
  const previewSlug = slug.trim() || "sua-marca";

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await signupHubTenant({
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
        owner_email: ownerEmail.trim().toLowerCase(),
        password,
        category,
        listed_on_hub: listedOnHub,
      });
      setCreated(result);
      toast.success("Espaço criado com sucesso!");
    } catch (error) {
      if (error instanceof ApiError) {
        toast.error(error.message);
      } else {
        toast.error("Não foi possível criar seu espaço agora.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#F7F8FA] text-[#0F1115]">
      <HubHeader />

      <main className="flex-1 w-full py-12 sm:py-16 px-4 sm:px-6">
        <div className="mx-auto max-w-lg">
          {created ? (
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-8 sm:p-10 shadow-[0_12px_36px_-22px_rgba(15,17,21,0.18)] space-y-6 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#DCFCE7] text-[#166534]">
                <CheckCircle2 className="h-7 w-7" />
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#0F1115]">
                  Espaço criado para {created.name}
                </h1>
                <p className="text-sm text-[#5C6470]">
                  Seu subdomínio já está ativo. Entre no painel com o e-mail e a senha cadastrados para personalizar sua marca e publicar seu primeiro álbum.
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-[#F7F8FA] p-4 space-y-1 text-left">
                <p className="text-[11px] uppercase tracking-wider text-[#5C6470]">
                  Endereço da sua vitrine
                </p>
                <p className="text-sm font-mono font-medium text-[#0F1115] break-all">
                  {created.url}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <a
                  href={created.panel_url}
                  className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-xl bg-[#0F1115] text-white text-sm font-medium hover:bg-zinc-800 transition-colors"
                >
                  <span>Acessar meu painel</span>
                  <ArrowUpRight className="h-4 w-4" />
                </a>
                <a
                  href={created.url}
                  className="inline-flex items-center justify-center h-11 px-5 rounded-xl border border-zinc-200 text-sm font-medium text-[#0F1115] hover:bg-zinc-50 transition-colors"
                >
                  Abrir vitrine
                </a>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-6 sm:p-9 shadow-[0_12px_36px_-22px_rgba(15,17,21,0.18)] space-y-6">
              <div className="space-y-1.5">
                <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#0F1115]">
                  Crie seu espaço no Face Match
                </h1>
                <p className="text-sm text-[#5C6470]">
                  Subdomínio próprio, identidade visual personalizável e galerias gratuitas ou pagas.
                </p>
              </div>

              <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="signup-name" className="block text-xs font-medium text-[#0F1115]">
                    Nome da marca, produtora ou fotógrafo
                  </label>
                  <input
                    id="signup-name"
                    required
                    minLength={2}
                    maxLength={120}
                    value={name}
                    onChange={(event) => {
                      const next = event.target.value;
                      setName(next);
                      if (!slugTouched) setSlug(slugify(next));
                    }}
                    placeholder="Ex.: Ilha Run Fotos"
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-200 bg-[#F7F8FA] text-sm text-[#0F1115] focus:bg-white focus:outline-none focus:border-[#0F1115]/40"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-slug" className="block text-xs font-medium text-[#0F1115]">
                    Subdomínio (slug)
                  </label>
                  <input
                    id="signup-slug"
                    required
                    minLength={3}
                    maxLength={40}
                    pattern="[a-z0-9]+(-[a-z0-9]+)*"
                    title="Use letras minúsculas, números e hífens"
                    value={slug}
                    onChange={(event) => {
                      setSlugTouched(true);
                      setSlug(event.target.value.toLowerCase());
                    }}
                    placeholder="ilha-run-fotos"
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-200 bg-[#F7F8FA] text-sm font-mono text-[#0F1115] focus:bg-white focus:outline-none focus:border-[#0F1115]/40"
                  />
                  <p className="text-[11px] font-mono text-[#5C6470]">
                    Endereço: {previewSlug}.{baseDomain}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-category" className="block text-xs font-medium text-[#0F1115]">
                    Categoria principal
                  </label>
                  <select
                    id="signup-category"
                    value={category}
                    onChange={(event) => setCategory(event.target.value as TenantCategory)}
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-200 bg-[#F7F8FA] text-sm text-[#0F1115] focus:bg-white focus:outline-none focus:border-[#0F1115]/40"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-email" className="block text-xs font-medium text-[#0F1115]">
                    E-mail do administrador
                  </label>
                  <input
                    id="signup-email"
                    type="email"
                    required
                    value={ownerEmail}
                    onChange={(event) => setOwnerEmail(event.target.value)}
                    placeholder="voce@suamarca.com.br"
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-200 bg-[#F7F8FA] text-sm text-[#0F1115] focus:bg-white focus:outline-none focus:border-[#0F1115]/40"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-password" className="block text-xs font-medium text-[#0F1115]">
                    Senha de acesso (mínimo 8 caracteres)
                  </label>
                  <input
                    id="signup-password"
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="••••••••"
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-200 bg-[#F7F8FA] text-sm text-[#0F1115] focus:bg-white focus:outline-none focus:border-[#0F1115]/40"
                  />
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-zinc-200 bg-[#F7F8FA] p-3 text-xs text-[#5C6470] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={listedOnHub}
                    onChange={(event) => setListedOnHub(event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#0F1115]"
                  />
                  <span>
                    Exibir minha marca e álbuns publicados na vitrine pública do Hub Face Match. (Desmarque para acesso apenas por link direto.)
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#0F1115] text-white text-sm font-medium hover:bg-zinc-800 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{busy ? "Criando espaço..." : "Criar meu espaço"}</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </main>

      <HubFooter />
    </div>
  );
}