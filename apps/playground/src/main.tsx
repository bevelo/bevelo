import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { examples } from "@ui-next/examples";
import type { Example } from "@ui-next/examples";
import "./styles.css";

const components = [...new Set(examples.map((example) => example.component))];

function ExampleCard({ example }: { example: Example }) {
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
  const [component, setComponent] = useState(components[0] ?? "");
  return (
    <div className="app">
      <nav>
        <h1>ui-next</h1>
        {components.map((name) => (
          <button
            key={name}
            type="button"
            className={name === component ? "active" : undefined}
            onClick={() => setComponent(name)}
          >
            {name}
          </button>
        ))}
      </nav>
      <main>
        {examples
          .filter((example) => example.component === component)
          .map((example) => (
            <ExampleCard key={example.id} example={example} />
          ))}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
