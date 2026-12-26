import { lazy, Suspense } from "react";

const SonnerToaster = lazy(() => import("sonner").then((module) => ({ default: module.Toaster })));

export function LazyToaster() {
  return (
    <Suspense fallback={null}>
      <SonnerToaster position="top-center" theme="light" richColors />
    </Suspense>
  );
}
