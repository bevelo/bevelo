// Mixed text and tokens with @bevelo/solid: children switch TokenInput to
// segments. Attach inserts a file token at the caret, Backspace at the start of
// the editor removes the token before it, Enter sends.
import { createSignal } from "solid-js";
import {
  createTokenInputSegmentsController,
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
  toText,
} from "@bevelo/solid";
import type { TokenInputValue } from "@bevelo/solid";

export function Example() {
  const [value, setValue] = createSignal<TokenInputValue>([
    "Explain ",
    { type: "file", value: "src/routes.ts", label: "routes.ts" },
  ]);
  const [log, setLog] = createSignal("");
  const prompt = createTokenInputSegmentsController();
  return (
    <div class="stack">
      <TokenInput
        label="Prompt"
        value={value()}
        onChange={(next) => setValue(next)}
        onSubmit={(next) => setLog("Sent " + toText(next))}
        controller={prompt}
        renderToken={(token) => (
          <TokenInputToken>
            {token.label}
            <TokenInputTokenRemove />
          </TokenInputToken>
        )}
      >
        <TokenInputEditor aria-label="Prompt" placeholder="Ask anything" />
      </TokenInput>
      <button
        type="button"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => prompt.insert({ type: "file", value: "README.md", label: "README.md" })}
      >
        Attach README
      </button>
      <p class="muted" data-log>{log() || toText(value())}</p>
    </div>
  );
}
