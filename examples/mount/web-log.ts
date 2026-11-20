// The "what happened" line a web example ends with. React variants own their
// <p data-log> element; here one helper creates it on first write so an
// example that never reports stays markup-only.
export function log(root: HTMLElement, message: string): void {
  let line = root.querySelector<HTMLElement>("[data-log]");
  if (line === null) {
    line = document.createElement("p");
    line.setAttribute("data-log", "");
    root.append(line);
  }
  line.textContent = message;
}
