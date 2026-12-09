import type { Plugin } from "vite-plus";

// Answers /__ssr?fixture=<name>&framework=react&url=<page url> with the fixture
// rendered on the server, which is what the harness's ?ssr mode fetches and then
// hydrates.
//
// React is the only framework with an entry here, and that is a property of the
// kit, not of this route. The React adapter renders core components as React
// elements, so a server render describes markup. The Vue, Solid and Svelte
// adapters instantiate the core components themselves, and core's renderer builds
// real DOM (packages/core/src/render.ts calls document.createElement), so those
// three cannot render in a process with no document. The route says so instead of
// answering with markup that would not hydrate.
//
// Development loads the renderer through the dev server's own SSR module graph.
// `vite preview` serves the build and has no such graph, so it starts a
// middleware-mode dev server just to answer this path - the same trick the
// reference playground uses for Solid's server render.

/** The frameworks src/ssr/ has a server renderer for. */
const RENDERERS = ["react"] as const;

type Renderer = {
  renderFixture: (fixture: string, search: string) => Promise<string>;
};

/** Just enough of the request/response pair, so this file needs no Node types. */
type Request = { url?: string | undefined; originalUrl?: string | undefined };
type Response = {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (body: string) => void;
};
type Next = () => void;

function ssrFixtures(): Plugin {
  const handle =
    (load: (framework: string) => Promise<Renderer>) =>
    async (req: Request, res: Response, next: Next): Promise<void> => {
      const url = new URL(req.originalUrl ?? req.url ?? "", "http://localhost");
      if (url.pathname !== "/__ssr") {
        next();
        return;
      }
      const fixture = url.searchParams.get("fixture");
      const framework = url.searchParams.get("framework") ?? "";
      const page = url.searchParams.get("url");
      if (fixture === null || page === null || !(RENDERERS as readonly string[]).includes(framework)) {
        res.statusCode = 404;
        res.end(
          `No server renderer for ${framework || "that framework"}. The playground server-renders ${RENDERERS.join(", ")}: the Vue, Solid and Svelte adapters build their DOM through @bevelo/core's renderer, which needs a document, so those are client-rendered only.`,
        );
        return;
      }
      try {
        const renderer = await load(framework);
        const html = await renderer.renderFixture(fixture, new URL(page).search);
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(html);
      } catch (error) {
        res.statusCode = 500;
        res.end(error instanceof Error ? (error.stack ?? error.message) : String(error));
      }
    };

  return {
    name: "bevelo-playground-ssr",
    configureServer(server) {
      server.middlewares.use(
        handle(
          (framework) => server.ssrLoadModule(`/src/ssr/${framework}.ts`) as Promise<Renderer>,
        ),
      );
    },
    async configurePreviewServer(preview) {
      const { createServer } = await import("vite-plus");
      const configFile = preview.config.configFile;
      const server = await createServer({
        // The preview server's own config, so the renderer compiles with the same
        // plugins the build did.
        ...(configFile === undefined ? {} : { configFile }),
        server: { middlewareMode: true, hmr: false, watch: null },
        appType: "custom",
        logLevel: "warn",
      });
      preview.httpServer?.once("close", () => {
        void server.close();
      });
      await Promise.all(RENDERERS.map((framework) => server.ssrLoadModule(`/src/ssr/${framework}.ts`)));
      preview.middlewares.use(
        handle(
          (framework) => server.ssrLoadModule(`/src/ssr/${framework}.ts`) as Promise<Renderer>,
        ),
      );
    },
  } satisfies Plugin;
}

export { ssrFixtures };
