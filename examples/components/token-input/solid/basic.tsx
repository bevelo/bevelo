// The Solid port of components/token-input/react/basic.tsx (token-input-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { TokenInput } from "@bevelo/solid";
import type { Token } from "@bevelo/core";

/** The host owns the tokens; every added or removed token is reported as a list. */
export function Example() {
  const [tokens, setTokens] = createSignal<readonly Token[]>([
    { id: "design", label: "design" },
    { id: "api", label: "api" },
  ]);
  const summary = () =>
    tokens().length + " tokens: " + tokens().map((token) => token.label).join(", ");
  return (
    <div class="stack">
      <TokenInput
        label="Labels"
        placeholder="Type a label and press Enter"
        tokens={tokens()}
        onChange={(next) => setTokens([...next])}
      />
      <p class="muted" data-log>{summary()}</p>
    </div>
  );
}
