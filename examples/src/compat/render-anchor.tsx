// The render prop: replace the element, keep the behaviour.
//
// The kit's wrapper normally renders the part's element itself. `render`
// receives the same part props the wrapper would spread (ARIA, the press
// listeners, the host's className/ref) so a host can make the button a link and
// still get exactly one press path with the same details.

import { useState } from "react";
import { Button } from "@bevelo/react";

/** A button that renders an anchor, keeping the press contract. */
export function SaveLink() {
  const [log, setLog] = useState("not pressed");
  return (
    <div className="stack">
      <div className="row">
        <Button
          onClick={(_event, details) => setLog("link pressed via " + details.source)}
          render={(part) => (
            <a {...part} href="/x">
              Save
            </a>
          )}
        />
      </div>
      <p data-log>{log}</p>
    </div>
  );
}

export const renderAnchorExample = {
  id: "compat-render-anchor",
  title: "render replaces the element",
  description:
    "render(part, state) returns the host's own element; the part props carry the ARIA, the ref and the listeners, so the press still works and the element is announced as a link.",
  render: () => <SaveLink />,
} as const;
