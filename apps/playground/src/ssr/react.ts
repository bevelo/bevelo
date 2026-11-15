import { createElement } from "react";
import { renderToString } from "react-dom/server";

import type { ComponentType } from "react";

// Renders a React fixture on the server, for the /__ssr route (ssr-plugin.ts), so
// a page can be the markup a server would send and then hydrate it (?ssr). The
// modules are the same ones the client mounts: the fixture is not re-implemented
// for the server, it is rendered twice.

// @ts-expect-error -- Vite's import.meta.glob; vite/client types are not installed in this app.
const fixtures = import.meta.glob("../fixtures/*/react.tsx") as Record<
  string,
  () => Promise<{ Example: ComponentType }>
>;

async function renderFixture(fixture: string, search: string): Promise<string> {
  const load = fixtures[`../fixtures/${fixture}/react.tsx`];
  if (load === undefined) {
    throw new Error(`No React fixture for ${fixture}.`);
  }
  const { Example } = await load();
  // An example reads its options from the page's URL, so the request's search
  // stands in for it. renderToString is synchronous, so the stand-in is in place
  // for exactly one render.
  const realm = globalThis as { location?: unknown };
  realm.location = new URL(`/?${search}`, "http://localhost");
  try {
    return renderToString(createElement(Example));
  } finally {
    delete realm.location;
  }
}

export { renderFixture };
