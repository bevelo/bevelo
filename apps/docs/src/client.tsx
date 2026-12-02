import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { StartClient } from "@tanstack/react-start/client";
import { splatSlug } from "@/lib/slug";
import { source } from "@/lib/source";

/** Preload the initial route's async MDX chunk before hydrateRoot runs so React 19
 * does not suspend and hit conditional use() differences against SSR HTML. */
async function preloadInitialDocsPage() {
  const pathname = window.location.pathname;
  if (pathname === "/docs" || pathname === "/docs/") {
    const page = source.getPage([]);
    if (page !== undefined) {
      await Promise.all([page.data.load(), page.data.preload()]);
    }
    return;
  }
  if (pathname.startsWith("/docs/")) {
    const slug = splatSlug(decodeURIComponent(pathname.slice("/docs/".length)));
    const page = source.getPage(slug);
    if (page !== undefined) {
      await Promise.all([page.data.load(), page.data.preload()]);
    }
  }
}

void preloadInitialDocsPage().finally(() => {
  startTransition(() => {
    hydrateRoot(
      document,
      <StrictMode>
        <StartClient />
      </StrictMode>,
    );
  });
});
