import tokensData from "@/generated/reference/tokens.json";

/**
 * The Tokens page's table: every --ui-* declaration in the token file, grouped by
 * family, with both halves of each light-dark() pair and a swatch for the colours.
 *
 * Ported from apps/docs/src/lib/tokens.ts + main.tsx's TokensPage (the Vite docs
 * app). The data is generated from packages/styles/src/tokens.css by
 * scripts/generate-reference.mjs, so the page shows the declarations a host would
 * edit rather than a second copy: a token added, renamed or re-valued in the
 * package appears on the next build with no edit here.
 *
 * This is a Server Component on purpose: the table is static, and shipping the
 * token list to the browser would be the same bytes again in the client bundle.
 */

/** One declaration from the token file. */
interface TokenRow {
  readonly name: string;
  /** The declaration as written, e.g. "light-dark(#171717, #dedcd7)". */
  readonly value: string;
  readonly light: string;
  readonly dark: string;
  /** Whether the two halves differ, i.e. whether the token is themed at all. */
  readonly themed: boolean;
  /** The token this one forwards to, for the aliases at the end of the file. */
  readonly alias: string | null;
  readonly family: string;
  /** Whether each half is a colour a swatch can paint. */
  readonly colour: { readonly light: boolean; readonly dark: boolean };
}

interface TokenFamilyRow {
  readonly id: string;
  readonly title: string;
  readonly text: string;
}

const data = tokensData as { source: string; families: TokenFamilyRow[]; tokens: TokenRow[] };
const tokens = data.tokens;
const byName = new Map(tokens.map((token) => [token.name, token]));

/** The token a value forwards to, followed until it reaches a real value. */
function resolve(token: TokenRow): TokenRow {
  let current = token;
  const seen = new Set<string>();
  while (current.alias !== null && !seen.has(current.alias)) {
    const next = byName.get(current.alias);
    if (next === undefined) {
      return current;
    }
    seen.add(current.alias);
    current = next;
  }
  return current;
}

/** A swatch's inline style, or undefined when the token holds no colour there. */
function swatch(token: TokenRow, theme: "light" | "dark"): { background: string } | undefined {
  const resolved = resolve(token);
  const value = theme === "light" ? resolved.light : resolved.dark;
  const isColour = theme === "light" ? resolved.colour.light : resolved.colour.dark;
  return isColour ? { background: value } : undefined;
}

export function TokensTable() {
  if (tokens.length === 0) {
    return (
      <p className="docs-muted" role="note">
        The generator parsed no tokens out of <code>{data.source}</code>. An empty page means the
        generator did not run, not that the file has no tokens.
      </p>
    );
  }
  const themed = tokens.filter((token) => token.themed).length;
  const families = data.families
    .map((family) => ({ family, tokens: tokens.filter((token) => token.family === family.id) }))
    .filter((entry) => entry.tokens.length > 0);
  return (
    <>
      <dl className="docs-stats">
        <div>
          <dt>Tokens</dt>
          <dd>{tokens.length}</dd>
        </div>
        <div>
          <dt>Families</dt>
          <dd>{families.length}</dd>
        </div>
        <div>
          <dt>Themed</dt>
          <dd>{themed}</dd>
        </div>
      </dl>

      <nav className="docs-families" aria-label="Token families">
        {families.map((entry) => (
          <a key={entry.family.id} href={"#" + entry.family.id}>
            {entry.family.title} <span className="docs-muted">{entry.tokens.length}</span>
          </a>
        ))}
      </nav>

      {families.map((entry) => (
        <section key={entry.family.id} id={entry.family.id} className="docs-reference-section">
          <h2>{entry.family.title}</h2>
          <p className="docs-muted">{entry.family.text}</p>
          <div className="docs-table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Token</th>
                  <th scope="col">Light</th>
                  <th scope="col">Dark</th>
                </tr>
              </thead>
              <tbody>
                {entry.tokens.map((token) => (
                  <tr key={token.name}>
                    <td>
                      <code>{token.name}</code>
                      {token.alias === null ? null : (
                        <span className="docs-alias">forwards to {token.alias}</span>
                      )}
                    </td>
                    <td>
                      <span className="docs-swatch" style={swatch(token, "light")} aria-hidden="true" />
                      <code>{token.light}</code>
                    </td>
                    <td>
                      {token.themed ? (
                        <>
                          <span className="docs-swatch" style={swatch(token, "dark")} aria-hidden="true" />
                          <code>{token.dark}</code>
                        </>
                      ) : (
                        <span className="docs-muted">same in both themes</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}
