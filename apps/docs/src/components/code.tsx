// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { cn } from "cn";
import { CheckIcon, XIcon } from "lucide-react";
import {
  Children,
  type ComponentProps,
  type CSSProperties,
  isValidElement,
  type ReactNode,
} from "react";
import { CopyButton } from "./copy-button";
import { DeferredPre } from "./deferred-pre";
import { Frame } from "./frame";

// Sources arrive pre-highlighted (the example-data generator ran shiki), so
// the block below wraps the <pre> chrome around the stored HTML instead of
// calling the highlighter.

// Code blocks titled Do or Don't show a check or a cross instead of the language icon.
const marks: Record<string, typeof CheckIcon> = {
  Do: CheckIcon,
  "Don't": XIcon,
};

function Pre({
  className,
  style,
  title,
  icon,
  copy = true,
  deferred = false,
  ...props
}: ComponentProps<"pre"> & {
  icon?: string;
  copy?: boolean;
  deferred?: boolean;
}) {
  const Code = deferred ? DeferredPre : "pre";
  const prompt = "data-prompt" in props;
  const Mark = typeof title === "string" ? marks[title] : undefined;
  return (
    <Frame data-code-frame="" className="relative my-5 overflow-hidden">
      {title && (
        <div className="flex items-center gap-2 border-b border-border/60 p-frame ps-4 font-mono text-xs text-muted-foreground">
          {Mark ? (
            <Mark aria-hidden className="size-3.5" />
          ) : (
            icon && (
              <span
                aria-hidden
                className="[&_svg]:size-3.5"
                dangerouslySetInnerHTML={{ __html: icon }}
              />
            )
          )}
          {title}
          <CopyButton className="ms-auto" />
        </div>
      )}
      {!title && prompt && (
        <div
          data-prompt-bar=""
          className="flex items-center border-b border-border/60 p-frame ps-4 text-[14px] text-subtle sm:text-[13px]"
        >
          Prompt
          <CopyButton label="Copy Prompt" className="ms-auto" />
        </div>
      )}
      <Code
        {...props}
        style={
          {
            ...style,
            backgroundColor: undefined,
            "--lines": lineCount(props),
          } as CSSProperties
        }
        className={cn(
          className,
          "max-h-[calc(20lh+1.75rem)] scrollbar-none overflow-auto overscroll-x-none py-3.5 font-mono text-[14px] leading-[1.7] sm:text-[13px] outline-none focus-visible:ring-3 focus-visible:ring-ring/30 [&>code]:rounded-none [&>code]:bg-transparent [&>code]:text-[1em]",
        )}
      />
      {!title && !prompt && copy && (
        <div
          data-copy-float=""
          className="absolute top-0 end-0 ps-4 pt-frame pe-frame bg-[linear-gradient(to_right,transparent,var(--gutter-bg)_1rem)] rtl:bg-[linear-gradient(to_left,transparent,var(--gutter-bg)_1rem)]"
        >
          <CopyButton />
        </div>
      )}
    </Frame>
  );
}

function lineCount({
  children,
  dangerouslySetInnerHTML,
}: ComponentProps<"pre">) {
  const own = dangerouslySetInnerHTML?.__html;
  const inner = isValidElement<{ dangerouslySetInnerHTML?: { __html?: string } }>(
    children,
  )
    ? children.props.dangerouslySetInnerHTML?.__html
    : undefined;
  const html = typeof own === "string" ? own : inner;
  if (typeof html === "string") {
    return html.split('class="line').length - 1;
  }
  const code = isValidElement<{ children?: ReactNode }>(children)
    ? children.props.children
    : undefined;
  return Children.toArray(code).filter(
    (node) =>
      isValidElement<{ className?: string }>(node) &&
      !!node.props.className?.split(" ").includes("line"),
  ).length;
}

/**
 * A fenced code block's body. `html` is the shiki output the generator stored;
 * `code` is the plain text CopyButton reads back through textContent.
 */
function CodeBlock({
  html,
  lang,
  className,
  copy,
  deferred,
}: {
  html: string;
  lang?: string;
  className?: string;
  copy?: boolean;
  deferred?: boolean;
}) {
  return (
    <Pre
      copy={copy ?? true}
      deferred={deferred ?? false}
      className={cn("shiki", lang && `language-${lang}`, className)}
      tabIndex={0}
    >
      <code dangerouslySetInnerHTML={{ __html: html }} />
    </Pre>
  );
}

export { CodeBlock, Pre };
