// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import "@/lib/examples-react";
import { PortalTargetProvider } from "@bevelo/react";
import { ChevronRightIcon } from "lucide-react";
import * as React from "react";
import { preloadModule } from "react-dom";

// The docs serve each example as its own compiled module under
// public/examples/<framework>/ (scripts/build-examples.mjs), so the docs app
// never bundles the examples: a frame imports the example's module and the
// framework's mount helper when it nears the viewport, and the prerendered
// HTML the build wrote stands in until then. A page never shows an empty
// frame and a failed example never takes the page down.

type Mount = (module: unknown, host: HTMLElement) => () => void;
type ExampleRoot = React.ComponentType<{
  module: unknown;
  log?: (message: string) => void;
}>;

// A runtime URL, not a specifier: Vite leaves the import alone and the browser
// fetches the hashed bundle the manifest named.
const load = (url: string) => import(/* @vite-ignore */ url);

const reactExamples = new Map<string, Promise<[unknown, { ExampleRoot: ExampleRoot }]>>();

export function ExamplePreview({
  name,
  framework,
  src,
  mount,
  preload,
  html,
  compact = false,
  tall = false,
  log = false,
}: {
  /** The manifest entry, "<component>/<variant>". */
  name: string;
  /** The runtime the example was built for: react, vue, svelte, solid or web. */
  framework: string;
  src?: string | undefined;
  mount?: string | undefined;
  preload?: string[] | undefined;
  html?: string | undefined;
  compact?: boolean;
  tall?: boolean;
  log?: boolean;
}) {
  const frame = React.useRef<HTMLDivElement>(null);
  const host = React.useRef<HTMLDivElement>(null);
  const [isNear, setNear] = React.useState(false);
  const [run, setRun] = React.useState(0);
  const [live, setLive] = React.useState(false);
  const [entries, setEntries] = React.useState<string[]>([]);
  const [layerHost, setLayerHost] = React.useState<HTMLDivElement | null>(null);
  const isReact = framework === "react";
  // The example layer's per-variant CSS keys on the manifest's "component/variant"
  // id, so the stage carries it verbatim: a hyphenated id would miss every rule.
  const exampleId = name;

  const addEntry = React.useCallback(
    (message: string) => setEntries((list) => [...list, message].slice(-50)),
    [],
  );

  // Examples load as they near the viewport, or when the reader reaches their
  // frame first. The prerendered HTML stands in until then.
  React.useEffect(() => {
    const element = frame.current;
    const figure = element?.closest("figure");
    if (isNear || !element) {
      return;
    }
    const approach = () => {
      preload?.forEach((url) => preloadModule(url));
      setNear(true);
    };
    const observer = new IntersectionObserver(
      (observed) => {
        if (observed.some((entry) => entry.isIntersecting)) {
          approach();
        }
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(element);
    figure?.addEventListener("focusin", approach);
    figure?.addEventListener("pointerenter", approach);
    return () => {
      observer.disconnect();
      figure?.removeEventListener("focusin", approach);
      figure?.removeEventListener("pointerenter", approach);
    };
  }, [isNear, preload]);

  // The other frameworks' mounts turn each logged message into an event.
  React.useEffect(() => {
    const element = frame.current;
    const add = (event: Event) => addEntry((event as CustomEvent<string>).detail);
    element?.addEventListener("example-log", add);
    return () => element?.removeEventListener("example-log", add);
  }, [addEntry]);

  // ResetButton asks for a fresh mount through an event on the example's figure.
  React.useEffect(() => {
    const figure = frame.current?.closest("figure");
    const reset = () => {
      setEntries([]);
      setRun((count) => count + 1);
    };
    figure?.addEventListener("example-reset", reset);
    return () => figure?.removeEventListener("example-reset", reset);
  }, []);

  // Demo links point at `#`, which would scroll the docs page to the top when
  // followed. The document hears the click after the example's own handlers,
  // which skip a prevented click.
  React.useEffect(() => {
    const element = frame.current;
    const stay = (event: MouseEvent) => {
      const target = event.target as Element;
      if (
        element &&
        event.composedPath().includes(element) &&
        target.closest?.('a[href="#"]')
      ) {
        event.preventDefault();
      }
    };
    document.addEventListener("click", stay);
    return () => document.removeEventListener("click", stay);
  }, []);

  React.useEffect(() => {
    if (!isNear || isReact) {
      return;
    }
    if (!src || !mount) {
      console.error(
        `The ${name} example isn't built. Run \`pnpm --filter @bevelo/docs examples:build\`.`,
      );
      return;
    }
    let cleanup = () => {};
    let cancelled = false;
    Promise.all([load(src), load(mount)])
      .then(([module, framework]: [unknown, { mount: Mount }]) => {
        const element = host.current;
        if (cancelled || !element) {
          return;
        }
        // Cleared in the same task the example mounts, so no frame shows an
        // empty preview.
        element.replaceChildren();
        element.inert = false;
        element.removeAttribute("aria-hidden");
        cleanup = framework.mount(module, element);
        setLive(true);
      })
      .catch((error) => {
        if (!cancelled) {
          console.error(`The ${name} example didn't load. Reload after a rebuild.`, error);
        }
      });
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [name, src, mount, run, isNear, isReact]);

  const content = "docs-example-content flex w-full max-w-full min-w-0 flex-col items-start gap-3";
  const prerendered = (
    <div
      inert
      aria-hidden
      data-example-content
      dangerouslySetInnerHTML={html ? { __html: html } : undefined}
      className={content}
    />
  );

  const preview = (
    <div
      ref={frame}
      data-example={exampleId}
      className={
        "flex min-w-0 flex-1 flex-col items-center justify-center overflow-x-clip px-6 text-foreground sm:px-10 " +
        (compact ? "min-h-32 py-6" : tall ? "min-h-64 py-12" : "min-h-56 py-12")
      }
    >
      {isReact && isNear && src && mount ? (
        <PortalTargetProvider container={layerHost ?? undefined}>
          <ExampleBoundary
            key={run}
            fallback={
              <p className="text-sm text-muted-foreground">
                This example didn&apos;t run.
              </p>
            }
          >
            <React.Suspense fallback={prerendered}>
              <div className={content} data-example-content>
                <ReactExample name={name} src={src} mount={mount} log={addEntry} />
              </div>
            </React.Suspense>
          </ExampleBoundary>
        </PortalTargetProvider>
      ) : (
        // A prerendered example's markup is what the build's Node pass wrote;
        // it is inert until the live bundle replaces it in place.
        <div
          ref={host}
          inert={!live}
          aria-hidden={!live || undefined}
          data-example-content
          suppressHydrationWarning
          dangerouslySetInnerHTML={html ? { __html: html } : undefined}
          className={content}
        />
      )}
      <div ref={setLayerHost} className="contents" />
    </div>
  );

  // The wrapper stays when the first message adds the console: a preview that
  // changed parents would remount its example, losing focus and the edit.
  const hasConsole = log || entries.length > 0;
  return (
    <div className={hasConsole ? "flex min-w-0 flex-col" : "contents"}>
      {preview}
      {hasConsole ? <ExampleConsole entries={entries} /> : null}
    </div>
  );
}

function ReactExample({
  name,
  src,
  mount,
  log,
}: {
  name: string;
  src: string;
  mount: string;
  log: (message: string) => void;
}) {
  let loading = reactExamples.get(src);
  if (!loading) {
    loading = Promise.all([load(src), load(mount)]);
    loading.catch((error) => {
      reactExamples.delete(src);
      console.error(`The ${name} example didn't load. Reload after a rebuild.`, error);
    });
    reactExamples.set(src, loading);
  }
  const [module, { ExampleRoot }] = React.use(loading);
  return <ExampleRoot module={module} log={log} />;
}

// Keeps one throwing example from taking the page down with it.
class ExampleBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

// A fixed-height console under the preview, so logging never moves the example.
function ExampleConsole({ entries }: { entries: string[] }) {
  const list = React.useRef<HTMLOListElement>(null);
  React.useLayoutEffect(() => {
    if (entries.length > 0) {
      list.current?.scrollTo({ top: list.current.scrollHeight });
    }
  }, [entries]);

  return (
    <section
      role="group"
      aria-label="Console"
      className="border-t border-border/60 text-xs"
    >
      <div className="border-b border-border/40 px-4 py-1.5 text-muted-foreground">
        Console
      </div>
      <ol
        ref={list}
        aria-live="polite"
        className="h-[6.5rem] overflow-y-auto px-4 py-1 font-mono leading-5 text-foreground/80"
      >
        {entries.map((entry, index) => (
          <li
            key={index}
            className="flex h-6 items-center border-b border-border/40"
          >
            {entry}
          </li>
        ))}
        <li
          aria-hidden
          className="flex h-6 items-center text-muted-foreground/60"
        >
          <ChevronRightIcon className="-ms-[5px] size-3.5" />
        </li>
      </ol>
    </section>
  );
}
