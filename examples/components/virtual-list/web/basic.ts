import "@bevelo/web/elements/virtual-list";

export function mount(root: HTMLElement) {
  const list = document.createElement("bevelo-virtual-list");
  list.label = "Ten thousand rows";
  list.count = 10000;
  list.itemSize = 32;
  list.height = 240;
  list.renderRow = (index) => ({ tag: "span", attrs: { class: "muted" }, children: ["Row " + (index + 1)] });
  root.append(list);
}
