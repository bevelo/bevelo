import "@bevelo/web/elements/kbd";

export function mount(root: HTMLElement) {
  const chord = document.createElement("bevelo-kbd");
  chord.keys = ["Ctrl", "Shift", "P"];
  const single = document.createElement("bevelo-kbd");
  single.label = "Esc";
  const line = document.createElement("p");
  line.append("Open the palette with ", chord, " and close it with ", single, ".");
  root.append(line);
}
