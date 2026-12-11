import { createInlineEdit, plaintextEditAdapter } from "@bevelo/core/inline-edit";

export const inlineEdit = createInlineEdit({
  value: () => "",
  commit: () => true,
  adapter: plaintextEditAdapter({ draftUndo: true, arrowNavigation: true }),
});
