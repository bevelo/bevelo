import { createInlineEdit } from "@bevelo/core/inline-edit";

export const inlineEdit = createInlineEdit({
  value: () => "",
  commit: () => true,
});
