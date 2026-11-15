import { sidebarComponents } from "@/components/site/sidebar";
import { docsTree } from "@/lib/section-tree";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import type { ReactNode } from "react";

// The docs shell: fumadocs still owns the grid, the drawer and the search, while
// the page-tree nodes, the sidebar, the right rail and the top bar take the
// reference's shape. The desktop header lives in the root layout, so fumadocs'
// own bar is left to narrow screens, where it carries the menu and the search.
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsLayout
      tree={docsTree()}
      nav={{ title: "ui-kit", url: "/" }}
      sidebar={{ collapsible: false, components: sidebarComponents }}
    >
      {children}
    </DocsLayout>
  );
}
