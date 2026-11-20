import { createFileRoute, Outlet } from "@tanstack/react-router";

// The docs shell is a pass-through: every docs page renders the reference's
// docs grid itself (components/docs-layout.tsx), because the sidebar needs the
// page's own TOC, which only the page knows. In Next this was
// app/docs/layout.tsx; here the page component carries the whole shell so the
// sidebar, the article and the right rail share one React tree.
export const Route = createFileRoute("/docs")({
  component: () => <Outlet />,
});
