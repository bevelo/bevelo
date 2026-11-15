import { useMemo } from "react";
import { parseMarkdown, renderMarkdown } from "../lib/markdown";

/**
 * The Changelog page: the repo's CHANGELOG.md, rendered by lib/markdown.ts.
 *
 * Ported from the reference docs' content/docs/core/changelog pages and
 * components/changelog-posts.tsx, which listed dated release posts. This repo
 * keeps one CHANGELOG.md written from the git history, grouped by the milestone
 * each commit closed, so the page renders that file rather than a second copy:
 * it is read as text at build time (Vite's ?raw glob) and parsed by the same
 * markdown parser the guides use.
 */

// @ts-expect-error -- Vite's import.meta.glob; vite/client types are not installed in this app.
const files = import.meta.glob("../../../../CHANGELOG.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const source = files["../../../../CHANGELOG.md"] ?? "";

/** One milestone entry: the commit, the day, and what it closed. */
interface Entry {
  readonly commit: string;
  readonly date: string;
  readonly text: string;
}

/** The commit lines of the changelog, in the file's order. */
function entriesOf(markdown: string): Entry[] {
  return markdown.split("\n").flatMap((line) => {
    const match = /^-\s+`([0-9a-f]{7,40})`\s+\((\d{4}-\d{2}-\d{2})\)\s+(.*)$/u.exec(line.trim());
    if (match === null) {
      return [];
    }
    return [{ commit: match[1] ?? "", date: match[2] ?? "", text: match[3] ?? "" }];
  });
}

export function ChangelogPage() {
  const blocks = useMemo(
    () => parseMarkdown(source).filter((block) => block.type !== "heading" || block.depth !== 1),
    [],
  );
  const entries = useMemo(() => entriesOf(source), []);

  return (
    <article className="guide changelog">
      <header className="hero">
        <p className="eyebrow">Reference</p>
        <h1>
          Changelog
          <span className="tag">CHANGELOG.md</span>
        </h1>
        <p className="lead">
          Written from the git history, newest last, grouped by the milestone each commit closed.
          Versions are not tagged yet: the packages are workspace-internal and every consumer is in
          this repository. The text below is the file itself, parsed here.
        </p>
        <dl className="meta">
          <div>
            <dt>Milestones</dt>
            <dd>{entries.length}</dd>
          </div>
          <div>
            <dt>First</dt>
            <dd>{entries[0]?.date ?? "—"}</dd>
          </div>
          <div>
            <dt>Latest</dt>
            <dd>{entries.at(-1)?.date ?? "—"}</dd>
          </div>
        </dl>
      </header>

      {/* The file is the list, so it is rendered once, as markdown: a table of the
          same entries above it would only repeat it. The commit lines are parsed
          anyway, because the counts in the hero come from them. */}
      <section className="block">
        {renderMarkdown(blocks)}
      </section>
    </article>
  );
}
