import type { ComponentType } from "react";
import { AuthoringPage } from "./pages/Authoring";

/**
 * The docs app's HMR boundary for content.
 *
 * A guide is text, not code: guides.ts compiles the .mdx sources into the block
 * tree the page renders, and that compile is app code. So Vite's default answer
 * to an edited .mdx file - walk its importers until something accepts the
 * update - has nowhere to stop: a raw module (`?raw`) is plain text, nothing
 * accepts it, and the walk reaches the page entry and reloads. This module is
 * the place that accepts it.
 *
 * Two halves, one contract:
 *
 *  - The plugin (vite.config.ts) suppresses Vite's own propagation for a changed
 *    .mdx file and sends the file's new text as a custom HMR event. The boundary
 *    is what listens for it.
 *  - The content modules register their raw sources and a recompile callback
 *    here (guides.ts does both). On an event the registry is updated, every
 *    content module recompiles in place, and the app is bumped: the router's own
 *    subscription does not change, the route is the same route, and React
 *    patches the text instead of replacing the document. That is why scroll
 *    position and open panels survive an edit.
 *
 * The Authoring page is the one content view that compiles at module load
 * (pages/Authoring.tsx), so it cannot be re-rendered from state kept here. For
 * it the boundary asks the dev server for a fresh copy of the page module: the
 * plugin has invalidated it, and Vite serves its .mdx import with a `?t=` of
 * its own, so the compile runs again against the new text.
 *
 * Everything here is dev-only: `import.meta.hot` is undefined in a production
 * bundle and in the prerenderer, where the initial compile is the only compile.
 * The registry functions are still exported for the content modules; they are
 * inert without the boundary.
 */

/**
 * The custom HMR event the docs plugin sends for an edited .mdx file. The two
 * files spell the string because the plugin is Node config code and cannot
 * import the app's boundary; a typo here would be a silent no-op, so it is named
 * once in each and checked by the browser test (see docs/specs/docs-hmr.md).
 */
const CONTENT_EVENT = "ui-kit:content";

/** The Authoring page's source: the one content file whose view compiles it itself. */
const AUTHORING_FILE = "authoring.mdx";

/** One content edit, as the dev server announces it. */
interface ContentUpdate {
  /** The edited file, as an absolute path. */
  readonly file: string;
  /** Its new text. */
  readonly source: string;
  /** The dev server's change timestamp; a cache key, not a time. */
  readonly timestamp: number;
}

/**
 * The parts of Vite's `import.meta.hot` this module uses. The app's tsconfig
 * does not pull Vite's ambient client types (see guides.ts for the same note), so
 * the object is cast to this shape instead.
 */
interface HotContext {
  on(event: string, listener: (payload: unknown) => void): void;
}

/** The content sources registered by the content modules, keyed by file name. */
const sources = new Map<string, string>();

/**
 * Called after a source changed, to recompile what it feeds. guides.ts owns the
 * guide list and registers its rebuild here.
 */
const contentListeners = new Set<() => void>();

/** Called after the app's content changed, by the views that render it. */
const versionListeners = new Set<() => void>();

let version = 0;

/**
 * Hand the boundary a content module's raw sources: the file name to the text,
 * exactly as the module read it. guides.ts calls this once, at module load, so
 * the registry starts complete and an edit only has to replace one entry.
 */
export function registerContentModules(modules: Readonly<Record<string, string>>): void {
  for (const [name, source] of Object.entries(modules)) {
    sources.set(name, source);
  }
}

/** The registry as it is now. A recompile reads this, not its own stale glob. */
export function contentSources(): ReadonlyMap<string, string> {
  return sources;
}

/**
 * Subscribe to source changes: called after the registry changed and before the
 * app is bumped, so a listener can put its compiled data in place first.
 */
export function onContentEdit(listener: () => void): () => void {
  contentListeners.add(listener);
  return () => {
    contentListeners.delete(listener);
  };
}

/** Bump the content version: every subscribed view re-renders. */
export function bump(): void {
  version += 1;
  for (const listener of versionListeners) {
    listener();
  }
}

/** The current content version, for `useSyncExternalStore`. */
export function contentVersion(): number {
  return version;
}

/**
 * Subscribe to bumps, for `useSyncExternalStore`. The listener takes no
 * arguments; the snapshot (contentVersion) is what the view reads.
 */
export function subscribe(listener: () => void): () => void {
  versionListeners.add(listener);
  return () => {
    versionListeners.delete(listener);
  };
}

/**
 * The Authoring page's current component. It is a variable rather than an
 * import in main.tsx because a content edit replaces the module it was compiled
 * in; main.tsx asks for the current one on every render.
 */
let authoringPageComponent: ComponentType = AuthoringPage;

/** The Authoring page, as of the last content edit. */
export function authoringPage(): ComponentType {
  return authoringPageComponent;
}

/** The file's base name: /Users/x/content/styling.mdx -> styling.mdx. */
function fileName(file: string): string {
  const at = file.lastIndexOf("/");
  return at === -1 ? file : file.slice(at + 1);
}

/** A full reload: the old behaviour, kept for the one change a page cannot absorb. */
function reload(): void {
  if (typeof window !== "undefined") {
    window.location.reload();
  }
}

/**
 * Load the Authoring page again, so its module-level compile runs against the
 * edited text.
 *
 * The `?t=` is Vite's dev-server cache key: the browser would otherwise answer
 * the import from the module it already has. The plugin has invalidated the page
 * and the .mdx module with that same timestamp, so the page Vite serves imports
 * the new text rather than its cached copy.
 */
async function refreshAuthoringPage(timestamp: number): Promise<void> {
  const url = new URL("./pages/Authoring.tsx", import.meta.url).href + "?t=" + String(timestamp);
  const next = (await import(/* @vite-ignore */ url)) as {
    readonly AuthoringPage?: ComponentType;
  };
  if (next.AuthoringPage === undefined) {
    throw new Error("the Authoring page module did not export AuthoringPage");
  }
  authoringPageComponent = next.AuthoringPage;
}

/** One edit: update the registry, recompile, refresh the one page that needs it, bump. */
async function applyContentUpdate(update: ContentUpdate): Promise<void> {
  const name = fileName(update.file);
  if (!sources.has(name)) {
    // A file the build-time content glob never saw (new, renamed or restored). The
    // module list is fixed when the glob is transformed, so a page that was already
    // loaded cannot know about it: only a fresh page can.
    reload();
    return;
  }
  if (sources.get(name) === update.source) {
    return;
  }
  sources.set(name, update.source);
  try {
    for (const listener of contentListeners) {
      listener();
    }
  } catch (error) {
    // A broken document keeps the last good render in place; the compiler's message
    // (file:line:column) is the useful thing to show, and the next edit fixes it.
    console.error("ui-kit docs: the edited content did not compile", error);
    return;
  }
  if (name === AUTHORING_FILE) {
    try {
      await refreshAuthoringPage(update.timestamp);
    } catch (error) {
      // The page could not be reloaded; a full reload is the old behaviour and the
      // only way left to show the edit.
      console.error("ui-kit docs: the Authoring page could not be reloaded in place", error);
      reload();
      return;
    }
  }
  bump();
}

/** The event payload, validated: the dev server is the sender, but the shape is not typed. */
function readUpdate(payload: unknown): ContentUpdate | undefined {
  if (typeof payload !== "object" || payload === null) {
    return undefined;
  }
  const record = payload as Record<string, unknown>;
  const { file, source, timestamp } = record;
  if (typeof file !== "string" || typeof source !== "string" || typeof timestamp !== "number") {
    return undefined;
  }
  return { file, source, timestamp };
}

const hot = (import.meta as ImportMeta & { readonly hot?: HotContext }).hot;

if (hot !== undefined) {
  hot.on(CONTENT_EVENT, (payload) => {
    const update = readUpdate(payload);
    if (update !== undefined) {
      void applyContentUpdate(update);
    }
  });
}
