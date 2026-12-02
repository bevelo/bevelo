import { DocsLayout } from "@/components/docs-layout";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import * as React from "react";

// The docs shell stays mounted across /docs and /docs/* transitions so clicking
// in the sidebar preserves scroll state and never remounts the navigation tree.
export const Route = createFileRoute("/docs")({
  component: DocsShell,
});

function DocsShell() {
  return (
    <DocsLayout>
      <React.Suspense fallback={<div className="min-w-0 flex-1" />}>
        <Outlet />
      </React.Suspense>
    </DocsLayout>
  );
}
