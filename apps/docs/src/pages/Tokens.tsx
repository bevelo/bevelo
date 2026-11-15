import { useMemo } from "react";
import type { CSSProperties } from "react";
import { TOKENS, TOKEN_FAMILIES, isColour, tokensOf } from "../lib/tokens";
import type { Token } from "../lib/tokens";

/**
 * Scrolls to a section id. The site's hash is the route, so an in-page jump is
 * a button rather than a link: #state would be read as a page called state.
 */
export function jumpTo(id: string): void {
  document.getElementById(id)?.scrollIntoView?.({ block: "start" });
}

/**
 * The Tokens page: every --ui-* declaration the token file holds, grouped by
 * family, with both halves of every light-dark() pair and a swatch for the
 * colours.
 *
 * This is the page a host reads to theme the kit. The values come from
 * packages/styles/src/tokens.css through lib/tokens.ts, which parses the file at
 * build time, so the page shows the declarations a host would edit rather than a
 * second copy of them — and no value is retyped by hand.
 */
export function TokensPage() {
  const tokens = TOKENS;
  const byName = useMemo(() => new Map(tokens.map((token) => [token.name, token])), [tokens]);
  const counts = useMemo(
    () => TOKEN_FAMILIES.map((family) => ({ family, count: tokensOf(tokens, family.id).length })),
    [tokens],
  );

  /** The token a value forwards to, followed until it reaches a real value. */
  const resolve = (token: Token): Token => {
    let current = token;
    const seen = new Set<string>();
    while (current.alias !== undefined && !seen.has(current.alias)) {
      const next = byName.get(current.alias);
      if (next === undefined) {
        return current;
      }
      seen.add(current.alias);
      current = next;
    }
    return current;
  };

  /** A swatch's inline style, or undefined when the token holds no colour. */
  const swatch = (token: Token, theme: "light" | "dark"): CSSProperties | undefined => {
    const resolved = resolve(token);
    const value = theme === "light" ? resolved.light : resolved.dark;
    return isColour(value) ? { background: value } : undefined;
  };

  return (
    <article>
      <header className="hero">
        <p className="eyebrow">Reference</p>
        <h1>
          Tokens
          <span className="tag">--ui-*</span>
        </h1>
        <p className="lead">
          Every design decision a component could make lives in a CSS custom property, so a host
          themes the kit by setting variables instead of fighting selectors. base.css never writes a
          colour, a length or a duration of its own: it reads these names.
        </p>
        <dl className="meta">
          <div>
            <dt>Tokens</dt>
            <dd>{tokens.length}</dd>
          </div>
          <div>
            <dt>Families</dt>
            <dd>{TOKEN_FAMILIES.length}</dd>
          </div>
          <div>
            <dt>Themed</dt>
            <dd>{tokens.filter((token) => token.themed).length}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>
              <code>@ui-kit/styles/tokens.css</code>
            </dd>
          </div>
        </dl>
      </header>

      {tokens.length === 0 ? (
        <section className="block" role="note">
          <h3>No tokens parsed</h3>
          <p className="hint">
            The build did not inline <code>packages/styles/src/tokens.css</code>, so there is
            nothing to show. The page reads that file as text at build time; an empty table means the
            import did not resolve, not that the file has no tokens.
          </p>
        </section>
      ) : null}

      <nav className="toc" aria-label="Token families">
        <p className="section-label">Families</p>
        <ul>
          {counts.map(({ family, count }) => (
            <li key={family.id}>
              <button type="button" onClick={() => jumpTo(family.id)} disabled={count === 0}>
                {family.title} <span className="count">{count}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {TOKEN_FAMILIES.map((family) => {
        const familyTokens = tokensOf(tokens, family.id);
        if (familyTokens.length === 0) {
          return null;
        }
        return (
          <section className="block" id={family.id} key={family.id}>
            <h3>{family.title}</h3>
            <p className="hint">{family.text}</p>
            <table className="tokens">
              <thead>
                <tr>
                  <th>Token</th>
                  <th>Light</th>
                  <th>Dark</th>
                </tr>
              </thead>
              <tbody>
                {familyTokens.map((token) => (
                  <tr key={token.name}>
                    <td>
                      <code>{token.name}</code>
                      {token.alias === undefined ? null : (
                        <span className="alias">forwards to {token.alias}</span>
                      )}
                    </td>
                    <td className="value">
                      <span className="swatch" style={swatch(token, "light")} aria-hidden="true" />
                      <code>{token.light}</code>
                    </td>
                    <td className="value">
                      {token.themed ? (
                        <>
                          <span className="swatch" style={swatch(token, "dark")} aria-hidden="true" />
                          <code>{token.dark}</code>
                        </>
                      ) : (
                        <span className="hint">same in both themes</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </article>
  );
}
