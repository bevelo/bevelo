import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { components } from "@ui-kit/examples";
import type { ComponentDoc } from "@ui-kit/examples";
// The kit's own tokens and base layer first, then this app's chrome on top.
import "@ui-kit/styles/index.css";
// The examples' own layout classes (row, stack, muted) and their demo look.
import "@ui-kit/examples/styles.css";
import "./styles.css";

// The playground runs the same example modules the docs site renders. Its job is
// to be the fast loop: pick a component, change its code, see the behaviour. The
// docs site is the same content plus prose, keyboard tables and the API.

function ExampleCard({ example }: { example: ComponentDoc["examples"][number] }) {
  return (
    <section className="card" data-example={example.id}>
      <header>
        <h2>{example.title}</h2>
        <code>{example.id}</code>
      </header>
      <p className="description">{example.description}</p>
      <div className="stage">
        <example.render />
      </div>
    </section>
  );
}

function App() {
  const [active, setActive] = useState(components[0]?.name ?? "");
  const doc = components.find((candidate) => candidate.name === active) ?? components[0];
  return (
    <div className="app">
      <nav aria-label="Components">
        <p className="brand">ui-kit</p>
        <p className="nav-label">Playground</p>
        {components.map((candidate) => (
          <button
            key={candidate.name}
            type="button"
            className={candidate.name === doc?.name ? "active" : undefined}
            aria-current={candidate.name === doc?.name ? "page" : undefined}
            onClick={() => setActive(candidate.name)}
          >
            {candidate.title}
          </button>
        ))}
      </nav>
      <main>
        {doc ? (
          <>
            <header className="page">
              <p className="eyebrow">Component</p>
              <h1>{doc.title}</h1>
              <p>{doc.description}</p>
            </header>
            {doc.examples.map((example) => (
              <ExampleCard key={example.id} example={example} />
            ))}
          </>
        ) : (
          <p>No examples yet.</p>
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);