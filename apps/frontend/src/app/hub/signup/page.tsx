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
    <div className="min-h-[100dvh] flex flex-col bg-[#FCF9F2] text-[#211E1D]">
      <HubHeader />

      <main className="flex-1 w-full py-12 sm:py-16 px-4 sm:px-6">
        <div className="mx-auto max-w-lg">
          {created ? (
            <div className="rounded-[28px] border border-[#211E1D]/10 bg-white p-8 sm:p-10 shadow-[0_24px_70px_-34px_rgba(33,30,29,0.16)] space-y-6 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#DCFCE7] text-[#166534]">
                <CheckCircle2 className="h-7 w-7" />
              </div>

              <div className="space-y-2">
                <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#211E1D]">
                  Espaço criado para {created.name}
                </h1>
                <p className="text-sm text-[#6E675F]">
                  Seu subdomínio já está ativo. Entre no painel com o e-mail e a senha cadastrados para personalizar sua marca e publicar seu primeiro álbum.
                </p>
              </div>

              <div className="rounded-2xl border border-[#211E1D]/10 bg-[#FCF9F2] p-4 space-y-1 text-left">
                <p className="text-[11px] uppercase tracking-wider text-[#6E675F]">
                  Endereço da sua vitrine
                </p>
                <p className="text-sm font-mono font-medium text-[#211E1D] break-all">
                  {created.url}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <a
                  href={created.panel_url}
                  className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-full bg-[#211E1D] text-[#FCF9F2] text-sm font-medium hover:bg-[#383331] transition-colors"
                >
                  <span>Acessar meu painel</span>
                  <ArrowUpRight className="h-4 w-4" />
                </a>
                <a
                  href={created.url}
                  className="inline-flex items-center justify-center h-11 px-5 rounded-full border border-[#211E1D]/15 text-sm font-medium text-[#211E1D] hover:border-[#211E1D]/35 transition-colors"
                >
                  Abrir vitrine
                </a>
              </div>
            </div>
          ) : (
            <div className="rounded-[28px] border border-[#211E1D]/10 bg-white p-6 sm:p-9 shadow-[0_24px_70px_-34px_rgba(33,30,29,0.16)] space-y-6">
              <div className="space-y-1.5">
                <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#211E1D]">
                  Crie seu espaço no Face Match
                </h1>
                <p className="text-sm text-[#6E675F]">
                  Subdomínio próprio, identidade visual personalizável, galerias gratuitas ou pagas com busca facial.
                </p>
              </div>

              <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="signup-name" className="block text-xs font-medium text-[#211E1D]">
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
                    className="w-full h-11 px-3.5 rounded-xl border border-[#211E1D]/15 bg-[#FCF9F2] text-sm text-[#211E1D]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-slug" className="block text-xs font-medium text-[#211E1D]">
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
                    className="w-full h-11 px-3.5 rounded-xl border border-[#211E1D]/15 bg-[#FCF9F2] text-sm font-mono text-[#211E1D]"
                  />
                  <p className="text-[11px] font-mono text-[#6E675F]">
                    Endereço: {previewSlug}.{baseDomain}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-category" className="block text-xs font-medium text-[#211E1D]">
                    Categoria principal
                  </label>
                  <select
                    id="signup-category"
                    value={category}
                    onChange={(event) => setCategory(event.target.value as TenantCategory)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#211E1D]/15 bg-[#FCF9F2] text-sm text-[#211E1D]"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-email" className="block text-xs font-medium text-[#211E1D]">
                    E-mail do administrador
                  </label>
                  <input
                    id="signup-email"
                    type="email"
                    required
                    value={ownerEmail}
                    onChange={(event) => setOwnerEmail(event.target.value)}
                    placeholder="voce@suamarca.com.br"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#211E1D]/15 bg-[#FCF9F2] text-sm text-[#211E1D]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-password" className="block text-xs font-medium text-[#211E1D]">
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
                    className="w-full h-11 px-3.5 rounded-xl border border-[#211E1D]/15 bg-[#FCF9F2] text-sm text-[#211E1D]"
                  />
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-[#211E1D]/10 bg-[#FCF9F2] p-3 text-xs text-[#6E675F] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={listedOnHub}
                    onChange={(event) => setListedOnHub(event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#211E1D]"
                  />
                  <span>
                    Exibir minha marca e álbuns publicados na vitrine pública do Hub Face Match. (Desmarque para acesso apenas por link direto.)
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 h-11 px-5 rounded-full bg-[#211E1D] text-[#FCF9F2] text-sm font-medium hover:bg-[#383331] transition-colors disabled:opacity-50 cursor-pointer"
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