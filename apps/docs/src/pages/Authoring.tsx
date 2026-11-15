import { compileMdx, docsScope, renderMdx } from "../lib/mdx";
import { jumpTo } from "./Tokens";

/**
 * The Authoring page: the MDX subset, described in the subset.
 *
 * The page's own body is apps/docs/src/content/authoring.mdx, compiled at
 * module load by the compiler it documents. That is deliberate: documenting a
 * grammar with examples that the grammar does not render would be a second
 * implementation to keep true. Everything a reader sees below the header comes
 * out of compileMdx, including the block components, and the same file is
 * compiled by check-mdx.mjs and by lib/mdx.ts's own build-time guide loader.
 *
 * The raw text is read by Vite (import.meta.glob with ?raw), the same mechanism
 * sources.ts uses for the example modules, so there is no runtime fetch and no
 * second copy of the content.
 */

interface RawModuleGlob {
  glob(
    pattern: string,
    options: { query: string; import: string; eager: true },
  ): Record<string, string>;
}

// The call must stay a direct import.meta.glob: the transform is syntactic, and
// a glob hoisted into a local helper is not rewritten at build time.
const rawAuthoring = (import.meta as ImportMeta & RawModuleGlob).glob(
  "../content/authoring.mdx",
  { query: "?raw", import: "default", eager: true },
);

const source = Object.values(rawAuthoring)[0];
if (source === undefined) {
  throw new Error("the Authoring page could not find src/content/authoring.mdx");
}

const compiled = compileMdx(source, docsScope);
const title = compiled.frontmatter.title ?? "Authoring MDX";
const summary = compiled.frontmatter.summary ?? "";

export function AuthoringPage() {
  return (
    <article className="guide authoring">
      <header>
        <p className="eyebrow">Reference</p>
        <h1>{title}</h1>
        <p className="lead">{summary}</p>
      </header>
      <nav className="toc" aria-label={"On this page: " + title}>
        <p className="section-label">On this page</p>
        <ul>
          {compiled.headings.map((heading) => (
            <li key={heading.id}>
              <button type="button" onClick={() => jumpTo(heading.id)}>
                {heading.text}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {renderMdx(compiled.blocks)}
    </article>
  );
}
