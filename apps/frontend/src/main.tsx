import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./app/globals.css";
import { AppRoutes } from "./app/routes";
import { DomainTransitionOverlay } from "./components/layout/domain-transition-overlay";
import { LazyToaster } from "./components/layout/lazy-toaster";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AppRoutes />
      <DomainTransitionOverlay />
      <LazyToaster />
    </BrowserRouter>
  </StrictMode>
);
