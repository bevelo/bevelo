// The composed TokenInput on Svelte: what the segments root shares with its
// parts. Core's segment store owns the value, the undo stack and the editor
// keys; the parts read it through context and call `track` so their
// `$derived` re-runs whenever the store changes.
//
// @stable — follows semver.

import type { SegmentToken, TokenSegmentsStore } from "@bevelo/core";
import { chain, createContextScope } from "./headless.svelte.js";

export { chain };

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

export const [setTokenSegmentsScope, getTokenSegmentsScope] =
  createContextScope<TokenSegmentsScope>("token-input-segments");

/** Gives the parts inside one token that token. */
export const [setSegmentToken, getSegmentToken] =
  createContextScope<() => SegmentToken>("token-input-token");
