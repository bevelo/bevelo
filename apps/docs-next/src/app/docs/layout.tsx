import { docsTree } from "@/lib/section-tree";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import type { ReactNode } from "react";

// Ported from apps/docs/app/docs/[section]/layout.tsx and
// components/docs-layout.tsx in the reference: the sidebar is fumadocs' page
// tree over the content folder, with the components grouped into families by
// lib/section-tree.ts, so a page file is still the only thing that adds an entry.
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsLayout
      tree={docsTree()}
      nav={{ title: "ui-kit", url: "/" }}
      links={[
        { text: "Frameworks", url: "/for/react" },
        { text: "llms.txt", url: "/llms.txt" },
      ]}
    >
      {children}
    </DocsLayout>
  );
}

