// The shared types and pure layout maths of the resizable panel group: panels
// sized in percent of the group's length, laid out along one axis.
//
// Internal module: not a public subpath.

/** One panel of the group. Sizes are percentages of the group's length. */
export interface ResizablePanel {
  readonly id: string;
  /** Smallest size, in percent. Defaults to 0. */
  readonly min?: number;
  /** Largest size, in percent. Defaults to 100. */
  readonly max?: number;
  /** Starting size, in percent. Relative values are normalised to a 100 total. */
  readonly defaultSize: number;
}

/** The axis panels are laid out along. */
export type ResizableDirection = "horizontal" | "vertical";

/**
 * The layout after one panel takes `size`: its following neighbour (the
 * preceding one for the last panel) absorbs the difference, never going below
 * zero. An index outside the list or a group of one leaves the layout as it is.
 */
export function resizePanelIn(sizes: readonly number[], index: number, size: number): number[] {
  const next = [...sizes];
  if (index < 0 || index >= next.length || !Number.isFinite(size)) return next;
  const neighbour = index + 1 < next.length ? index + 1 : index - 1;
  const delta = size - (next[index] ?? 0);
  next[index] = size;
  if (neighbour >= 0) next[neighbour] = Math.max(0, (next[neighbour] ?? 0) - delta);
  return next;
}

/** A panel at or under this size, in percent, counts as collapsed. */
export const RESIZABLE_COLLAPSED_AT = 1;

/** The controller every adapter's resizable group offers its host. */
export interface ResizableController {
  /** The current sizes, in percent, in panel order. */
  sizes(): readonly number[];
  /** The same list as `sizes()`, under the name layout-minded hosts look for. */
  getLayout(): readonly number[];
  /** Sets every size at once, or one panel's size by its id with its neighbour absorbing the change. */
  resize(sizesOrPanelId: readonly number[] | string, size?: number | string): void;
  /** Shrinks a panel to zero; its neighbour takes the space. */
  collapse(panelId: string): void;
  /** Restores a panel to its `defaultSize`. */
  expand(panelId: string): void;
  /** Whether a panel is at or under the collapsed size. */
  isCollapsed(panelId: string): boolean;
}

/**
 * The controller over a group's api: the primitive owns the sizes and their
 * limits and moves one separator at a time; this maps panel ids to indexes and
 * walks a whole target layout one separator at a time, so every move keeps the
 * primitive's limits and reports through its `onResize`. `panels` is read on
 * every call so the controller follows the host's current list.
 */
export function resizableController(
  api: { sizes(): readonly number[]; adjust(index: number, move: number): void },
  panels: () => readonly ResizablePanel[],
): ResizableController {
  const indexOf = (panelId: string): number => panels().findIndex((panel) => panel.id === panelId);
  const toNumber = (value: number | string | undefined): number | undefined => {
    const parsed = typeof value === "string" ? Number.parseFloat(value) : value;
    return parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined;
  };
  const setLayout = (target: readonly number[]): void => {
    const count = api.sizes().length;
    for (let separator = 0; separator < count - 1; separator += 1) {
      const wanted = target[separator];
      const now = api.sizes()[separator];
      if (wanted === undefined || now === undefined || !Number.isFinite(wanted)) continue;
      if (wanted !== now) api.adjust(separator, wanted - now);
    }
  };
  const setOne = (panelId: string, size: number | undefined): void => {
    const index = indexOf(panelId);
    if (index === -1 || size === undefined) return;
    setLayout(resizePanelIn(api.sizes(), index, size));
  };
  return {
    sizes: () => api.sizes(),
    getLayout: () => api.sizes(),
    resize: (sizesOrPanelId, size) => {
      if (typeof sizesOrPanelId === "string") setOne(sizesOrPanelId, toNumber(size));
      else setLayout(sizesOrPanelId);
    },
    collapse: (panelId) => setOne(panelId, 0),
    expand: (panelId) => {
      const index = indexOf(panelId);
      if (index !== -1) setOne(panelId, panels()[index]?.defaultSize ?? 30);
    },
    isCollapsed: (panelId) => {
      const index = indexOf(panelId);
      return index !== -1 && (api.sizes()[index] ?? 0) <= RESIZABLE_COLLAPSED_AT;
    },
  };
}
