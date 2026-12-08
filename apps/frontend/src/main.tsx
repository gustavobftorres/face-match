import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import "./app/globals.css";
import { AppRoutes } from "./app/routes";
import { DomainTransitionOverlay } from "./components/layout/domain-transition-overlay";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AppRoutes />
      <DomainTransitionOverlay />
      <Toaster position="top-center" theme="light" richColors />
    </BrowserRouter>
  </StrictMode>
);
