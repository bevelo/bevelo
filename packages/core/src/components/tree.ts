// A tree: a flat list of rows that describes a nested data set, with one roving
// tab stop and the WAI-ARIA treeview keyboard contract.
//
// The rows are flattened from the visible part of the data on every render, and
// the DOM is a plain list of treeitems carrying aria-level. Rejected: nested
// ul/li markup, which would make "the next visible row" a DOM walk this
// component cannot express as one array, and every arrow key would then need to
// reason about the shape of the tree instead of about a list.
//
// Expansion is the only state the component owns; selection is the host's
// (`selected` in, `onSelect` out), because a tree that kept its own selection
// would disagree with the host the first time the host cleared it. `expanded`
// works the same way: when it is present the host is in charge, and the internal
// copy only exists for uncontrolled use.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import type { Child } from "../render";

/** One node. The id is identity; the label is what the row shows. */
export interface TreeItem {
  readonly id: string;
  readonly label: string;
  /** Rows shown under this one. An empty list makes it a leaf. */
  readonly children?: readonly TreeItem[];
  /** A disabled row is announced but is not focusable, expandable or selectable. */
  readonly disabled?: boolean;
  /** Initial expanded state, used only while the host does not control `expanded`. */
  readonly expanded?: boolean;
}

/** A visible row: one node with the facts the keyboard and the markup need. */
export interface TreeRow {
  readonly item: TreeItem;
  /** 1 for a root row, 2 for its children, and so on. */
  readonly level: number;
  readonly parentId: string | undefined;
  readonly hasChildren: boolean;
  readonly expanded: boolean;
  /** True when this row, or any of its ancestors, is disabled. */
  readonly disabled: boolean;
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/**
 * Flattens the visible rows, depth first.
 *
 * A node's children are visible only while it is expanded, which is what makes
 * "the next row" the neighbour in this array. Disabled is inherited: a subtree
 * under a disabled parent is part of a widget that cannot be used, so marking
 * only the parent would leave focusable rows inside an inert branch.
 */
export function flattenTree(
  items: readonly TreeItem[],
  expanded: ReadonlySet<string>,
  disabled: boolean,
): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (
    list: readonly TreeItem[],
    level: number,
    parentId: string | undefined,
    ancestorDisabled: boolean,
  ): void => {
    for (const item of list) {
      const rowDisabled = ancestorDisabled || item.disabled === true;
      const hasChildren = item.children !== undefined && item.children.length > 0;
      const isExpanded = hasChildren && expanded.has(item.id);
      rows.push({
        item,
        level,
        parentId,
        hasChildren,
        expanded: isExpanded,
        disabled: rowDisabled,
      });
      if (isExpanded && item.children !== undefined) {
        walk(item.children, level + 1, item.id, rowDisabled);
      }
    }
  };
  walk(items, 1, undefined, disabled);
  return rows;
}

/** The ids a tree starts expanded: the prop defaults plus each item's own flag. */
function initialExpanded(items: readonly TreeItem[], defaults: readonly string[]): string[] {
  const ids = new Set(defaults);
  const walk = (list: readonly TreeItem[]): void => {
    for (const item of list) {
      if (item.expanded === true) ids.add(item.id);
      if (item.children !== undefined) walk(item.children);
    }
  };
  walk(items);
  return [...ids];
}

/** The ancestor ids of a node, outermost first; undefined when it is not there. */
function pathTo(items: readonly TreeItem[], id: string): string[] | undefined {
  for (const item of items) {
    if (item.id === id) return [];
    if (item.children !== undefined) {
      const rest = pathTo(item.children, id);
      if (rest !== undefined) return [item.id, ...rest];
    }
  }
  return undefined;
}

const treeProps = {
  /** The data set. The component renders the visible part of it. */
  items: prop.list<TreeItem>([]),
  /** The host's expanded ids. A present value makes expansion controlled. */
  expanded: prop.data<readonly string[]>(),
  /** What is expanded when the host does not control it. */
  defaultExpanded: prop.list<string>([]),
  /** The host's selected id; reported on, never changed here. */
  selected: prop.data<string>(),
  /** Disables the whole tree: no tab stop, no keys, no reports. */
  disabled: prop.boolean(false),
  /** Accessible name of the tree. */
  label: prop.text(""),
  /** Indentation per level, in pixels. */
  indent: prop.number(16),
  /** Reports the next expanded ids; the host owns what follows. */
  onChange: prop.fn<(ids: string[]) => void>().aliasedAs("onExpandedChange"),
  /** Reports a chosen row. The host owns the selection that follows. */
  onSelect: prop.fn<(id: string) => void>(),
};

export const tree = defineComponent({
  name: "tree",
  props: treeProps,
  setup({ props, scope, signal }) {
    const internalExpanded = signal<readonly string[]>(
      initialExpanded(props.peek().items, props.peek().defaultExpanded),
    );
    /** The row the user moved to; the view resolves it to a live visible row. */
    const focused = signal<string | undefined>(undefined);

    const elements = new Map<string, HTMLElement>();
    const refs = new Map<string, (element: Element | null) => void>();

    /** Ids the tree is expanded on: the host's when controlled, else its own. */
    const expandedIds = (): readonly string[] => {
      const controlled = props().expanded;
      return controlled ?? internalExpanded();
    };

    const expandedSet = (): ReadonlySet<string> => new Set(expandedIds());

    const rows = scope.computed<TreeRow[]>(() =>
      flattenTree(props().items, expandedSet(), props().disabled),
    );

    /**
     * The row carrying tabindex=0.
     *
     * The last row the user moved to wins while it is visible and enabled. A
     * host that collapses an ancestor of the focused row would otherwise leave
     * the tab stop on a row that is no longer rendered, so focus falls back to
     * the nearest visible ancestor, then to the host's selection, then to the
     * first usable row.
     */
    const roving = scope.computed<string | undefined>(() => {
      const p = props();
      if (p.disabled) return undefined;
      const all = rows();
      const enabled = all.filter((row) => !row.disabled);
      if (enabled.length === 0) return undefined;

      const wanted = focused();
      const byId = new Map(all.map((row) => [row.item.id, row]));
      const focusedRow = wanted === undefined ? undefined : byId.get(wanted);
      if (focusedRow !== undefined && !focusedRow.disabled) return focusedRow.item.id;

      if (wanted !== undefined) {
        const path = pathTo(p.items, wanted);
        if (path !== undefined) {
          for (let index = path.length - 1; index >= 0; index -= 1) {
            const id = path[index];
            if (id === undefined) continue;
            const row = byId.get(id);
            if (row !== undefined && !row.disabled) return row.item.id;
          }
        }
      }

      const selected = p.selected;
      if (selected !== undefined) {
        const selectedRow = byId.get(selected);
        if (selectedRow !== undefined && !selectedRow.disabled) return selectedRow.item.id;
      }
      return enabled[0]?.item.id;
    });

    const elementRef = (id: string): ((element: Element | null) => void) => {
      const existing = refs.get(id);
      if (existing !== undefined) return existing;
      const ref = (element: Element | null): void => {
        if (element === null) {
          elements.delete(id);
          return;
        }
        if (element instanceof HTMLElement) elements.set(id, element);
      };
      refs.set(id, ref);
      return ref;
    };

    const focusRow = (row: TreeRow | undefined): void => {
      if (row === undefined) return;
      focused.set(row.item.id);
      elements.get(row.item.id)?.focus();
    };

    /** Writes an expansion change, and reports it in both controlled modes. */
    const setExpanded = (id: string, expand: boolean): void => {
      const current = expandedIds();
      const next = expand
        ? current.includes(id)
          ? [...current]
          : [...current, id]
        : current.filter((entry) => entry !== id);
      if (next.length === current.length && next.every((entry) => current.includes(entry))) {
        return;
      }
      if (props.peek().expanded === undefined) {
        internalExpanded.set(next);
      }
      props.peek().onChange?.([...next]);
    };

    const rowById = (id: string): TreeRow | undefined =>
      rows().find((row) => row.item.id === id);

    /** A row a keyboard move may land on: visible and enabled. */
    const enabledRow = (id: string | undefined): TreeRow | undefined => {
      if (id === undefined) return undefined;
      const row = rowById(id);
      return row !== undefined && !row.disabled ? row : undefined;
    };

    /** Selects a row, honoring disabled rows and the tree-level switch. */
    const select = (row: TreeRow): void => {
      if (props.peek().disabled || row.disabled) return;
      props.peek().onSelect?.(row.item.id);
    };

    const onRowClick = (row: TreeRow): void => {
      if (props.peek().disabled || row.disabled) return;
      focused.set(row.item.id);
      elements.get(row.item.id)?.focus();
      // A pointer user has no twisty in this markup, so a press on a parent is
      // the only way to open it. The row is still selected, which is what a
      // click means everywhere else in this kit.
      if (row.hasChildren) setExpanded(row.item.id, !row.expanded);
      select(row);
    };

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || props.peek().disabled) return;
      const all = rows();
      const enabled = all.filter((row) => !row.disabled);
      const currentId = roving();
      if (currentId === undefined) return;
      const index = enabled.findIndex((row) => row.item.id === currentId);
      const current = rowById(currentId);
      if (current === undefined || index === -1) return;

      const key = event.key;
      let handled = true;

      if (key === "ArrowDown") {
        focusRow(enabled[Math.min(index + 1, enabled.length - 1)]);
      } else if (key === "ArrowUp") {
        focusRow(enabled[Math.max(index - 1, 0)]);
      } else if (key === "Home") {
        focusRow(enabled[0]);
      } else if (key === "End") {
        focusRow(enabled[enabled.length - 1]);
      } else if (key === "ArrowRight") {
        if (current.hasChildren && !current.expanded) {
          setExpanded(current.item.id, true);
        } else if (current.hasChildren) {
          const firstChild = all
            .slice(all.indexOf(current) + 1)
            .find((row) => row.level === current.level + 1 && !row.disabled);
          focusRow(firstChild);
        }
      } else if (key === "ArrowLeft") {
        if (current.hasChildren && current.expanded) {
          setExpanded(current.item.id, false);
        } else if (current.parentId !== undefined) {
          focusRow(enabledRow(current.parentId));
        }
      } else if (key === "Enter" || key === " " || key === "Spacebar") {
        select(current);
      } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        // Typeahead moves focus, not selection: APG asks for the find to be
        // non-destructive, and a tree that selected on every letter would fire
        // onSelect while the user is still typing the name.
        const needle = key.toLowerCase();
        let match: TreeRow | undefined;
        for (let step = 1; step <= enabled.length; step += 1) {
          const candidate = enabled[(index + step) % enabled.length];
          if (candidate !== undefined && candidate.item.label.toLowerCase().startsWith(needle)) {
            match = candidate;
            break;
          }
        }
        if (match !== undefined) focusRow(match);
      } else {
        handled = false;
      }

      if (handled) event.preventDefault();
    };

    const onFocusIn = (event: Event): void => {
      if (!(event instanceof FocusEvent)) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const id = target.closest("[data-id]")?.getAttribute("data-id");
      if (id !== null && id !== undefined) focused.set(id);
    };

    return {
      api: {
        /** The ids the tree is expanded on as it renders them. */
        expandedIds(): string[] {
          return [...expandedSet()];
        },
        /** The ids of the rows that exist in the DOM right now. */
        visibleIds(): string[] {
          return rows().map((row) => row.item.id);
        },
        /** Expands or collapses a row, exactly as a press on it would. */
        toggle(id: string): void {
          const row = rowById(id);
          if (row === undefined || !row.hasChildren || row.disabled || props.peek().disabled) return;
          setExpanded(id, !row.expanded);
        },
      },
      view() {
        const p = props();
        const all = rows();
        const currentId = roving();
        const selectedId = p.selected;
        const indent = Math.max(0, finite(p.indent));

        const children: Child[] = all.map((row) => ({
          tag: "li",
          key: row.item.id,
          ref: elementRef(row.item.id),
          attrs: {
            role: "treeitem",
            "data-slot": "tree-item",
            "aria-level": row.level,
            // aria-expanded belongs to rows that own a subtree; on a leaf it
            // would claim children that do not exist.
            "aria-expanded": row.hasChildren ? (row.expanded ? "true" : "false") : undefined,
            // Written for every row, including the unselected ones: this is a
            // single-select tree, and "not selected" is information a screen
            // reader needs rather than the absence of an attribute.
            "aria-selected": selectedId === row.item.id ? "true" : "false",
            "aria-disabled": row.disabled ? "true" : undefined,
            tabindex: currentId === row.item.id ? 0 : -1,
            "data-id": row.item.id,
            "data-level": row.level,
            // Both states are written: a stylesheet has to be able to tell a
            // collapsed parent from an expanded one, unlike a plain boolean.
            "data-expanded": row.hasChildren ? (row.expanded ? "true" : "false") : undefined,
            // The row the roving tab stop is on: the reference's "current",
            // which its stylesheet uses for the focused row.
            "data-current": currentId === row.item.id ? "" : undefined,
            "data-selected": selectedId === row.item.id ? "" : undefined,
            "data-disabled": row.disabled ? "" : undefined,
            style: "padding-left: " + (row.level - 1) * indent + "px",
          },
          on: {
            click: () => {
              onRowClick(row);
            },
          },
          children: [
            // A branch shows a twisty; a leaf gets none, because a control that
            // cannot expand would be a lie. The indicator is decoration: the row
            // is the press target, so a screen reader hears the treeitem and its
            // expanded state, not a second control.
            ...(row.hasChildren
              ? [
                  {
                    tag: "span",
                    attrs: {
                      "data-part": "indicator",
                      "data-slot": "tree-indicator",
                      "aria-hidden": "true",
                      "data-expanded": row.expanded ? "" : undefined,
                      "data-disabled": row.disabled ? "" : undefined,
                    },
                    children: ["\u25B8"],
                  },
                ]
              : []),
            // The label is the row's text, wrapped so a stylesheet (and a host
            // part) can reach it: it is the element the reference paints, the
            // row itself only carries the treeitem role.
            {
              tag: "span",
              attrs: {
                "data-part": "label",
                "data-slot": "tree-label",
                "data-selected": selectedId === row.item.id ? "" : undefined,
                "data-current": currentId === row.item.id ? "" : undefined,
                "data-disabled": row.disabled ? "" : undefined,
              },
              children: [row.item.label],
            },
          ],
        }));

        return {
          tag: "ul",
          attrs: {
            role: "tree",
            "data-slot": "tree",
            "aria-label": p.label === "" ? undefined : p.label,
            "data-disabled": p.disabled ? "" : undefined,
          },
          on: {
            keydown: onKeyDown,
            focusin: onFocusIn,
          },
          children,
        };
      },
    };
  },
});