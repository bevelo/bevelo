import { CodeBlock } from "@/components/code";
import { CopyButton } from "@/components/copy-button";
import { Frame } from "@/components/frame";
import { ResetButton } from "@/components/reset-button";
import { StylingNote } from "@/components/styling-note";
import { StackedPanel, TabBar, tabSelected } from "@/components/code-tabs";
import { ExamplePreview } from "@/components/example-preview";
import { useReaderFramework } from "@/components/site-preferences";
import { isDocsFramework, runtimeFramework, useExamplePageData } from "@/lib/example-data";
import type { DocsFramework } from "@/lib/example-data";
import { FileIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

// Ported from the reference docs' component-example.tsx, with the data source
// swapped: the reference reads example sources and manifests at request time,
// while this app's route loader resolves the same payload once per page
// (lib/example-data.ts) and the figure reads it from context.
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
  const reader = useReaderFramework();
  const base = useId();
  const list = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<"preview" | "code">("preview");
  const [fileIndex, setFileIndex] = useState(0);

  const component = name.split("/")[0] ?? name;
  // A framework="..." marker pins its framework; anything else follows the
  // page section's framework, or on shared pages the reader's pick.
  const pinned = isDocsFramework(wanted);
  const requested: DocsFramework = pinned ? wanted : reader;
  const own = page?.data[requested + "/" + component]?.[name];
  // Shared pages carry every framework's payload; a framework without this
  // example falls back to React's, like the reference's fallback="react".
  const payload = own ?? (pinned ? undefined : page?.data["react/" + component]?.[name]);
  const framework: DocsFramework = own !== undefined || pinned ? requested : "react";
  const modules = payload?.modules;
  const sources = payload?.sources ?? [];
  if (page === undefined || (modules === undefined && sources.length === 0)) {
    // No built example and no source for this name on this framework: the
    // marker renders nothing rather than another framework's copy.
    return null;
  }
  const file = sources[Math.min(fileIndex, sources.length - 1)];
  const showCode = !hideCode && sources.length > 0;
  const showTabs = !hideTabs && showCode;
  const single = sources.length === 1;
  const deferred = !hideCode && !hideTabs;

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
    <div className="flex min-h-56 items-center justify-center px-6 py-12 text-sm text-muted-foreground sm:px-10">
      This example has no built module for {framework}.
    </div>
  );

  const source = single ? (
    <CodeBlock
      html={sources[0]!.codeHtml}
      lang={sources[0]!.lang}
      copy={false}
      deferred={deferred}
    />
  ) : (
    <div>
      <div
        role="tablist"
        aria-label="Files"
        className="flex min-w-0 items-center gap-1 overflow-x-auto scrollbar-none border-b border-border/60 p-frame"
      >
        {sources.map((entry, index) => (
          <button
            key={entry.name}
            type="button"
            role="tab"
            aria-selected={index === Math.min(fileIndex, sources.length - 1)}
            className={tabSelected(
              index === Math.min(fileIndex, sources.length - 1),
              "text-xs tracking-normal normal-case",
            )}
            onClick={() => setFileIndex(index)}
          >
            {entry.name}
          </button>
        ))}
      </div>
      {file !== undefined && (
        <CodeBlock
          html={file.codeHtml}
          lang={file.lang}
          copy={false}
          deferred={deferred}
        />
      )}
    </div>
  );

  const flat =
    "[&_[data-code-frame]]:my-0 [&_[data-code-frame]]:rounded-none [&_[data-code-frame]]:bg-transparent [&_[data-code-frame]]:shadow-none [&_[data-code-frame]]:ring-0";

  return (
    <figure className="my-8" data-component={component}>
      {modules?.styles.map((href) => (
        <link key={href} rel="stylesheet" href={href} precedence="examples" />
      ))}
      {hideCode || hideTabs ? (
        <Frame className="flex flex-col overflow-hidden">
          {preview}
          {!hideCode && (
            <div className={"border-t border-border/60 " + flat}>{source}</div>
          )}
        </Frame>
      ) : (
        <Frame>
          <div data-copy-scope="" className="group/example flex flex-col">
            <TabBar>
              <div
                ref={list}
                role="tablist"
                aria-label="Example"
                className="flex min-w-0 items-center gap-1 overflow-x-auto scrollbar-none"
                onKeyDown={onKeyDown}
              >
                <button
                  type="button"
                  role="tab"
                  id={base + "-preview-tab"}
                  aria-selected={view === "preview"}
                  aria-controls={base + "-preview-panel"}
                  tabIndex={view === "preview" ? 0 : -1}
                  className={tabSelected(view === "preview")}
                  onClick={() => select("preview", false)}
                >
                  Preview
                </button>
                <button
                  type="button"
                  role="tab"
                  id={base + "-code-tab"}
                  data-code-tab=""
                  aria-selected={view === "code"}
                  aria-controls={base + "-code-panel"}
                  tabIndex={view === "code" ? 0 : -1}
                  className={tabSelected(view === "code")}
                  onClick={() => select("code", false)}
                >
                  Code
                </button>
              </div>
              {single && file !== undefined && (
                <span className="ms-auto hidden min-w-0 items-center gap-1.5 truncate font-mono text-xs text-muted-foreground group-has-[[data-code-tab][aria-selected=true]]/example:flex">
                  <FileIcon aria-hidden className="size-3.5 shrink-0" />
                  {file.name}
                </span>
              )}
              <ResetButton className="ms-auto group-has-[[data-code-tab][aria-selected=true]]/example:hidden" />
              <CopyButton className="hidden group-has-[[data-code-tab][aria-selected=true]]/example:inline-flex" />
            </TabBar>
            <div className="grid [&>*]:min-w-0 [&>*]:[grid-area:1/1] [&>[data-inactive]]:invisible">
              <StackedPanel
                inactive={view !== "preview"}
                className="relative grid rounded-b-frame outline-none focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:ring-inset"
              >
                <div
                  role="tabpanel"
                  id={base + "-preview-panel"}
                  aria-labelledby={base + "-preview-tab"}
                  className="contents"
                >
                  {preview}
                </div>
                <StylingNote
                  packageName={`@ui-kit/${framework === "web-components" ? "web" : framework}`}
                  className="absolute end-1.5 bottom-1.5"
                />
              </StackedPanel>
              <StackedPanel
                inactive={view !== "code"}
                className={"overflow-hidden rounded-b-frame outline-none " + flat}
              >
                <div
                  role="tabpanel"
                  id={base + "-code-panel"}
                  aria-labelledby={base + "-code-tab"}
                  className="contents"
                >
                  {source}
                </div>
              </StackedPanel>
            </div>
          </div>
        </Frame>
      )}
      {caption && (
        <figcaption className="mt-3 px-1 text-sm leading-relaxed text-balance text-muted-foreground">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
