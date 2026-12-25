import { lazy, Suspense, useLayoutEffect } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { isHubHostname } from "@/lib/host";

const HubPage = lazy(() => import("./hub/page"));
const LandingPage = lazy(() => import("./hub/landing"));
const HubSignupPage = lazy(() => import("./hub/signup/page"));
const ClientHubPage = lazy(() => import("./client/page"));
const ClientPanelPage = lazy(() => import("./client/panel/page"));
const AuthCallbackPage = lazy(() => import("./auth/callback/page"));

const onHubHost = isHubHostname();

function HubScroll() {
  const { pathname, hash } = useLocation();

  useLayoutEffect(() => {
    const target = hash && document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView({ behavior: "instant" });
    else window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname, hash]);

  return null;
}

export function AppRoutes() {
  return (
    <Suspense
      fallback={
        <div className="route-loading" role="status">
          <span>Carregando…</span>
        </div>
      }
    >
      {onHubHost && <HubScroll />}
      {onHubHost ? (
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/app" element={<HubPage />} />
          <Route path="/cadastro" element={<HubSignupPage />} />
          <Route
            path="*"
            element={
              <main className="grid min-h-dvh place-content-center gap-4 bg-[#F7F8FA] px-6 text-center text-[#0F1115]">
                <title>Página não encontrada | Euaki</title>
                <p className="font-mono text-sm">404</p>
                <h1 className="text-3xl font-bold tracking-tight">Página não encontrada</h1>
                <Link to="/app" className="justify-self-center rounded-full bg-[#FF4D1C] px-5 py-3 font-semibold">
                  Buscar minhas fotos
                </Link>
              </main>
            }
          />
        </Routes>
      ) : (
        <Routes>
          <Route path="/" element={<ClientHubPage />} />
          <Route path="/eventos/:eventSlug" element={<ClientHubPage />} />
          <Route path="/painel" element={<ClientPanelPage />} />
          <Route path="/manage" element={<ClientPanelPage />} />
          <Route path="/admin" element={<Navigate to="/painel" replace />} />
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </Suspense>
  );
}
