/**
 * @stable
 */
import { tokenInput } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `onChange` is the canonical schema name; the kit's older `onTokensChange` still works as an alias.
 *
 * The schema names the event once (@ui-kit/core's ./event-names) and core folds
 * the alias onto it, so the wrapper needs no event map: a host writes either
 * name and gets one call per gesture.
 */
export const TokenInput = createReactComponent(tokenInput);

/** Props for `TokenInput`, including the alias prop. */
export type TokenInputProps = PropsOfComponent<typeof TokenInput>;
export { TokenInputRoot, TokenInputInputToken, TokenInputInputTokenRemove, TokenInputInput, TokenInputInputEditor } from "./token-input-parts";
export type { TokenInputRootProps } from "./token-input-parts";
