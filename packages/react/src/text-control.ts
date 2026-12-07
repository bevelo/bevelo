// The `value` a text control's element renders while its host controls it or an
// input method composes in it.
//
// Internal: not exported from any public subpath.

import { useState } from "react";
import type { CompositionEvent, FormEvent } from "react";

type TextElement = HTMLInputElement | HTMLTextAreaElement;

/**
 * The control's value and composition props.
 *
 * A controlled host's value is rendered as given: the primitive takes it only
 * after the commit, and one commit of the old text would move the caret and end
 * a composition. While an input method composes, its text is rendered, so React
 * does not put back a value the host refused before the composition ends.
 */
export function useTextControlProps(value: string | undefined): Record<string, unknown> {
  const [composed, setComposed] = useState<string | undefined>(undefined);
  const shown = composed ?? value;
  return {
    ...(shown === undefined ? {} : { value: shown }),
    onInput: (event: FormEvent<TextElement>) => {
      setComposed((event.nativeEvent as InputEvent).isComposing === true ? event.currentTarget.value : undefined);
    },
    onCompositionEnd: (_event: CompositionEvent<TextElement>) => setComposed(undefined),
  };
}
