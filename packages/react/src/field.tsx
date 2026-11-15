import { field } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Field = createReactComponent(field);

/** Props for `Field`. */
export type FieldProps = PropsOfComponent<typeof Field>;
