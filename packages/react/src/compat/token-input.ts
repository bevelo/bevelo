// Compatibility type names for this entry.

import { tokenInputPrimitive } from "@bevelo/core/primitives/token-input";
import type {
  PrimitiveTokenInputApi,
  PrimitiveTokenInputOptions,
  PrimitiveTokenInputState,
} from "@bevelo/core/primitives/token-input";
import type { ComponentProps } from "react";
import type { SegmentToken, TokenValueChangeDetails, TokenValueChangeReason } from "@bevelo/core";
import type { Controller } from "../controller";
import type { TokenCodec, TokenInputApi, TokenInputToken } from "../token-input";

export interface TextRange {
  readonly start: number;
  readonly end: number;
}

export interface TextRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type TokenInsert = SegmentToken;

export type TokenDeletion = "whole" | "select" | "revert";

export interface UndoStackOptions {
  readonly limit?: number | undefined;
  readonly groupDelay?: number | undefined;
}

export type EditorChange =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "selection"; readonly range: TextRange | null }
  | { readonly type: "composition"; readonly composing: boolean };

export interface EditorReplaceOptions {
  readonly undoable?: boolean | undefined;
  readonly select?: boolean | undefined;
}

export interface TextEditorAdapter {
  readonly element: HTMLElement | undefined;
  textBefore(length: number): { text: string; offset: number } | null;
  selection(): TextRange | null;
  rectAt(offset: number): TextRect | null;
  replace(
    range: TextRange,
    content: string | TokenInsert,
    options?: EditorReplaceOptions,
  ): void;
  subscribe(listener: (change: EditorChange) => void): () => void;
  composing(): boolean;
  tokens?: boolean | undefined;
  submit?: ((event?: Event) => void) | undefined;
}

export type TokenInputChangeOptions = {
  readonly reason?: TokenInputValueChangeReason | undefined;
  readonly event?: Event | undefined;
};
export type TokenInputController = Controller<TokenInputApi>;
export type TokenInputEditorState = PrimitiveTokenInputState;
export type TokenInputOptions = PrimitiveTokenInputOptions;
export type TokenInputPrimitive = typeof tokenInputPrimitive;
export type TokenInputTokenProps = ComponentProps<typeof TokenInputToken>;
export type TokenInputTokenState = PrimitiveTokenInputState;
export type TokenInputSubmitDetails = {
  readonly reason: "enter" | "submit" | "blur";
  readonly event?: Event | undefined;
};
export type TokenInputValueChangeDetails = TokenValueChangeDetails;
export type TokenInputValueChangeReason = TokenValueChangeReason;

export type { PrimitiveTokenInputApi };

const escapeIn = (text: string, special: RegExp): string =>
  text.replace(special, (char) => `\\${char}`);
const unescape = (text: string): string => text.replace(/\\([\s\S])/g, "$1");
const linkPattern =
  /\[@((?:\\[\s\S]|[^\\\]])*)\]\(([\w-]+):((?:\\[\s\S]|[^\\()])*)\)/y;

function trailingSlashes(text: string): string {
  let end = text.length;
  while (end > 0 && text[end - 1] === "\\") {
    end -= 1;
  }
  return text.slice(end);
}

/** The codec a token input uses unless the host passes its own. */
export const defaultCodec = {
  format: (token) =>
    `[@${escapeIn(token.label, /[\\[\]]/g)}](${token.type}:${escapeIn(token.value, /[\\()]/g)})`,
  escape(text, next) {
    const parts = text.split("[@");
    const last = parts.pop() ?? "";
    return (
      parts.map((part) => `${part}${trailingSlashes(part)}\\[@`).join("") +
      last +
      (next === undefined ? "" : trailingSlashes(last))
    );
  },
  parse(text) {
    const value: (string | SegmentToken)[] = [];
    let plain = "";
    let index = 0;
    while (index < text.length) {
      const bracket = text.indexOf("[@", index);
      if (bracket === -1) {
        break;
      }
      let slashes = 0;
      while (bracket - slashes - 1 >= index && text[bracket - slashes - 1] === "\\") {
        slashes += 1;
      }
      plain += text.slice(index, bracket - slashes) + "\\".repeat(Math.floor(slashes / 2));
      if (slashes % 2 === 1) {
        plain += "[@";
        index = bracket + 2;
        continue;
      }
      linkPattern.lastIndex = bracket;
      const link = linkPattern.exec(text);
      if (link === null) {
        plain += "[@";
        index = bracket + 2;
        continue;
      }
      value.push(plain, {
        type: link[2] ?? "",
        value: unescape(link[3] ?? ""),
        label: unescape(link[1] ?? ""),
      });
      plain = "";
      index = linkPattern.lastIndex;
    }
    value.push(plain + text.slice(index));
    return value;
  },
} satisfies TokenCodec & {
  escape(text: string, next: SegmentToken | undefined): string;
};
