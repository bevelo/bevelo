import "@bevelo/web/sortable-board-strict";
import { BOARD_COMPONENT, type BoardColumns } from "../shared";

export function mount(root: HTMLElement): void {
  const board = document.createElement("bevelo-strict-sortable-board");
  board.setAttribute("label", "Web board");
  board.setAttribute("board-id", "web-board");
  board.className = "board";
  // A keyed host: a card keeps its element when it changes column, the way a framework's
  // keyed list keeps it, so the board can hand focus back to it after a keyboard drop.
  const sections = new Map<string, HTMLElement>();
  const cards = new Map<string, HTMLElement>();
  const cardOf = (id: string): HTMLElement => {
    let card = cards.get(id);
    if (card === undefined) {
      card = document.createElement("div");
      card.dataset.id = id;
      card.className = "board-card";
      card.textContent = id;
      cards.set(id, card);
    }
    return card;
  };
  const render = (columns: BoardColumns): void => {
    for (const column of columns) {
      let section = sections.get(column.id);
      if (section === undefined) {
        section = document.createElement("section");
        section.dataset.containerId = column.id;
        section.className = "board-column";
        section.setAttribute("aria-label", column.id);
        sections.set(column.id, section);
        board.append(section);
      }
      section.replaceChildren(...column.items.map(cardOf));
    }
  };
  render(BOARD_COMPONENT);
  board.addEventListener("board-change", (event) => {
    const next = (event as CustomEvent<BoardColumns>).detail;
    render(next);
    // The element is controlled: the host hands back the board it committed.
    (board as HTMLElement & { containers: BoardColumns }).containers = next;
  });
  root.append(board);
}
