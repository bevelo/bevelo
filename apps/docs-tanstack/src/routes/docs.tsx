import { sidebarComponents } from "@/components/site/sidebar";
import { docsTree } from "@/lib/section-tree";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { DocsLayout } from "fumadocs-ui/layouts/docs";

// The docs shell: fumadocs still owns the grid, the drawer and the search, while
// the page-tree nodes, the sidebar, the right rail and the top bar take the
// reference's shape. The desktop header lives in the root route, so fumadocs'
// own bar is left to narrow screens, where it carries the menu and the search.
//
// In Next this was app/docs/layout.tsx, a layout that wrapped its children. A
// route with an Outlet is the same thing here: /docs and /docs/<slug> are its
// children, so every docs page is inside the shell and no page restates it.
export const Route = createFileRoute("/docs")({
  component: DocsShell,
});

function DocsShell() {
  return (
    <DocsLayout
      tree={docsTree()}
      nav={{ title: "ui-kit", url: "/" }}
      sidebar={{ collapsible: false, components: sidebarComponents }}
    >
      <Outlet />
    </DocsLayout>
  );
}
