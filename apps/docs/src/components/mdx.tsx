import { Card } from "@/components/card";
import {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
  FrameworkTabs,
  StyleTabs,
} from "@/components/code-tabs";
import { ChangelogPosts } from "@/components/changelog-posts";
import { Pre } from "@/components/code";
import { Collapsible } from "@/components/collapsible";
import { ComponentExample } from "@/components/component-example";
import { ComponentCards, ComponentGrid } from "@/components/component-grid";
import { ComponentIndex } from "@/components/component-index";
import { CoreEntries, CoreExports } from "@/components/core-exports";
import { ComponentMeta } from "@/components/component-meta";
import { CopyPromptButton } from "@/components/copy-prompt";
import { ComponentNotes, ComponentTable } from "@/components/component-table";
import { DataAttributesTable } from "@/components/data-attributes";
import { Frame } from "@/components/frame";
import { FrameworkContent } from "@/components/site-preferences";
import { PropsTable } from "@/components/props-table";
import { Stats } from "@/components/stats";
import { StylingNote } from "@/components/styling-note";
import { TokensTable } from "@/components/tokens-table";
import { WebElementsTable } from "@/components/web-elements";
import { cn } from "cn";
import Link from "fumadocs-core/link";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { ComponentProps, ReactNode } from "react";

// Ported from the reference docs' mdx.tsx: every element MDX renders, styled
// here instead of with a prose plugin. The kit's own components
// (<ComponentExample>, <PropsTable>, ...) keep their mappings below.

// A heading that links to itself. The hairline after an h2 marks the start of a section.
function heading(Tag: "h2" | "h3" | "h4", className: string) {
  return function Heading({
    id,
    children,
    className: _,
    ...props
  }: ComponentProps<"h2">) {
    return (
      <Tag
        id={id}
        className={cn(
          "group scroll-mt-28 lg:scroll-mt-24 text-foreground",
          className,
        )}
        {...props}
      >
        {id ? (
          <a
            href={`#${id}`}
            className="outline-none focus-visible:underline focus-visible:underline-offset-4"
          >
            {children}
          </a>
        ) : (
          children
        )}
      </Tag>
    );
  };
}

function InlineCode(props: ComponentProps<"code">) {
  // Long code, like a file path, still has to wrap on a phone.
  const short =
    typeof props.children === "string" && props.children.length <= 30;
  return (
    <code
      className={cn(
        "rounded-md bg-foreground/[0.055] px-[0.3em] py-[0.15em] font-mono text-[0.85em] text-foreground",
        short ? "whitespace-nowrap" : "[overflow-wrap:anywhere]",
      )}
      {...props}
    />
  );
}

export function getMDXComponents(components?: MDXComponents): MDXComponents {
  return {
    ...defaultMdxComponents,
    h2: heading(
      "h2",
      "mt-14 mb-4 flex items-center gap-4 text-lg leading-snug font-medium tracking-[-0.01em] after:h-px after:flex-1 after:bg-border/70",
    ),
    h3: heading(
      "h3",
      "mt-10 mb-3 text-[17px] leading-snug font-medium sm:text-[15px]",
    ),
    h4: heading("h4", "mt-8 mb-2 text-sm font-medium"),
    p: (props) => (
      <p
        className="my-4 text-[17px] leading-[1.65] text-foreground/75 sm:text-[15px]"
        {...props}
      />
    ),
    a: ({ href = "", ...props }) => {
      const className =
        "font-normal text-foreground underline decoration-foreground/25 underline-offset-[3px] transition-colors hover:decoration-foreground";
      return href.startsWith("/") || href.startsWith("#") ? (
        <Link href={href} className={className} {...props} />
      ) : (
        <a
          href={href}
          className={className}
          target="_blank"
          rel="noreferrer"
          {...props}
        />
      );
    },
    strong: (props) => (
      <strong className="font-medium text-foreground" {...props} />
    ),
    ul: (props) => (
      <ul
        className="my-4 flex list-disc flex-col gap-1.5 ps-5 text-[17px] leading-[1.65] text-foreground/75 sm:text-[15px] marker:text-foreground/25"
        {...props}
      />
    ),
    ol: (props) => (
      <ol
        className="my-4 flex list-decimal flex-col gap-1.5 ps-5 text-[17px] leading-[1.65] text-foreground/75 sm:text-[15px] marker:text-foreground/40"
        {...props}
      />
    ),
    li: (props) => <li className="ps-1 [&>p]:my-0" {...props} />,
    code: InlineCode,
    pre: Pre,
    blockquote: (props) => (
      <blockquote
        className="my-5 border-s-2 border-foreground/15 ps-4 text-foreground/70 [&>p]:my-2"
        {...props}
      />
    ),
    hr: () => <hr className="my-10 border-border/70" />,
    table: (props) => (
      <Frame variant="flat" className="my-6 overflow-x-auto">
        <table
          data-docs-table=""
          className="w-full border-collapse text-start text-[15px] sm:text-sm [&_tr:last-child>td]:border-0"
          {...props}
        />
      </Frame>
    ),
    th: (props) => (
      <th
        className="border-b border-border/70 px-4 py-2.5 text-start align-bottom text-[13px] font-normal whitespace-nowrap text-subtle"
        {...props}
      />
    ),
    td: (props) => (
      <td
        className="border-b border-border/60 px-4 py-2.5 align-top text-foreground/80 has-[[data-won]]:bg-green-500/10 [&_code]:whitespace-nowrap"
        {...props}
      />
    ),
    // A table cell's value where we win, filling the cell as on the why page.
    Won: ({ children }: { children: ReactNode }) => (
      <span
        data-won
        className="font-semibold text-green-800 dark:text-green-300"
      >
        {children}
      </span>
    ),
    img: (props) => <img className="my-6 rounded-2xl" alt="" {...props} />,
    // A guide's steps: each h2 inside is one, numbered down a line.
    Steps: ({ children }: { children: ReactNode }) => (
      <div
        data-steps=""
        className="relative my-8 ms-3 border-s border-border/70 ps-6 sm:ps-8 [counter-reset:step] [&>h2]:[counter-increment:step] [&>h2]:before:absolute [&>h2]:before:-start-3 [&>h2]:before:flex [&>h2]:before:size-6 [&>h2]:before:items-center [&>h2]:before:justify-center [&>h2]:before:rounded-full [&>h2]:before:border [&>h2]:before:border-border [&>h2]:before:bg-background [&>h2]:before:font-mono [&>h2]:before:text-xs [&>h2]:before:text-foreground/70 [&>h2]:before:content-[counter(step)] [&>h2:first-child]:mt-0 [&>h2]:after:hidden"
      >
        {children}
      </div>
    ),
    Cards: ({ children }: { children: ReactNode }) => (
      <div className="my-6 grid gap-3 sm:grid-cols-2">{children}</div>
    ),
    Card: (props: { title: string; description?: string; href: string }) => (
      <Card {...props} />
    ),
    Video: ({
      src,
      poster,
      title,
    }: {
      src: string;
      poster?: string;
      title?: string;
    }) => (
      <Frame className="my-6 overflow-hidden">
        <video
          src={src}
          poster={poster}
          aria-label={title}
          width={1920}
          height={1080}
          controls
          preload="none"
          playsInline
          className="block aspect-video h-auto w-full bg-black object-contain"
        />
      </Frame>
    ),
    Callout: ({ children }: { children: ReactNode }) => (
      <Frame
        variant="flat"
        role="note"
        className="my-6 overflow-hidden px-4 py-3 [&>p]:my-0 [&>ul]:mt-1.5 [&>ul]:mb-0 [&>ul]:gap-0.5"
      >
        {children}
      </Frame>
    ),
    // remark-npm's install blocks and the guide tabs, as the reference maps them.
    CodeBlockTabs,
    CodeBlockTabsList,
    CodeBlockTabsTrigger,
    CodeBlockTab,
    FrameworkTab: CodeBlockTab,
    FrameworkTabs,
    FrameworkContent,
    StyleTabs,
    ComponentExample,
    ComponentCards,
    ComponentGrid,
    ComponentIndex,
    CoreEntries,
    CoreExports,
    ChangelogPosts,
    Collapsible,
    StylingNote,
    ComponentMeta,
    ComponentNotes,
    ComponentTable,
    DataAttributesTable,
    DataAttributes: () => <DataAttributesTable />,
    CssVariables: () => null,
    TypeTable: () => null,
    StateTable: () => null,
    ReasonTable: () => null,
    ControllerTable: () => null,
    SpecList: () => null,
    CoreReference: () => null,
    CopyPrompt: () => (
      <CopyPromptButton className="inline-flex h-8 shrink-0 items-center bg-foreground px-3 text-sm font-medium whitespace-nowrap text-background outline-none hover:bg-foreground/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue focus-visible:outline-solid">
        Copy Prompt
      </CopyPromptButton>
    ),
    PropsTable,
    Stats,
    TokensTable,
    WebElementsTable,
    ...components,
  };
}
