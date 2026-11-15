import { referenceRows } from "@/lib/props";

// Ported from apps/docs/src/lib/reference.ts and the table in
// apps/docs/src/main.tsx. The rows come from the component's runtime prop
// schema, so this table cannot drift from the code.
export function PropsTable({ component }: { component: string }) {
  const rows = referenceRows(component);
  if (rows.length === 0) {
    return <p className="docs-muted">This component takes no props.</p>;
  }
  return (
    <div className="docs-table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Prop</th>
            <th scope="col">Kind</th>
            <th scope="col">Default</th>
            <th scope="col">Required</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <td>
                <code>{row.name}</code>
                {row.choices === undefined ? null : (
                  <span className="docs-chip">{row.choices.join(" · ")}</span>
                )}
              </td>
              <td>{row.kind}</td>
              <td>
                <code>{row.initial}</code>
              </td>
              <td>{row.required ? "yes" : "no"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
