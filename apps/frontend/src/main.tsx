import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import "./app/globals.css";
import { isHubHostname } from "./lib/host";
import { DomainTransitionOverlay } from "./components/layout/domain-transition-overlay";
import HubPage from "./app/hub/page";
import ClientHubPage from "./app/client/page";
import ClientPanelPage from "./app/client/panel/page";
import AuthCallbackPage from "./app/auth/callback/page";

const onHubHost = isHubHostname();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      {onHubHost ? (
        <Routes>
          <Route path="/" element={<HubPage />} />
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
      <DomainTransitionOverlay />
      <Toaster position="top-center" theme="light" richColors />
    </BrowserRouter>
  </StrictMode>
);
