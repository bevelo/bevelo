// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { CodeBlock } from "@/components/code";
import { TabBar } from "@/components/code-tabs";
import { CopyButton } from "@/components/copy-button";
import { ExamplePreview } from "@/components/example-preview";
import { Frame } from "@/components/frame";
import { ResetButton } from "@/components/reset-button";
import { useReaderFramework } from "@/components/site-preferences";
import { StylingNote } from "@/components/styling-note";
import {
  Tabs,
  TabsList,
  TabsPanel,
  TabsStackedPanel,
  TabsTab,
} from "@/components/ui/tabs";
import { isDocsFramework, runtimeFramework, useExamplePageData } from "@/lib/example-data";
import type { DocsFramework } from "@/lib/example-data";
import { cn } from "cn";
import { FileIcon } from "lucide-react";

export function ComponentExample({
  name,
  framework: wanted,
  caption,
  hideCode = false,
  hideTabs = false,
  compact = false,
  tall = false,
  log = false,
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
  log?: boolean;
}) {
  const page = useExamplePageData();
  const reader = useReaderFramework();

  const component = name.split("/")[0] ?? name;
  // A framework="..." marker pins its framework; anything else follows the
  // page section's framework, or on shared pages the reader's pick.
  const pinned = isDocsFramework(wanted);
  const requested: DocsFramework = pinned ? wanted : reader;
  const own = page?.data[requested + "/" + component]?.[name];
  // Shared pages carry every framework's payload; a framework without this
  // example falls back to React's.
  const payload = own ?? (pinned ? undefined : page?.data["react/" + component]?.[name]);
  const framework: DocsFramework = own !== undefined || pinned ? requested : "react";
  const modules = payload?.modules;
  const sources = payload?.sources ?? [];
  if (page === undefined || (modules === undefined && sources.length === 0)) {
    // No built example and no source for this name on this framework: the
    // marker renders nothing rather than another framework's copy.
    return null;
  }
  const showCode = !hideCode && sources.length > 0;
  const showTabs = !hideTabs && showCode;
  const single = sources.length === 1;
  const deferred = !hideCode && !hideTabs;

  const preview =
    modules?.src && modules?.mount ? (
      <ExamplePreview
        name={name}
        framework={runtimeFramework(framework)}
        src={modules.src}
        mount={modules.mount}
        preload={modules.preload}
        html={modules.html}
        compact={compact}
        tall={tall}
        log={log}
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
    <Tabs defaultValue={sources[0]!.name}>
      <TabBar>
        <TabsList aria-label="Files">
          {sources.map((file) => (
            <TabsTab
              key={file.name}
              value={file.name}
              className="text-xs tracking-normal normal-case"
            >
              {file.name}
            </TabsTab>
          ))}
        </TabsList>
      </TabBar>
      {sources.map((file) => (
        <TabsPanel key={file.name} value={file.name}>
          <CodeBlock
            html={file.codeHtml}
            lang={file.lang}
            copy={false}
            deferred={deferred}
          />
        </TabsPanel>
      ))}
    </Tabs>
  );

  const flat =
    "[&_[data-code-frame]]:my-0 [&_[data-code-frame]]:rounded-none [&_[data-code-frame]]:bg-transparent [&_[data-code-frame]]:shadow-none [&_[data-code-frame]]:ring-0";

  return (
    <figure className="my-8" data-component={component}>
      {modules?.styles.map((href) => (
        <link key={href} rel="stylesheet" href={href} precedence="examples" />
      ))}
      {!showTabs ? (
        <Frame className="flex flex-col overflow-hidden">
          {preview}
          {showCode && (
            <div className={cn("border-t border-border/60", flat)}>{source}</div>
          )}
        </Frame>
      ) : (
        <Frame>
          <Tabs
            data-copy-scope=""
            defaultValue="preview"
            className="group/example flex flex-col"
          >
            <TabBar>
              <TabsList aria-label="Example">
                <TabsTab value="preview">Preview</TabsTab>
                <TabsTab value="code" data-code-tab="">
                  Code
                </TabsTab>
              </TabsList>
              {single && (
                <span className="ms-auto hidden min-w-0 items-center gap-1.5 truncate font-mono text-xs text-muted-foreground group-has-[[data-code-tab][data-selected]]/example:flex">
                  <FileIcon aria-hidden className="size-3.5 shrink-0" />
                  {sources[0]!.name}
                </span>
              )}
              <ResetButton className="ms-auto group-has-[[data-code-tab][data-selected]]/example:hidden" />
              <CopyButton className="hidden group-has-[[data-code-tab][data-selected]]/example:inline-flex" />
            </TabBar>
            <div className="grid [&>*]:min-w-0 [&>*]:[grid-area:1/1] [&>[data-inactive]]:invisible">
              <TabsStackedPanel
                value="preview"
                keepMounted
                className="relative grid rounded-b-frame outline-none focus-visible:inset-ring-3 focus-visible:inset-ring-ring/30"
              >
                {preview}
                <StylingNote
                  packageName={`@bevelo/${framework === "web-components" ? "web" : framework}`}
                  className="absolute end-1.5 bottom-1.5"
                />
              </TabsStackedPanel>
              <TabsStackedPanel
                value="code"
                keepMounted
                className={cn(
                  "overflow-hidden rounded-b-frame outline-none",
                  flat,
                )}
              >
                {source}
              </TabsStackedPanel>
            </div>
          </Tabs>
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
