import "@bevelo/web/elements/scroll-area";

export function mount(root: HTMLElement) {
  const area = document.createElement("bevelo-scroll-area");
  area.label = "Release notes";
  area.style.height = "140px";
  area.innerHTML = Array.from({ length: 12 }, (_, index) => "<p>Release note " + (index + 1) + "</p>").join("");
  root.append(area);
}
