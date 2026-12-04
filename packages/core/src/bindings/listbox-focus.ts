// The DOM half of a standalone listbox: the facts its primitive needs and can't
// see, and the focus moves it can't make.
//
// - Which option took focus, or that the list itself did, and when focus left.
// - Moving focus to the option that holds the tab stop when the primitive asks,
//   or to the list itself with virtual focus, and scrolling it clear of the
//   list's scroll padding.
// - A focused option that leaves the page hands focus back to the list.
// - The selected option scrolls into view once, without taking focus.
// - A form reset, and a disabled fieldset around the list.
//
// Internal module: not a public subpath.

import type { PrimitiveBoundContext } from "../primitive";
import type {
  PrimitiveListboxApi,
  PrimitiveListboxOptions,
  PrimitiveListboxState,
} from "../primitives/listbox";

type ListboxContext = PrimitiveBoundContext<
  PrimitiveListboxOptions,
  PrimitiveListboxState,
  PrimitiveListboxApi
>;

/** Scrolls `target` into view inside `list`, clear of its scroll padding. */
function reveal(list: HTMLElement, target: HTMLElement): void {
  const scrollsY = list.scrollHeight > list.clientHeight;
  const scrollsX = list.scrollWidth > list.clientWidth;
  if (!scrollsY && !scrollsX) {
    target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    return;
  }
  const style = getComputedStyle(list);
  const view = list.getBoundingClientRect();
  const box = target.getBoundingClientRect();
  if (scrollsY) {
    const top = view.top + list.clientTop + (parseFloat(style.scrollPaddingTop) || 0);
    const bottom =
      view.top + list.clientTop + list.clientHeight - (parseFloat(style.scrollPaddingBottom) || 0);
    if (box.top < top) {
      list.scrollTop -= top - box.top;
    } else if (box.bottom > bottom) {
      list.scrollTop += box.bottom - bottom;
    }
  }
  if (scrollsX) {
    const left = view.left + list.clientLeft + (parseFloat(style.scrollPaddingLeft) || 0);
    const right =
      view.left + list.clientLeft + list.clientWidth - (parseFloat(style.scrollPaddingRight) || 0);
    if (box.left < left) {
      list.scrollLeft -= left - box.left;
    } else if (box.right > right) {
      list.scrollLeft += box.right - right;
    }
  }
}

/** Whether a disabled fieldset disables `el`: one around it, outside its first legend. */
function inDisabledFieldset(el: HTMLElement): boolean {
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

/** Binds a listbox root: focus tracking, focus moves, reveal, reset and fieldset. */
export function bindListboxFocus(el: HTMLElement, ctx: ListboxContext): () => void {
  const doc = el.ownerDocument;
  let lastRequest = ctx.get().focusRequest;
  let revealed = false;
  let inside = false;

  const owned = (node: Element): boolean => node.closest('[role="listbox"]') === el;
  const optionFor = (value: string | undefined): HTMLElement | undefined => {
    if (value === undefined) {
      return undefined;
    }
    for (const candidate of el.querySelectorAll<HTMLElement>('[role="option"]')) {
      if (candidate.getAttribute("data-value") === value && owned(candidate)) {
        return candidate;
      }
    }
    return undefined;
  };

  // Moves focus where the primitive asked, once the element is in the page.
  const answerRequest = (): void => {
    const request = ctx.get().focusRequest;
    if (request === lastRequest) {
      return;
    }
    if (ctx.options().virtualFocus === true) {
      lastRequest = request;
      if (doc.activeElement !== el) {
        el.focus({ preventScroll: true });
      }
      const active = optionFor(ctx.api.activeValue());
      if (active !== undefined) {
        reveal(el, active);
      }
      return;
    }
    const stop = ctx.api.stop();
    if (stop === undefined) {
      // No option holds the tab stop, so the list takes focus itself.
      lastRequest = request;
      el.focus({ preventScroll: true });
      return;
    }
    const target = optionFor(stop);
    if (target === undefined) {
      return;
    }
    lastRequest = request;
    if (doc.activeElement !== target) {
      target.focus({ preventScroll: true });
    }
    reveal(el, target);
  };

  // The selected option scrolls into view once its element is in the page.
  const revealSelected = (): void => {
    const values = ctx.api.values();
    if (values.length === 0) {
      revealed = true;
      return;
    }
    for (const value of values) {
      const target = optionFor(value);
      if (target !== undefined) {
        reveal(el, target);
        revealed = true;
        return;
      }
    }
  };

  const sync = (): void => {
    answerRequest();
    if (!revealed) {
      revealSelected();
    }
  };

  const onFocusIn = (event: FocusEvent): void => {
    if (ctx.api.isDisabled()) {
      return;
    }
    const target = event.target;
    if (target === el) {
      inside = true;
      // Moving focus inside a focus event leaves some engines with the wrong
      // active element, so focus moves on to the tab stop after it.
      if (ctx.options().virtualFocus === true) {
        ctx.api.enter();
      } else {
        queueMicrotask(() => {
          if (doc.activeElement === el) {
            ctx.api.enter();
          }
        });
      }
      return;
    }
    if (!(target instanceof Element)) {
      return;
    }
    const option = target.closest('[role="option"]');
    const value = option?.getAttribute("data-value");
    if (option !== null && owned(option) && value !== null && value !== undefined) {
      inside = true;
      ctx.api.focused(value);
    }
  };

  // An option that leaves the page or moves within it takes focus with it,
  // which isn't leaving the list: the mutation observer gives focus back.
  const onFocusOut = (event: FocusEvent): void => {
    const target = event.target as Node;
    queueMicrotask(() =>
      queueMicrotask(() => {
        if (!target.isConnected || el.contains(doc.activeElement)) {
          return;
        }
        inside = false;
        ctx.api.leave();
      }),
    );
  };

  const observer = new MutationObserver(() => {
    const active = doc.activeElement;
    if (inside && (active === null || active === doc.body)) {
      ctx.api.requestFocus();
    }
    sync();
  });
  observer.observe(el, { childList: true, subtree: true });

  const form = (): HTMLFormElement | null => {
    const id = ctx.options().form;
    const owner = id === undefined || id === "" ? el.closest("form") : doc.getElementById(id);
    return owner instanceof HTMLFormElement ? owner : null;
  };
  const formEl = form();
  const onReset = (): void => ctx.api.reset();
  formEl?.addEventListener("reset", onReset);

  const fieldset = el.parentElement?.closest("fieldset") ?? null;
  const syncFieldset = (): void => ctx.api.setFormDisabled(inDisabledFieldset(el));
  syncFieldset();
  const fieldsetObserver = new MutationObserver(syncFieldset);
  if (fieldset !== null) {
    fieldsetObserver.observe(fieldset, { attributes: true, attributeFilter: ["disabled"] });
  }

  el.addEventListener("focusin", onFocusIn);
  el.addEventListener("focusout", onFocusOut);
  const offSub = ctx.subscribe(sync);
  const offCommit = ctx.onCommit?.(sync);
  sync();
  return () => {
    el.removeEventListener("focusin", onFocusIn);
    el.removeEventListener("focusout", onFocusOut);
    formEl?.removeEventListener("reset", onReset);
    observer.disconnect();
    fieldsetObserver.disconnect();
    offSub();
    offCommit?.();
  };
}
