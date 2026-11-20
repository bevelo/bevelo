import { renderToString } from "solid-js/web";
import { createComponent, type Component } from "solid-js";

const examples = import.meta.glob<{ Example: Component }>([
  "../components/*/solid/*.tsx",
]);

function render(module: { Example: Component }) {
  return renderToString(() => createComponent(module.Example, {}));
}

export { examples, render };
