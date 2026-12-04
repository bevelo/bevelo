// The contract between the harness and the fixtures it mounts.
//
// Every generated fixture module (scripts/generate-fixtures.mjs) fills this in, so
// the harness can mount one without knowing which framework wrote it: it finds
// the module for `?fixture=<name>&framework=<framework>`, calls mount() with the
// stage element, and never imports a framework runtime itself.

/** The frameworks the example tree publishes. The harness has no other. */
export const FRAMEWORKS = ["react", "vue", "solid", "svelte", "web"] as const;

export type Framework = (typeof FRAMEWORKS)[number];

/** What one fixture is, for the index and for a reader of its directory. */
export interface FixtureExample {
  /** The component's directory under examples/components, e.g. "button". */
  component: string;
  framework: Framework;
  /** The variant the fixture shows, e.g. "basic". */
  variant: string;
  /** The variant's label, e.g. "Basic". */
  title: string;
  /** The example's path in this repo, e.g. "examples/components/button/vue/basic.vue". */
  source: string;
}

/** One framework's entry for a fixture. */
export interface FixtureModule {
  example: FixtureExample;
  /** Render the example into `root`, which is the page's empty stage. */
  mount(root: HTMLElement): void | Promise<void>;
  /**
   * Take over server-rendered markup inside `root` (`?ssr`), instead of
   * rendering over empty DOM.
   *
   * Every framework's fixture but web's exports it, and only React's is
   * reachable today: /__ssr has a renderer for React alone, because the other
   * adapters build their DOM through @bevelo/core's renderer, which needs a
   * document (see ssr-plugin.ts). The export stays so a framework gains the
   * path the day its adapter can describe markup. Web's custom elements render
   * only in a document, so its fixtures leave it out.
   */
  hydrate?(root: HTMLElement): void | Promise<void>;
}
