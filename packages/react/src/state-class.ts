// A part's `className` as a string, or as a function of the part's state.

export type StateClassName<State> = string | ((state: State) => string | undefined) | undefined;

export function resolveClassName<State>(className: StateClassName<State>, state: State): string | undefined {
  return typeof className === "function" ? className(state) : className;
}
