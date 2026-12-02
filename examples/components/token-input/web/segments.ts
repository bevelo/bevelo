// Mixed text and tokens with <bevelo-token-input-root>: the host writes the
// segments container and the editor. Attach inserts a file token at the caret,
// Backspace at the start of the editor removes the token before it, Enter sends.
import "@bevelo/web/elements/token-input";
import { segmentsToText } from "@bevelo/core";

export function mount(root: HTMLElement) {
  const prompt = document.createElement("bevelo-token-input-root");
  prompt.setAttribute("label", "Prompt");
  prompt.setAttribute("name", "prompt");
  prompt.defaultValue = ["Explain ", { type: "file", value: "src/routes.ts", label: "routes.ts" }];
  prompt.innerHTML = `<div data-part="segments"></div><input data-part="input-editor" aria-label="Prompt" placeholder="Ask anything">`;

  const attach = document.createElement("button");
  attach.type = "button";
  attach.textContent = "Attach README";
  attach.addEventListener("mousedown", (event) => event.preventDefault());
  attach.addEventListener("click", () => prompt.api.insert({ type: "file", value: "README.md", label: "README.md" }));

  const log = document.createElement("p");
  log.className = "muted";
  log.setAttribute("data-log", "");
  prompt.addEventListener("bevelo-change", (event) => {
    log.textContent = event.detail.reason + ": " + segmentsToText(event.detail.value);
  });
  prompt.addEventListener("bevelo-submit", (event) => {
    log.textContent = "Sent " + segmentsToText(event.detail.value);
  });

  const stack = document.createElement("div");
  stack.className = "stack";
  stack.append(prompt, attach, log);
  root.append(stack);
}
