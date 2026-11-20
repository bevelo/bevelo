import { ExamplePreview } from "@/components/example-preview";
import { isDocsFramework, runtimeFramework, useExamplePageData } from "@/lib/example-data";
import type { DocsFramework, ExampleSourceFile } from "@/lib/example-data";
import { useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

// Ported from the reference kit's apps/docs/components/component-example.tsx,
// with the data source swapped: the reference reads example sources and
// manifests at request time, while this app's route loader resolves the same
// payload once per page (lib/example-data.ts) and the figure reads it from
// context, so an MDX marker stays synchronous.
//
// One figure is one example: a Preview/Code tab pair over the live stage and
// the example's own source, a reset and a copy button, and the caption under
// the frame. The example's stylesheets are <link>s on the figure, so a page
// loads only the sheets its examples need.
//
// MDX writes <ComponentExample name="button/basic" />; the framework is the
// marker's own framework="..." attribute, else the page section's, else
// react - so a react page, a vue page and a core guide can carry the same
// marker and each shows its own framework's example.

/** Dispatches the event ExamplePreview listens for: a fresh mount of the example. */
function ResetButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      className={
        "h-6 rounded-sm px-1.5 font-mono text-[11px] tracking-[0.04em] text-fd-muted-foreground uppercase outline-none transition-colors hover:text-fd-foreground focus-visible:ring-2 focus-visible:ring-fd-ring/40 " +
        (className ?? "")
      }
      onClick={(event) => {
        event.currentTarget.closest("figure")?.dispatchEvent(new Event("example-reset"));
      }}
    >
      Reset
    </button>
  );
}

/** Copies the code panel's active file; the label says so until the next click. */
function CopyButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="h-6 rounded-sm px-1.5 font-mono text-[11px] tracking-[0.04em] text-fd-muted-foreground uppercase outline-none transition-colors hover:text-fd-foreground focus-visible:ring-2 focus-visible:ring-fd-ring/40"
      onClick={() => {
        void navigator.clipboard.writeText(code).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function CodeBlock({ file }: { file: ExampleSourceFile }) {
  return (
    <pre className="shiki m-0 max-h-[32rem] overflow-auto border-t border-fd-border bg-fd-muted/30 p-4 font-mono text-xs leading-5 text-fd-foreground/85 outline-none focus-visible:ring-2 focus-visible:ring-fd-ring/30">
      <code dangerouslySetInnerHTML={{ __html: file.codeHtml }} />
    </pre>
  );
}

const tabClass =
  "h-auto! justify-start! rounded-none! shadow-none! border! px-2.5! py-1! font-mono! text-[11px]! font-medium! tracking-[0.04em]! uppercase! outline-none transition-colors focus-visible:ring-2 focus-visible:ring-fd-ring/40";
const tabSelected = "border-fd-border! bg-fd-background! text-fd-foreground!";
const tabIdle =
  "border-transparent! bg-transparent! text-fd-muted-foreground! hover:text-fd-foreground! focus-visible:text-fd-foreground!";

export function ComponentExample({
  name,
  framework: wanted,
  caption,
  hideCode = false,
  hideTabs = false,
  compact = false,
  tall = false,
}: {
  /** The manifest entry, "<component>/<variant>". */
  name: string;
  /** Overrides the page section's framework for this example alone. */
  framework?: string | undefined;
  caption?: string | undefined;
  hideCode?: boolean;
  hideTabs?: boolean;
  compact?: boolean;
  tall?: boolean;
}) {
  const page = useExamplePageData();
  const base = useId();
  const list = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<"preview" | "code">("preview");
  const [fileIndex, setFileIndex] = useState(0);

  const component = name.split("/")[0] ?? name;
  const framework: DocsFramework = isDocsFramework(wanted) ? wanted : (page?.framework ?? "react");
  const payload = page?.data[framework + "/" + component]?.[name];
  const modules = payload?.modules;
  const sources = payload?.sources ?? [];
  if (page === undefined || (modules === undefined && sources.length === 0)) {
    // No built example and no source for this name on this framework: the
    // marker renders nothing rather than another framework's copy.
    return null;
  }
  const exampleId = name.replace("/", "-");
  const file = sources[Math.min(fileIndex, sources.length - 1)];
  const showCode = !hideCode && sources.length > 0;
  const showTabs = !hideTabs && showCode;

  function select(next: "preview" | "code", focus: boolean): void {
    setView(next);
    if (focus) {
      const buttons = list.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      const index = next === "preview" ? 0 : 1;
      buttons?.[index]?.focus();
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (!showTabs) {
      return;
    }
    const next =
      event.key === "ArrowRight" || event.key === "ArrowLeft"
        ? view === "preview"
          ? "code"
          : "preview"
        : event.key === "Home"
          ? "preview"
          : event.key === "End"
            ? "code"
            : undefined;
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    select(next, true);
  }

  const preview = modules?.src && modules?.mount ? (
    <ExamplePreview
      name={name}
      framework={runtimeFramework(framework)}
      src={modules.src}
      mount={modules.mount}
      preload={modules.preload}
      html={modules.html}
      compact={compact}
      tall={tall}
    />
  ) : (
    <div className="flex min-h-56 items-center justify-center px-6 py-12 text-sm text-fd-muted-foreground sm:px-10">
      This example has no built module for {framework}.
    </div>
  );

  const codePanel = file === undefined ? null : (
    <div>
      {sources.length > 1 && (
        <div className="flex flex-wrap items-center gap-1 border-b border-fd-border px-2 py-1.5" role="tablist" aria-label="Files">
          {sources.map((entry, index) => (
            <button
              key={entry.name}
              type="button"
              role="tab"
              aria-selected={index === Math.min(fileIndex, sources.length - 1)}
              className={tabClass + " " + (index === Math.min(fileIndex, sources.length - 1) ? tabSelected : tabIdle)}
              onClick={() => setFileIndex(index)}
            >
              {entry.name}
            </button>
          ))}
        </div>
      )}
      <CodeBlock file={file} />
    </div>
  );

  return (
    <figure
      className="my-8"
      data-component={component}
      data-example={exampleId}
    >
      {modules?.styles.map((href) => (
        <link key={href} rel="stylesheet" href={href} precedence="examples" />
      ))}
      <div className="overflow-hidden border border-fd-border bg-fd-background">
        {showTabs ? (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-fd-border px-2 py-1.5">
              <div
                ref={list}
                role="tablist"
                aria-label="Example"
                className="flex flex-wrap items-center gap-1"
                onKeyDown={onKeyDown}
              >
                <button
                  type="button"
                  role="tab"
                  id={base + "-preview-tab"}
                  aria-selected={view === "preview"}
                  aria-controls={base + "-preview-panel"}
                  tabIndex={view === "preview" ? 0 : -1}
                  className={tabClass + " " + (view === "preview" ? tabSelected : tabIdle)}
                  onClick={() => select("preview", false)}
                >
                  Preview
                </button>
                <button
                  type="button"
                  role="tab"
                  id={base + "-code-tab"}
                  aria-selected={view === "code"}
                  aria-controls={base + "-code-panel"}
                  tabIndex={view === "code" ? 0 : -1}
                  className={tabClass + " " + (view === "code" ? tabSelected : tabIdle)}
                  onClick={() => select("code", false)}
                >
                  Code
                </button>
              </div>
              <span className="ms-auto font-mono text-[11px] tracking-[0.04em] text-fd-muted-foreground uppercase">
                {view === "code" && file !== undefined ? file.name : framework}
              </span>
              {view === "preview" ? <ResetButton /> : <CopyButton code={file?.code ?? ""} />}
            </div>
            <div className="grid [&>*]:min-w-0 [&>*]:[grid-area:1/1] [&>[data-inactive]]:invisible">
              <div
                role="tabpanel"
                id={base + "-preview-panel"}
                aria-labelledby={base + "-preview-tab"}
                aria-hidden={view !== "preview" || undefined}
                data-inactive={view !== "preview" || undefined}
                className="relative outline-none focus-visible:ring-2 focus-visible:ring-fd-ring/30"
              >
                {preview}
              </div>
              <div
                role="tabpanel"
                id={base + "-code-panel"}
                aria-labelledby={base + "-code-tab"}
                aria-hidden={view !== "code" || undefined}
                data-inactive={view !== "code" || undefined}
                className="overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-fd-ring/30"
              >
                {codePanel}
              </div>
            </div>
          </>
        ) : (
          <>
            {preview}
            {showCode && codePanel}
          </>
        )}
      </div>
      {caption !== undefined && (
        <figcaption className="mt-3 px-1 text-sm leading-relaxed text-pretty text-fd-muted-foreground">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
