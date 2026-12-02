import "@bevelo/web/elements/resizable";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const resizable = document.createElement("bevelo-resizable");
  resizable.label = "Editor layout";
  resizable.panels = [
    { id: "files", defaultSize: 30, min: 15 },
    { id: "editor", defaultSize: 70, min: 40 },
  ];
  resizable.innerHTML = '<div class="muted">Files</div><div class="muted">Editor</div>';
  resizable.style.height = "160px";
  resizable.addEventListener("bevelo-resize", (event) => log(root, "sizes: " + event.detail.map((size) => Math.round(size)).join(" / ")));
  root.append(resizable);
}
