import "@bevelo/web/elements/token-input";

export function mount(root: HTMLElement) {
  const tokens = document.createElement("ui-token-input");
  tokens.label = "Tags";
  tokens.placeholder = "Add a tag";
  tokens.setAttribute("name", "tags");
  tokens.suggestions = ["design", "research", "engineering", "marketing"];
  tokens.tokens = [{ id: "design", label: "design" }];
  tokens.addEventListener("ui-change", (event) => {
    tokens.tokens = event.detail;
  });
  root.append(tokens);
}
