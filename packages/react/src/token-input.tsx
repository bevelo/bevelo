import { tokenInput } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the React idiom; the schema calls the callback `onTokensChange`.
 * Both names work; when a host passes both, the React name wins.
 */
export const TokenInput = createReactComponent(tokenInput, {
  events: { onChange: "onTokensChange" },
});

/** Props for `TokenInput`, including the `onChange` alias. */
export type TokenInputProps = PropsOfComponent<typeof TokenInput>;
