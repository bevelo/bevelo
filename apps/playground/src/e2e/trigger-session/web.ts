import "@bevelo/web/elements/inline-trigger-menu";
import {
  fixtureTriggers,
  selectAction,
  triggerMenuFixture as fixture,
  triggerMenuOptions,
} from "../../../../../e2e/conformance/fixtures/trigger-menu";

function text(tag: string, content: string): HTMLElement {
  const element = document.createElement(tag);
  element.textContent = content;
  return element;
}

function composer(name: string, reportAction: (value: string) => void, reportOpen: (value: string) => void): HTMLElement {
  const options = triggerMenuOptions();
  const menu = document.createElement("bevelo-inline-trigger-menu");
  menu.triggers = fixtureTriggers();
  menu.autoHighlight = options.autoHighlight;
  menu.addEventListener("bevelo-open-change", (event) => {
    const detail = (event as CustomEvent<{ open: boolean; reason?: string }>).detail;
    reportOpen(`${detail.open}:${detail.reason ?? "unknown"}`);
  });
  menu.addEventListener("bevelo-select", (event) => {
    const detail = (event as CustomEvent<{ value: string; arguments: Record<string, string> }>).detail;
    reportAction(selectAction(detail.value, detail.arguments));
  });

  const label = document.createElement("label");
  label.textContent = name;
  label.className = "label";
  label.htmlFor = `${name}-field`;
  const input = document.createElement(options.input ? "input" : "textarea");
  input.dataset["part"] = "input";
  input.id = `${name}-field`;
  input.name = "message";
  input.className = "e2e-trigger-input";
  input.setAttribute("aria-label", name);

  const hint = document.createElement("div");
  hint.dataset["part"] = "hint";
  hint.className = "e2e-trigger-hint";
  const status = document.createElement("div");
  status.dataset["part"] = "status";
  status.className = "e2e-trigger-status";
  const content = document.createElement("div");
  content.dataset["slot"] = "content";
  content.className = "e2e-trigger-popup";
  const empty = text("div", fixture.empty);
  empty.dataset["part"] = "empty";
  empty.className = "e2e-trigger-empty";
  const list = document.createElement("div");
  list.dataset["part"] = "list";
  content.append(empty, list);
  menu.append(label, input, hint, status, content);
  return menu;
}

export function mount(root: HTMLElement): void {
  const options = triggerMenuOptions();
  const action = document.createElement("output");
  action.setAttribute("role", "status");
  action.setAttribute("aria-label", "Last action");
  const open = document.createElement("output");
  open.setAttribute("role", "status");
  open.setAttribute("aria-label", "Open");
  const submitted = document.createElement("output");
  submitted.setAttribute("role", "status");
  submitted.setAttribute("aria-label", "Submitted");

  const fixtureRoot = document.createElement("div");
  fixtureRoot.className = "fixture e2e-trigger-fixture";
  const form = document.createElement("form");
  form.setAttribute("aria-label", fixture.formLabel);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submitted.value = String(new FormData(form).get("message"));
  });
  form.append(
    composer(fixture.label, (value) => {
      action.value = value;
    }, (value) => {
      open.value = value;
    }),
  );
  if (options.twice) {
    form.append(
      composer("Second", (value) => {
        action.value = value;
      }, (value) => {
        open.value = value;
      }),
    );
  }
  const send = text("button", fixture.submit);
  send.setAttribute("type", "submit");
  form.append(send);
  fixtureRoot.append(text("button", "Before"), form, text("button", "After"), action, open, submitted);
  root.append(fixtureRoot);
}
