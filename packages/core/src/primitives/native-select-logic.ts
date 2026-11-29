// The pure logic of the `native-select` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A native select: the browser's own dropdown with the kit's label and styling.
//
// The element is a real <select>, not a popup the kit paints. A host that needs a
// menu it controls uses select or combobox; this one exists because the browser's
// picker is the only control that behaves natively on a phone, inside a form, and
// in a desktop shell, and a native picker cannot be replaced by a listbox without
// losing that. The rejected alternative was to make every select a popup: it is
// the wrong control for a country code behind a system picker.
//
// The value follows the same rule as input: the host's when it passes one, ours
// otherwise, and the DOM is written only when it differs so re-rendering does not
// move the selection.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


export interface NativeSelectOption {
  readonly value: string;
  readonly label: string;
  /** A disabled option is visible and announced but cannot be chosen. */
  readonly disabled?: boolean;
}

