import { registryComponent } from "@/lib/registry";

// Ported from apps/docs/src/main.tsx: the keyboard table and the notes list are
// the registry's, not prose kept in step by hand. A component that ships a key
// binding documents it here, and a note cannot exist on a page without existing
// in the entry the examples are written next to.

function docFor(component: string) {
  return registryComponent(component);
}

/** One component's keyboard interactions, as the APG table would list them. */
export function ComponentTable({ component }: { component: string }) {
  const entries = docFor(component)?.keyboard ?? [];
  if (entries.length === 0) {
    return <p className="docs-muted">This component adds no keyboard interactions of its own.</p>;
  }
  return (
    <div className="docs-table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Keys</th>
            <th scope="col">Does</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.keys + ":" + entry.does}>
              <td>
                {entry.keys.split(" ").map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
              </td>
              <td>{entry.does}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One component's behaviour and accessibility notes, in registry order. */
export function ComponentNotes({ component }: { component: string }) {
  const notes = docFor(component)?.notes ?? [];
  if (notes.length === 0) {
    return <p className="docs-muted">No notes beyond its keyboard table.</p>;
  }
  return (
    <ul>
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}
