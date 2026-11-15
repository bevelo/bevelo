// The sink in the docs: the same tiles the playground renders, at #sink.
//
// The tile set lives once, in apps/playground/src/tiles.tsx, next to the
// playground shell that also renders it. Two apps, one module: a tile added for
// the fast loop cannot be missing from the docs, and a demo fixed here is fixed
// in both places. The stylesheet is the playground's too (apps/playground/src/
// styles.css), and every rule in it is scoped under .sink or .pg, so importing
// it for the sink does not reach the docs' own chrome.

import { Sink as SinkGrid } from "../../../playground/src/tiles";
import "../../../playground/src/styles.css";

export function Sink() {
  return (
    <article className="sink-page">
      <header className="hero">
        <p className="eyebrow">Sink</p>
        <h1>Every family at once</h1>
        <p className="lead">
          Small interfaces built only from the kit, each tagged with the components it uses.
          Filter by family, or search the names a tile's demo calls. The same tiles run in the
          playground, where their sources are editable. Tiles marked Planned are the reference's
          remaining slots: named and framed, not built.
        </p>
      </header>
      <SinkGrid />
    </article>
  );
}
