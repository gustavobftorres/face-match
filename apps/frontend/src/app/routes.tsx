import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { isHubHostname } from "@/lib/host";

const HubPage = lazy(() => import("./hub/page"));
const HubSignupPage = lazy(() => import("./hub/signup/page"));
const ClientHubPage = lazy(() => import("./client/page"));
const ClientPanelPage = lazy(() => import("./client/panel/page"));
const AuthCallbackPage = lazy(() => import("./auth/callback/page"));

const onHubHost = isHubHostname();

export function AppRoutes() {
  return (
    <Suspense
      fallback={
        <div className="route-loading" role="status">
          <span>Carregando…</span>
        </div>
      }
    >
      {onHubHost ? (
        <Routes>
          <Route path="/" element={<HubPage />} />
          <Route path="/cadastro" element={<HubSignupPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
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
