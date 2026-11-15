import { source } from "@/lib/source";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import type { ReactNode } from "react";

// Ported from apps/docs/app/docs/[section]/layout.tsx and
// components/docs-layout.tsx in the reference: the sidebar is fumadocs' page
// tree over the content folder, so a page file is a sidebar entry.
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsLayout
      tree={source.getPageTree()}
      nav={{ title: "ui-kit", url: "/" }}
    >
      {children}
    </DocsLayout>
  );
}
