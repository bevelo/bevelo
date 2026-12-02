import "@bevelo/web/elements/virtual-list";

export function mount(root: HTMLElement) {
  const stack = document.createElement("div");
  stack.className = "stack";
  const buttons = document.createElement("div");
  buttons.className = "row";
  const list = document.createElement("bevelo-virtual-list");
  list.label = "Invoices";
  list.count = 1000;
  list.itemSize = 28;
  list.height = 200;
  list.renderRow = (index) => ["Invoice " + String(index + 1)];
  const jumps: readonly [string, number, "start" | "center" | "end"][] = [
    ["First row", 0, "start"],
    ["Row 500 in the centre", 500, "center"],
    ["Last row", 999, "end"],
  ];
  for (const [text, index, align] of jumps) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.addEventListener("click", () => list.api.scrollToIndex(index, align));
    buttons.append(button);
  }
  stack.append(buttons, list);
  root.append(stack);
}
