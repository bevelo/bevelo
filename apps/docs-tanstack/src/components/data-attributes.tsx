import contract from "@/generated/reference/data-attributes.json";

/**
 * The data-attributes page: the data-* and aria-* contract, per component, plus
 * the parts each component names with data-part.
 *
 * Ported from apps/docs/src/lib/data-attributes.ts and its page (the Vite docs
 * app). The authored half - what an attribute is for, and the families the page
 * groups them into - is that module's, imported by scripts/generate-reference.mjs
 * and written to src/generated/reference/data-attributes.json, so the two docs
 * surfaces cannot describe one attribute two ways. The part list is derived from
 * the component sources the same way the Vite page's is.
 */

interface FamilyRow {
  readonly id: string;
  readonly title: string;
  readonly text: string;
}

interface MeaningRow {
  readonly family: string;
  readonly text: string;
  readonly values: readonly string[];
}

interface PartRow {
  readonly component: string;
  readonly parts: readonly string[];
}

const data = contract as unknown as {
  families: FamilyRow[];
  attributes: Record<string, MeaningRow>;
  components: Record<string, readonly string[]>;
  parts: PartRow[];
};

/** The attribute names of one family, in the contract's declaration order. */
function attributesIn(family: string): { name: string; meaning: MeaningRow }[] {
  return Object.entries(data.attributes)
    .filter(([, meaning]) => meaning.family === family)
    .map(([name, meaning]) => ({ name, meaning }));
}

export function DataAttributesTable() {
  const attributeCount = Object.keys(data.attributes).length;
  const componentCount = Object.keys(data.components).length;
  const partCount = data.parts.reduce((total, row) => total + row.parts.length, 0);

  if (attributeCount === 0) {
    return (
      <p className="docs-muted" role="note">
        The generator could not read the attribute contract, so this page has nothing to show. Run
        <code>pnpm --filter @ui-kit/docs-tanstack generate</code>.
      </p>
    );
  }

  return (
    <>
      <dl className="docs-stats">
        <div>
          <dt>Attributes</dt>
          <dd>{attributeCount}</dd>
        </div>
        <div>
          <dt>Components</dt>
          <dd>{componentCount}</dd>
        </div>
        <div>
          <dt>Parts</dt>
          <dd>{partCount}</dd>
        </div>
      </dl>

      <nav className="docs-families" aria-label="Attribute families">
        {data.families.map((family) => (
          <a key={family.id} href={"#" + family.id}>
            {family.title} <span className="docs-muted">{attributesIn(family.id).length}</span>
          </a>
        ))}
      </nav>

      {data.families.map((family) => {
        const entries = attributesIn(family.id);
        if (entries.length === 0) {
          return null;
        }
        return (
          <section key={family.id} id={family.id} className="docs-reference-section">
            <h2>{family.title}</h2>
            <p className="docs-muted">{family.text}</p>
            <div className="docs-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Attribute</th>
                    <th scope="col">What it says</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map(({ name, meaning }) => (
                    <tr key={name}>
                      <td>
                        <code>{name}</code>
                        {meaning.values.length === 0 ? null : (
                          <span className="docs-chip">{meaning.values.join(" · ")}</span>
                        )}
                      </td>
                      <td>{meaning.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      {/* Not "parts": the family table above already owns that id (its own family
          id is "parts"), and two sections with one id is invalid HTML and an
          ambiguous anchor. */}
      <section id="part-names" className="docs-reference-section">
        <h2>Parts</h2>
        <p className="docs-muted">
          Which structural sub-element an element is: <code>data-part</code> names it, so a rule does
          not depend on the tag a component chose. The names are read out of{" "}
          <code>packages/core/src/components</code>; a component that names no part is omitted. A
          portalled part (a dialog or menu panel) lives under the layer root, so a host takes it over
          with the React adapter&apos;s <code>usePart</code>.
        </p>
        <div className="docs-table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Component</th>
                <th scope="col">Parts</th>
              </tr>
            </thead>
            <tbody>
              {data.parts.map((row) => (
                <tr key={row.component}>
                  <td>
                    <code>{row.component}</code>
                  </td>
                  <td>
                    <span className="docs-chips">
                      {row.parts.map((part) => (
                        <code className="docs-chip" key={part}>
                          {part}
                        </code>
                      ))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="per-component" className="docs-reference-section">
        <h2>By component</h2>
        <p className="docs-muted">
          Every attribute one component emits, in one place: select on these instead of guessing at
          a class name.
        </p>
        <div className="docs-table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Component</th>
                <th scope="col">Attributes</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(data.components).map(([component, names]) => (
                <tr key={component}>
                  <td>
                    <code>{component}</code>
                  </td>
                  <td>
                    <span className="docs-chips">
                      {names.map((name) => (
                        <code className="docs-chip" key={name}>
                          {name}
                        </code>
                      ))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
