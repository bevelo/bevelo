import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { components } from "@ui-kit/examples";
import type { ComponentDoc } from "@ui-kit/examples";
// The kit's own tokens and base layer first, then this app's chrome on top.
import "@ui-kit/styles/index.css";
// The examples' own layout classes (row, stack, muted) and their demo look.
import "@ui-kit/examples/styles.css";
import { Sink } from "./tiles";
import { PropControls } from "./props";
import "./styles.css";

// The playground has two views, both from the same source as the docs site:
//
//   Sink        the bento tiles, imported from ./tiles, which the docs site also
//               renders at #sink. One module, so the two cannot drift.
//   Components  one component's examples plus its schema-derived control panel,
//               where the panel is the reason this app exists: change a prop,
//               watch the component, copy the JSON.

function ExampleCard({ example }: { example: ComponentDoc["examples"][number] }) {
  return (
    <section className="pg-card" data-example={example.id}>
      <header>
        <h2>{example.title}</h2>
        <code>{example.id}</code>
      </header>
      <p className="pg-description">{example.description}</p>
      <div className="pg-stage">
        <example.render />
      </div>
    </section>
  );
}

function ComponentView({ doc }: { doc: ComponentDoc }) {
  return (
    <>
      <header className="pg-page">
        <p className="pg-eyebrow">Component</p>
        <h1>{doc.title}</h1>
        <p>{doc.description}</p>
      </header>
      <PropControls name={doc.name} title={doc.title} />
      {doc.examples.map((example) => (
        <ExampleCard key={example.id} example={example} />
      ))}
    </>
  );
}

function SinkView() {
  return (
    <>
      <header className="pg-page">
        <p className="pg-eyebrow">Sink</p>
        <h1>Every family at once</h1>
        <p>
          Tiles that each exercise one family — forms, overlays, collections, motion, drag,
          language and the reference controls — filtered by family or by the names their demos
          use. The docs site renders this same list at #sink.
        </p>
      </header>
      <Sink />
    </>
  );
}

function App() {
  const [view, setView] = useState<string>("sink");
  const doc = components.find((candidate) => candidate.name === view);
  return (
    <div className="pg">
      <nav className="pg-nav" aria-label="Views and components">
        <p className="pg-brand">ui-kit</p>
        <p className="pg-label">Playground</p>
        <button
          type="button"
          className={view === "sink" ? "active" : undefined}
          aria-current={view === "sink" ? "page" : undefined}
          onClick={() => setView("sink")}
        >
          Sink
        </button>
        <p className="pg-label">Components</p>
        {components.map((candidate) => (
          <button
            key={candidate.name}
            type="button"
            className={candidate.name === doc?.name ? "active" : undefined}
            aria-current={candidate.name === doc?.name ? "page" : undefined}
            onClick={() => setView(candidate.name)}
          >
            {candidate.title}
          </button>
        ))}
      </nav>
      <main className="pg-main">
        {doc === undefined ? <SinkView /> : <ComponentView doc={doc} />}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
