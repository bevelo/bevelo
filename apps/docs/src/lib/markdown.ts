import { createElement } from "react";
import type { ReactNode } from "react";

/**
 * The markdown the content uses, parsed into plain objects the app renders.
 *
 * Ported from the reference docs' lib/page-markdown.ts + lib/section-markdown.ts
 * (/Users/milo/work/ui-sdk-repo/apps/docs/lib). Those modules walked MDX and
 * wrote markdown out for agents and packaged docs; this one walks the same
 * subset of markdown — ATX headings, paragraphs, bullet and ordered lists,
 * fenced code, and inline code, bold and links — and returns a block tree
 * instead of a string, because this app renders it rather than shipping it.
 *
 * The subset is deliberate: it is exactly what the guides and CHANGELOG.md are
 * written in. Anything outside it (tables, raw HTML, reference-style links) is
 * not supported and shows up as its literal text instead of being guessed at.
 */

/** A run inside a line: text, or one of the three inline spans the content uses. */
export type Inline =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "code"; readonly text: string }
  | { readonly type: "strong"; readonly text: string }
  | { readonly type: "link"; readonly text: string; readonly href: string };

/** A block of the document, in reading order. */
export type Block =
  | {
      readonly type: "heading";
      readonly depth: 1 | 2 | 3 | 4 | 5 | 6;
      readonly text: string;
      readonly id: string;
    }
  | { readonly type: "paragraph"; readonly inline: readonly Inline[] }
  | { readonly type: "list"; readonly ordered: boolean; readonly items: readonly (readonly Inline[])[] }
  | { readonly type: "code"; readonly lang: string; readonly text: string };

const headingPattern = /^(#{1,6})\s+(.*?)\s*$/;
const fencePattern = /^\s*`{3,}\s*([\w-]*)\s*$/;
const bulletPattern = /^\s*[-*]\s+(.*)$/;
const orderedPattern = /^\s*\d+[.)]\s+(.*)$/;

/**
 * The id a heading gets, the way the reference slugs one: lowercase, anything
 * that is not a letter, number, space or hyphen removed, then spaces to hyphens.
 * Search hits and anchors both come from here, so a hit cannot point at a
 * heading the page does not have.
 */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}

/**
 * The inline scanner: one pass for the three markers the content uses. An
 * unmatched marker stays literal text rather than swallowing the rest of the
 * line, which is what makes an author's typo visible instead of silent.
 */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let plain = "";
  let index = 0;

  const flush = () => {
    if (plain !== "") {
      out.push({ type: "text", text: plain });
      plain = "";
    }
  };

  while (index < text.length) {
    const rest = text.slice(index);
    const code = /^`([^`]+)`/.exec(rest);
    if (code) {
      flush();
      out.push({ type: "code", text: code[1] ?? "" });
      index += code[0].length;
      continue;
    }
    const strong = /^\*\*([^*]+)\*\*/.exec(rest);
    if (strong) {
      flush();
      out.push({ type: "strong", text: strong[1] ?? "" });
      index += strong[0].length;
      continue;
    }
    const link = /^\[([^\]]*)\]\(([^)\s]+)\)/.exec(rest);
    if (link) {
      flush();
      out.push({ type: "link", text: link[1] ?? "", href: link[2] ?? "" });
      index += link[0].length;
      continue;
    }
    plain += text[index] ?? "";
    index += 1;
  }
  flush();
  return out;
}

/**
 * One markdown document as blocks. A fenced block keeps its lines exactly; a
 * list ends at the first line that is neither an item nor a blank line inside
 * it; a blank line ends a paragraph.
 */
export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n?/gu, "\n").split("\n");
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";

    if (line.trim() === "") {
      index += 1;
      continue;
    }

    if (fencePattern.test(line)) {
      const lang = fencePattern.exec(line)?.[1] ?? "";
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !fencePattern.test(lines[index] ?? "")) {
        body.push(lines[index] ?? "");
        index += 1;
      }
      index += 1;
      blocks.push({ type: "code", lang, text: body.join("\n") });
      continue;
    }

    const heading = headingPattern.exec(line);
    if (heading) {
      const depth = (heading[1] ?? "#").length as 1 | 2 | 3 | 4 | 5 | 6;
      const text = heading[2] ?? "";
      blocks.push({ type: "heading", depth, text, id: slug(text) });
      index += 1;
      continue;
    }

    const bullet = bulletPattern.exec(line);
    const ordered = bullet === null ? orderedPattern.exec(line) : null;
    if (bullet !== null || ordered !== null) {
      const orderedList = ordered !== null;
      const pattern = orderedList ? orderedPattern : bulletPattern;
      const items: Inline[][] = [];
      while (index < lines.length) {
        const current = lines[index] ?? "";
        const item = pattern.exec(current);
        if (item === null) {
          const next = lines[index + 1] ?? "";
          if (current.trim() === "" && pattern.test(next)) {
            index += 1;
            continue;
          }
          break;
        }
        items.push(parseInline(item[1] ?? ""));
        index += 1;
      }
      blocks.push({ type: "list", ordered: orderedList, items });
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length) {
      const current = lines[index] ?? "";
      if (
        current.trim() === "" ||
        headingPattern.test(current) ||
        fencePattern.test(current) ||
        bulletPattern.test(current) ||
        orderedPattern.test(current)
      ) {
        break;
      }
      paragraph.push(current.trim());
      index += 1;
    }
    blocks.push({ type: "paragraph", inline: parseInline(paragraph.join(" ")) });
  }

  return blocks;
}

/** The document's headings, in order, for a table of contents. */
export function headingsOf(
  blocks: readonly Block[],
): { id: string; depth: number; text: string }[] {
  return blocks.flatMap((block) =>
    block.type === "heading" ? [{ id: block.id, depth: block.depth, text: block.text }] : [],
  );
}

/** One line of text per prose block, for a search entry. Code is left out: it is not prose. */
export function textOf(blocks: readonly Block[]): string[] {
  const inlineText = (inline: readonly Inline[]) =>
    inline.map((run) => run.text).join("");
  return blocks.flatMap((block) => {
    switch (block.type) {
      case "paragraph":
        return [inlineText(block.inline)];
      case "list":
        return block.items.map(inlineText);
      case "code":
      case "heading":
        return [];
    }
  });
}

/**
 * The blocks as React nodes. Keys come from a block's position, which is stable
 * for a document parsed once; nothing here depends on identity across renders.
 */
export function renderMarkdown(blocks: readonly Block[]): ReactNode {
  return blocks.map((block, at) => {
    switch (block.type) {
      case "heading": {
        const tag = "h" + block.depth;
        return createElement(tag, { key: at, id: block.id }, block.text);
      }
      case "paragraph":
        return createElement("p", { key: at }, renderInline(block.inline));
      case "list": {
        const tag = block.ordered ? "ol" : "ul";
        return createElement(
          tag,
          { key: at },
          block.items.map((item, itemAt) =>
            createElement("li", { key: itemAt }, renderInline(item)),
          ),
        );
      }
      case "code":
        return createElement(
          "pre",
          { key: at },
          createElement("code", block.lang === "" ? null : { "data-lang": block.lang }, block.text),
        );
    }
  });
}

function renderInline(inline: readonly Inline[]): ReactNode {
  return inline.map((run, at) => {
    switch (run.type) {
      case "text":
        return run.text;
      case "code":
        return createElement("code", { key: at }, run.text);
      case "strong":
        return createElement("strong", { key: at }, run.text);
      case "link":
        return createElement("a", { key: at, href: run.href }, run.text);
    }
  });
}
