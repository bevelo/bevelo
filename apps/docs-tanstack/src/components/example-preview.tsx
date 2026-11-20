import "@/lib/examples-react";
import * as React from "react";
import { preloadModule } from "react-dom";

// Ported from the reference kit's apps/docs/components/example-preview.tsx.
// The docs serve each example as its own compiled module under
// public/examples/<framework>/ (scripts/build-examples.mjs), so the docs app
// never bundles the examples: a frame imports the example's module and the
// framework's mount helper when it nears the viewport, and the prerendered
// HTML the build wrote stands in until then. A page never shows an empty
// frame and a failed example never takes the page down.

type Mount = (module: unknown, host: HTMLElement) => () => void;
type ExampleRoot = React.ComponentType<{ module: unknown }>;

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
}) {
  const frame = React.useRef<HTMLDivElement>(null);
  const host = React.useRef<HTMLDivElement>(null);
  const [isNear, setNear] = React.useState(false);
  const [run, setRun] = React.useState(0);
  const [live, setLive] = React.useState(false);
  const isReact = framework === "react";
  // The example layer's hooks key on the registry's hyphenated id
  // (styles/base.css scopes one rule to "*-animation"), so the attribute the
  // stage carries is "button-basic", not the manifest's "button/basic".
  const exampleId = name.replace("/", "-");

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

  // ResetButton asks for a fresh mount through an event on the example's figure.
  React.useEffect(() => {
    const figure = frame.current?.closest("figure");
    const reset = () => setRun((count) => count + 1);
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
        `The ${name} example isn't built. Run \`pnpm --filter @ui-kit/docs-tanstack examples:build\`.`,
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

  return (
    <div
      ref={frame}
      data-example={exampleId}
      className={
        "flex min-w-0 flex-1 flex-col items-center justify-center overflow-x-auto px-6 text-fd-foreground sm:px-10 " +
        (compact ? "min-h-32 py-6" : tall ? "min-h-64 py-12" : "min-h-56 py-12")
      }
    >
      {isReact && isNear && src && mount ? (
        <ExampleBoundary
          key={run}
          fallback={
            <p className="text-sm text-fd-muted-foreground">
              This example didn&apos;t run.
            </p>
          }
        >
          <React.Suspense fallback={prerendered}>
            <div className={content} data-example-content>
              <ReactExample name={name} src={src} mount={mount} />
            </div>
          </React.Suspense>
        </ExampleBoundary>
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
    </div>
  );
}

function ReactExample({
  name,
  src,
  mount,
}: {
  name: string;
  src: string;
  mount: string;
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
  return <ExampleRoot module={module} />;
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
