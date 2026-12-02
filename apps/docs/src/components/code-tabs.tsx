// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import {
  type Framework,
  frameworkIds,
  frameworks,
  isFramework,
} from "@/lib/framework-meta";
import {
  packageManager,
  styling,
  useFramework,
  usePreference,
} from "@/lib/preferences";
import { cn } from "cn";
import { Children, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { CopyButton } from "./copy-button";
import { Frame } from "./frame";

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

function CodeBlockTabs({
  className,
  children,
  groupId: _groupId,
  persist: _persist,
  defaultValue: _defaultValue,
}: {
  className?: string;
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
    <Frame className={cn("my-5 overflow-hidden", className)}>
      <Tabs
        data-copy-scope=""
        items={tabs.map((tab) => ({ value: tab.value, label: tab.value }))}
        value={value}
        onChange={(next) => {
          if (next) {
            packageManager.set(next as typeof value);
          }
        }}
        className="flex flex-col"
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

function CodeBlockTabsList(_props: { label?: string; children?: ReactNode }) {
  return null;
}

function CodeBlockTabsTrigger(_props: { value: string; children?: ReactNode }) {
  return null;
}

function PackageManagerSelect({
  list,
}: {
  list: ReactElement<{ children?: ReactNode }> | undefined;
}) {
  const value = usePreference(packageManager, "npm");
  const items = readTriggers(list?.props.children).map((trigger) => ({
    value: trigger.value,
    label: String(trigger.label),
  }));
  return (
    <TabBar>
      <Select
        items={items}
        value={value}
        onChange={(next) => {
          if (next) {
            packageManager.set(next as typeof value);
          }
        }}
      >
        <SelectTrigger
          variant="ghost"
          aria-label="Package manager"
          className="mx-0 h-8 rounded-frame-control bg-muted px-3 font-mono text-xs hover:bg-muted data-open:bg-muted"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="start" offset={6} className="min-w-32">
          {items.map((item) => (
            <SelectItem
              key={item.value}
              value={item.value}
              className="font-mono text-xs"
            >
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <CopyButton className="ms-auto" />
    </TabBar>
  );
}

function CodeBlockTab({
  value,
  children,
}: {
  value: string;
  children?: ReactNode;
}) {
  return (
    <TabsPanel
      value={value}
      className="outline-none [&>[data-code-frame]>[data-copy-float]]:hidden [&>[data-code-frame]]:my-0 [&>[data-code-frame]]:rounded-none [&>[data-code-frame]]:bg-transparent [&>[data-code-frame]]:shadow-none [&>[data-code-frame]]:ring-0"
    >
      {children}
    </TabsPanel>
  );
}

function StyleTabs({ children }: { children?: ReactNode }) {
  const value = usePreference(styling, "css");
  const [css, ...tailwind] = Children.toArray(children);
  return (
    <Frame className="my-5 overflow-hidden">
      <Tabs
        data-copy-scope=""
        items={[
          { value: "css", label: "CSS" },
          { value: "tailwind", label: "Tailwind" },
        ]}
        value={value}
        onChange={(next) => {
          if (next) {
            styling.set(next as typeof value);
          }
        }}
        className="flex flex-col"
      >
        <TabBar>
          <TabsList aria-label="Styling">
            <TabsTab value="css">CSS</TabsTab>
            <TabsTab value="tailwind">Tailwind</TabsTab>
          </TabsList>
          <CopyButton className="ms-auto" />
        </TabBar>
        <CodeBlockTab value="css">{css}</CodeBlockTab>
        <CodeBlockTab value="tailwind">{tailwind}</CodeBlockTab>
      </Tabs>
    </Frame>
  );
}

const frameworkItems = frameworkIds.map((value) => ({
  value,
  label: frameworks[value].label,
}));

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
  const items =
    tabs.length > 0
      ? tabs.map((tab) => ({
          value: tab.value,
          label: byValue.get(tab.value as Framework) ?? tab.value,
        }))
      : frameworkItems;

  return (
    <Frame className="my-5 overflow-hidden">
      <Tabs
        data-copy-scope=""
        items={items}
        value={framework}
        onChange={(next) =>
          next && isFramework(next) && setFramework(next)
        }
        className="flex flex-col [&_[data-prompt-bar]]:hidden"
      >
        <TabBar>
          <Select
            items={frameworkItems}
            value={framework}
            onChange={(next) =>
              typeof next === "string" && isFramework(next) && setFramework(next)
            }
          >
            <SelectTrigger
              variant="ghost"
              aria-label="Framework"
              className="mx-0 h-8 rounded-frame-control bg-muted px-3 text-[13px] font-medium hover:bg-muted data-open:bg-muted"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start" offset={6} className="min-w-44">
              {frameworkItems.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <CopyButton label={copyLabel} className="ms-auto" />
        </TabBar>
        {tabs.map((tab) => (
          <CodeBlockTab key={tab.value} value={tab.value}>
            {tab.children}
          </CodeBlockTab>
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
  StyleTabs,
  TabBar,
};
