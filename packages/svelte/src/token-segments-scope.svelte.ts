// The composed TokenInput on Svelte: what the segments root shares with its
// parts. Core's segment store owns the value, the undo stack and the editor
// keys; the parts read it through context and call `track` so their
// `$derived` re-runs whenever the store changes.
//
// @stable — follows semver.

import { getContext, setContext } from "svelte";
import type { SegmentToken, TokenSegmentsStore } from "@bevelo/core";

/** What the segments root shares with its parts. */
export interface TokenSegmentsScope {
  readonly store: TokenSegmentsStore;
  /** Reads the change counter so the caller re-runs on every change. */
  track(): void;
  disabled(): boolean;
  readOnly(): boolean;
  setEditor(editor: HTMLInputElement | null): void;
  focusEditor(): void;
  submit(): void;
}

const SCOPE = Symbol("token-input-segments");
const TOKEN = Symbol("token-input-token");

export function setTokenSegmentsScope(scope: TokenSegmentsScope): void {
  setContext(SCOPE, scope);
}

export function getTokenSegmentsScope(): TokenSegmentsScope | undefined {
  return getContext<TokenSegmentsScope | undefined>(SCOPE);
}

/** Gives the parts inside one token that token. */
export function setSegmentToken(token: () => SegmentToken): void {
  setContext(TOKEN, token);
}

export function getSegmentToken(): (() => SegmentToken) | undefined {
  return getContext<(() => SegmentToken) | undefined>(TOKEN);
}

/** Runs a handler the host passed for the same event. */
export function chain(handler: unknown, event: Event): void {
  if (typeof handler === "function") (handler as (event: Event) => void)(event);
}
