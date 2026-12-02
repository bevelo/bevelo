// The pure logic of the `resizable` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.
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
