import { Menu, MenuContent, MenuItem, MenuTrigger, Tabs, TabsList, TabsPanel, TabsTab } from "@ui-kit/react";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "cn";
import {
  packageManager,
  styling,
  useFramework,
  usePreference,
} from "@/lib/preferences";
import {
  type Framework,
  frameworkIds,
  frameworks,
  isFramework,
} from "@/lib/framework-meta";
import { Children, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { CopyButton } from "./copy-button";
import { Frame } from "./frame";

// Ported from the reference docs' code-tabs.tsx. Their Tabs parts accept the
// MDX wrappers as children; this app's kit Tabs composes only its own
// TabsList/TabsTab/TabsPanel elements, so each wrapper flattens its MDX
// children into the kit parts itself.

/** The reference TabsTab look, for the tablists this app drives itself. */
const tabClass =
  "inline-flex h-7 shrink-0 items-center border border-transparent px-2.5 font-mono text-[11px] tracking-[0.06em] whitespace-nowrap text-muted-foreground uppercase outline-none transition-colors select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue";

function tabSelected(selected: boolean, extra?: string) {
  return cn(tabClass, selected && "border-foreground text-foreground", extra);
}

// A panel that stays in layout while inactive, hidden with visibility instead
// of `hidden`, so panels stacked in one grid cell size to the tallest.
function StackedPanel({
  inactive,
  children,
  className,
}: {
  inactive: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div data-inactive={inactive ? "" : undefined} className={className}>
      {children}
    </div>
  );
}

function TabBar({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-2 border-b border-border/60 p-frame",
        className,
      )}
      {...props}
    />
  );
}

// What a CodeBlockTab panel contributes to its Tabs root.
interface TabChild {
  value: string;
  children?: ReactNode;
}

interface TabsChildren {
  list: ReactElement<{ label?: string; children?: ReactNode }> | undefined;
  tabs: TabChild[];
}

function readTabs(children: ReactNode): TabsChildren {
  const tabs: TabChild[] = [];
  let list: TabsChildren["list"];
  for (const child of Children.toArray(children)) {
    if (!isValidElement(child)) {
      continue;
    }
    if (child.type === CodeBlockTabsList) {
      list = child as TabsChildren["list"];
    } else if (child.type === CodeBlockTab) {
      const props = child.props as { value?: string; children?: ReactNode };
      if (typeof props.value === "string") {
        tabs.push({ value: props.value, children: props.children });
      }
    }
  }
  return { list, tabs };
}

function readTriggers(
  children: ReactNode,
): { value: string; label: ReactNode }[] {
  const triggers: { value: string; label: ReactNode }[] = [];
  for (const child of Children.toArray(children)) {
    if (
      isValidElement(child) &&
      child.type === CodeBlockTabsTrigger &&
      typeof (child.props as { value?: string }).value === "string"
    ) {
      const props = child.props as { value: string; children?: ReactNode };
      triggers.push({ value: props.value, label: props.children });
    }
  }
  return triggers;
}

// remark-npm's package-manager tabs: one panel per manager, picked through a
// compact menu in the tab bar rather than a row of triggers, like the
// reference's Select.
function CodeBlockTabs({
  children,
  // remark-npm marks its output persist/groupId/defaultValue for the ui-sdk
  // Tabs' own persistence; this app's kit Tabs has none, and the
  // package-manager preference below is the persistence.
  groupId: _groupId,
  persist: _persist,
  defaultValue: _defaultValue,
}: {
  children?: ReactNode;
  groupId?: string;
  persist?: boolean;
  defaultValue?: string;
}) {
  const value = usePreference(packageManager, "npm");
  const { list, tabs } = readTabs(children);
  const isPackageManager =
    (list?.props.label ?? "Package manager") === "Package manager";
  return (
    <Frame className="my-5 overflow-hidden" data-copy-scope="">
      <Tabs
        items={tabs.map((tab) => ({ value: tab.value, label: tab.value }))}
        value={value}
        onValueChange={(next) => {
          if (next) {
            packageManager.set(next as typeof value);
          }
        }}
      >
        {isPackageManager ? (
          <PackageManagerSelect list={list} />
        ) : (
          <TabBar>
            <TabsList aria-label={list?.props.label}>
              {readTriggers(list?.props.children).map((trigger) => (
                <TabsTab
                  key={trigger.value}
                  value={trigger.value}
                  className={
                    trigger.value === "css" || trigger.value === "tailwind"
                      ? undefined
                      : "text-xs tracking-normal normal-case"
                  }
                >
                  {trigger.label}
                </TabsTab>
              ))}
            </TabsList>
            <CopyButton className="ms-auto" />
          </TabBar>
        )}
        {tabs.map((tab) => (
          <TabsPanel
            key={tab.value}
            value={tab.value}
            className="outline-none [&>[data-code-frame]>[data-copy-float]]:hidden [&>[data-code-frame]]:my-0 [&>[data-code-frame]]:rounded-none [&>[data-code-frame]]:bg-transparent [&>[data-code-frame]]:shadow-none [&>[data-code-frame]]:ring-0"
          >
            {tab.children}
          </TabsPanel>
        ))}
      </Tabs>
    </Frame>
  );
}

function PackageManagerSelect({
  list,
}: {
  list: ReactElement<{ children?: ReactNode }> | undefined;
}) {
  const value = usePreference(packageManager, "npm");
  const managers = readTriggers(list?.props.children);
  const current = managers.find((manager) => manager.value === value);
  return (
    <TabBar>
      <Menu
        label="Package manager"
        onAction={(next) => {
          if (next) {
            packageManager.set(next as typeof value);
          }
        }}
      >
        <MenuTrigger className="mx-0 inline-flex h-8 items-center gap-1.5 rounded-frame-control bg-muted px-3 font-mono text-xs text-foreground outline-none hover:bg-foreground/10 focus-visible:ring-3 focus-visible:ring-ring/30">
          {current?.label ?? value}
          <ChevronDownIcon aria-hidden className="size-3.5 text-subtle" />
        </MenuTrigger>
        <MenuContent>
          {managers.map((manager) => (
            <MenuItem key={manager.value} value={manager.value}>
              {manager.label}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
      <CopyButton className="ms-auto" />
    </TabBar>
  );
}

// The MDX wrappers below are data carriers: their parent (CodeBlockTabs,
// StyleTabs, FrameworkTabs) reads their props and renders the kit parts, so
// they only need to exist as element types the parent can recognize.

function CodeBlockTabsList({
  label = "Package manager",
  children,
}: {
  label?: string;
  children?: ReactNode;
}) {
  return null;
}

function CodeBlockTabsTrigger({
  value,
  children,
}: {
  value: string;
  children?: ReactNode;
}) {
  return null;
}

function CodeBlockTab({
  value,
  children,
}: {
  value: string;
  children?: ReactNode;
}) {
  return null;
}

// Two code blocks for the same styles: plain CSS first, then the host's own
// styling, plain CSS or Tailwind classes per the styling preference.
function StyleTabs({ children }: { children?: ReactNode }) {
  const value = usePreference(styling, "css");
  const [css, ...tailwind] = Children.toArray(children);
  return (
    <Frame className="my-5 overflow-hidden" data-copy-scope="">
      <Tabs
        items={[
          { value: "css", label: "CSS" },
          { value: "tailwind", label: "Tailwind" },
        ]}
        value={value}
        onValueChange={(next) => {
          if (next) {
            styling.set(next as typeof value);
          }
        }}
      >
        <TabBar>
          <TabsList aria-label="Styling">
            <TabsTab value="css">CSS</TabsTab>
            <TabsTab value="tailwind">Tailwind</TabsTab>
          </TabsList>
          <CopyButton className="ms-auto" />
        </TabBar>
        <TabsPanel
          value="css"
          className="outline-none [&>[data-code-frame]>[data-copy-float]]:hidden [&>[data-code-frame]]:my-0 [&>[data-code-frame]]:rounded-none [&>[data-code-frame]]:bg-transparent [&>[data-code-frame]]:shadow-none [&>[data-code-frame]]:ring-0"
        >
          {css}
        </TabsPanel>
        <TabsPanel
          value="tailwind"
          className="outline-none [&>[data-code-frame]>[data-copy-float]]:hidden [&>[data-code-frame]]:my-0 [&>[data-code-frame]]:rounded-none [&>[data-code-frame]]:bg-transparent [&>[data-code-frame]]:shadow-none [&>[data-code-frame]]:ring-0"
        >
          {tailwind}
        </TabsPanel>
      </Tabs>
    </Frame>
  );
}

const frameworkItems = frameworkIds.map((value) => ({
  value,
  label: frameworks[value].label,
}));

// Per-framework code blocks on a shared page: a framework picker in the tab
// bar, one panel per <FrameworkTab value="..."> child.
function FrameworkTabs({
  children,
  copyLabel = "Copy Prompt",
}: {
  children?: ReactNode;
  copyLabel?: string;
}) {
  const [framework, setFramework] = useFramework();
  const { tabs } = readTabs(children);
  const byValue = new Map(
    frameworkItems.map((item) => [item.value, item.label] as const),
  );
  const items = tabs.map((tab) => ({
    value: tab.value,
    label: byValue.get(tab.value as Framework) ?? tab.value,
  }));
  return (
    <Frame
      className="my-5 overflow-hidden [&_[data-prompt-bar]]:hidden"
      data-copy-scope=""
    >
      <Tabs
        items={items}
        value={framework}
        onValueChange={(next) => {
          if (next && isFramework(next)) {
            setFramework(next);
          }
        }}
      >
        <TabBar>
          <Menu
            label="Framework"
            onAction={(next) => {
              if (next && isFramework(next)) {
                setFramework(next);
              }
            }}
          >
            <MenuTrigger className="mx-0 inline-flex h-8 items-center gap-1.5 rounded-frame-control bg-muted px-3 text-[13px] font-medium text-foreground outline-none hover:bg-foreground/10 focus-visible:ring-3 focus-visible:ring-ring/30">
              {frameworks[framework]?.label ?? framework}
              <ChevronDownIcon aria-hidden className="size-3.5 text-subtle" />
            </MenuTrigger>
            <MenuContent>
              {frameworkItems.map((item) => (
                <MenuItem key={item.value} value={item.value}>
                  {item.label}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
          <CopyButton label={copyLabel} className="ms-auto" />
        </TabBar>
        {tabs.map((tab) => (
          <TabsPanel
            key={tab.value}
            value={tab.value}
            className="outline-none [&>[data-code-frame]>[data-copy-float]]:hidden [&>[data-code-frame]]:my-0 [&>[data-code-frame]]:rounded-none [&>[data-code-frame]]:bg-transparent [&>[data-code-frame]]:shadow-none [&>[data-code-frame]]:ring-0"
          >
            {tab.children}
          </TabsPanel>
        ))}
      </Tabs>
    </Frame>
  );
}

export {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
  FrameworkTabs,
  StackedPanel,
  StyleTabs,
  TabBar,
  tabSelected,
};
