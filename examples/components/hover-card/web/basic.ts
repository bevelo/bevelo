import "@bevelo/web/elements/hover-card";

export function mount(root: HTMLElement) {
  const link = document.createElement("a");
  link.href = "#profile";
  link.textContent = "@ada";
  const card = document.createElement("bevelo-hover-card");
  card.label = "Ada Lovelace";
  card.anchor = () => link;
  card.innerHTML = "<strong>Ada Lovelace</strong><p>Wrote the first published program.</p>";
  const line = document.createElement("p");
  line.append("Hover or focus ", link, " to preview the profile.");
  root.append(line, card);
}
