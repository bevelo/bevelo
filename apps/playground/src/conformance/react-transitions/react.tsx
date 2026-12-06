// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { Checkbox } from "@bevelo/react/checkbox";
import { CheckboxGroup } from "@bevelo/react/checkbox-group";
import {
  Menu,
  MenuContent,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@bevelo/react/menu";
import { Toggle, ToggleGroup } from "@bevelo/react/toggle";
import * as React from "react";
import { createRoot } from "react-dom/client";
import "../menu/styles.css";

// A controlled group, changed in a transition, whose newly selected item
// suspends as it renders selected. ?group= picks menu, toggle or checkbox.
// The page counts the item's tries to render its details, and marks the body
// once the fallback shows. `window.loadDetails()` lets the details through.

type Page = { detailsRendered: number; loadDetails: () => void };
const page = window as unknown as Page;
page.detailsRendered = 0;
const details = new Promise<void>((resolve) => (page.loadDetails = resolve));

function Details() {
  page.detailsRendered++;
  React.use(details);
  return <span> details</span>;
}

function Fallback() {
  React.useLayoutEffect(() => {
    document.body.dataset.fellBack = "";
  }, []);
  return <p>Loading</p>;
}

function Group({ value, choose }: { value: string; choose: (value: string) => void }) {
  const group = new URLSearchParams(location.search).get("group");
  const chosen = value === "right";
  if (group === "toggle") {
    return (
      <ToggleGroup value={[value]} onChange={([next]) => next !== undefined && choose(next)}>
        <Toggle value="left">Left</Toggle>
        <Toggle value="right">Right{chosen && <Details />}</Toggle>
      </ToggleGroup>
    );
  }
  if (group === "checkbox") {
    return (
      <CheckboxGroup value={[value]} onChange={(next) => choose(next.find((item) => item !== value) ?? value)}>
        <Checkbox value="left" label="Left" />
        <Checkbox value="right" label="Right">
          {chosen && <Details />}
        </Checkbox>
      </CheckboxGroup>
    );
  }
  return (
    <Menu defaultOpen>
      <MenuTrigger>Align</MenuTrigger>
      <MenuContent className="popup">
        <MenuRadioGroup value={value} onChange={choose}>
          <MenuRadioItem value="left" closeOnSelect={false}>
            Left
          </MenuRadioItem>
          <MenuRadioItem value="right" closeOnSelect={false}>
            Right{chosen && <Details />}
          </MenuRadioItem>
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

function Fixture() {
  const [value, setValue] = React.useState("left");
  return (
    <div className="fixture">
      <button>Before</button>
      <React.Suspense fallback={<Fallback />}>
        <Group value={value} choose={(next) => React.startTransition(() => setValue(next))} />
      </React.Suspense>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />);
}

export { mount };
