import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { examples } from "@ui-next/examples";
import type { Example } from "@ui-next/examples";
import "./styles.css";

// The docs app is generated from the same example data the playground uses, so
// a documented snippet cannot drift from a runnable one. Component metadata
// lives next to the component in the future; for now the example list is the
// source of truth for what exists.

interface DocPage {
  id: string;
  component: string;
  title: string;
  description: string;
}

const pages: DocPage[] = [...new Set(examples.map((example) => example.component))].map(
  (component) => {
    const first = examples.find((example) => example.component === component)!;
    return {
      id: component,
      component,
      title: component,
      description: first.description,
    };
  },
);

function ExampleBlock({ example }: { example: Example }) {
  return (
    <section className="example" id={example.id}>
      <h3>{example.title}</h3>
      <p>{example.description}</p>
      <div className="stage">
        <example.render />
      </div>
      <p className="source">
        <code>{example.id}</code> — `examples/src/{example.component}.tsx`
      </p>
    </section>
  );
}

function App() {
  const [active, setActive] = useState(pages[0]?.id ?? "");
  useEffect(() => {
    const fromHash = window.location.hash.replace("#", "");
    if (fromHash) {
      setActive(fromHash);
    }
  }, []);
  const page = pages.find((candidate) => candidate.id === active) ?? pages[0];

  return (
    <div className="docs">
      <aside>
        <h1>ui-next</h1>
        <nav>
          {pages.map((candidate) => (
            <a
              key={candidate.id}
              href={`#${candidate.id}`}
              className={candidate.id === page?.id ? "active" : undefined}
              onClick={() => setActive(candidate.id)}
            >
              {candidate.title}
            </a>
          ))}
        </nav>
      </aside>
      <main>
        {page ? (
          <>
            <header>
              <h2>{page.title}</h2>
              <p>{page.description}</p>
            </header>
            {examples
              .filter((example) => example.component === page.component)
              .map((example) => (
                <ExampleBlock key={example.id} example={example} />
              ))}
          </>
        ) : (
          <p>No examples yet.</p>
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
