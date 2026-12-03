import {
  bindRadioGroup,
  bindTabs,
  bindToggleGroup,
  bindToolbar,
  bindTree,
  bindTreeReorder,
  caretBoxAt,
  createCaretPanel,
  createHoverPopup,
  moveTreeNode,
} from "@bevelo/core";

interface ProbeTreeNode {
  readonly id: string;
  readonly label?: string;
  readonly children?: readonly ProbeTreeNode[];
}

const initialTree: readonly ProbeTreeNode[] = [
  {
    id: "alpha",
    label: "Alpha",
    children: [{ id: "alpha-child", label: "Alpha child" }],
  },
  { id: "beta", label: "Beta" },
  { id: "gamma", label: "Gamma" },
];

function cloneTree(): readonly ProbeTreeNode[] {
  return initialTree.map((node) => ({
    ...node,
    ...(node.children === undefined ? {} : { children: node.children.map((child) => ({ ...child })) }),
  }));
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string> = {},
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text !== "") node.textContent = text;
  return node;
}

function section(title: string): HTMLElement {
  const wrap = element("section", { "data-probe-section": "" });
  wrap.style.cssText = "margin:24px 0;padding:16px;border:1px solid #d5d5d5;border-radius:8px;";
  const heading = element("h2", {}, title);
  heading.style.cssText = "margin:0 0 12px;font:600 15px system-ui;";
  wrap.append(heading);
  return wrap;
}

function mountKeyboardProbes(page: HTMLElement): void {
  const wrap = section("keyboard collections");
  wrap.setAttribute("data-probe", "keyboard");

  const tabs = element("div", { "data-probe-tabs": "" });
  const tabList = element("div", { "data-tabs-list": "" });
  tabList.style.cssText = "display:flex;gap:4px;";
  for (const value of ["one", "two", "three"]) {
    const tab = element("button", { "data-tabs-tab": "", "data-value": value }, value);
    tabList.append(tab);
  }
  const panels = element("div");
  for (const value of ["one", "two", "three"]) {
    panels.append(element("div", { "data-tabs-panel": "", "data-value": value }, value + " panel"));
  }
  tabs.append(tabList, panels);
  bindTabs(tabs, { defaultValue: "one" });

  const radio = element("div", { "data-probe-radio": "", "data-radio-group": "" });
  radio.style.cssText = "display:flex;gap:4px;margin-top:16px;";
  for (const value of ["small", "medium", "large"]) {
    radio.append(element("button", { "data-radio": "", "data-value": value }, value));
  }
  bindRadioGroup(radio, { orientation: "horizontal" });

  const toolbar = element("div", { "data-probe-toolbar": "" });
  toolbar.style.cssText = "display:flex;gap:4px;margin-top:16px;";
  toolbar.append(element("button", {}, "cut"));
  const toggles = element("span", { "data-probe-toggle-group": "" });
  toggles.style.cssText = "display:inline-flex;gap:4px;";
  for (const value of ["bold", "italic"]) {
    toggles.append(element("button", { "data-toggle-group-item": "", "data-value": value }, value));
  }
  toolbar.append(toggles, element("button", {}, "paste"));
  bindToggleGroup(toggles, { type: "multiple" });
  bindToolbar(toolbar, { label: "probe toolbar" });

  wrap.append(tabs, radio, toolbar);
  page.append(wrap);
}

function mountHoverProbe(page: HTMLElement): void {
  const wrap = section("safe pointer traversal");
  wrap.setAttribute("data-probe", "hover");
  const stage = element("div", { "data-hover-stage": "" });
  stage.style.cssText = "position:relative;width:360px;height:140px;";
  const anchor = element("button", { "data-hover-anchor": "" }, "hover");
  anchor.style.cssText = "position:absolute;left:0;top:30px;width:100px;height:40px;";
  const panel = element("div", { "data-hover-panel": "" }, "panel");
  panel.style.cssText = "position:absolute;left:140px;top:10px;width:160px;height:100px;background:white;border:1px solid #777;padding:8px;";
  stage.append(anchor, panel);
  wrap.append(stage);
  const behavior = createHoverPopup({
    canHover: () => true,
    openDelay: 20,
    closeDelay: 120,
    safeTraversal: { buffer: 6 },
  });
  behavior.bindAnchor(anchor);
  behavior.bindPanel(panel);
  page.append(wrap);
}

function mountCaretProbe(page: HTMLElement): void {
  const wrap = section("caret measurement");
  wrap.setAttribute("data-probe", "caret");
  const field = element("input", { "data-caret-field": "" }) as HTMLInputElement;
  field.value = "alpha beta gamma delta";
  field.style.cssText = "box-sizing:border-box;width:260px;padding:8px;border:1px solid #777;font:16px/20px monospace;";
  const panel = element("div", { "data-caret-panel": "" }, "caret panel");
  panel.style.cssText = "width:120px;padding:6px;background:white;border:1px solid #777;";
  const readout = element("output", { "data-caret-readout": "" });
  readout.style.cssText = "display:block;margin-top:8px;font:12px monospace;";
  wrap.append(field, panel, readout);
  page.append(wrap);

  field.setSelectionRange(field.value.length, field.value.length);
  // The panel opens when the field takes focus, as a mention menu opens while typing. An open
  // panel answers the next outside press by closing and consuming it, so opening it at load
  // would swallow the first press on every other probe on the page.
  let open = false;
  let binding: ReturnType<typeof createCaretPanel>;
  const sync = (): void => {
    if (open) {
      if (!panel.isConnected) readout.before(panel);
      binding.sync(panel, field);
    } else {
      panel.remove();
      binding.sync(null, field);
    }
  };
  binding = createCaretPanel({
    isOpen: () => open,
    close: () => {
      open = false;
      sync();
    },
  });
  sync();
  field.addEventListener("focus", () => {
    if (open) return;
    open = true;
    sync();
  });
  const start = caretBoxAt(field, 0);
  const end = caretBoxAt(field, field.value.length);
  if (start !== null && end !== null) {
    readout.setAttribute("data-start-x", String(start.x));
    readout.setAttribute("data-end-x", String(end.x));
    readout.setAttribute("data-end-y", String(end.y));
    readout.textContent = JSON.stringify({ start, end });
  }
}

function mountTreeProbe(page: HTMLElement): void {
  const wrap = section("tree pointer reorder");
  wrap.setAttribute("data-probe", "tree");
  const treeElement = element("div", { "data-tree-probe": "" });
  treeElement.style.cssText = "width:280px;border:1px solid #bbb;";
  const status = element("output", { "data-tree-order": "" });
  status.style.cssText = "display:block;margin-top:8px;font:12px monospace;";
  let items = cloneTree();
  const tree = bindTree(treeElement, {
    items: () => items,
    defaultExpanded: ["alpha"],
    label: "probe tree",
  });

  const render = (): void => {
    treeElement.replaceChildren();
    for (const row of tree.rows()) {
      const node = element("div", {
        role: "treeitem",
        "data-id": row.id,
      }, row.node.label ?? row.id);
      node.style.cssText = `box-sizing:border-box;height:28px;display:flex;align-items:center;padding-left:${8 + (row.depth - 1) * 18}px;border-bottom:1px solid #e4e4e4;user-select:none;`;
      treeElement.append(node);
    }
    tree.refresh();
    reorder.refresh();
    const order = [...treeElement.querySelectorAll("[role='treeitem']")].map((row) => row.getAttribute("data-id")).join(",");
    status.textContent = order;
    status.setAttribute("data-order", order);
  };

  const reorder = bindTreeReorder(treeElement, {
    items: () => items,
    autoScroll: false,
    onMove: (request) => {
      items = moveTreeNode(items, request);
      render();
    },
  });
  render();
  wrap.append(treeElement, status);
  page.append(wrap);
}

/** Mounts deterministic DOM probes for the composable behaviors at /?behavior-probes. */
export function renderBehaviorProbes(root: HTMLElement): void {
  document.documentElement.dataset.view = "behavior-probes";
  const page = element("main", { "data-behavior-probes": "" });
  page.style.cssText = "padding:24px;font:14px system-ui;color:#222;";
  const title = element("h1", {}, "Composable behavior probes");
  title.style.cssText = "margin:0;font:600 22px system-ui;";
  page.append(title);
  root.append(page);
  mountKeyboardProbes(page);
  mountHoverProbe(page);
  mountCaretProbe(page);
  mountTreeProbe(page);
  document.body.dataset.mounted = "";
}
