// What a hidden form input does for a control that is not itself an input,
// like a button-shaped checkbox or a switch: it sends a blocked submit's focus
// to the control, returns the control to its default after a form reset, and
// reports a disabled fieldset around it.
//
// Internal module: not a public subpath.

/** Whether a disabled fieldset disables `el`: one around it, outside its first legend. */
export function inDisabledFieldset(el: Element): boolean {
  for (let fieldset = el.parentElement?.closest("fieldset"); fieldset; fieldset = fieldset.parentElement?.closest("fieldset")) {
    if (!(fieldset as HTMLFieldSetElement).disabled) {
      continue;
    }
    const legend = fieldset.querySelector(":scope > legend");
    if (legend === null || !legend.contains(el)) {
      return true;
    }
  }
  return false;
}

/** The form an element belongs to: the one its `form` attribute names, else the one around it. */
export function formOf(el: Element, formId?: string): HTMLFormElement | null {
  if (formId !== undefined && formId !== "") {
    const named = el.ownerDocument.getElementById(formId);
    return named instanceof HTMLFormElement ? named : null;
  }
  return el.closest("form");
}

/**
 * Enter on a checkbox, switch or radio submits its form, as it does on a
 * native one: it clicks the form's default button, or submits a form that has
 * none.
 */
export function submitImplicitly(form: HTMLFormElement | null): void {
  if (form === null) {
    return;
  }
  const button = Array.from(form.elements).find(
    (el): el is HTMLButtonElement | HTMLInputElement =>
      (el instanceof HTMLButtonElement && el.type === "submit") ||
      (el instanceof HTMLInputElement && (el.type === "submit" || el.type === "image")),
  );
  if (button !== undefined) {
    if (!button.disabled) {
      button.click();
    }
    return;
  }
  form.requestSubmit();
}

/**
 * Runs `settle` once the form has reset its controls, which it does after the
 * `reset` event. `edited` says whether `el` had an `input` event in between, so
 * a control can keep what was typed. A cancelled reset runs nothing. Returns a
 * cancel.
 */
export function afterFormReset(el: Element, event: Event, settle: (edited: boolean) => void): () => void {
  let edited = false;
  const onInput = (): void => {
    edited = true;
  };
  el.addEventListener("input", onInput, true);
  const timer = setTimeout(() => {
    el.removeEventListener("input", onInput, true);
    if (!event.defaultPrevented) {
      settle(edited);
    }
  }, 0);
  return () => {
    clearTimeout(timer);
    el.removeEventListener("input", onInput, true);
  };
}

/** The `invalid` events of controls after the one that took focus. */
const passedOver = /* @__PURE__ */ new WeakSet<Event>();

/**
 * Keeps focus on a hidden input's control when that input is the first invalid
 * one of its form. The browser cannot focus a hidden input, so it would move on
 * to the next invalid control; the later `invalid` events of the same submit are
 * cancelled, which stops that.
 */
function keepInvalidFocus(input: HTMLInputElement): void {
  const form = input.form;
  const first = Array.from(form?.elements ?? []).find((el) => {
    const control = el as HTMLInputElement;
    return control.willValidate && !control.validity.valid;
  });
  if (form === null || first !== input) {
    return;
  }
  const root = input.ownerDocument;
  const cancel = (event: Event): void => {
    if (event.target !== input && (event.target as HTMLInputElement).form === form) {
      passedOver.add(event);
      event.preventDefault();
    }
  };
  root.addEventListener("invalid", cancel, true);
  // The browser fires every `invalid` event of a submit in one task.
  setTimeout(() => root.removeEventListener("invalid", cancel, true));
}

/** What a carrier reports to its control. */
export interface FormCarrierHooks {
  /** Moves focus to the visible control, for a submit the input blocked. */
  focus(): void;
  /** Returns the control to its default, after a form reset. */
  reset(): void;
  /** A fieldset around the control disabled it, or enabled it again. */
  setFormDisabled?(disabled: boolean): void;
}

/** Binds a control's hidden form input. Returns the cleanup. */
export function bindFormCarrier(input: HTMLInputElement, hooks: FormCarrierHooks): () => void {
  const onInvalid = (event: Event): void => {
    if (!passedOver.has(event)) {
      hooks.focus();
      keepInvalidFocus(input);
    }
  };
  input.addEventListener("invalid", onInvalid);

  // The reset event fires before the form resets its controls.
  const form = input.form;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onReset = (event: Event): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!event.defaultPrevented) {
        hooks.reset();
      }
    }, 0);
  };
  form?.addEventListener("reset", onReset);

  const observer = hooks.setFormDisabled === undefined ? undefined : new MutationObserver(() => {
    hooks.setFormDisabled?.(inDisabledFieldset(input));
  });
  if (observer !== undefined) {
    hooks.setFormDisabled?.(inDisabledFieldset(input));
    for (let fieldset = input.parentElement?.closest("fieldset"); fieldset; fieldset = fieldset.parentElement?.closest("fieldset")) {
      observer.observe(fieldset, { attributes: true, attributeFilter: ["disabled"] });
    }
  }

  return () => {
    input.removeEventListener("invalid", onInvalid);
    form?.removeEventListener("reset", onReset);
    clearTimeout(timer);
    observer?.disconnect();
  };
}

const controls = /* @__PURE__ */ new WeakMap<object, HTMLElement>();

/**
 * Records the element an instance's control renders, keyed by the instance's
 * api, so the instance's carrier can focus it. Returns the cleanup.
 */
export function registerControl(api: object, el: HTMLElement): () => void {
  controls.set(api, el);
  return () => {
    if (controls.get(api) === el) {
      controls.delete(api);
    }
  };
}

/** The control element `registerControl` recorded for an instance. */
export function controlOf(api: object): HTMLElement | undefined {
  return controls.get(api);
}
