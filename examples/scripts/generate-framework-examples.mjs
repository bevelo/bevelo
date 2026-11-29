#!/usr/bin/env node
// Generates the Vue, Solid and Svelte ports of the curated React variants.
//
// The reference kit keeps one example per variant per framework:
//
//   examples/components/<name>/<framework>/<variant>.<vue|tsx|svelte>
//
// The React tree is generated from the authored modules (scripts/split.mjs).
// These three trees cannot be derived that way: a port is not a reference to the
// React file but a small component written in another framework. So each one is
// a hand-written template in TEMPLATES below, keyed by "<component>/<variant>",
// and this script only decides where it goes:
//
//   1. It reads the React variant file the port mirrors, and the variant id that
//      file names. A port of a variant the React tree does not have is a port of
//      nothing, so a missing React file is an error, not a silent skip.
//   2. It refuses to guess: a template for a missing component or variant, a
//      variant with no template, and a template with no CURATED entry all throw
//      with the path or key that is wrong.
//   3. It is idempotent. A file is written only when its content differs, and a
//      file it wrote for a variant that is no longer curated is removed. Running
//      it twice prints "0 written" the second time.
//
// The ports use the framework adapters (@ui-kit/vue, @ui-kit/solid,
// @ui-kit/svelte), keep the React variant props and visible behaviour, and stay
// small enough to read beside the React file. Two kinds of React variant can only
// be ported approximately, because no adapter exposes the instance api that React
// reaches through a ref (api.show(), api.open()):
//
//   - a variant driven by the api becomes the controlled form of the same
//     component: the host owns the prop and writes the reported value back;
//   - the compound Menu (MenuTrigger/MenuContent/MenuItem) becomes the schema data
//     form: a trigger the host owns, plus the `items` list.
//
// The generated files are not typechecked by examples/tsconfig.json, which is a
// React program: examples/tsconfig.frameworks.json checks the Solid tree, and
// packages/{vue,solid,svelte}/test/examples.test.ts compile and mount all 61.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const examplesRoot = resolve(here, "..");
const treeDir = join(examplesRoot, "components");
const repoRoot = resolve(examplesRoot, "..");

/**
 * One curated port: the React component and the React variant it mirrors.
 *
 * The rule is "basic where the React tree has one, else the variant the docs'
 * framework tab shows for that component" - the registry's first variant for
 * the components without a basic. The file name says which variant a port is,
 * so a reader is never told a component is "basic" when the React tree calls it
 * something else:
 *
 *   alert-dialog  decision    drawer       right       scroll-area  vertical
 *   separator     horizontal  sortable     vertical    button-group horizontal
 *
 * table and avatar have no basic variant in the React tree, so their ports are
 * the variants the docs show: the sortable table (the host-sorting contract) and
 * the picture with a name.
 */
const CURATED = [
  { component: "accordion", variant: "basic" },
  { component: "accordion", variant: "multiple" },
  { component: "accordion", variant: "controlled" },
  { component: "accordion", variant: "disabled" },
  { component: "accordion", variant: "keep-mounted" },
  { component: "alert-dialog", variant: "decision" },
  { component: "autocomplete", variant: "basic" },
  { component: "avatar", variant: "image" },
  { component: "avatar", variant: "initials" },
  { component: "avatar", variant: "broken-source" },
  { component: "avatar", variant: "sizes" },
  { component: "button", variant: "basic" },
  { component: "button", variant: "disabled" },
  { component: "button", variant: "pending" },
  { component: "button", variant: "children" },
  { component: "button", variant: "icon" },
  { component: "button-group", variant: "horizontal" },
  { component: "button-group", variant: "vertical" },
  { component: "button-group", variant: "spaced" },
  { component: "button-group", variant: "formatting" },
  { component: "calendar", variant: "basic" },
  { component: "carousel", variant: "basic" },
  { component: "checkbox", variant: "basic" },
  { component: "checkbox", variant: "controlled" },
  { component: "checkbox", variant: "indeterminate" },
  { component: "checkbox", variant: "disabled" },
  { component: "checkbox", variant: "button-shape" },
  { component: "checkbox", variant: "custom-mark" },
  { component: "checkbox-group", variant: "basic" },
  { component: "checkbox-group", variant: "controlled" },
  { component: "checkbox-group", variant: "disabled" },
  { component: "checkbox-group", variant: "custom" },
  { component: "collapsible", variant: "basic" },
  { component: "collapsible", variant: "open" },
  { component: "collapsible", variant: "controlled" },
  { component: "collapsible", variant: "disabled" },
  { component: "color-picker", variant: "basic" },
  { component: "combobox", variant: "basic" },
  { component: "command", variant: "basic" },
  { component: "date-input", variant: "basic" },
  { component: "date-picker", variant: "basic" },
  { component: "dialog", variant: "basic" },
  { component: "drawer", variant: "right" },
  { component: "field", variant: "basic" },
  { component: "field", variant: "invalid" },
  { component: "field", variant: "disabled" },
  { component: "file-input", variant: "basic" },
  { component: "file-input", variant: "constraints" },
  { component: "file-input", variant: "multiple-dropzone" },
  { component: "file-input", variant: "disabled" },
  { component: "hover-card", variant: "basic" },
  { component: "hover-card", variant: "controlled" },
  { component: "hover-card", variant: "focus" },
  { component: "hover-card", variant: "placement" },
  { component: "image-cropper", variant: "basic" },
  { component: "input", variant: "basic" },
  { component: "input", variant: "controlled" },
  { component: "input", variant: "clearable" },
  { component: "input", variant: "clearable-toggled" },
  { component: "input", variant: "invalid" },
  { component: "label", variant: "basic" },
  { component: "label", variant: "required" },
  { component: "label", variant: "disabled" },
  { component: "listbox", variant: "basic" },
  { component: "menu", variant: "basic" },
  { component: "menubar", variant: "basic" },
  { component: "meter", variant: "basic" },
  { component: "meter", variant: "thresholds" },
  { component: "meter", variant: "out-of-range" },
  { component: "navigation-menu", variant: "basic" },
  { component: "number-input", variant: "basic" },
  { component: "number-input", variant: "decimal" },
  { component: "number-input", variant: "empty" },
  { component: "number-input", variant: "formatted" },
  { component: "number-input", variant: "states" },
  { component: "otp-input", variant: "basic" },
  { component: "otp-input", variant: "alphanumeric" },
  { component: "otp-input", variant: "controlled" },
  { component: "otp-input", variant: "readonly" },
  { component: "otp-input", variant: "disabled" },
  { component: "pagination", variant: "basic" },
  { component: "pagination", variant: "truncated" },
  { component: "pagination", variant: "siblings" },
  { component: "pagination", variant: "clamped" },
  { component: "pagination", variant: "disabled" },
  { component: "password-input", variant: "basic" },
  { component: "password-input", variant: "controlled" },
  { component: "password-input", variant: "visible" },
  { component: "password-input", variant: "disabled" },
  { component: "preferences", variant: "basic" },
  { component: "popover", variant: "basic" },
  { component: "popover", variant: "modal" },
  { component: "popover", variant: "placement" },
  { component: "popover", variant: "disabled" },
  { component: "progress", variant: "basic" },
  { component: "progress", variant: "indeterminate" },
  { component: "progress", variant: "zero" },
  { component: "progress", variant: "range" },
  { component: "progress", variant: "clamped" },
  { component: "radio", variant: "basic" },
  { component: "radio", variant: "controlled" },
  { component: "radio", variant: "horizontal" },
  { component: "radio", variant: "disabled" },
  { component: "radio", variant: "rtl" },
  { component: "radio", variant: "custom-marks" },
  { component: "rating", variant: "basic" },
  { component: "rating", variant: "half" },
  { component: "rating", variant: "readonly" },
  { component: "rating", variant: "disabled" },
  { component: "rating", variant: "max" },
  { component: "resizable", variant: "basic" },
  { component: "scroll-area", variant: "vertical" },
  { component: "scroll-area", variant: "horizontal" },
  { component: "scroll-area", variant: "both" },
  { component: "scroll-area", variant: "fits" },
  { component: "segmented-control", variant: "basic" },
  { component: "segmented-control", variant: "controlled" },
  { component: "segmented-control", variant: "disabled" },
  { component: "segmented-control", variant: "rtl" },
  { component: "select", variant: "basic" },
  { component: "select", variant: "controlled" },
  { component: "select", variant: "multiple" },
  { component: "select", variant: "groups" },
  { component: "select", variant: "disabled" },
  { component: "separator", variant: "horizontal" },
  { component: "slider", variant: "basic" },
  { component: "slider", variant: "step" },
  { component: "slider", variant: "disabled" },
  { component: "slider", variant: "rtl" },
  { component: "sortable", variant: "vertical" },
  { component: "sortable", variant: "horizontal" },
  { component: "sortable", variant: "disabled" },
  { component: "sortable", variant: "distance" },
  { component: "sortable", variant: "gap-speed" },
  { component: "switch", variant: "basic" },
  { component: "switch", variant: "controlled" },
  { component: "switch", variant: "disabled" },
  { component: "switch", variant: "keyboard" },
  { component: "switch", variant: "custom-mark" },
  { component: "table", variant: "sortable" },
  { component: "tabs", variant: "basic" },
  { component: "tabs", variant: "controlled" },
  { component: "tabs", variant: "manual" },
  { component: "tabs", variant: "vertical" },
  { component: "tabs", variant: "missing-value" },
  { component: "textarea", variant: "basic" },
  { component: "textarea", variant: "count" },
  { component: "textarea", variant: "autoresize" },
  { component: "textarea", variant: "clearable" },
  { component: "textarea", variant: "states" },
  { component: "time-input", variant: "basic" },
  { component: "time-input", variant: "hour12" },
  { component: "time-input", variant: "single-field" },
  { component: "time-input", variant: "controlled" },
  { component: "time-input", variant: "states" },
  { component: "timeline", variant: "basic" },
  { component: "timeline", variant: "statuses" },
  { component: "timeline", variant: "horizontal" },
  { component: "timeline", variant: "times" },
  { component: "timeline", variant: "empty" },
  { component: "toast", variant: "basic" },
  { component: "toast", variant: "statuses" },
  { component: "toast", variant: "position" },
  { component: "toast", variant: "schedule" },
  { component: "toggle", variant: "basic" },
  { component: "toggle", variant: "icon" },
  { component: "toggle", variant: "icon-only" },
  { component: "toggle", variant: "controlled" },
  { component: "toggle", variant: "disabled" },
  { component: "toggle-group", variant: "basic" },
  { component: "toggle-group", variant: "multiple" },
  { component: "toggle-group", variant: "disabled" },
  { component: "toggle-group", variant: "controlled" },
  { component: "toggle-group", variant: "vertical-rtl" },
  { component: "token-input", variant: "basic" },
  { component: "toolbar", variant: "basic" },
  { component: "toolbar", variant: "vertical" },
  { component: "toolbar", variant: "disabled" },
  { component: "toolbar", variant: "icons" },
  { component: "tooltip", variant: "basic" },
  { component: "tooltip", variant: "instant" },
  { component: "tooltip", variant: "controlled" },
  { component: "tooltip", variant: "open-at-mount" },
  { component: "tree", variant: "basic" },
  { component: "tree-grid", variant: "basic" },
  { component: "trigger-menu", variant: "basic" },
  { component: "virtual-list", variant: "basic" },
  { component: "virtual-list", variant: "empty" },
  { component: "virtual-list", variant: "overscan" },
  { component: "virtual-list", variant: "render-row" },
  { component: "waterfall", variant: "basic" },
  { component: "waterfall", variant: "visible" },
  { component: "waterfall", variant: "columns" },
  { component: "waterfall", variant: "gap" },
];

/** The three frameworks, in the order the files are written. */
const FRAMEWORKS = [
  { id: "vue", extension: ".vue" },
  { id: "solid", extension: ".tsx" },
  { id: "svelte", extension: ".svelte" },
];

/**
 * The banner a generated port carries: which React variant it ports and which
 * adapter it uses, so a reader who opens one file knows both without diffing.
 */
function headerFor(framework, reactPath, id) {
  const lines = [
    "Generated by scripts/generate-framework-examples.mjs - edit the template",
    "in that script, not here.",
    "",
    "The " + framework.id.charAt(0).toUpperCase() + framework.id.slice(1) +
      " port of " + reactPath + " (" + id + "): the same",
    "props and visible behaviour, using @ui-kit/" + framework.id + ".",
  ];
  if (framework.extension === ".tsx") {
    return lines.map((line) => (line === "" ? "//" : "// " + line)).join("\n") + "\n";
  }
  return "<!--\n" + lines.map((line) => (line === "" ? "" : "  " + line)).join("\n") + "\n-->\n";
}

/** The templates, one per curated variant: "<component>/<variant>". */
const TEMPLATES = {};

TEMPLATES["button/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Button } from "@ui-kit/vue";

  const log = ref("nothing pressed yet");

  function pressed(_event: Event | undefined, details: { source: string }): void {
    log.value = "pressed via " + details.source;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <Button label="Save" :on-press="pressed" />
    </div>
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Button } from "@ui-kit/solid";

/** The React variant log line, driven by the press details instead of a ref. */
export function Example() {
  const [log, setLog] = createSignal("nothing pressed yet");
  return (
    <div class="stack">
      <div class="row">
        <Button label="Save" onPress={(_event, details) => setLog("pressed via " + details.source)} />
      </div>
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button } from "@ui-kit/svelte";

  let log = $state("nothing pressed yet");

  function pressed(_event: Event | undefined, details: { source: string }): void {
    log = "pressed via " + details.source;
  }
</script>

<div class="stack">
  <div class="row">
    <Button label="Save" onPress={pressed} />
  </div>
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["button/disabled"] = {
  // disabled leaves the tab order; focusableWhenDisabled keeps it with
  // aria-disabled so a keyboard user can reach the reason.
  vue: `<script setup lang="ts">
  import { Button } from "@ui-kit/vue";
</script>

<template>
  <div class="row">
    <Button label="Submit" disabled />
    <Button label="Why not?" disabled focusable-when-disabled />
  </div>
</template>
`,
  solid: `import { Button } from "@ui-kit/solid";

/** The first leaves the tab order; the second stays reachable, aria-disabled. */
export function Example() {
  return (
    <div class="row">
      <Button label="Submit" disabled />
      <Button label="Why not?" disabled focusableWhenDisabled />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button } from "@ui-kit/svelte";
</script>

<div class="row">
  <Button label="Submit" disabled />
  <Button label="Why not?" disabled focusableWhenDisabled />
</div>
`,
};

TEMPLATES["button/pending"] = {
  // A promise from onPress holds the busy state; presses meanwhile are ignored.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Button } from "@ui-kit/vue";

  const saved = ref(0);

  async function save(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    saved.value += 1;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <Button label="Save" :on-press="save" />
    </div>
    <p data-log>{{ saved === 0 ? "nothing saved yet" : "saved " + saved + " times" }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Button } from "@ui-kit/solid";

/** The promise keeps the button busy; every press meanwhile is ignored. */
export function Example() {
  const [saved, setSaved] = createSignal(0);
  const save = async () => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    setSaved((count) => count + 1);
  };
  return (
    <div class="stack">
      <div class="row">
        <Button label="Save" onPress={save} />
      </div>
      <p data-log>{saved() === 0 ? "nothing saved yet" : "saved " + saved() + " times"}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button } from "@ui-kit/svelte";

  let saved = $state(0);

  async function save(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    saved += 1;
  }
</script>

<div class="stack">
  <div class="row">
    <Button label="Save" onPress={save} />
  </div>
  <p data-log>{saved === 0 ? "nothing saved yet" : "saved " + saved + " times"}</p>
</div>
`,
};

TEMPLATES["button/children"] = {
  // children is the content slot: a description object plus a string, the same
  // Child[] every adapter accepts — no JSX required.
  vue: `<script setup lang="ts">
  import { Button } from "@ui-kit/vue";

  const content = [{ tag: "strong", children: ["Publish"] }, " all changes"];
</script>

<template>
  <div class="row">
    <Button label="Publish" :children="content" />
  </div>
</template>
`,
  solid: `import { Button } from "@ui-kit/solid";

/** children replaces label: a description object and a string child. */
export function Example() {
  const content = [{ tag: "strong", children: ["Publish"] }, " all changes"];
  return (
    <div class="row">
      <Button label="Publish" children={content} />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button } from "@ui-kit/svelte";

  const content = [{ tag: "strong", children: ["Publish"] }, " all changes"];
</script>

<div class="row">
  <Button label="Publish" children={content} />
</div>
`,
};

TEMPLATES["button/icon"] = {
  // The icon is the same description @ui-kit/icons ships everywhere; mixed
  // with a string child it still names the button when there is no label.
  vue: `<script setup lang="ts">
  import { icon } from "@ui-kit/icons";
  import { ref } from "vue";
  import { Button } from "@ui-kit/vue";

  const log = ref("idle");

  function downloaded(): void {
    log.value = "downloaded";
  }

  function opened(): void {
    log.value = "opened";
  }
</script>

<template>
  <div class="row">
    <Button :children="[icon('download'), ' Download']" :on-press="downloaded" />
    <Button :children="['Open ', icon('external-link')]" :on-press="opened" />
    <p data-log>last: {{ log }}</p>
  </div>
</template>
`,
  solid: `import { icon } from "@ui-kit/icons";
import { createSignal } from "solid-js";
import { Button } from "@ui-kit/solid";

/** children mixes icon descriptions and text; the text still names the button. */
export function Example() {
  const [log, setLog] = createSignal("idle");
  return (
    <div class="row">
      <Button onPress={() => setLog("downloaded")} children={[icon("download"), " Download"]} />
      <Button onPress={() => setLog("opened")} children={["Open ", icon("external-link")]} />
      <p data-log>last: {log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { icon } from "@ui-kit/icons";
  import { Button } from "@ui-kit/svelte";

  let log = $state("idle");
</script>

<div class="row">
  <Button onPress={() => (log = "downloaded")} children={[icon("download"), " Download"]} />
  <Button onPress={() => (log = "opened")} children={["Open ", icon("external-link")]} />
  <p data-log>last: {log}</p>
</div>
`,
};

TEMPLATES["input/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Input } from "@ui-kit/vue";

  const log = ref("nothing typed yet");

  function changed(value: string): void {
    log.value = value === "" ? "empty" : '"' + value + '"';
  }

  function entered(value: string): void {
    log.value = "submitted " + value;
  }
</script>

<template>
  <div class="stack">
    <Input
      label="Search"
      type="search"
      placeholder="Type and press Enter"
      autocomplete="off"
      :on-value-change="changed"
      :on-enter="entered"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Input } from "@ui-kit/solid";

/** Uncontrolled: the input owns its value, the host only reads the reports. */
export function Example() {
  const [log, setLog] = createSignal("nothing typed yet");
  return (
    <div class="stack">
      <Input
        label="Search"
        type="search"
        placeholder="Type and press Enter"
        autocomplete="off"
        onValueChange={(value) => setLog(value === "" ? "empty" : value)}
        onEnter={(value) => setLog("submitted " + value)}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Input } from "@ui-kit/svelte";

  let log = $state("nothing typed yet");

  function changed(value: string): void {
    log = value === "" ? "empty" : '"' + value + '"';
  }

  function entered(value: string): void {
    log = "submitted " + value;
  }
</script>

<div class="stack">
  <Input
    label="Search"
    type="search"
    placeholder="Type and press Enter"
    autocomplete="off"
    onValueChange={changed}
    onEnter={entered}
  />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["input/controlled"] = {
  // The React variant's host accepts digits only; the port keeps the same
  // refusal — the prop is the truth and a rejected keystroke snaps back.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Input } from "@ui-kit/vue";

  const value = ref("42");

  function changed(next: string): void {
    if (/^\d*$/.test(next)) {
      value.value = next;
    }
  }
</script>

<template>
  <div class="stack">
    <Input label="Quantity" input-mode="numeric" :value="value" :on-value-change="changed" />
    <p class="muted" data-log>value prop "{{ value }}"</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Input } from "@ui-kit/solid";

/** Controlled, digits only: anything else is reported, refused and rewritten. */
export function Example() {
  const [value, setValue] = createSignal("42");
  return (
    <div class="stack">
      <Input
        label="Quantity"
        inputMode="numeric"
        value={value()}
        onValueChange={(next) => {
          if (/^\d*$/.test(next)) {
            setValue(next);
          }
        }}
      />
      <p class="muted" data-log>value prop "{value()}"</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Input } from "@ui-kit/svelte";

  let value = $state("42");

  function changed(next: string): void {
    if (/^\d*$/.test(next)) {
      value = next;
    }
  }
</script>

<div class="stack">
  <Input label="Quantity" inputMode="numeric" value={value} onValueChange={changed} />
  <p class="muted" data-log>value prop "{value}"</p>
</div>
`,
};

TEMPLATES["input/clearable"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Input } from "@ui-kit/vue";

  const log = ref("nothing cleared yet");

  function changed(value: string): void {
    log.value = value === "" ? "empty" : '"' + value + '"';
  }

  function cleared(): void {
    log.value = "cleared";
  }
</script>

<template>
  <div class="stack">
    <Input
      label="Nickname"
      default-value="ada"
      clearable
      :on-value-change="changed"
      :on-clear="cleared"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Input } from "@ui-kit/solid";

/** clearable: the button and Escape share the clear path and its report. */
export function Example() {
  const [log, setLog] = createSignal("nothing cleared yet");
  return (
    <div class="stack">
      <Input
        label="Nickname"
        defaultValue="ada"
        clearable
        onValueChange={(value) => setLog(value === "" ? "empty" : value)}
        onClear={() => setLog("cleared")}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Input } from "@ui-kit/svelte";

  let log = $state("nothing cleared yet");

  function changed(value: string): void {
    log = value === "" ? "empty" : '"' + value + '"';
  }

  function cleared(): void {
    log = "cleared";
  }
</script>

<div class="stack">
  <Input
    label="Nickname"
    defaultValue="ada"
    clearable
    onValueChange={changed}
    onClear={cleared}
  />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["input/clearable-toggled"] = {
  // The React variant flips clearable after mount; the port does the same —
  // the wrapper root never swaps, so the caret survives the toggle.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Input } from "@ui-kit/vue";

  const clearable = ref(false);
  const log = ref("nothing cleared yet");

  function changed(value: string): void {
    log.value = value === "" ? "empty" : '"' + value + '"';
  }

  function cleared(): void {
    log.value = "cleared by button or Escape";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="clearable = !clearable">clearable: {{ clearable ? "on" : "off" }}</button>
    </div>
    <Input
      label="Nickname"
      default-value="ada"
      :clearable="clearable"
      :on-value-change="changed"
      :on-clear="cleared"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Input } from "@ui-kit/solid";

/** clearable switched on after mount: same root, same caret, new button. */
export function Example() {
  const [clearable, setClearable] = createSignal(false);
  const [log, setLog] = createSignal("nothing cleared yet");
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => setClearable((on) => !on)}>
          clearable: {clearable() ? "on" : "off"}
        </button>
      </div>
      <Input
        label="Nickname"
        defaultValue="ada"
        clearable={clearable()}
        onValueChange={(value) => setLog(value === "" ? "empty" : value)}
        onClear={() => setLog("cleared by button or Escape")}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Input } from "@ui-kit/svelte";

  let clearable = $state(false);
  let log = $state("nothing cleared yet");

  function changed(value: string): void {
    log = value === "" ? "empty" : '"' + value + '"';
  }

  function cleared(): void {
    log = "cleared by button or Escape";
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={() => (clearable = !clearable)}>
      clearable: {clearable ? "on" : "off"}
    </button>
  </div>
  <Input
    label="Nickname"
    defaultValue="ada"
    clearable={clearable}
    onValueChange={changed}
    onClear={cleared}
  />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["input/invalid"] = {
  // invalid is the host's call: the input mirrors aria-invalid and
  // describedBy, and the error text is the host's own element.
  vue: `<script setup lang="ts">
  import { computed, ref } from "vue";
  import { Input } from "@ui-kit/vue";

  const value = ref("not-an-address");
  const invalid = computed(() => !value.value.includes("@"));

  function changed(next: string): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <Input
      label="Contact email"
      type="email"
      :value="value"
      :invalid="invalid"
      :described-by="invalid ? 'contact-email-error' : ''"
      :on-value-change="changed"
    />
    <p v-if="invalid" class="muted" id="contact-email-error">Enter an address containing @.</p>
    <p v-else class="muted">Address looks plausible.</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Input } from "@ui-kit/solid";

/** invalid mirrors aria-invalid; describedBy points at the host's message. */
export function Example() {
  const [value, setValue] = createSignal("not-an-address");
  const invalid = () => !value().includes("@");
  return (
    <div class="stack">
      <Input
        label="Contact email"
        type="email"
        value={value()}
        invalid={invalid()}
        describedBy={invalid() ? "contact-email-error" : ""}
        onValueChange={setValue}
      />
      {invalid() ? (
        <p class="muted" id="contact-email-error">
          Enter an address containing @.
        </p>
      ) : (
        <p class="muted">Address looks plausible.</p>
      )}
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Input } from "@ui-kit/svelte";

  let value = $state("not-an-address");
  const invalid = $derived(!value.includes("@"));

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <Input
    label="Contact email"
    type="email"
    value={value}
    invalid={invalid}
    describedBy={invalid ? "contact-email-error" : ""}
    onValueChange={changed}
  />
  {#if invalid}
    <p class="muted" id="contact-email-error">Enter an address containing @.</p>
  {:else}
    <p class="muted">Address looks plausible.</p>
  {/if}
</div>
`,
};

TEMPLATES["checkbox/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Checkbox } from "@ui-kit/vue";

  const last = ref("checked");

  function changed(checked: boolean): void {
    last.value = checked ? "checked" : "unchecked";
  }
</script>

<template>
  <div class="stack">
    <Checkbox
      label="Email me a weekly summary"
      :default-checked="true"
      :on-checked-change="changed"
    />
    <p class="muted" data-log>Last reported: {{ last }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Checkbox } from "@ui-kit/solid";

/** Uncontrolled: defaultChecked starts it, the callback reports what it became. */
export function Example() {
  const [last, setLast] = createSignal("checked");
  return (
    <div class="stack">
      <Checkbox
        label="Email me a weekly summary"
        defaultChecked
        onCheckedChange={(checked) => setLast(checked ? "checked" : "unchecked")}
      />
      <p class="muted" data-log>Last reported: {last()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Checkbox } from "@ui-kit/svelte";

  let last = $state("checked");

  function changed(checked: boolean): void {
    last = checked ? "checked" : "unchecked";
  }
</script>

<div class="stack">
  <Checkbox label="Email me a weekly summary" defaultChecked onCheckedChange={changed} />
  <p class="muted" data-log>Last reported: {last}</p>
</div>
`,
};

TEMPLATES["checkbox/controlled"] = {
  // checked is the host's: the box reports and moves only when the callback
  // writes the value back.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Checkbox } from "@ui-kit/vue";

  const accepted = ref(false);
</script>

<template>
  <div class="stack">
    <Checkbox label="I accept the terms" :checked="accepted" :on-checked-change="(next) => (accepted = next)" />
    <p class="muted" data-log>accepted: {{ accepted }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Checkbox } from "@ui-kit/solid";

/** Controlled: the prop is the value; the report only asks for the next one. */
export function Example() {
  const [accepted, setAccepted] = createSignal(false);
  return (
    <div class="stack">
      <Checkbox label="I accept the terms" checked={accepted()} onCheckedChange={setAccepted} />
      <p class="muted" data-log>accepted: {String(accepted())}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Checkbox } from "@ui-kit/svelte";

  let accepted = $state(false);

  function changed(next: boolean): void {
    accepted = next;
  }
</script>

<div class="stack">
  <Checkbox label="I accept the terms" checked={accepted} onCheckedChange={changed} />
  <p class="muted" data-log>accepted: {String(accepted)}</p>
</div>
`,
};

TEMPLATES["checkbox/indeterminate"] = {
  // The parent mirrors its children: all checked, some checked, none. Its own
  // report replaces the whole selection, each child's report edits one entry.
  vue: `<script setup lang="ts">
  import { computed, ref } from "vue";
  import { Checkbox } from "@ui-kit/vue";

  const permissions = ["Read", "Write", "Admin"];
  const selected = ref(["Read"]);
  const all = computed(() => selected.value.length === permissions.length);
  const mixed = computed(() => selected.value.length > 0 && !all.value);

  function parentChanged(checked: boolean): void {
    selected.value = checked ? [...permissions] : [];
  }

  function childChanged(permission: string, checked: boolean): void {
    selected.value = checked
      ? [...selected.value, permission]
      : selected.value.filter((entry) => entry !== permission);
  }
</script>

<template>
  <div class="stack">
    <Checkbox
      label="All permissions"
      :checked="all"
      :indeterminate="mixed"
      :on-checked-change="parentChanged"
    />
    <div class="stack">
      <Checkbox
        v-for="permission in permissions"
        :key="permission"
        :label="permission"
        :checked="selected.includes(permission)"
        :on-checked-change="(next) => childChanged(permission, next)"
      />
    </div>
    <p class="muted" data-log>{{ selected.length }} of {{ permissions.length }} selected</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Checkbox } from "@ui-kit/solid";

const permissions = ["Read", "Write", "Admin"] as const;

/** The parent mirrors its children; each child edits one entry of the set. */
export function Example() {
  const [selected, setSelected] = createSignal<string[]>(["Read"]);
  const all = () => selected().length === permissions.length;
  const mixed = () => selected().length > 0 && !all();
  return (
    <div class="stack">
      <Checkbox
        label="All permissions"
        checked={all()}
        indeterminate={mixed()}
        onCheckedChange={(checked) => setSelected(checked ? [...permissions] : [])}
      />
      <div class="stack">
        {permissions.map((permission) => (
          <Checkbox
            label={permission}
            checked={selected().includes(permission)}
            onCheckedChange={(checked) =>
              setSelected((current) =>
                checked ? [...current, permission] : current.filter((entry) => entry !== permission),
              )
            }
          />
        ))}
      </div>
      <p class="muted" data-log>
        {selected().length} of {permissions.length} selected
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Checkbox } from "@ui-kit/svelte";

  const permissions = ["Read", "Write", "Admin"];
  let selected = $state(["Read"]);
  const all = $derived(selected.length === permissions.length);
  const mixed = $derived(selected.length > 0 && !all);

  function parentChanged(checked: boolean): void {
    selected = checked ? [...permissions] : [];
  }

  function childChanged(permission: string, checked: boolean): void {
    selected = checked
      ? [...selected, permission]
      : selected.filter((entry) => entry !== permission);
  }
</script>

<div class="stack">
  <Checkbox
    label="All permissions"
    checked={all}
    indeterminate={mixed}
    onCheckedChange={parentChanged}
  />
  <div class="stack">
    {#each permissions as permission (permission)}
      <Checkbox
        label={permission}
        checked={selected.includes(permission)}
        onCheckedChange={(next) => childChanged(permission, next)}
      />
    {/each}
  </div>
  <p class="muted" data-log>{selected.length} of {permissions.length} selected</p>
</div>
`,
};

TEMPLATES["checkbox/disabled"] = {
  vue: `<script setup lang="ts">
  import { Checkbox } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Checkbox label="Unavailable option" disabled />
    <Checkbox label="Already agreed" :default-checked="true" disabled />
  </div>
</template>
`,
  solid: `import { Checkbox } from "@ui-kit/solid";

/** A checked disabled box keeps its state; both leave the tab order. */
export function Example() {
  return (
    <div class="stack">
      <Checkbox label="Unavailable option" disabled />
      <Checkbox label="Already agreed" defaultChecked disabled />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Checkbox } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Checkbox label="Unavailable option" disabled />
  <Checkbox label="Already agreed" defaultChecked disabled />
</div>
`,
};

TEMPLATES["checkbox/button-shape"] = {
  // renderAsButton draws button[role=checkbox]: Space toggles, Enter is
  // swallowed, and a disabled one carries aria-disabled, not the attribute.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Checkbox } from "@ui-kit/vue";

  const pinned = ref(false);
</script>

<template>
  <div class="stack">
    <Checkbox render-as-button label="Pin to top" :checked="pinned" :on-checked-change="(next) => (pinned = next)" />
    <Checkbox render-as-button label="Unavailable pin" disabled />
    <p class="muted" data-log>pinned: {{ pinned }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Checkbox } from "@ui-kit/solid";

/** renderAsButton: role=checkbox on a real button; Enter never activates. */
export function Example() {
  const [pinned, setPinned] = createSignal(false);
  return (
    <div class="stack">
      <Checkbox renderAsButton label="Pin to top" checked={pinned()} onCheckedChange={setPinned} />
      <Checkbox renderAsButton label="Unavailable pin" disabled />
      <p class="muted" data-log>pinned: {String(pinned())}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Checkbox } from "@ui-kit/svelte";

  let pinned = $state(false);
</script>

<div class="stack">
  <Checkbox renderAsButton label="Pin to top" checked={pinned} onCheckedChange={(next) => (pinned = next)} />
  <Checkbox renderAsButton label="Unavailable pin" disabled />
  <p class="muted" data-log>pinned: {String(pinned)}</p>
</div>
`,
};

TEMPLATES["checkbox/custom-mark"] = {
  // indicator replaces the tick with the host's star; the mark stays
  // aria-hidden, so the label plus state is all a reader hears.
  vue: `<script setup lang="ts">
  import { icon } from "@ui-kit/icons";
  import { ref } from "vue";
  import { Checkbox } from "@ui-kit/vue";

  const watched = ref(false);
  const mark = [icon("star")];
</script>

<template>
  <div class="stack">
    <Checkbox
      label="Watch this repository"
      :indicator="mark"
      :checked="watched"
      :on-checked-change="(next) => (watched = next)"
    />
    <Checkbox label="Watch releases" :indicator="mark" :default-checked="true" />
    <p class="muted" data-log>watching: {{ watched }}</p>
    <p class="muted">
      A screen reader reads the label and the checked state, never the star: the mark is
      decoration, and the label is the checkbox's name.
    </p>
  </div>
</template>
`,
  solid: `import { icon } from "@ui-kit/icons";
import { createSignal } from "solid-js";
import { Checkbox } from "@ui-kit/solid";

/** indicator replaces the tick; the star is aria-hidden decoration. */
export function Example() {
  const [watched, setWatched] = createSignal(false);
  const mark = [icon("star")];
  return (
    <div class="stack">
      <Checkbox
        label="Watch this repository"
        indicator={mark}
        checked={watched()}
        onCheckedChange={setWatched}
      />
      <Checkbox label="Watch releases" indicator={mark} defaultChecked />
      <p class="muted" data-log>watching: {String(watched())}</p>
      <p class="muted">
        A screen reader reads the label and the checked state, never the star: the mark is
        decoration, and the label is the checkbox's name.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { icon } from "@ui-kit/icons";
  import { Checkbox } from "@ui-kit/svelte";

  let watched = $state(false);
  const mark = [icon("star")];
</script>

<div class="stack">
  <Checkbox
    label="Watch this repository"
    indicator={mark}
    checked={watched}
    onCheckedChange={(next) => (watched = next)}
  />
  <Checkbox label="Watch releases" indicator={mark} defaultChecked />
  <p class="muted" data-log>watching: {String(watched)}</p>
  <p class="muted">
    A screen reader reads the label and the checked state, never the star: the mark is
    decoration, and the label is the checkbox's name.
  </p>
</div>
`,
};

TEMPLATES["radio/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Radio } from "@ui-kit/vue";

  const log = ref("Standard is selected at the start");
  const plans = [
    { value: "free", label: "Free" },
    { value: "standard", label: "Standard" },
    { value: "pro", label: "Pro" },
  ];

  function changed(next: string): void {
    log.value = "last change: " + next;
  }
</script>

<template>
  <div class="stack">
    <Radio label="Plan" default-value="standard" :items="plans" :on-value-change="changed" />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Radio } from "@ui-kit/solid";

const plans = [
  { value: "free", label: "Free" },
  { value: "standard", label: "Standard" },
  { value: "pro", label: "Pro" },
];

/** Uncontrolled group: ArrowUp/ArrowDown walk the list, wrapping at the ends. */
export function Example() {
  const [log, setLog] = createSignal("Standard is selected at the start");
  return (
    <div class="stack">
      <Radio
        label="Plan"
        defaultValue="standard"
        items={plans}
        onValueChange={(next) => setLog("last change: " + next)}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Radio } from "@ui-kit/svelte";

  const plans = [
    { value: "free", label: "Free" },
    { value: "standard", label: "Standard" },
    { value: "pro", label: "Pro" },
  ];

  let log = $state("Standard is selected at the start");

  function changed(next: string): void {
    log = "last change: " + next;
  }
</script>

<div class="stack">
  <Radio label="Plan" defaultValue="standard" items={plans} onValueChange={changed} />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["radio/controlled"] = {
  // Controlled: the host owns the selection and can clear it; with nothing
  // checked the group still has exactly one tab stop on the first radio.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Button, Radio } from "@ui-kit/vue";

  const value = ref("free");
  const plans = [
    { value: "free", label: "Free" },
    { value: "standard", label: "Standard" },
    { value: "pro", label: "Pro" },
  ];

  function changed(next: string): void {
    value.value = next;
  }

  function clear(): void {
    value.value = "";
  }
</script>

<template>
  <div class="stack">
    <Radio label="Plan" :value="value" :items="plans" :on-value-change="changed" />
    <div class="row">
      <Button label="Clear selection" :on-press="clear" />
    </div>
    <p data-log>{{ value === "" ? "nothing selected" : "selected: " + value }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Button, Radio } from "@ui-kit/solid";

const plans = [
  { value: "free", label: "Free" },
  { value: "standard", label: "Standard" },
  { value: "pro", label: "Pro" },
];

/** Controlled: clearing the host value leaves no radio checked, one tab stop stays. */
export function Example() {
  const [value, setValue] = createSignal("free");
  return (
    <div class="stack">
      <Radio label="Plan" value={value()} items={plans} onValueChange={setValue} />
      <div class="row">
        <Button label="Clear selection" onPress={() => setValue("")} />
      </div>
      <p data-log>{value() === "" ? "nothing selected" : "selected: " + value()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button, Radio } from "@ui-kit/svelte";

  let value = $state("free");

  const plans = [
    { value: "free", label: "Free" },
    { value: "standard", label: "Standard" },
    { value: "pro", label: "Pro" },
  ];

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <Radio label="Plan" {value} items={plans} onValueChange={changed} />
  <div class="row">
    <Button label="Clear selection" onClick={() => (value = "")} />
  </div>
  <p data-log>{value === "" ? "nothing selected" : "selected: " + value}</p>
</div>
`,
};

TEMPLATES["radio/horizontal"] = {
  // orientation=horizontal makes the left/right arrows the moving pair;
  // up and down are ignored.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Radio } from "@ui-kit/vue";

  const value = ref("m");
  const sizes = [
    { value: "s", label: "Small" },
    { value: "m", label: "Medium" },
    { value: "l", label: "Large" },
    { value: "xl", label: "Extra large" },
  ];

  function changed(next: string): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <Radio
      label="T-shirt size"
      orientation="horizontal"
      :value="value"
      :items="sizes"
      :on-value-change="changed"
    />
    <p data-log>selected: {{ value }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Radio } from "@ui-kit/solid";

const sizes = [
  { value: "s", label: "Small" },
  { value: "m", label: "Medium" },
  { value: "l", label: "Large" },
  { value: "xl", label: "Extra large" },
];

/** Horizontal: ArrowLeft/ArrowRight move and select; the vertical arrows idle. */
export function Example() {
  const [value, setValue] = createSignal("m");
  return (
    <div class="stack">
      <Radio
        label="T-shirt size"
        orientation="horizontal"
        value={value()}
        items={sizes}
        onValueChange={setValue}
      />
      <p data-log>selected: {value()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Radio } from "@ui-kit/svelte";

  let value = $state("m");

  const sizes = [
    { value: "s", label: "Small" },
    { value: "m", label: "Medium" },
    { value: "l", label: "Large" },
    { value: "xl", label: "Extra large" },
  ];

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <Radio
    label="T-shirt size"
    orientation="horizontal"
    {value}
    items={sizes}
    onValueChange={changed}
  />
  <p data-log>selected: {value}</p>
</div>
`,
};

TEMPLATES["radio/disabled"] = {
  // An item-level disabled radio is skipped by movement and clicks; a
  // group-level disabled marks the whole radiogroup aria-disabled.
  vue: `<script setup lang="ts">
  import { Radio } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Radio
      label="Delivery"
      default-value="standard"
      :items="[
        { value: 'standard', label: 'Standard, 3 to 5 days' },
        { value: 'express', label: 'Express, next day' },
        { value: 'pickup', label: 'Collection', disabled: true },
      ]"
    />
    <Radio
      label="Payment method"
      disabled
      default-value="card"
      :items="[
        { value: 'card', label: 'Card' },
        { value: 'invoice', label: 'Invoice' },
      ]"
    />
    <p class="muted">
      A disabled item is skipped by movement and clicks; a disabled group is aria-disabled
      and has no tab stop at all.
    </p>
  </div>
</template>
`,
  solid: `import { Radio } from "@ui-kit/solid";

const delivery = [
  { value: "standard", label: "Standard, 3 to 5 days" },
  { value: "express", label: "Express, next day" },
  { value: "pickup", label: "Collection", disabled: true },
];
const payment = [
  { value: "card", label: "Card" },
  { value: "invoice", label: "Invoice" },
];

/** Item disabled is skipped; group disabled is aria-disabled with no tab stop. */
export function Example() {
  return (
    <div class="stack">
      <Radio label="Delivery" defaultValue="standard" items={delivery} />
      <Radio label="Payment method" disabled defaultValue="card" items={payment} />
      <p class="muted">
        A disabled item is skipped by movement and clicks; a disabled group is aria-disabled
        and has no tab stop at all.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Radio } from "@ui-kit/svelte";

  const delivery = [
    { value: "standard", label: "Standard, 3 to 5 days" },
    { value: "express", label: "Express, next day" },
    { value: "pickup", label: "Collection", disabled: true },
  ];
  const payment = [
    { value: "card", label: "Card" },
    { value: "invoice", label: "Invoice" },
  ];
</script>

<div class="stack">
  <Radio label="Delivery" defaultValue="standard" items={delivery} />
  <Radio label="Payment method" disabled defaultValue="card" items={payment} />
  <p class="muted">
    A disabled item is skipped by movement and clicks; a disabled group is aria-disabled
    and has no tab stop at all.
  </p>
</div>
`,
};

TEMPLATES["radio/rtl"] = {
  // Inside dir=rtl the horizontal arrows swap: ArrowLeft moves forward and
  // the first radio sits on the right.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Radio } from "@ui-kit/vue";

  const value = ref("standard");
  const plans = [
    { value: "free", label: "Free" },
    { value: "standard", label: "Standard" },
    { value: "pro", label: "Pro" },
  ];

  function changed(next: string): void {
    value.value = next;
  }
</script>

<template>
  <div dir="rtl" class="stack">
    <Radio
      label="Plan"
      orientation="horizontal"
      :value="value"
      :items="plans"
      :on-value-change="changed"
    />
    <p data-log>selected: {{ value }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Radio } from "@ui-kit/solid";

const plans = [
  { value: "free", label: "Free" },
  { value: "standard", label: "Standard" },
  { value: "pro", label: "Pro" },
];

/** dir=rtl swaps the horizontal arrows; no provider is involved. */
export function Example() {
  const [value, setValue] = createSignal("standard");
  return (
    <div dir="rtl" class="stack">
      <Radio
        label="Plan"
        orientation="horizontal"
        value={value()}
        items={plans}
        onValueChange={setValue}
      />
      <p data-log>selected: {value()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Radio } from "@ui-kit/svelte";

  let value = $state("standard");

  const plans = [
    { value: "free", label: "Free" },
    { value: "standard", label: "Standard" },
    { value: "pro", label: "Pro" },
  ];

  function changed(next: string): void {
    value = next;
  }
</script>

<div dir="rtl" class="stack">
  <Radio
    label="Plan"
    orientation="horizontal"
    {value}
    items={plans}
    onValueChange={changed}
  />
  <p data-log>selected: {value}</p>
</div>
`,
};

TEMPLATES["radio/custom-marks"] = {
  // indicator replaces the drawn circle for every radio; an item's icon
  // renders before its label. Both slots are aria-hidden.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { icon } from "@ui-kit/icons";
  import { Radio } from "@ui-kit/vue";

  const value = ref("light");
  const themes = [
    { value: "light", label: "Light", icon: [icon("sun")] },
    { value: "dark", label: "Dark", icon: [icon("moon")] },
    { value: "system", label: "System", icon: [icon("monitor")] },
  ];

  function changed(next: string): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <Radio
      label="Theme"
      :value="value"
      :items="themes"
      :indicator="[icon('check')]"
      :on-value-change="changed"
    />
    <p class="muted" data-log>selected: {{ value }}</p>
    <p class="muted">
      The check is the group's mark; the sun, moon and monitor are each item's icon. Both
      are aria-hidden, so Light, Dark and System remain the accessible names.
    </p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { icon } from "@ui-kit/icons";
import { Radio } from "@ui-kit/solid";

const themes = [
  { value: "light", label: "Light", icon: [icon("sun")] },
  { value: "dark", label: "Dark", icon: [icon("moon")] },
  { value: "system", label: "System", icon: [icon("monitor")] },
];

/** indicator and item icons are aria-hidden slots; labels still name the radios. */
export function Example() {
  const [value, setValue] = createSignal("light");
  return (
    <div class="stack">
      <Radio
        label="Theme"
        value={value()}
        items={themes}
        indicator={[icon("check")]}
        onValueChange={setValue}
      />
      <p class="muted" data-log>selected: {value()}</p>
      <p class="muted">
        The check is the group's mark; the sun, moon and monitor are each item's icon. Both
        are aria-hidden, so Light, Dark and System remain the accessible names.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { icon } from "@ui-kit/icons";
  import { Radio } from "@ui-kit/svelte";

  let value = $state("light");

  const themes = [
    { value: "light", label: "Light", icon: [icon("sun")] },
    { value: "dark", label: "Dark", icon: [icon("moon")] },
    { value: "system", label: "System", icon: [icon("monitor")] },
  ];

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <Radio
    label="Theme"
    {value}
    items={themes}
    indicator={[icon("check")]}
    onValueChange={changed}
  />
  <p class="muted" data-log>selected: {value}</p>
  <p class="muted">
    The check is the group's mark; the sun, moon and monitor are each item's icon. Both
    are aria-hidden, so Light, Dark and System remain the accessible names.
  </p>
</div>
`,
};

TEMPLATES["switch/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Switch } from "@ui-kit/vue";

  const log = ref("nothing toggled yet");

  function changed(checked: boolean): void {
    log.value = "checked=" + checked;
  }
</script>

<template>
  <div class="stack">
    <Switch label="Wi-Fi" :default-checked="true" :on-checked-change="changed" />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Switch } from "@ui-kit/solid";

/** Uncontrolled: onCheckedChange reports the state the switch moved to. */
export function Example() {
  const [log, setLog] = createSignal("nothing toggled yet");
  return (
    <div class="stack">
      <Switch label="Wi-Fi" defaultChecked onCheckedChange={(checked) => setLog("checked=" + checked)} />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Switch } from "@ui-kit/svelte";

  let log = $state("nothing toggled yet");

  function changed(checked: boolean): void {
    log = "checked=" + checked;
  }
</script>

<div class="stack">
  <Switch label="Wi-Fi" defaultChecked onCheckedChange={changed} />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["switch/controlled"] = {
  // checked is the truth: the switch reports and the host decides, and the
  // button below writes the same state from outside the switch.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Switch } from "@ui-kit/vue";

  const checked = ref(false);

  function changed(next: boolean): void {
    checked.value = next;
  }
</script>

<template>
  <div class="stack">
    <Switch
      label="Send anonymous usage data"
      :checked="checked"
      :on-checked-change="changed"
    />
    <p data-log>host state: checked={{ checked }}</p>
    <button type="button" @click="checked = true">Turn on from the host</button>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Switch } from "@ui-kit/solid";

/** Controlled: the prop is the value; the host button sets it directly. */
export function Example() {
  const [checked, setChecked] = createSignal(false);
  return (
    <div class="stack">
      <Switch
        label="Send anonymous usage data"
        checked={checked()}
        onCheckedChange={setChecked}
      />
      <p data-log>host state: checked={String(checked())}</p>
      <button type="button" onClick={() => setChecked(true)}>
        Turn on from the host
      </button>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Switch } from "@ui-kit/svelte";

  let checked = $state(false);

  function changed(next: boolean): void {
    checked = next;
  }
</script>

<div class="stack">
  <Switch label="Send anonymous usage data" checked={checked} onCheckedChange={changed} />
  <p data-log>host state: checked={String(checked)}</p>
  <button type="button" onclick={() => (checked = true)}>Turn on from the host</button>
</div>
`,
};

TEMPLATES["switch/disabled"] = {
  vue: `<script setup lang="ts">
  import { Switch } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <div class="row">
      <Switch label="Off, disabled" disabled />
      <Switch label="On, disabled" :default-checked="true" disabled />
    </div>
    <p class="muted">Press either switch: the press is refused before the state changes.</p>
  </div>
</template>
`,
  solid: `import { Switch } from "@ui-kit/solid";

/** disabled keeps aria-disabled and aria-checked but leaves the tab order. */
export function Example() {
  return (
    <div class="stack">
      <div class="row">
        <Switch label="Off, disabled" disabled />
        <Switch label="On, disabled" defaultChecked disabled />
      </div>
      <p class="muted">Press either switch: the press is refused before the state changes.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Switch } from "@ui-kit/svelte";
</script>

<div class="stack">
  <div class="row">
    <Switch label="Off, disabled" disabled />
    <Switch label="On, disabled" defaultChecked disabled />
  </div>
  <p class="muted">Press either switch: the press is refused before the state changes.</p>
</div>
`,
};

TEMPLATES["switch/keyboard"] = {
  // Same uncontrolled switch as basic; the point is the key path — Space
  // reports, Enter is suppressed before the native click can fire.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Switch } from "@ui-kit/vue";

  const log = ref("nothing toggled yet");

  function changed(checked: boolean): void {
    log.value = "changed to " + (checked ? "on" : "off");
  }
</script>

<template>
  <div class="stack">
    <Switch label="Night shift" :on-checked-change="changed" />
    <p data-log>{{ log }}</p>
    <p class="muted">Focus it, then press Space: the log changes. Press Enter: nothing is reported.</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Switch } from "@ui-kit/solid";

/** Space toggles and reports; Enter never reaches the click handler. */
export function Example() {
  const [log, setLog] = createSignal("nothing toggled yet");
  return (
    <div class="stack">
      <Switch
        label="Night shift"
        onCheckedChange={(checked) => setLog("changed to " + (checked ? "on" : "off"))}
      />
      <p data-log>{log()}</p>
      <p class="muted">
        Focus it, then press Space: the log changes. Press Enter: nothing is reported.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Switch } from "@ui-kit/svelte";

  let log = $state("nothing toggled yet");

  function changed(checked: boolean): void {
    log = "changed to " + (checked ? "on" : "off");
  }
</script>

<div class="stack">
  <Switch label="Night shift" onCheckedChange={changed} />
  <p data-log>{log}</p>
  <p class="muted">Focus it, then press Space: the log changes. Press Enter: nothing is reported.</p>
</div>
`,
};

TEMPLATES["switch/custom-mark"] = {
  // The React variant's stateMark hands the indicator slot both faces of one
  // svg set; the ports build the same pair from @ui-kit/icons.
  vue: `<script setup lang="ts">
  import { icon } from "@ui-kit/icons";
  import { Switch } from "@ui-kit/vue";

  function stateMark(name: "sun" | "moon", state: "on" | "off") {
    const base = icon(name);
    return { ...base, attrs: { ...base.attrs, "data-mark": state } };
  }

  const mark = [stateMark("sun", "off"), stateMark("moon", "on")];
</script>

<template>
  <div class="stack">
    <div class="row">
      <Switch label="Night shift" :indicator="mark" />
      <Switch label="Bedtime mode" :default-checked="true" :indicator="mark" />
    </div>
    <p class="muted">
      Off shows the sun, on shows the moon, and the mark travels with the thumb. Its wrapper is
      aria-hidden, so a switch is read as its label plus its state.
    </p>
  </div>
</template>
`,
  solid: `import { icon } from "@ui-kit/icons";
import { Switch } from "@ui-kit/solid";

/** indicator replaces the thumb: sun for off, moon for on, one aria-hidden slot. */
export function Example() {
  const stateMark = (name: "sun" | "moon", state: "on" | "off") => {
    const base = icon(name);
    return { ...base, attrs: { ...base.attrs, "data-mark": state } };
  };
  const mark = [stateMark("sun", "off"), stateMark("moon", "on")];
  return (
    <div class="stack">
      <div class="row">
        <Switch label="Night shift" indicator={mark} />
        <Switch label="Bedtime mode" defaultChecked indicator={mark} />
      </div>
      <p class="muted">
        Off shows the sun, on shows the moon, and the mark travels with the thumb. Its wrapper is
        aria-hidden, so a switch is read as its label plus its state.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { icon } from "@ui-kit/icons";
  import { Switch } from "@ui-kit/svelte";

  function stateMark(name: "sun" | "moon", state: "on" | "off") {
    const base = icon(name);
    return { ...base, attrs: { ...base.attrs, "data-mark": state } };
  }

  const mark = [stateMark("sun", "off"), stateMark("moon", "on")];
</script>

<div class="stack">
  <div class="row">
    <Switch label="Night shift" indicator={mark} />
    <Switch label="Bedtime mode" defaultChecked indicator={mark} />
  </div>
  <p class="muted">
    Off shows the sun, on shows the moon, and the mark travels with the thumb. Its wrapper is
    aria-hidden, so a switch is read as its label plus its state.
  </p>
</div>
`,
};

TEMPLATES["slider/basic"] = {
  // The React variant reads the value back through the instance api on a ref.
  // No adapter exposes the api, so the port is the controlled form: the host
  // owns `value` and writes the reported value back.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Slider } from "@ui-kit/vue";

  const value = ref(30);

  function changed(next: number): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <Slider label="Volume" :value="value" :step="5" :on-value-change="changed" />
    <p data-log>value: {{ value }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Slider } from "@ui-kit/solid";

/** Controlled: the host owns the value and writes each settled report back. */
export function Example() {
  const [value, setValue] = createSignal(30);
  return (
    <div class="stack">
      <Slider label="Volume" value={value()} step={5} onValueChange={setValue} />
      <p data-log>value: {value()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Slider } from "@ui-kit/svelte";

  let value = $state(30);

  function changed(next: number): void {
    value = next;
  }
</script>

<div class="stack">
  <Slider label="Volume" value={value} step={5} onValueChange={changed} />
  <p data-log>value: {value}</p>
</div>
`,
};

TEMPLATES["slider/step"] = {
  // Same controlled shape as basic; the readout keeps one decimal the way the
  // React variant's toFixed(1) does.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Slider } from "@ui-kit/vue";

  const value = ref(0.4);

  function changed(next: number): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <Slider
      label="Completion"
      :min="0"
      :max="1"
      :step="0.1"
      :value="value"
      :on-value-change="changed"
    />
    <p data-log>value: {{ value.toFixed(1) }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Slider } from "@ui-kit/solid";

/** Controlled, min 0 max 1 step 0.1: every settled value keeps one decimal. */
export function Example() {
  const [value, setValue] = createSignal(0.4);
  return (
    <div class="stack">
      <Slider
        label="Completion"
        min={0}
        max={1}
        step={0.1}
        value={value()}
        onValueChange={setValue}
      />
      <p data-log>value: {value().toFixed(1)}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Slider } from "@ui-kit/svelte";

  let value = $state(0.4);

  function changed(next: number): void {
    value = next;
  }
</script>

<div class="stack">
  <Slider label="Completion" min={0} max={1} step={0.1} value={value} onValueChange={changed} />
  <p data-log>value: {value.toFixed(1)}</p>
</div>
`,
};

TEMPLATES["slider/disabled"] = {
  vue: `<script setup lang="ts">
  import { Slider } from "@ui-kit/vue";
</script>

<template>
  <Slider label="Volume" :default-value="40" :disabled="true" />
</template>
`,
  solid: `import { Slider } from "@ui-kit/solid";

/** disabled keeps the thumb, leaves the tab order and refuses input. */
export function Example() {
  return <Slider label="Volume" defaultValue={40} disabled />;
}
`,
  svelte: `<script lang="ts">
  import { Slider } from "@ui-kit/svelte";
</script>

<Slider label="Volume" defaultValue={40} disabled />
`,
};

TEMPLATES["slider/rtl"] = {
  // The React variant reads the value back on pointer/key up; the controlled
  // port shows it live instead, inside the same dir="rtl" wrapper.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Slider } from "@ui-kit/vue";

  const value = ref(30);

  function changed(next: number): void {
    value.value = next;
  }
</script>

<template>
  <div dir="rtl" class="stack">
    <Slider label="Volume" :value="value" :step="10" :on-value-change="changed" />
    <p data-log>value: {{ value }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Slider } from "@ui-kit/solid";

/** dir="rtl" swaps the horizontal arrows and counts the drag from the right. */
export function Example() {
  const [value, setValue] = createSignal(30);
  return (
    <div dir="rtl" class="stack">
      <Slider label="Volume" value={value()} step={10} onValueChange={setValue} />
      <p data-log>value: {value()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Slider } from "@ui-kit/svelte";

  let value = $state(30);

  function changed(next: number): void {
    value = next;
  }
</script>

<div dir="rtl" class="stack">
  <Slider label="Volume" value={value} step={10} onValueChange={changed} />
  <p data-log>value: {value}</p>
</div>
`,
};

TEMPLATES["select/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Select } from "@ui-kit/vue";

  const log = ref("medium selected");
  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];

  function changed(value: string | string[] | null | undefined): void {
    log.value = "value: " + (value === null || value === undefined ? "cleared" : value);
  }

  function opened(open: boolean): void {
    log.value = open ? "panel opened" : "panel closed";
  }

  function cleared(): void {
    log.value = "cleared through the clear button";
  }
</script>

<template>
  <div class="stack">
    <Select
      label="Size"
      :options="sizes"
      default-value="medium"
      clearable
      :on-value-change="changed"
      :on-open-change="opened"
      :on-clear="cleared"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Select } from "@ui-kit/solid";

const sizes = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

/** Uncontrolled with a default and a clear button; every report goes to the log. */
export function Example() {
  const [log, setLog] = createSignal("medium selected");
  return (
    <div class="stack">
      <Select
        label="Size"
        options={sizes}
        defaultValue="medium"
        clearable
        onValueChange={(value) => setLog("value: " + (value === null || value === undefined ? "cleared" : String(value)))}
        onOpenChange={(open) => setLog(open ? "panel opened" : "panel closed")}
        onClear={() => setLog("cleared through the clear button")}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Select } from "@ui-kit/svelte";

  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];

  let log = $state("medium selected");

  function changed(value: string | string[] | null | undefined): void {
    log = "value: " + (value === null || value === undefined ? "cleared" : value);
  }

  function opened(open: boolean): void {
    log = open ? "panel opened" : "panel closed";
  }

  function cleared(): void {
    log = "cleared through the clear button";
  }
</script>

<div class="stack">
  <Select
    label="Size"
    options={sizes}
    defaultValue="medium"
    clearable
    onValueChange={changed}
    onOpenChange={opened}
    onClear={cleared}
  />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["select/controlled"] = {
  // value is string | string[] | null: null is "controlled and empty",
  // undefined would hand control back. The host writes back what it accepts.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Select } from "@ui-kit/vue";

  const value = ref<string | string[] | null>("small");
  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];
</script>

<template>
  <div class="stack">
    <Select
      label="Controlled size"
      :options="sizes"
      :value="value ?? undefined"
      :on-value-change="(next) => (value = next ?? null)"
    />
    <p data-log>value: {{ value === null ? "nothing selected" : value }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Select } from "@ui-kit/solid";

const sizes = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

/** Controlled: null is the empty selection; undefined would be uncontrolled. */
export function Example() {
  const [value, setValue] = createSignal<string | string[] | null>("small");
  return (
    <div class="stack">
      <Select
        label="Controlled size"
        options={sizes}
        value={value() ?? undefined}
        onValueChange={(next) => setValue(next ?? null)}
      />
      <p data-log>value: {value() === null ? "nothing selected" : String(value())}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Select } from "@ui-kit/svelte";

  let value = $state<string | string[] | null>("small");

  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];
</script>

<div class="stack">
  <Select
    label="Controlled size"
    options={sizes}
    value={value ?? undefined}
    onValueChange={(next) => (value = next ?? null)}
  />
  <p data-log>value: {value === null ? "nothing selected" : String(value)}</p>
</div>
`,
};

TEMPLATES["select/multiple"] = {
  // multiple keeps the panel open on every toggle; the report is the array.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Select } from "@ui-kit/vue";

  const log = ref("nothing chosen");
  const toppings = [
    { value: "cheese", label: "Cheese" },
    { value: "mushroom", label: "Mushroom" },
    { value: "olive", label: "Olive" },
    { value: "pepper", label: "Pepper" },
    { value: "anchovy", label: "Anchovy (out of stock)", disabled: true },
  ];

  function changed(value: string | string[] | null | undefined): void {
    log.value = Array.isArray(value) && value.length > 0 ? value.join(", ") : "nothing chosen";
  }
</script>

<template>
  <div class="stack">
    <Select
      label="Toppings"
      multiple
      :options="toppings"
      placeholder="Choose toppings"
      :on-value-change="changed"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Select } from "@ui-kit/solid";

const toppings = [
  { value: "cheese", label: "Cheese" },
  { value: "mushroom", label: "Mushroom" },
  { value: "olive", label: "Olive" },
  { value: "pepper", label: "Pepper" },
  { value: "anchovy", label: "Anchovy (out of stock)", disabled: true },
];

/** multiple: Enter, Space and clicks toggle the row and keep the panel open. */
export function Example() {
  const [log, setLog] = createSignal("nothing chosen");
  return (
    <div class="stack">
      <Select
        label="Toppings"
        multiple
        options={toppings}
        placeholder="Choose toppings"
        onValueChange={(value) =>
          setLog(Array.isArray(value) && value.length > 0 ? value.join(", ") : "nothing chosen")
        }
      />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Select } from "@ui-kit/svelte";

  let log = $state("nothing chosen");

  const toppings = [
    { value: "cheese", label: "Cheese" },
    { value: "mushroom", label: "Mushroom" },
    { value: "olive", label: "Olive" },
    { value: "pepper", label: "Pepper" },
    { value: "anchovy", label: "Anchovy (out of stock)", disabled: true },
  ];

  function changed(value: string | string[] | null | undefined): void {
    log = Array.isArray(value) && value.length > 0 ? value.join(", ") : "nothing chosen";
  }
</script>

<div class="stack">
  <Select
    label="Toppings"
    multiple
    options={toppings}
    placeholder="Choose toppings"
    onValueChange={changed}
  />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["select/groups"] = {
  // Options sharing a group render inside one labelled group; a disabled row
  // is announced but can be neither chosen nor reached with the arrows.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Select } from "@ui-kit/vue";

  const log = ref("nothing chosen");
  const produce = [
    { value: "apple", label: "Apple", group: "Fruit" },
    { value: "pear", label: "Pear", group: "Fruit" },
    { value: "carrot", label: "Carrot", group: "Vegetables" },
    { value: "leek", label: "Leek", group: "Vegetables" },
  ];

  function changed(value: string | string[] | null | undefined): void {
    log.value = value === undefined ? "nothing chosen" : String(value);
  }
</script>

<template>
  <div class="stack">
    <Select
      label="Produce"
      :options="produce"
      placeholder="Pick one"
      placement="bottom-start"
      :on-value-change="changed"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Select } from "@ui-kit/solid";

const produce = [
  { value: "apple", label: "Apple", group: "Fruit" },
  { value: "pear", label: "Pear", group: "Fruit" },
  { value: "carrot", label: "Carrot", group: "Vegetables" },
  { value: "leek", label: "Leek", group: "Vegetables" },
];

/** Grouped rows sit in labelled groups; disabled rows cannot be chosen. */
export function Example() {
  const [log, setLog] = createSignal("nothing chosen");
  return (
    <div class="stack">
      <Select
        label="Produce"
        options={produce}
        placeholder="Pick one"
        placement="bottom-start"
        onValueChange={(value) => setLog(value === undefined ? "nothing chosen" : String(value))}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Select } from "@ui-kit/svelte";

  let log = $state("nothing chosen");

  const produce = [
    { value: "apple", label: "Apple", group: "Fruit" },
    { value: "pear", label: "Pear", group: "Fruit" },
    { value: "carrot", label: "Carrot", group: "Vegetables" },
    { value: "leek", label: "Leek", group: "Vegetables" },
  ];

  function changed(value: string | string[] | null | undefined): void {
    log = value === undefined ? "nothing chosen" : String(value);
  }
</script>

<div class="stack">
  <Select
    label="Produce"
    options={produce}
    placeholder="Pick one"
    placement="bottom-start"
    onValueChange={changed}
  />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["select/disabled"] = {
  vue: `<script setup lang="ts">
  import { Select } from "@ui-kit/vue";

  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];
</script>

<template>
  <Select label="Size" :options="sizes" default-value="large" disabled />
</template>
`,
  solid: `import { Select } from "@ui-kit/solid";

const sizes = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

/** disabled removes the tab stop and refuses every key and click. */
export function Example() {
  return <Select label="Size" options={sizes} defaultValue="large" disabled />;
}
`,
  svelte: `<script lang="ts">
  import { Select } from "@ui-kit/svelte";

  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];
</script>

<Select label="Size" options={sizes} defaultValue="large" disabled />
`,
};

TEMPLATES["tabs/basic"] = {
  vue: `<script setup lang="ts">
  import { Tabs } from "@ui-kit/vue";

  const items = [
    {
      value: "profile",
      label: "Profile",
      content: [{ tag: "p", children: ["Your name, email and avatar, shown wherever you comment."] }],
    },
    {
      value: "notifications",
      label: "Notifications",
      content: [{ tag: "p", children: ["Digest mail is on; mentions are sent immediately."] }],
    },
    {
      value: "billing",
      label: "Billing",
      content: [{ tag: "p", children: ["Three seats are in use."] }],
    },
  ];
</script>

<template>
  <Tabs label="Account" default-value="profile" :items="items" />
</template>
`,
  solid: `import { Tabs } from "@ui-kit/solid";

const items = [
  {
    value: "profile",
    label: "Profile",
    content: [{ tag: "p", children: ["Your name, email and avatar, shown wherever you comment."] }],
  },
  {
    value: "notifications",
    label: "Notifications",
    content: [{ tag: "p", children: ["Digest mail is on; mentions are sent immediately."] }],
  },
  {
    value: "billing",
    label: "Billing",
    content: [{ tag: "p", children: ["Three seats are in use."] }],
  },
];

/** Uncontrolled: arrows move and select, Home and End jump to the ends. */
export function Example() {
  return <Tabs label="Account" defaultValue="profile" items={items} />;
}
`,
  svelte: `<script lang="ts">
  import { Tabs } from "@ui-kit/svelte";

  const items = [
    {
      value: "profile",
      label: "Profile",
      content: [{ tag: "p", children: ["Your name, email and avatar, shown wherever you comment."] }],
    },
    {
      value: "notifications",
      label: "Notifications",
      content: [{ tag: "p", children: ["Digest mail is on; mentions are sent immediately."] }],
    },
    {
      value: "billing",
      label: "Billing",
      content: [{ tag: "p", children: ["Three seats are in use."] }],
    },
  ];
</script>

<Tabs label="Account" defaultValue="profile" items={items} />
`,
};

TEMPLATES["tabs/controlled"] = {
  // The host owns the value: a press reports the next one, and the button
  // below selects Sent without the tablist ever seeing a private copy.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Tabs } from "@ui-kit/vue";

  const value = ref("inbox");

  const items = [
    { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Four unread messages."] }] },
    { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }] },
    { value: "sent", label: "Sent", content: [{ tag: "p", children: ["Nothing new since Tuesday."] }] },
  ];
</script>

<template>
  <div class="stack">
    <Tabs label="Messages" :value="value" :on-value-change="(next) => (value = next)" :items="items" />
    <p data-log>host value: {{ value }}</p>
    <button type="button" @click="value = 'sent'">Select Sent from the host</button>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Tabs } from "@ui-kit/solid";

const items = [
  { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Four unread messages."] }] },
  { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }] },
  { value: "sent", label: "Sent", content: [{ tag: "p", children: ["Nothing new since Tuesday."] }] },
];

/** Controlled: the prop is the selection; the host button writes it directly. */
export function Example() {
  const [value, setValue] = createSignal("inbox");
  return (
    <div class="stack">
      <Tabs label="Messages" value={value()} onValueChange={setValue} items={items} />
      <p data-log>host value: {value()}</p>
      <button type="button" onClick={() => setValue("sent")}>
        Select Sent from the host
      </button>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Tabs } from "@ui-kit/svelte";

  let value = $state("inbox");

  const items = [
    { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Four unread messages."] }] },
    { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }] },
    { value: "sent", label: "Sent", content: [{ tag: "p", children: ["Nothing new since Tuesday."] }] },
  ];
</script>

<div class="stack">
  <Tabs label="Messages" value={value} onValueChange={(next) => (value = next)} items={items} />
  <p data-log>host value: {value}</p>
  <button type="button" onclick={() => (value = "sent")}>Select Sent from the host</button>
</div>
`,
};

TEMPLATES["tabs/manual"] = {
  // activationMode=manual: arrows move focus only; Enter or Space selects.
  // The fourth tab is disabled, so the arrows skip it.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Tabs } from "@ui-kit/vue";

  const value = ref("inbox");

  const items = [
    { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Selected when the host was last told."] }] },
    { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Arrow here and the panel stays on Inbox until you press Enter."] }] },
    { value: "sent", label: "Sent", content: [{ tag: "p", children: ["Nothing new since Tuesday."] }] },
    { value: "archive", label: "Archive", disabled: true, content: [{ tag: "p", children: ["Never shown: the tab cannot be selected."] }] },
  ];
</script>

<template>
  <div class="stack">
    <Tabs
      label="Mailboxes"
      activation-mode="manual"
      :value="value"
      :on-value-change="(next) => (value = next)"
      :items="items"
    />
    <p data-log>selected: {{ value }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Tabs } from "@ui-kit/solid";

const items = [
  { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Selected when the host was last told."] }] },
  { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Arrow here and the panel stays on Inbox until you press Enter."] }] },
  { value: "sent", label: "Sent", content: [{ tag: "p", children: ["Nothing new since Tuesday."] }] },
  { value: "archive", label: "Archive", disabled: true, content: [{ tag: "p", children: ["Never shown: the tab cannot be selected."] }] },
];

/** Manual activation: arrows move focus, Enter or Space selects. */
export function Example() {
  const [value, setValue] = createSignal("inbox");
  return (
    <div class="stack">
      <Tabs
        label="Mailboxes"
        activationMode="manual"
        value={value()}
        onValueChange={setValue}
        items={items}
      />
      <p data-log>selected: {value()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Tabs } from "@ui-kit/svelte";

  let value = $state("inbox");

  const items = [
    { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Selected when the host was last told."] }] },
    { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Arrow here and the panel stays on Inbox until you press Enter."] }] },
    { value: "sent", label: "Sent", content: [{ tag: "p", children: ["Nothing new since Tuesday."] }] },
    { value: "archive", label: "Archive", disabled: true, content: [{ tag: "p", children: ["Never shown: the tab cannot be selected."] }] },
  ];
</script>

<div class="stack">
  <Tabs
    label="Mailboxes"
    activationMode="manual"
    value={value}
    onValueChange={(next) => (value = next)}
    items={items}
  />
  <p data-log>selected: {value}</p>
</div>
`,
};

TEMPLATES["tabs/vertical"] = {
  vue: `<script setup lang="ts">
  import { Tabs } from "@ui-kit/vue";

  const items = [
    { value: "build", label: "Build", content: [{ tag: "p", children: ["Passed in 3 minutes 40 seconds."] }] },
    { value: "test", label: "Test", content: [{ tag: "p", children: ["Two flaky specs were retried and passed."] }] },
    { value: "deploy", label: "Deploy", content: [{ tag: "p", children: ["Waiting for an approver."] }] },
  ];
</script>

<template>
  <Tabs label="Release stages" orientation="vertical" default-value="build" :items="items" />
</template>
`,
  solid: `import { Tabs } from "@ui-kit/solid";

const items = [
  { value: "build", label: "Build", content: [{ tag: "p", children: ["Passed in 3 minutes 40 seconds."] }] },
  { value: "test", label: "Test", content: [{ tag: "p", children: ["Two flaky specs were retried and passed."] }] },
  { value: "deploy", label: "Deploy", content: [{ tag: "p", children: ["Waiting for an approver."] }] },
];

/** Vertical: the vertical arrows move, the horizontal ones are ignored. */
export function Example() {
  return <Tabs label="Release stages" orientation="vertical" defaultValue="build" items={items} />;
}
`,
  svelte: `<script lang="ts">
  import { Tabs } from "@ui-kit/svelte";

  const items = [
    { value: "build", label: "Build", content: [{ tag: "p", children: ["Passed in 3 minutes 40 seconds."] }] },
    { value: "test", label: "Test", content: [{ tag: "p", children: ["Two flaky specs were retried and passed."] }] },
    { value: "deploy", label: "Deploy", content: [{ tag: "p", children: ["Waiting for an approver."] }] },
  ];
</script>

<Tabs label="Release stages" orientation="vertical" defaultValue="build" items={items} />
`,
};

TEMPLATES["tabs/missing-value"] = {
  // A controlled value naming no enabled tab selects nothing — the honest
  // answer, not a silent fallback to the first tab.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Tabs } from "@ui-kit/vue";

  const value = ref("archived");

  const items = [
    { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Back on a tab that exists."] }] },
    { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }] },
  ];
</script>

<template>
  <div class="stack">
    <Tabs label="Messages" :value="value" :on-value-change="(next) => (value = next)" :items="items" />
    <p data-log>host value: {{ value }}</p>
    <button type="button" @click="value = 'inbox'">Point the value at a real tab</button>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Tabs } from "@ui-kit/solid";

const items = [
  { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Back on a tab that exists."] }] },
  { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }] },
];

/** A value that names no tab selects nothing; the tab stop still works. */
export function Example() {
  const [value, setValue] = createSignal("archived");
  return (
    <div class="stack">
      <Tabs label="Messages" value={value()} onValueChange={setValue} items={items} />
      <p data-log>host value: {value()}</p>
      <button type="button" onClick={() => setValue("inbox")}>
        Point the value at a real tab
      </button>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Tabs } from "@ui-kit/svelte";

  let value = $state("archived");

  const items = [
    { value: "inbox", label: "Inbox", content: [{ tag: "p", children: ["Back on a tab that exists."] }] },
    { value: "drafts", label: "Drafts", content: [{ tag: "p", children: ["Two drafts, both unsent for a week."] }] },
  ];
</script>

<div class="stack">
  <Tabs label="Messages" value={value} onValueChange={(next) => (value = next)} items={items} />
  <p data-log>host value: {value}</p>
  <button type="button" onclick={() => (value = "inbox")}>Point the value at a real tab</button>
</div>
`,
};

TEMPLATES["dialog/basic"] = {
  // The React variant is controlled and passes its body as description
  // children; the port is the same controlled dialog with description-channel
  // children, so no host closure has to be threaded through a Child[].
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Dialog } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const open = ref(false);
  const log = ref("nothing has happened yet");
  const body: Child[] = [
    { tag: "p", children: ["A dialog is a real modal: the page behind it is inert."] },
  ];

  function changed(next: boolean, reason: string): void {
    open.value = next;
    log.value = "onOpenChange(" + next + ", " + reason + ")";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="open = true">Open settings</button>
    </div>
    <Dialog
      :open="open"
      label="Settings"
      description="These changes apply to this document only."
      :children="body"
      :on-open-change="changed"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Dialog } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const body: Child[] = [
  { tag: "p", children: ["A dialog is a real modal: the page behind it is inert."] },
];

/** Controlled: the host owns open and writes every reported request back. */
export function Example() {
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("nothing has happened yet");
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => setOpen(true)}>Open settings</button>
      </div>
      <Dialog
        open={open()}
        label="Settings"
        description="These changes apply to this document only."
        children={body}
        onOpenChange={(next, reason) => {
          setOpen(next);
          setLog("onOpenChange(" + next + ", " + reason + ")");
        }}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Dialog } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const body: Child[] = [
    { tag: "p", children: ["A dialog is a real modal: the page behind it is inert."] },
  ];

  let open = $state(false);
  let log = $state("nothing has happened yet");

  function changed(next: boolean, reason: string): void {
    open = next;
    log = "onOpenChange(" + next + ", " + reason + ")";
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={() => (open = true)}>Open settings</button>
  </div>
  <Dialog
    {open}
    label="Settings"
    description="These changes apply to this document only."
    children={body}
    onOpenChange={changed}
  />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["menu/basic"] = {
  // The React variant composes MenuTrigger/MenuContent/MenuItem; no other
  // adapter has the compound parts, so the port feeds the same commands through
  // the schema items prop and owns the trigger and the open value.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Menu } from "@ui-kit/vue";
  import type { MenuItem } from "@ui-kit/core";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);
  const log = ref("nothing chosen yet");
  const items: MenuItem[] = [
    { id: "rename", label: "Rename", shortcut: "F2" },
    { id: "duplicate", label: "Duplicate", shortcut: "Ctrl+D" },
    { id: "delete", label: "Delete", disabled: true },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(next: boolean): void {
    open.value = next;
  }

  function chosen(id: string): void {
    log.value = "chose " + id;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button ref="trigger" type="button" @click="open = !open">Actions</button>
    </div>
    <Menu
      :open="open"
      label="Actions"
      :anchor="anchor"
      :items="items"
      :on-open-change="changed"
      :on-select="chosen"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Menu } from "@ui-kit/solid";
import type { MenuItem } from "@ui-kit/core";

const items: MenuItem[] = [
  { id: "rename", label: "Rename", shortcut: "F2" },
  { id: "duplicate", label: "Duplicate", shortcut: "Ctrl+D" },
  { id: "delete", label: "Delete", disabled: true },
];

/** The host owns the trigger and the open value, as the schema menu expects. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("nothing chosen yet");
  return (
    <div class="stack">
      <div class="row">
        <button ref={trigger} type="button" onClick={() => setOpen((current) => !current)}>
          Actions
        </button>
      </div>
      <Menu
        open={open()}
        label="Actions"
        anchor={() => trigger}
        items={items}
        onOpenChange={(next) => setOpen(next)}
        onSelect={(id) => setLog("chose " + id)}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Menu } from "@ui-kit/svelte";
  import type { MenuItem } from "@ui-kit/core";

  const items: MenuItem[] = [
    { id: "rename", label: "Rename", shortcut: "F2" },
    { id: "duplicate", label: "Duplicate", shortcut: "Ctrl+D" },
    { id: "delete", label: "Delete", disabled: true },
  ];

  let trigger: HTMLButtonElement;
  let open = $state(false);
  let log = $state("nothing chosen yet");

  function changed(next: boolean): void {
    open = next;
  }

  function selected(id: string): void {
    log = "chose " + id;
  }
</script>

<div class="stack">
  <div class="row">
    <button bind:this={trigger} type="button" onclick={() => (open = !open)}>Actions</button>
  </div>
  <Menu
    {open}
    label="Actions"
    anchor={() => trigger}
    {items}
    onOpenChange={changed}
    onSelect={selected}
  />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["table/sortable"] = {
  // The React variant keeps its data in helpers beside the doc; the port inlines
  // three of the same invoices so the file stands on its own.
  vue: `<script setup lang="ts">
  import { computed, ref } from "vue";
  import { Table } from "@ui-kit/vue";
  import type { TableSort } from "@ui-kit/core";

  const columns = [
    { id: "name", header: "Customer", sortable: true },
    { id: "amount", header: "Amount", kind: "number" as const, sortable: true },
    { id: "date", header: "Issued", kind: "date" as const, sortable: true },
  ];
  const invoices = [
    { id: "inv-1", name: "Ada Lovelace", amount: 1240, date: "2026-03-04" },
    { id: "inv-2", name: "Grace Hopper", amount: 980, date: "2026-02-18" },
    { id: "inv-3", name: "Katherine Johnson", amount: 1610, date: "2026-03-21" },
  ];
  const sort = ref<TableSort>({ id: "date", direction: "desc" });

  // The table never sorts: it reports the sort, the host orders the rows.
  const rows = computed(() =>
    [...invoices]
      .sort((left, right) => {
        const a = left[sort.value.id as keyof typeof left];
        const b = right[sort.value.id as keyof typeof right];
        const order =
          typeof a === "number" && typeof b === "number"
            ? a - b
            : String(a).localeCompare(String(b));
        return order * (sort.value.direction === "desc" ? -1 : 1);
      })
      .map((invoice) => ({
        id: invoice.id,
        cells: [invoice.name, "GBP " + invoice.amount.toFixed(2), invoice.date],
      })),
  );

  function changed(next: TableSort | undefined): void {
    sort.value = next ?? { id: "date", direction: "desc" };
  }
</script>

<template>
  <div class="stack">
    <Table
      label="Invoices, sorted by the host"
      :columns="columns"
      :rows="rows"
      :sorted-by="sort.id"
      :sort-direction="sort.direction"
      :on-sort-change="changed"
    />
    <p class="muted" data-log>sorted by {{ sort.id }}, {{ sort.direction }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Table } from "@ui-kit/solid";
import type { TableRow, TableSort } from "@ui-kit/core";

const columns = [
  { id: "name", header: "Customer", sortable: true },
  { id: "amount", header: "Amount", kind: "number" as const, sortable: true },
  { id: "date", header: "Issued", kind: "date" as const, sortable: true },
];
const invoices = [
  { id: "inv-1", name: "Ada Lovelace", amount: 1240, date: "2026-03-04" },
  { id: "inv-2", name: "Grace Hopper", amount: 980, date: "2026-02-18" },
  { id: "inv-3", name: "Katherine Johnson", amount: 1610, date: "2026-03-21" },
];

/** The table never sorts: it reports the sort, the host orders the rows. */
export function Example() {
  const [sort, setSort] = createSignal<TableSort>({ id: "date", direction: "desc" });
  const rows = (): TableRow[] => {
    const current = sort();
    return [...invoices]
      .sort((left, right) => {
        const a = left[current.id as keyof typeof left];
        const b = right[current.id as keyof typeof right];
        const order =
          typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
        return order * (current.direction === "desc" ? -1 : 1);
      })
      .map((invoice) => ({
        id: invoice.id,
        cells: [invoice.name, "GBP " + invoice.amount.toFixed(2), invoice.date],
      }));
  };
  return (
    <div class="stack">
      <Table
        label="Invoices, sorted by the host"
        columns={columns}
        rows={rows()}
        sortedBy={sort().id}
        sortDirection={sort().direction}
        onSortChange={(next) => setSort(next ?? { id: "date", direction: "desc" })}
      />
      <p class="muted" data-log>sorted by {sort().id}, {sort().direction}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Table } from "@ui-kit/svelte";
  import type { TableSort } from "@ui-kit/core";

  const columns = [
    { id: "name", header: "Customer", sortable: true },
    { id: "amount", header: "Amount", kind: "number" as const, sortable: true },
    { id: "date", header: "Issued", kind: "date" as const, sortable: true },
  ];
  const invoices = [
    { id: "inv-1", name: "Ada Lovelace", amount: 1240, date: "2026-03-04" },
    { id: "inv-2", name: "Grace Hopper", amount: 980, date: "2026-02-18" },
    { id: "inv-3", name: "Katherine Johnson", amount: 1610, date: "2026-03-21" },
  ];
  let sort = $state<TableSort>({ id: "date", direction: "desc" });

  // The table never sorts: it reports the sort, the host orders the rows.
  const rows = $derived(
    [...invoices]
      .sort((left, right) => {
        const a = left[sort.id as keyof typeof left];
        const b = right[sort.id as keyof typeof right];
        const order =
          typeof a === "number" && typeof b === "number"
            ? a - b
            : String(a).localeCompare(String(b));
        return order * (sort.direction === "desc" ? -1 : 1);
      })
      .map((invoice) => ({
        id: invoice.id,
        cells: [invoice.name, "GBP " + invoice.amount.toFixed(2), invoice.date],
      })),
  );

  function changed(next: TableSort | undefined): void {
    sort = next ?? { id: "date", direction: "desc" };
  }
</script>

<div class="stack">
  <Table
    label="Invoices, sorted by the host"
    {columns}
    {rows}
    sortedBy={sort.id}
    sortDirection={sort.direction}
    onSortChange={changed}
  />
  <p class="muted" data-log>sorted by {sort.id}, {sort.direction}</p>
</div>
`,
};

TEMPLATES["toast/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Toast } from "@ui-kit/vue";
  import type { ToastMessage } from "@ui-kit/core";

  const messages = ref<ToastMessage[]>([
    {
      id: "saved",
      title: "Draft saved",
      description: "Kept locally until you publish.",
      duration: 4000,
    },
  ]);
  let next = 1;

  function add(): void {
    const id = "queued-" + next;
    messages.value = [
      ...messages.value,
      { id, title: "Queued message " + next, duration: 4000 },
    ];
    next += 1;
  }

  function dismissed(id: string): void {
    messages.value = messages.value.filter((message) => message.id !== id);
  }
</script>

<template>
  <div class="stack">
    <button type="button" @click="add">Add a toast</button>
    <Toast :messages="messages" :on-dismiss="dismissed" />
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Toast } from "@ui-kit/solid";
import type { ToastMessage } from "@ui-kit/core";

/** The host owns the list; the component removes each message on its timer. */
export function Example() {
  const [messages, setMessages] = createSignal<ToastMessage[]>([
    {
      id: "saved",
      title: "Draft saved",
      description: "Kept locally until you publish.",
      duration: 4000,
    },
  ]);
  let next = 1;
  const add = (): void => {
    const id = "queued-" + next;
    setMessages((current) => [...current, { id, title: "Queued message " + next, duration: 4000 }]);
    next += 1;
  };
  return (
    <div class="stack">
      <button type="button" onClick={add}>Add a toast</button>
      <Toast
        messages={messages()}
        onDismiss={(id) => setMessages((current) => current.filter((message) => message.id !== id))}
      />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Toast } from "@ui-kit/svelte";
  import type { ToastMessage } from "@ui-kit/core";

  let messages = $state<ToastMessage[]>([
    {
      id: "saved",
      title: "Draft saved",
      description: "Kept locally until you publish.",
      duration: 4000,
    },
  ]);
  let next = 1;

  function add(): void {
    const id = "queued-" + next;
    messages = [...messages, { id, title: "Queued message " + next, duration: 4000 }];
    next += 1;
  }

  function dismissed(id: string): void {
    messages = messages.filter((message) => message.id !== id);
  }
</script>

<div class="stack">
  <button type="button" onclick={add}>Add a toast</button>
  <Toast {messages} onDismiss={dismissed} />
</div>
`,
};

TEMPLATES["toast/statuses"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Toast } from "@ui-kit/vue";
  import type { ToastMessage } from "@ui-kit/core";

  const allStatuses: ToastMessage[] = [
    { id: "info", title: "Sync started", description: "Pulling 1,204 contacts.", status: "info" },
    { id: "success", title: "Contacts synced", description: "1,204 written, none skipped.", status: "success" },
    { id: "warning", title: "Two fields ignored", description: "The CSV has no company column.", status: "warning" },
    { id: "error", title: "Import stopped", description: "Row 508 has an unreadable date.", status: "error" },
  ];
  const messages = ref<ToastMessage[]>(allStatuses);

  function dismissed(id: string): void {
    messages.value = messages.value.filter((message) => message.id !== id);
  }

  function reset(): void {
    messages.value = allStatuses;
  }
</script>

<template>
  <div class="stack">
    <Toast label="Import notifications" :messages="messages" :on-dismiss="dismissed" />
    <div class="row">
      <button type="button" @click="reset">Show all four again</button>
    </div>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Toast } from "@ui-kit/solid";
import type { ToastMessage } from "@ui-kit/core";

const allStatuses: readonly ToastMessage[] = [
  { id: "info", title: "Sync started", description: "Pulling 1,204 contacts.", status: "info" },
  { id: "success", title: "Contacts synced", description: "1,204 written, none skipped.", status: "success" },
  { id: "warning", title: "Two fields ignored", description: "The CSV has no company column.", status: "warning" },
  { id: "error", title: "Import stopped", description: "Row 508 has an unreadable date.", status: "error" },
];

/** No duration means each message stays until it is dismissed. */
export function Example() {
  const [messages, setMessages] = createSignal<readonly ToastMessage[]>(allStatuses);
  return (
    <div class="stack">
      <Toast
        label="Import notifications"
        messages={messages()}
        onDismiss={(id) => setMessages((current) => current.filter((message) => message.id !== id))}
      />
      <div class="row">
        <button type="button" onClick={() => setMessages(allStatuses)}>Show all four again</button>
      </div>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Toast } from "@ui-kit/svelte";
  import type { ToastMessage } from "@ui-kit/core";

  const allStatuses: readonly ToastMessage[] = [
    { id: "info", title: "Sync started", description: "Pulling 1,204 contacts.", status: "info" },
    { id: "success", title: "Contacts synced", description: "1,204 written, none skipped.", status: "success" },
    { id: "warning", title: "Two fields ignored", description: "The CSV has no company column.", status: "warning" },
    { id: "error", title: "Import stopped", description: "Row 508 has an unreadable date.", status: "error" },
  ];
  let messages = $state<readonly ToastMessage[]>(allStatuses);

  function dismissed(id: string): void {
    messages = messages.filter((message) => message.id !== id);
  }
</script>

<div class="stack">
  <Toast label="Import notifications" {messages} onDismiss={dismissed} />
  <div class="row">
    <button type="button" onclick={() => (messages = allStatuses)}>Show all four again</button>
  </div>
</div>
`,
};

TEMPLATES["toast/position"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Toast } from "@ui-kit/vue";
  import type { ToastMessage, ToastPosition } from "@ui-kit/core";

  const position = ref<ToastPosition>("top-center");
  const messages = ref<ToastMessage[]>([
    { id: "away", title: "You are back online", status: "success" },
  ]);

  function dismissed(id: string): void {
    messages.value = messages.value.filter((message) => message.id !== id);
  }

  function show(): void {
    messages.value = [{ id: "away", title: "You are back online", status: "success" }];
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="position = 'top-center'">top-center</button>
      <button type="button" @click="position = 'bottom-right'">bottom-right</button>
      <button type="button" @click="show">Show the message again</button>
    </div>
    <Toast :position="position" :messages="messages" :on-dismiss="dismissed" />
    <p data-log>region data-position: {{ position }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Toast } from "@ui-kit/solid";
import type { ToastMessage, ToastPosition } from "@ui-kit/core";

/** position is a data attribute on the region; placing it is the stylesheet's job. */
export function Example() {
  const [position, setPosition] = createSignal<ToastPosition>("top-center");
  const [messages, setMessages] = createSignal<ToastMessage[]>([
    { id: "away", title: "You are back online", status: "success" },
  ]);
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => setPosition("top-center")}>top-center</button>
        <button type="button" onClick={() => setPosition("bottom-right")}>bottom-right</button>
        <button
          type="button"
          onClick={() => setMessages([{ id: "away", title: "You are back online", status: "success" }])}
        >
          Show the message again
        </button>
      </div>
      <Toast
        position={position()}
        messages={messages()}
        onDismiss={(id) => setMessages((current) => current.filter((message) => message.id !== id))}
      />
      <p data-log>region data-position: {position()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Toast } from "@ui-kit/svelte";
  import type { ToastMessage, ToastPosition } from "@ui-kit/core";

  let position = $state<ToastPosition>("top-center");
  let messages = $state<ToastMessage[]>([
    { id: "away", title: "You are back online", status: "success" },
  ]);

  function dismissed(id: string): void {
    messages = messages.filter((message) => message.id !== id);
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={() => (position = "top-center")}>top-center</button>
    <button type="button" onclick={() => (position = "bottom-right")}>bottom-right</button>
    <button
      type="button"
      onclick={() => (messages = [{ id: "away", title: "You are back online", status: "success" }])}
    >
      Show the message again
    </button>
  </div>
  <Toast {position} {messages} onDismiss={dismissed} />
  <p data-log>region data-position: {position}</p>
</div>
`,
};

TEMPLATES["toast/schedule"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Toast } from "@ui-kit/vue";
  import type { ToastMessage, ToastSchedule } from "@ui-kit/core";

  const messages = ref<ToastMessage[]>([
    {
      id: "expiring",
      title: "Session expiring",
      description: "Dismissed by the queued callback, not by a clock.",
      duration: 3000,
    },
  ]);
  let queued: (() => void) | null = null;

  const schedule: ToastSchedule = (run) => {
    queued = run;
    return {
      cancel: () => {
        queued = null;
      },
    };
  };

  function dismissed(id: string): void {
    messages.value = messages.value.filter((message) => message.id !== id);
    queued = null;
  }

  function fire(): void {
    const run = queued;
    queued = null;
    run?.();
  }
</script>

<template>
  <div class="stack">
    <Toast :messages="messages" :on-dismiss="dismissed" :schedule="schedule" />
    <button type="button" :disabled="messages.length === 0" @click="fire">
      Fire the queued dismiss
    </button>
    <p class="muted">
      Cancel first with the close button: the queued callback is cancelled with the message,
      so the button has nothing left to fire.
    </p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Toast } from "@ui-kit/solid";
import type { ToastMessage, ToastSchedule } from "@ui-kit/core";

/** An injected schedule stores the callback; nothing fires until the host does. */
export function Example() {
  const [messages, setMessages] = createSignal<ToastMessage[]>([
    {
      id: "expiring",
      title: "Session expiring",
      description: "Dismissed by the queued callback, not by a clock.",
      duration: 3000,
    },
  ]);
  let queued: (() => void) | null = null;
  const schedule: ToastSchedule = (run) => {
    queued = run;
    return {
      cancel: () => {
        queued = null;
      },
    };
  };
  const fire = (): void => {
    const run = queued;
    queued = null;
    run?.();
  };
  return (
    <div class="stack">
      <Toast
        messages={messages()}
        onDismiss={(id) => {
          setMessages((current) => current.filter((message) => message.id !== id));
          queued = null;
        }}
        schedule={schedule}
      />
      <button type="button" disabled={messages().length === 0} onClick={fire}>
        Fire the queued dismiss
      </button>
      <p class="muted">
        Cancel first with the close button: the queued callback is cancelled with the message,
        so the button has nothing left to fire.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Toast } from "@ui-kit/svelte";
  import type { ToastMessage, ToastSchedule } from "@ui-kit/core";

  let messages = $state<ToastMessage[]>([
    {
      id: "expiring",
      title: "Session expiring",
      description: "Dismissed by the queued callback, not by a clock.",
      duration: 3000,
    },
  ]);
  let queued: (() => void) | null = null;

  const schedule: ToastSchedule = (run) => {
    queued = run;
    return {
      cancel: () => {
        queued = null;
      },
    };
  };

  function dismissed(id: string): void {
    messages = messages.filter((message) => message.id !== id);
    queued = null;
  }

  function fire(): void {
    const run = queued;
    queued = null;
    run?.();
  }
</script>

<div class="stack">
  <Toast {messages} onDismiss={dismissed} {schedule} />
  <button type="button" disabled={messages.length === 0} onclick={fire}>
    Fire the queued dismiss
  </button>
  <p class="muted">
    Cancel first with the close button: the queued callback is cancelled with the message,
    so the button has nothing left to fire.
  </p>
</div>
`,
};

TEMPLATES["tooltip/basic"] = {
  // The React variant shows and hides through the instance api on a ref; the
  // ports are controlled instead, so the trigger own events move the prop.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Tooltip } from "@ui-kit/vue";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(next: boolean): void {
    open.value = next;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button
        ref="trigger"
        type="button"
        aria-describedby="tooltip-save"
        @pointerenter="open = true"
        @pointerleave="open = false"
        @focus="open = true"
        @blur="open = false"
      >
        Save
      </button>
    </div>
    <Tooltip
      id="tooltip-save"
      label="Saves your changes to this document"
      :open="open"
      :anchor="anchor"
      :on-open-change="changed"
    />
    <p class="muted">Hover or focus Save, then press Escape while it is open.</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Tooltip } from "@ui-kit/solid";

/** Controlled: the trigger events move open, the panel reports the rest. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  return (
    <div class="stack">
      <div class="row">
        <button
          ref={trigger}
          type="button"
          aria-describedby="tooltip-save"
          onPointerEnter={() => setOpen(true)}
          onPointerLeave={() => setOpen(false)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
        >
          Save
        </button>
      </div>
      <Tooltip
        id="tooltip-save"
        label="Saves your changes to this document"
        open={open()}
        anchor={() => trigger}
        onOpenChange={(next) => setOpen(next)}
      />
      <p class="muted">Hover or focus Save, then press Escape while it is open.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Tooltip } from "@ui-kit/svelte";

  let trigger: HTMLButtonElement;
  let open = $state(false);

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="stack">
  <div class="row">
    <button
      bind:this={trigger}
      type="button"
      aria-describedby="tooltip-save"
      onpointerenter={() => (open = true)}
      onpointerleave={() => (open = false)}
      onfocus={() => (open = true)}
      onblur={() => (open = false)}
    >
      Save
    </button>
  </div>
  <Tooltip
    id="tooltip-save"
    label="Saves your changes to this document"
    {open}
    anchor={() => trigger}
    onOpenChange={changed}
  />
  <p class="muted">Hover or focus Save, then press Escape while it is open.</p>
</div>
`,
};

TEMPLATES["tooltip/instant"] = {
  // delayDuration and closeDelay are props: zero opens and closes at once.
  // placement="right" is a preference that flips when the viewport has no room.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Tooltip } from "@ui-kit/vue";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(next: boolean): void {
    open.value = next;
  }
</script>

<template>
  <div class="row">
    <button
      ref="trigger"
      type="button"
      @pointerenter="open = true"
      @pointerleave="open = false"
      @focus="open = true"
      @blur="open = false"
    >
      Formatting help
    </button>
    <Tooltip
      label="F2 opens the formatting panel"
      placement="right"
      :delay-duration="0"
      :close-delay="0"
      :open="open"
      :anchor="anchor"
      :on-open-change="changed"
    />
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Tooltip } from "@ui-kit/solid";

/** delayDuration=0, closeDelay=0: the panel follows the pointer instantly. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  return (
    <div class="row">
      <button
        ref={trigger}
        type="button"
        onPointerEnter={() => setOpen(true)}
        onPointerLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        Formatting help
      </button>
      <Tooltip
        label="F2 opens the formatting panel"
        placement="right"
        delayDuration={0}
        closeDelay={0}
        open={open()}
        anchor={() => trigger}
        onOpenChange={setOpen}
      />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Tooltip } from "@ui-kit/svelte";

  let open = $state(false);
  let trigger: HTMLButtonElement | undefined;

  function anchor(): Element | undefined {
    return trigger;
  }

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="row">
  <button
    bind:this={trigger}
    type="button"
    onpointerenter={() => (open = true)}
    onpointerleave={() => (open = false)}
    onfocus={() => (open = true)}
    onblur={() => (open = false)}
  >
    Formatting help
  </button>
  <Tooltip
    label="F2 opens the formatting panel"
    placement="right"
    delayDuration={0}
    closeDelay={0}
    {open}
    {anchor}
    onOpenChange={changed}
  />
</div>
`,
};

TEMPLATES["tooltip/controlled"] = {
  // Controlled: the host owns open; host buttons can open or close without a
  // pointer, and Escape reports through onOpenChange.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Tooltip } from "@ui-kit/vue";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(next: boolean): void {
    open.value = next;
  }
</script>

<template>
  <div class="row">
    <button
      ref="trigger"
      type="button"
      aria-describedby="tooltip-controlled"
      @pointerenter="open = true"
      @pointerleave="open = false"
      @focus="open = true"
      @blur="open = false"
    >
      Autosave
    </button>
    <Tooltip
      id="tooltip-controlled"
      label="Autosave keeps a copy every 30 seconds"
      :open="open"
      :anchor="anchor"
      :on-open-change="changed"
    />
    <div class="row">
      <button type="button" @click="open = true">Open from the host</button>
      <button type="button" @click="open = false">Close from the host</button>
      <p class="muted" data-log>open: {{ open }}</p>
    </div>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Tooltip } from "@ui-kit/solid";

/** Controlled: the host owns open and can flip it without a pointer. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  return (
    <div class="row">
      <button
        ref={trigger}
        type="button"
        aria-describedby="tooltip-controlled"
        onPointerEnter={() => setOpen(true)}
        onPointerLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        Autosave
      </button>
      <Tooltip
        id="tooltip-controlled"
        label="Autosave keeps a copy every 30 seconds"
        open={open()}
        anchor={() => trigger}
        onOpenChange={setOpen}
      />
      <div class="row">
        <button type="button" onClick={() => setOpen(true)}>
          Open from the host
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          Close from the host
        </button>
        <p class="muted" data-log>open: {String(open())}</p>
      </div>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Tooltip } from "@ui-kit/svelte";

  let open = $state(false);
  let trigger: HTMLButtonElement | undefined;

  function anchor(): Element | undefined {
    return trigger;
  }

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="row">
  <button
    bind:this={trigger}
    type="button"
    aria-describedby="tooltip-controlled"
    onpointerenter={() => (open = true)}
    onpointerleave={() => (open = false)}
    onfocus={() => (open = true)}
    onblur={() => (open = false)}
  >
    Autosave
  </button>
  <Tooltip
    id="tooltip-controlled"
    label="Autosave keeps a copy every 30 seconds"
    {open}
    {anchor}
    onOpenChange={changed}
  />
  <div class="row">
    <button type="button" onclick={() => (open = true)}>Open from the host</button>
    <button type="button" onclick={() => (open = false)}>Close from the host</button>
    <p class="muted" data-log>open: {String(open)}</p>
  </div>
</div>
`,
};

TEMPLATES["tooltip/open-at-mount"] = {
  // defaultOpen opens the uncontrollable tooltip with no gesture; the panel
  // still waits for the anchor before it takes a placement.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Tooltip } from "@ui-kit/vue";

  const anchor = ref<HTMLButtonElement | null>(null);

  function anchorEl(): Element | undefined {
    return anchor.value ?? undefined;
  }
</script>

<template>
  <div class="row">
    <button ref="anchor" type="button">Export</button>
    <Tooltip
      label="Writes a PDF next to the original file"
      placement="bottom"
      default-open
      :anchor="anchorEl"
    />
  </div>
</template>
`,
  solid: `import { Tooltip } from "@ui-kit/solid";

/** defaultOpen: open with no gesture; Escape still closes it. */
export function Example() {
  let anchor!: HTMLButtonElement;
  return (
    <div class="row">
      <button ref={anchor} type="button">
        Export
      </button>
      <Tooltip
        label="Writes a PDF next to the original file"
        placement="bottom"
        defaultOpen
        anchor={() => anchor}
      />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Tooltip } from "@ui-kit/svelte";

  let anchor: HTMLButtonElement | undefined;

  function anchorEl(): Element | undefined {
    return anchor;
  }
</script>

<div class="row">
  <button bind:this={anchor} type="button">Export</button>
  <Tooltip
    label="Writes a PDF next to the original file"
    placement="bottom"
    defaultOpen
    anchor={anchorEl}
  />
</div>
`,
};

TEMPLATES["progress/basic"] = {
  vue: `<script setup lang="ts">
  import { Progress } from "@ui-kit/vue";
</script>

<template>
  <Progress :value="42" label="Uploading report" :show-value="true" />
</template>
`,
  solid: `import { Progress } from "@ui-kit/solid";

/** label names the bar, showValue prints the value beside it. */
export function Example() {
  return <Progress value={42} label="Uploading report" showValue />;
}
`,
  svelte: `<script lang="ts">
  import { Progress } from "@ui-kit/svelte";
</script>

<Progress value={42} label="Uploading report" showValue />
`,
};

TEMPLATES["progress/indeterminate"] = {
  // Omitting value is how indeterminate is asked for: no aria-valuenow, no
  // data-value, and showValue has nothing to print.
  vue: `<script setup lang="ts">
  import { Progress } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Progress label="Waiting for the server" :show-value="true" />
    <p class="muted">
      aria-valuenow and the data-value/data-percent hooks are absent, and the element
      carries data-indeterminate.
    </p>
  </div>
</template>
`,
  solid: `import { Progress } from "@ui-kit/solid";

/** No value: work is happening without claiming how much. */
export function Example() {
  return (
    <div class="stack">
      <Progress label="Waiting for the server" showValue />
      <p class="muted">
        aria-valuenow and the data-value/data-percent hooks are absent, and the element
        carries data-indeterminate.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Progress } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Progress label="Waiting for the server" showValue />
  <p class="muted">
    aria-valuenow and the data-value/data-percent hooks are absent, and the element
    carries data-indeterminate.
  </p>
</div>
`,
};

TEMPLATES["progress/zero"] = {
  // Zero is a value: it renders 0% and aria-valuenow=0, which is why
  // indeterminate cannot be expressed as zero.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Button, Progress } from "@ui-kit/vue";

  const value = ref(0);

  function advance(): void {
    value.value = Math.min(100, value.value + 25);
  }

  function reset(): void {
    value.value = 0;
  }
</script>

<template>
  <div class="stack">
    <Progress :value="value" label="Indexing files" :show-value="true" />
    <div class="row">
      <Button label="Advance 25" :on-press="advance" />
      <Button label="Reset" :on-press="reset" />
    </div>
    <p data-log>value: {{ value }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Button, Progress } from "@ui-kit/solid";

/** A bar that starts at 0: zero is its own state, not the indeterminate one. */
export function Example() {
  const [value, setValue] = createSignal(0);
  return (
    <div class="stack">
      <Progress value={value()} label="Indexing files" showValue />
      <div class="row">
        <Button
          label="Advance 25"
          onPress={() => setValue((current) => Math.min(100, current + 25))}
        />
        <Button label="Reset" onPress={() => setValue(0)} />
      </div>
      <p data-log>value: {value()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button, Progress } from "@ui-kit/svelte";

  let value = $state(0);

  function advance(): void {
    value = Math.min(100, value + 25);
  }
</script>

<div class="stack">
  <Progress {value} label="Indexing files" showValue />
  <div class="row">
    <Button label="Advance 25" onClick={advance} />
    <Button label="Reset" onClick={() => (value = 0)} />
  </div>
  <p data-log>value: {value}</p>
</div>
`,
};

TEMPLATES["progress/range"] = {
  // min/max describe the scale; valueText gives assistive technology a human
  // sentence, and showValue prints the same sentence beside the bar.
  vue: `<script setup lang="ts">
  import { Progress } from "@ui-kit/vue";
</script>

<template>
  <Progress
    :min="0"
    :max="10"
    :value="7"
    value-text="7 of 10 files copied"
    :show-value="true"
    label="Files copied"
  />
</template>
`,
  solid: `import { Progress } from "@ui-kit/solid";

/** valueText replaces the percentage for both the announcement and the print. */
export function Example() {
  return (
    <Progress
      min={0}
      max={10}
      value={7}
      valueText="7 of 10 files copied"
      showValue
      label="Files copied"
    />
  );
}
`,
  svelte: `<script lang="ts">
  import { Progress } from "@ui-kit/svelte";
</script>

<Progress
  min={0}
  max={10}
  value={7}
  valueText="7 of 10 files copied"
  showValue
  label="Files copied"
/>
`,
};

TEMPLATES["progress/clamped"] = {
  // A value outside the range is clamped for both ARIA and styling, so the
  // bar never overflows.
  vue: `<script setup lang="ts">
  import { Progress } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Progress :value="140" label="Downloading update" :show-value="true" />
    <p class="muted">aria-valuenow is 100 and data-percent is 100.</p>
  </div>
</template>
`,
  solid: `import { Progress } from "@ui-kit/solid";

/** 140 clamps to a full bar: aria-valuenow=100, data-percent=100. */
export function Example() {
  return (
    <div class="stack">
      <Progress value={140} label="Downloading update" showValue />
      <p class="muted">aria-valuenow is 100 and data-percent is 100.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Progress } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Progress value={140} label="Downloading update" showValue />
  <p class="muted">aria-valuenow is 100 and data-percent is 100.</p>
</div>
`,
};

TEMPLATES["avatar/image"] = {
  // avatar has no basic variant in the React tree; image is the picture variant
  // the docs show. The portrait is the same inline SVG the React module uses, so
  // the port needs no network and no asset file either.
  vue: `<script setup lang="ts">
  import { Avatar } from "@ui-kit/vue";

  // An inline SVG so the example does not depend on the network or on a file.
  const portrait =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%234b6cb0'/%3E%3Ccircle cx='32' cy='24' r='12' fill='%23ffffff'/%3E%3C/svg%3E";
</script>

<template>
  <div class="row">
    <Avatar :src="portrait" name="Ada Lovelace" alt="" size="md" />
  </div>
</template>
`,
  solid: `import { Avatar } from "@ui-kit/solid";

// An inline SVG so the example does not depend on the network or on a file.
const portrait =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%234b6cb0'/%3E%3Ccircle cx='32' cy='24' r='12' fill='%23ffffff'/%3E%3C/svg%3E";

/** When name labels the avatar the image is decorative; alt="" keeps it that way. */
export function Example() {
  return (
    <div class="row">
      <Avatar src={portrait} name="Ada Lovelace" alt="" size="md" />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Avatar } from "@ui-kit/svelte";

  // An inline SVG so the example does not depend on the network or on a file.
  const portrait =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%234b6cb0'/%3E%3Ccircle cx='32' cy='24' r='12' fill='%23ffffff'/%3E%3C/svg%3E";
</script>

<div class="row">
  <Avatar src={portrait} name="Ada Lovelace" alt="" size="md" />
</div>
`,
};


TEMPLATES["avatar/initials"] = {
  // With no src the component starts in error and paints initials: first and
  // last word for two or more words, one letter for a single word.
  vue: `<script setup lang="ts">
  import { Avatar } from "@ui-kit/vue";
</script>

<template>
  <div class="row">
    <Avatar name="Ada Lovelace" />
    <Avatar name="Grace Brewster Hopper" />
    <Avatar name="Prince" />
  </div>
</template>
`,
  solid: `import { Avatar } from "@ui-kit/solid";

/** No src: initials are the fallback, derived from the name. */
export function Example() {
  return (
    <div class="row">
      <Avatar name="Ada Lovelace" />
      <Avatar name="Grace Brewster Hopper" />
      <Avatar name="Prince" />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Avatar } from "@ui-kit/svelte";
</script>

<div class="row">
  <Avatar name="Ada Lovelace" />
  <Avatar name="Grace Brewster Hopper" />
  <Avatar name="Prince" />
</div>
`,
};

TEMPLATES["avatar/broken-source"] = {
  // A source that cannot load moves the avatar to error and shows the
  // fallback; onStatusChange reports loading then error.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Avatar } from "@ui-kit/vue";

  const status = ref("loading");

  function changed(next: string): void {
    status.value = next;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <Avatar
        src="/a-file-that-is-not-there.png"
        name="Mira Patel"
        :on-status-change="changed"
      />
      <p data-log>image status: {{ status }}</p>
    </div>
    <p class="muted">On a successful image the same log would read loaded.</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Avatar } from "@ui-kit/solid";

/** A source that cannot load lands on error and shows the initials. */
export function Example() {
  const [status, setStatus] = createSignal("loading");
  return (
    <div class="stack">
      <div class="row">
        <Avatar
          src="/a-file-that-is-not-there.png"
          name="Mira Patel"
          onStatusChange={setStatus}
        />
        <p data-log>image status: {status()}</p>
      </div>
      <p class="muted">On a successful image the same log would read loaded.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Avatar } from "@ui-kit/svelte";

  let status = $state("loading");

  function changed(next: string): void {
    status = next;
  }
</script>

<div class="stack">
  <div class="row">
    <Avatar
      src="/a-file-that-is-not-there.png"
      name="Mira Patel"
      onStatusChange={changed}
    />
    <p data-log>image status: {status}</p>
  </div>
  <p class="muted">On a successful image the same log would read loaded.</p>
</div>
`,
};

TEMPLATES["avatar/sizes"] = {
  // size sets data-size to sm, md or lg; loading only switches the img
  // between lazy and eager.
  vue: `<script setup lang="ts">
  import { Avatar } from "@ui-kit/vue";

  // An inline SVG so the example does not depend on the network or on a file.
  const portrait =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%234b6cb0'/%3E%3Ccircle cx='32' cy='24' r='12' fill='%23ffffff'/%3E%3C/svg%3E";
</script>

<template>
  <div class="row">
    <Avatar :src="portrait" name="Ada Lovelace" size="sm" :loading="false" />
    <Avatar :src="portrait" name="Ada Lovelace" size="md" />
    <Avatar :src="portrait" name="Ada Lovelace" size="lg" />
  </div>
</template>
`,
  solid: `import { Avatar } from "@ui-kit/solid";

// An inline SVG so the example does not depend on the network or on a file.
const portrait =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%234b6cb0'/%3E%3Ccircle cx='32' cy='24' r='12' fill='%23ffffff'/%3E%3C/svg%3E";

/** size sets data-size; loading=false makes the first one eager. */
export function Example() {
  return (
    <div class="row">
      <Avatar src={portrait} name="Ada Lovelace" size="sm" loading={false} />
      <Avatar src={portrait} name="Ada Lovelace" size="md" />
      <Avatar src={portrait} name="Ada Lovelace" size="lg" />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Avatar } from "@ui-kit/svelte";

  // An inline SVG so the example does not depend on the network or on a file.
  const portrait =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%234b6cb0'/%3E%3Ccircle cx='32' cy='24' r='12' fill='%23ffffff'/%3E%3C/svg%3E";
</script>

<div class="row">
  <Avatar src={portrait} name="Ada Lovelace" size="sm" loading={false} />
  <Avatar src={portrait} name="Ada Lovelace" size="md" />
  <Avatar src={portrait} name="Ada Lovelace" size="lg" />
</div>
`,
};

TEMPLATES["accordion/basic"] = {
  vue: `<script setup lang="ts">
  import { Accordion } from "@ui-kit/vue";

  const items = [
    { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
    { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
    { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
  ];
</script>

<template>
  <Accordion id="accordion-basic" :default-value="['shipping']" :items="items" />
</template>
`,
  solid: `import { Accordion } from "@ui-kit/solid";
import type { AccordionItem } from "@ui-kit/core";

const items: readonly AccordionItem[] = [
  { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
  { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
  { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
];

/** Uncontrolled: defaultValue opens Shipping; every gesture reports the next open set. */
export function Example() {
  return <Accordion id="accordion-basic" defaultValue={["shipping"]} items={items} />;
}
`,
  svelte: `<script lang="ts">
  import { Accordion } from "@ui-kit/svelte";

  const items = [
    { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
    { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
    { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
  ];
</script>

<Accordion id="accordion-basic" defaultValue={["shipping"]} {items} />
`,
};

TEMPLATES["accordion/multiple"] = {
  // type="multiple" keeps the whole set: opening a second section leaves the
  // first one open.
  vue: `<script setup lang="ts">
  import { Accordion } from "@ui-kit/vue";

  const items = [
    { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
    { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
    { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
  ];
</script>

<template>
  <Accordion
    id="accordion-multiple"
    type="multiple"
    :default-value="['shipping', 'returns']"
    :items="items"
  />
</template>
`,
  solid: `import { Accordion } from "@ui-kit/solid";

const items = [
  { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
  { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
  { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
];

/** multiple: the open set keeps every value, not just the first. */
export function Example() {
  return (
    <Accordion
      id="accordion-multiple"
      type="multiple"
      defaultValue={["shipping", "returns"]}
      items={items}
    />
  );
}
`,
  svelte: `<script lang="ts">
  import { Accordion } from "@ui-kit/svelte";

  const items = [
    { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
    { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
    { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
  ];
</script>

<Accordion
  id="accordion-multiple"
  type="multiple"
  defaultValue={["shipping", "returns"]}
  {items}
/>
`,
};

TEMPLATES["accordion/controlled"] = {
  // Controlled: the host owns the open set and can close every section from
  // a button the component does not own.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Accordion } from "@ui-kit/vue";

  const open = ref<string[]>(["returns"]);
  const items = [
    { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
    { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
    { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
  ];

  function changed(values: string[]): void {
    open.value = values;
  }
</script>

<template>
  <div class="stack">
    <Accordion
      id="accordion-controlled"
      :value="open"
      :items="items"
      :on-value-change="changed"
    />
    <div class="row">
      <button type="button" @click="open = []">Close all</button>
      <p data-log>open: {{ open.length === 0 ? "none" : open.join(", ") }}</p>
    </div>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Accordion } from "@ui-kit/solid";

const items = [
  { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
  { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
  { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
];

/** Controlled: the host owns the open set and closes it from outside. */
export function Example() {
  const [open, setOpen] = createSignal<string[]>(["returns"]);
  return (
    <div class="stack">
      <Accordion
        id="accordion-controlled"
        value={open()}
        items={items}
        onValueChange={setOpen}
      />
      <div class="row">
        <button type="button" onClick={() => setOpen([])}>
          Close all
        </button>
        <p data-log>open: {open().length === 0 ? "none" : open().join(", ")}</p>
      </div>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Accordion } from "@ui-kit/svelte";

  let open = $state<string[]>(["returns"]);

  const items = [
    { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
    { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
    { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
  ];

  function changed(values: string[]): void {
    open = values;
  }
</script>

<div class="stack">
  <Accordion id="accordion-controlled" {open} {items} onValueChange={changed} />
  <div class="row">
    <button type="button" onclick={() => (open = [])}>Close all</button>
    <p data-log>open: {open.length === 0 ? "none" : open.join(", ")}</p>
  </div>
</div>
`,
};

TEMPLATES["accordion/disabled"] = {
  // An item-level disabled trigger cannot be opened, closed or reached with
  // the arrows; root disabled removes every trigger from the tab order.
  vue: `<script setup lang="ts">
  import { Accordion } from "@ui-kit/vue";

  const items = [
    { value: "account", label: "Account", content: ["Name, email and password."] },
    {
      value: "audit",
      label: "Audit log (disabled)",
      disabled: true,
      content: ["Only an owner can read this."],
    },
    { value: "billing", label: "Billing", content: ["Invoices and payment methods."] },
  ];
  const locked = [
    { value: "one", label: "Section one", content: ["The whole accordion is off."] },
    { value: "two", label: "Section two", content: ["Nothing here can be opened."] },
  ];
</script>

<template>
  <div class="stack">
    <Accordion id="accordion-item-disabled" :items="items" />
    <Accordion
      id="accordion-root-disabled"
      disabled
      :default-value="['one']"
      :items="locked"
    />
  </div>
</template>
`,
  solid: `import { Accordion } from "@ui-kit/solid";

const items = [
  { value: "account", label: "Account", content: ["Name, email and password."] },
  {
    value: "audit",
    label: "Audit log (disabled)",
    disabled: true,
    content: ["Only an owner can read this."],
  },
  { value: "billing", label: "Billing", content: ["Invoices and payment methods."] },
];
const locked = [
  { value: "one", label: "Section one", content: ["The whole accordion is off."] },
  { value: "two", label: "Section two", content: ["Nothing here can be opened."] },
];

/** Item disabled is skipped by movement; root disabled leaves no tab stop. */
export function Example() {
  return (
    <div class="stack">
      <Accordion id="accordion-item-disabled" items={items} />
      <Accordion id="accordion-root-disabled" disabled defaultValue={["one"]} items={locked} />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Accordion } from "@ui-kit/svelte";

  const items = [
    { value: "account", label: "Account", content: ["Name, email and password."] },
    {
      value: "audit",
      label: "Audit log (disabled)",
      disabled: true,
      content: ["Only an owner can read this."],
    },
    { value: "billing", label: "Billing", content: ["Invoices and payment methods."] },
  ];
  const locked = [
    { value: "one", label: "Section one", content: ["The whole accordion is off."] },
    { value: "two", label: "Section two", content: ["Nothing here can be opened."] },
  ];
</script>

<div class="stack">
  <Accordion id="accordion-item-disabled" {items} />
  <Accordion id="accordion-root-disabled" disabled defaultValue={["one"]} items={locked} />
</div>
`,
};

TEMPLATES["accordion/keep-mounted"] = {
  // keepMounted leaves closed panels in the DOM with hidden, which is what
  // CSS needs to animate height; collapsible=false keeps the last open
  // section from being closed again.
  vue: `<script setup lang="ts">
  import { Accordion } from "@ui-kit/vue";

  const items = [
    {
      value: "draft",
      label: "Draft",
      content: ["This section cannot be closed: pressing its trigger does nothing."],
    },
    {
      value: "published",
      label: "Published",
      content: ["Closed panels stay mounted while this one opens."],
    },
  ];
</script>

<template>
  <Accordion
    id="accordion-keep-mounted"
    keep-mounted
    :collapsible="false"
    :default-value="['draft']"
    :items="items"
  />
</template>
`,
  solid: `import { Accordion } from "@ui-kit/solid";

const items = [
  {
    value: "draft",
    label: "Draft",
    content: ["This section cannot be closed: pressing its trigger does nothing."],
  },
  {
    value: "published",
    label: "Published",
    content: ["Closed panels stay mounted while this one opens."],
  },
];

/** keepMounted + collapsible=false: hidden panels stay, the last open stays. */
export function Example() {
  return (
    <Accordion
      id="accordion-keep-mounted"
      keepMounted
      collapsible={false}
      defaultValue={["draft"]}
      items={items}
    />
  );
}
`,
  svelte: `<script lang="ts">
  import { Accordion } from "@ui-kit/svelte";

  const items = [
    {
      value: "draft",
      label: "Draft",
      content: ["This section cannot be closed: pressing its trigger does nothing."],
    },
    {
      value: "published",
      label: "Published",
      content: ["Closed panels stay mounted while this one opens."],
    },
  ];
</script>

<Accordion
  id="accordion-keep-mounted"
  keepMounted
  collapsible={false}
  defaultValue={["draft"]}
  {items}
/>
`,
};

TEMPLATES["alert-dialog/decision"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { AlertDialog } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const open = ref(false);
  const log = ref("nothing answered yet");
  const body: Child[] = ["This cannot be undone."];

  function changed(next: boolean, reason: string): void {
    open.value = next;
    log.value = "onOpenChange(" + next + ", " + reason + ")";
  }

  function confirmed(): void {
    log.value = "confirmed: the project was deleted";
  }

  function cancelled(): void {
    log.value = "cancelled: nothing changed";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="open = true">Delete project</button>
    </div>
    <AlertDialog
      :open="open"
      label="Delete project"
      description="The project, its history and its open tasks are removed for everyone."
      confirm-label="Delete"
      cancel-label="Keep"
      :children="body"
      :on-open-change="changed"
      :on-confirm="confirmed"
      :on-cancel="cancelled"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { AlertDialog } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const body: Child[] = ["This cannot be undone."];

/** Controlled: the host owns open and writes every report back. */
export function Example() {
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("nothing answered yet");
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => setOpen(true)}>Delete project</button>
      </div>
      <AlertDialog
        open={open()}
        label="Delete project"
        description="The project, its history and its open tasks are removed for everyone."
        confirmLabel="Delete"
        cancelLabel="Keep"
        children={body}
        onOpenChange={(next, reason) => {
          setOpen(next);
          setLog("onOpenChange(" + next + ", " + reason + ")");
        }}
        onConfirm={() => setLog("confirmed: the project was deleted")}
        onCancel={() => setLog("cancelled: nothing changed")}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { AlertDialog } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const body: Child[] = ["This cannot be undone."];

  let open = $state(false);
  let log = $state("nothing answered yet");

  function changed(next: boolean, reason: string): void {
    open = next;
    log = "onOpenChange(" + next + ", " + reason + ")";
  }

  function confirmed(): void {
    log = "confirmed: the project was deleted";
  }

  function cancelled(): void {
    log = "cancelled: nothing changed";
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={() => (open = true)}>Delete project</button>
  </div>
  <AlertDialog
    {open}
    label="Delete project"
    description="The project, its history and its open tasks are removed for everyone."
    confirmLabel="Delete"
    cancelLabel="Keep"
    children={body}
    onOpenChange={changed}
    onConfirm={confirmed}
    onCancel={cancelled}
  />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["autocomplete/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Autocomplete } from "@ui-kit/vue";

  const options = ["Apple", "Apricot", "Banana", "Blueberry", "Cherry", "Date"];
  const log = ref("nothing chosen yet");

  function changed(value: string): void {
    log.value = value;
  }
</script>

<template>
  <div class="stack">
    <Autocomplete label="Fruit" :options="options" :on-value-change="changed" />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Autocomplete } from "@ui-kit/solid";

const options = ["Apple", "Apricot", "Banana", "Blueberry", "Cherry", "Date"];

/** Uncontrolled: typing filters the suggestions, choosing one is reported. */
export function Example() {
  const [log, setLog] = createSignal("nothing chosen yet");
  return (
    <div class="stack">
      <Autocomplete label="Fruit" options={options} onValueChange={setLog} />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Autocomplete } from "@ui-kit/svelte";

  const options = ["Apple", "Apricot", "Banana", "Blueberry", "Cherry", "Date"];
  let log = $state("nothing chosen yet");

  function changed(value: string): void {
    log = value;
  }
</script>

<div class="stack">
  <Autocomplete label="Fruit" {options} onValueChange={changed} />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["button-group/horizontal"] = {
  // ButtonGroup is a React-level layout primitive (ARIA and CSS, no behaviour)
  // with no core component, so no adapter wraps it. The port keeps its markup
  // and uses the adapter's Button for the three actions.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Button } from "@ui-kit/vue";

  const log = ref("nothing pressed yet");

  function saved(): void {
    log.value = "saved a draft";
  }

  function previewed(): void {
    log.value = "previewed";
  }

  function published(): void {
    log.value = "published";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <div role="group" aria-label="Document actions" aria-orientation="horizontal" data-attached="">
        <Button label="Save draft" :on-press="saved" />
        <Button label="Preview" :on-press="previewed" />
        <Button label="Publish" :on-press="published" />
      </div>
    </div>
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Button } from "@ui-kit/solid";

/** The group is its markup; each button is the adapter's Button and reports its own press. */
export function Example() {
  const [log, setLog] = createSignal("nothing pressed yet");
  return (
    <div class="stack">
      <div class="row">
        <div role="group" aria-label="Document actions" aria-orientation="horizontal" data-attached="">
          <Button label="Save draft" onClick={() => setLog("saved a draft")} />
          <Button label="Preview" onClick={() => setLog("previewed")} />
          <Button label="Publish" onClick={() => setLog("published")} />
        </div>
      </div>
      <p data-log class="muted">{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button } from "@ui-kit/svelte";

  let log = $state("nothing pressed yet");

  function saved(): void {
    log = "saved a draft";
  }

  function previewed(): void {
    log = "previewed";
  }

  function published(): void {
    log = "published";
  }
</script>

<div class="stack">
  <div class="row">
    <div role="group" aria-label="Document actions" aria-orientation="horizontal" data-attached="">
      <Button label="Save draft" onClick={saved} />
      <Button label="Preview" onClick={previewed} />
      <Button label="Publish" onClick={published} />
    </div>
  </div>
  <p data-log class="muted">{log}</p>
</div>
`,
};

TEMPLATES["button-group/vertical"] = {
  // ButtonGroup is ARIA and CSS, not behaviour: the adapters render the same
  // named role=group markup and the buttons keep their own tab stops.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Button } from "@ui-kit/vue";

  const log = ref("zoom unchanged");

  function zoomedIn(): void {
    log.value = "zoomed in";
  }

  function zoomedOut(): void {
    log.value = "zoomed out";
  }

  function reset(): void {
    log.value = "zoom reset";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <div
        role="group"
        aria-label="Zoom"
        aria-orientation="vertical"
        data-attached=""
      >
        <Button label="Zoom in" :on-press="zoomedIn" />
        <Button label="Zoom out" :on-press="zoomedOut" />
        <Button label="Reset zoom" :on-press="reset" />
      </div>
    </div>
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Button } from "@ui-kit/solid";

/** orientation="vertical" is announced on the group and lays the column out. */
export function Example() {
  const [log, setLog] = createSignal("zoom unchanged");
  return (
    <div class="stack">
      <div class="row">
        <div role="group" aria-label="Zoom" aria-orientation="vertical" data-attached="">
          <Button label="Zoom in" onPress={() => setLog("zoomed in")} />
          <Button label="Zoom out" onPress={() => setLog("zoomed out")} />
          <Button label="Reset zoom" onPress={() => setLog("zoom reset")} />
        </div>
      </div>
      <p data-log class="muted">{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button } from "@ui-kit/svelte";

  let log = $state("zoom unchanged");
</script>

<div class="stack">
  <div class="row">
    <div role="group" aria-label="Zoom" aria-orientation="vertical" data-attached>
      <Button label="Zoom in" onClick={() => (log = "zoomed in")} />
      <Button label="Zoom out" onClick={() => (log = "zoomed out")} />
      <Button label="Reset zoom" onClick={() => (log = "zoom reset")} />
    </div>
  </div>
  <p data-log class="muted">{log}</p>
</div>
`,
};

TEMPLATES["button-group/spaced"] = {
  // attached={false} drops data-attached entirely: the stylesheet keys on
  // presence, so the buttons get their own edges again.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Button } from "@ui-kit/vue";

  const log = ref("no page change yet");

  function previous(): void {
    log.value = "previous page";
  }

  function next(): void {
    log.value = "next page";
  }

  function last(): void {
    log.value = "last page";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <div role="group" aria-label="Page actions" aria-orientation="horizontal">
        <Button label="Previous" :on-press="previous" />
        <Button label="Next" :on-press="next" />
        <Button label="Last" :on-press="last" />
      </div>
    </div>
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Button } from "@ui-kit/solid";

/** No data-attached: the buttons keep one name but draw their own edges. */
export function Example() {
  const [log, setLog] = createSignal("no page change yet");
  return (
    <div class="stack">
      <div class="row">
        <div role="group" aria-label="Page actions" aria-orientation="horizontal">
          <Button label="Previous" onPress={() => setLog("previous page")} />
          <Button label="Next" onPress={() => setLog("next page")} />
          <Button label="Last" onPress={() => setLog("last page")} />
        </div>
      </div>
      <p data-log class="muted">{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button } from "@ui-kit/svelte";

  let log = $state("no page change yet");
</script>

<div class="stack">
  <div class="row">
    <div role="group" aria-label="Page actions" aria-orientation="horizontal">
      <Button label="Previous" onClick={() => (log = "previous page")} />
      <Button label="Next" onClick={() => (log = "next page")} />
      <Button label="Last" onClick={() => (log = "last page")} />
    </div>
  </div>
  <p data-log class="muted">{log}</p>
</div>
`,
};

TEMPLATES["button-group/formatting"] = {
  // Each button carries an aria-hidden icon before its label; the group names
  // the whole bar while the buttons stay independent.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Button } from "@ui-kit/vue";

  const log = ref("no command chosen yet");

  const bold = [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["B"] }, " Bold"];
  const italic = [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["I"] }, " Italic"];
  const underline = [
    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["U"] },
    " Underline",
  ];

  function bolded(): void {
    log.value = "bold";
  }

  function italicized(): void {
    log.value = "italic";
  }

  function underlined(): void {
    log.value = "underline";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <div role="group" aria-label="Text formatting" aria-orientation="horizontal" data-attached="">
        <Button label="Bold" :children="bold" :on-press="bolded" />
        <Button label="Italic" :children="italic" :on-press="italicized" />
        <Button label="Underline" :children="underline" :on-press="underlined" />
      </div>
    </div>
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Button } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const bold: Child[] = [
  { tag: "span", attrs: { "aria-hidden": "true" }, children: ["B"] },
  " Bold",
];
const italic: Child[] = [
  { tag: "span", attrs: { "aria-hidden": "true" }, children: ["I"] },
  " Italic",
];
const underline: Child[] = [
  { tag: "span", attrs: { "aria-hidden": "true" }, children: ["U"] },
  " Underline",
];

/** Formatting bar: aria-hidden icons, labels still name each button. */
export function Example() {
  const [log, setLog] = createSignal("no command chosen yet");
  return (
    <div class="stack">
      <div class="row">
        <div role="group" aria-label="Text formatting" aria-orientation="horizontal" data-attached="">
          <Button label="Bold" children={bold} onPress={() => setLog("bold")} />
          <Button label="Italic" children={italic} onPress={() => setLog("italic")} />
          <Button label="Underline" children={underline} onPress={() => setLog("underline")} />
        </div>
      </div>
      <p data-log class="muted">{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  let log = $state("no command chosen yet");

  const bold: Child[] = [
    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["B"] },
    " Bold",
  ];
  const italic: Child[] = [
    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["I"] },
    " Italic",
  ];
  const underline: Child[] = [
    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["U"] },
    " Underline",
  ];
</script>

<div class="stack">
  <div class="row">
    <div role="group" aria-label="Text formatting" aria-orientation="horizontal" data-attached>
      <Button label="Bold" children={bold} onClick={() => (log = "bold")} />
      <Button label="Italic" children={italic} onClick={() => (log = "italic")} />
      <Button label="Underline" children={underline} onClick={() => (log = "underline")} />
    </div>
  </div>
  <p data-log class="muted">{log}</p>
</div>
`,
};

TEMPLATES["calendar/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Calendar } from "@ui-kit/vue";

  interface Day {
    year: number;
    month: number;
    day: number;
  }

  const selected = ref<Day>({ year: 2024, month: 2, day: 14 });

  function iso(date: Day | undefined): string {
    if (date === undefined) {
      return "nothing selected";
    }
    const month = String(date.month).padStart(2, "0");
    const day = String(date.day).padStart(2, "0");
    return date.year + "-" + month + "-" + day;
  }

  function chosen(date: Day): void {
    selected.value = date;
  }
</script>

<template>
  <div class="stack">
    <Calendar
      :month="{ year: 2024, month: 2, day: 1 }"
      :today="{ year: 2024, month: 2, day: 14 }"
      :selected="selected"
      :on-select="chosen"
    />
    <p data-log>selected: {{ iso(selected) }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Calendar } from "@ui-kit/solid";
/** A civil date: the shape the calendar and the date fields take. */
interface CivilDate {
  year: number;
  month: number;
  day: number;
}

function iso(date: CivilDate): string {
  const month = String(date.month).padStart(2, "0");
  const day = String(date.day).padStart(2, "0");
  return date.year + "-" + month + "-" + day;
}

/** month and today are values, never the clock; the host owns the selection. */
export function Example() {
  const [selected, setSelected] = createSignal<CivilDate>({ year: 2024, month: 2, day: 14 });
  return (
    <div class="stack">
      <Calendar
        month={{ year: 2024, month: 2, day: 1 }}
        today={{ year: 2024, month: 2, day: 14 }}
        selected={selected()}
        onSelect={setSelected}
      />
      <p data-log>selected: {iso(selected())}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Calendar } from "@ui-kit/svelte";

  interface Day {
    year: number;
    month: number;
    day: number;
  }

  let selected = $state<Day>({ year: 2024, month: 2, day: 14 });

  function iso(date: Day): string {
    const month = String(date.month).padStart(2, "0");
    const day = String(date.day).padStart(2, "0");
    return date.year + "-" + month + "-" + day;
  }

  function chosen(date: Day): void {
    selected = date;
  }
</script>

<div class="stack">
  <Calendar
    month={{ year: 2024, month: 2, day: 1 }}
    today={{ year: 2024, month: 2, day: 14 }}
    {selected}
    onSelect={chosen}
  />
  <p data-log>selected: {iso(selected)}</p>
</div>
`,
};

TEMPLATES["carousel/basic"] = {
  // The slide content is description children (Child[]), positionally.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Carousel } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const slides: Child[] = ["Slide one", "Slide two", "Slide three", "Slide four"];
  const index = ref(0);

  function changed(next: number): void {
    index.value = next;
  }
</script>

<template>
  <div class="stack">
    <Carousel label="Example gallery" :children="slides" :on-index-change="changed" />
    <p data-log>slide {{ index + 1 }} of {{ slides.length }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Carousel } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const slides: Child[] = ["Slide one", "Slide two", "Slide three", "Slide four"];

/** Uncontrolled: the arrows, keys and dots move it, every move is reported. */
export function Example() {
  const [index, setIndex] = createSignal(0);
  return (
    <div class="stack">
      <Carousel label="Example gallery" children={slides} onIndexChange={setIndex} />
      <p data-log>
        slide {index() + 1} of {slides.length}
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Carousel } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const slides: Child[] = ["Slide one", "Slide two", "Slide three", "Slide four"];
  let index = $state(0);

  function changed(next: number): void {
    index = next;
  }
</script>

<div class="stack">
  <Carousel label="Example gallery" children={slides} onIndexChange={changed} />
  <p data-log>slide {index + 1} of {slides.length}</p>
</div>
`,
};

TEMPLATES["checkbox-group/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { CheckboxGroup } from "@ui-kit/vue";

  const permissions = [
    { id: "read", label: "Read", description: "See the project and its history" },
    { id: "write", label: "Write", description: "Push commits and open pull requests" },
    { id: "admin", label: "Admin", description: "Manage members, billing and settings" },
  ];
  const defaults = ["read"];
  const value = ref<string[]>(["read"]);

  function changed(next: string[]): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <CheckboxGroup
      label="Permissions"
      :items="permissions"
      :default-value="defaults"
      :on-value-change="changed"
    />
    <p data-log>value: {{ value.length === 0 ? "nothing chosen" : value.join(", ") }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { CheckboxGroup } from "@ui-kit/solid";
import type { CheckboxGroupItem } from "@ui-kit/core";

const permissions: readonly CheckboxGroupItem[] = [
  { id: "read", label: "Read", description: "See the project and its history" },
  { id: "write", label: "Write", description: "Push commits and open pull requests" },
  { id: "admin", label: "Admin", description: "Manage members, billing and settings" },
];

/** Uncontrolled: the reported list is always in item order, never click order. */
export function Example() {
  const [value, setValue] = createSignal<string[]>(["read"]);
  return (
    <div class="stack">
      <CheckboxGroup
        label="Permissions"
        items={permissions}
        defaultValue={["read"]}
        onValueChange={setValue}
      />
      <p data-log>value: {value().length === 0 ? "nothing chosen" : value().join(", ")}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { CheckboxGroup } from "@ui-kit/svelte";

  const permissions = [
    { id: "read", label: "Read", description: "See the project and its history" },
    { id: "write", label: "Write", description: "Push commits and open pull requests" },
    { id: "admin", label: "Admin", description: "Manage members, billing and settings" },
  ];

  let value = $state<string[]>(["read"]);

  function changed(next: string[]): void {
    value = next;
  }
</script>

<div class="stack">
  <CheckboxGroup
    label="Permissions"
    items={permissions}
    defaultValue={["read"]}
    onValueChange={changed}
  />
  <p data-log>value: {value.length === 0 ? "nothing chosen" : value.join(", ")}</p>
</div>
`,
};

TEMPLATES["checkbox-group/controlled"] = {
  // Controlled: the host owns the value and the buttons exercise the same
  // report path the boxes use.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { CheckboxGroup } from "@ui-kit/vue";

  const permissions = [
    { id: "read", label: "Read", description: "See the project and its history" },
    { id: "write", label: "Write", description: "Push commits and open pull requests" },
    { id: "admin", label: "Admin", description: "Manage members, billing and settings" },
  ];
  const value = ref<string[]>(["read", "write"]);

  function changed(next: string[]): void {
    value.value = next;
  }

  function selectAll(): void {
    value.value = permissions.map((item) => item.id);
  }

  function clear(): void {
    value.value = [];
  }
</script>

<template>
  <div class="stack">
    <CheckboxGroup
      label="Permissions"
      :items="permissions"
      :value="value"
      :on-value-change="changed"
    />
    <div class="row">
      <button type="button" @click="selectAll">Select all</button>
      <button type="button" @click="clear">Clear</button>
    </div>
    <p data-log>value: {{ value.length === 0 ? "nothing chosen" : value.join(", ") }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { CheckboxGroup } from "@ui-kit/solid";

const permissions = [
  { id: "read", label: "Read", description: "See the project and its history" },
  { id: "write", label: "Write", description: "Push commits and open pull requests" },
  { id: "admin", label: "Admin", description: "Manage members, billing and settings" },
];

/** Controlled: host buttons write the same value the boxes report. */
export function Example() {
  const [value, setValue] = createSignal<string[]>(["read", "write"]);
  return (
    <div class="stack">
      <CheckboxGroup
        label="Permissions"
        items={permissions}
        value={value()}
        onValueChange={setValue}
      />
      <div class="row">
        <button type="button" onClick={() => setValue(permissions.map((item) => item.id))}>
          Select all
        </button>
        <button type="button" onClick={() => setValue([])}>
          Clear
        </button>
      </div>
      <p data-log>value: {value().length === 0 ? "nothing chosen" : value().join(", ")}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { CheckboxGroup } from "@ui-kit/svelte";

  let value = $state<string[]>(["read", "write"]);

  const permissions = [
    { id: "read", label: "Read", description: "See the project and its history" },
    { id: "write", label: "Write", description: "Push commits and open pull requests" },
    { id: "admin", label: "Admin", description: "Manage members, billing and settings" },
  ];

  function changed(next: string[]): void {
    value = next;
  }
</script>

<div class="stack">
  <CheckboxGroup
    label="Permissions"
    {permissions}
    {value}
    onValueChange={changed}
  />
  <div class="row">
    <button type="button" onclick={() => (value = permissions.map((item) => item.id))}>
      Select all
    </button>
    <button type="button" onclick={() => (value = [])}>Clear</button>
  </div>
  <p data-log>value: {value.length === 0 ? "nothing chosen" : value.join(", ")}</p>
</div>
`,
};

TEMPLATES["checkbox-group/disabled"] = {
  // A disabled item is skipped by the arrows and cannot be toggled; the
  // group-level disabled switch disables every box at once.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { CheckboxGroup } from "@ui-kit/vue";

  const groupDisabled = ref(false);
  const items = [
    { id: "read", label: "Read", description: "See the project and its history" },
    { id: "write", label: "Write", description: "Push commits and open pull requests" },
    { id: "admin", label: "Admin", description: "Manage members, billing and settings", disabled: true },
  ];

  function toggleGroup(): void {
    groupDisabled.value = !groupDisabled.value;
  }
</script>

<template>
  <div class="stack">
    <CheckboxGroup
      label="Permissions"
      :items="items"
      :default-value="['read']"
      :disabled="groupDisabled"
    />
    <div class="row">
      <button type="button" @click="toggleGroup">
        {{ groupDisabled ? "Enable the group" : "Disable the group" }}
      </button>
      <span class="muted">Admin is always disabled</span>
    </div>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { CheckboxGroup } from "@ui-kit/solid";

const items = [
  { id: "read", label: "Read", description: "See the project and its history" },
  { id: "write", label: "Write", description: "Push commits and open pull requests" },
  { id: "admin", label: "Admin", description: "Manage members, billing and settings", disabled: true },
];

/** Item disabled is skipped; the group switch disables every box at once. */
export function Example() {
  const [groupDisabled, setGroupDisabled] = createSignal(false);
  return (
    <div class="stack">
      <CheckboxGroup
        label="Permissions"
        items={items}
        defaultValue={["read"]}
        disabled={groupDisabled()}
      />
      <div class="row">
        <button type="button" onClick={() => setGroupDisabled((value) => !value)}>
          {groupDisabled() ? "Enable the group" : "Disable the group"}
        </button>
        <span class="muted">Admin is always disabled</span>
      </div>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { CheckboxGroup } from "@ui-kit/svelte";

  let groupDisabled = $state(false);

  const items = [
    { id: "read", label: "Read", description: "See the project and its history" },
    { id: "write", label: "Write", description: "Push commits and open pull requests" },
    { id: "admin", label: "Admin", description: "Manage members, billing and settings", disabled: true },
  ];
</script>

<div class="stack">
  <CheckboxGroup
    label="Permissions"
    {items}
    defaultValue={["read"]}
    disabled={groupDisabled}
  />
  <div class="row">
    <button type="button" onclick={() => (groupDisabled = !groupDisabled)}>
      {groupDisabled ? "Enable the group" : "Disable the group"}
    </button>
    <span class="muted">Admin is always disabled</span>
  </div>
</div>
`,
};

TEMPLATES["checkbox-group/custom"] = {
  // An item's icon is a description slot and aria-hidden: the box keeps its
  // label as its name.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { icon } from "@ui-kit/icons";
  import { CheckboxGroup } from "@ui-kit/vue";

  const value = ref<string[]>(["write"]);
  const items = [
    { id: "read", label: "Read", icon: [icon("eye")] },
    { id: "write", label: "Write", icon: [icon("edit")] },
  ];

  function changed(next: string[]): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <CheckboxGroup label="Abilities" :items="items" :value="value" :on-value-change="changed" />
    <p data-log>value: {{ value.join(", ") || "nothing chosen" }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { icon } from "@ui-kit/icons";
import { CheckboxGroup } from "@ui-kit/solid";

const items = [
  { id: "read", label: "Read", icon: [icon("eye")] },
  { id: "write", label: "Write", icon: [icon("edit")] },
];

/** icon is a description slot: aria-hidden decoration beside the label. */
export function Example() {
  const [value, setValue] = createSignal<string[]>(["write"]);
  return (
    <div class="stack">
      <CheckboxGroup
        label="Abilities"
        items={items}
        value={value()}
        onValueChange={setValue}
      />
      <p data-log>value: {value().join(", ") || "nothing chosen"}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { icon } from "@ui-kit/icons";
  import { CheckboxGroup } from "@ui-kit/svelte";

  let value = $state<string[]>(["write"]);

  const items = [
    { id: "read", label: "Read", icon: [icon("eye")] },
    { id: "write", label: "Write", icon: [icon("edit")] },
  ];

  function changed(next: string[]): void {
    value = next;
  }
</script>

<div class="stack">
  <CheckboxGroup label="Abilities" {items} {value} onValueChange={changed} />
  <p data-log>value: {value.join(", ") || "nothing chosen"}</p>
</div>
`,
};

TEMPLATES["collapsible/basic"] = {
  vue: `<script setup lang="ts">
  import { Collapsible } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const body: Child[] = ["Orders placed before 15:00 ship the same working day."];
</script>

<template>
  <Collapsible label="Shipping details" :children="body" />
</template>
`,
  solid: `import { Collapsible } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const body: Child[] = ["Orders placed before 15:00 ship the same working day."];

/** Uncontrolled: the trigger owns open, the panel is description content. */
export function Example() {
  return <Collapsible label="Shipping details" children={body} />;
}
`,
  svelte: `<script lang="ts">
  import { Collapsible } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const body: Child[] = ["Orders placed before 15:00 ship the same working day."];
</script>

<Collapsible label="Shipping details" children={body} />
`,
};

TEMPLATES["collapsible/open"] = {
  // defaultOpen mounts the panel on the first render; the id prop fixes the
  // trigger and panel ids instead of the instance counter.
  vue: `<script setup lang="ts">
  import { Collapsible } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const body: Child[] = [
    "1.4: keyboard table for every disclosure.",
    "1.3: ids are stable for the life of the instance.",
  ];
</script>

<template>
  <Collapsible id="release-notes" default-open label="Release notes" :children="body" />
</template>
`,
  solid: `import { Collapsible } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const body: Child[] = [
  "1.4: keyboard table for every disclosure.",
  "1.3: ids are stable for the life of the instance.",
];

/** defaultOpen + id: the panel mounts at first render with stable ids. */
export function Example() {
  return <Collapsible id="release-notes" defaultOpen label="Release notes" children={body} />;
}
`,
  svelte: `<script lang="ts">
  import { Collapsible } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const body: Child[] = [
    "1.4: keyboard table for every disclosure.",
    "1.3: ids are stable for the life of the instance.",
  ];
</script>

<Collapsible id="release-notes" defaultOpen label="Release notes" children={body} />
`,
};

TEMPLATES["collapsible/controlled"] = {
  // Controlled: the host owns open and can toggle the same panel from a
  // button outside the trigger.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Collapsible } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const open = ref(false);
  const body: Child[] = ["Region, retry policy and timeout overrides."];

  function changed(next: boolean): void {
    open.value = next;
  }

  function flip(): void {
    open.value = !open.value;
  }
</script>

<template>
  <div class="stack">
    <Collapsible
      label="Advanced settings"
      :open="open"
      :children="body"
      :on-open-change="changed"
    />
    <p class="muted" data-log>open: {{ open }}</p>
    <button type="button" @click="flip">Toggle from the host</button>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Collapsible } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const body: Child[] = ["Region, retry policy and timeout overrides."];

/** Controlled: a host button toggles the same panel from outside. */
export function Example() {
  const [open, setOpen] = createSignal(false);
  return (
    <div class="stack">
      <Collapsible
        label="Advanced settings"
        open={open()}
        children={body}
        onOpenChange={setOpen}
      />
      <p class="muted" data-log>open: {String(open())}</p>
      <button type="button" onClick={() => setOpen((current) => !current)}>
        Toggle from the host
      </button>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Collapsible } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  let open = $state(false);
  const body: Child[] = ["Region, retry policy and timeout overrides."];

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="stack">
  <Collapsible label="Advanced settings" {open} children={body} onOpenChange={changed} />
  <p class="muted" data-log>open: {String(open)}</p>
  <button type="button" onclick={() => (open = !open)}>Toggle from the host</button>
</div>
`,
};

TEMPLATES["collapsible/disabled"] = {
  // A disabled trigger refuses presses and reports nothing; an open panel
  // stays open.
  vue: `<script setup lang="ts">
  import { Collapsible } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const closed: Child[] = ["This content cannot be revealed from the trigger."];
  const locked: Child[] = ["Already open, and the trigger cannot close it."];
</script>

<template>
  <div class="stack">
    <Collapsible label="Unavailable section" disabled :children="closed" />
    <Collapsible label="Locked open section" default-open disabled :children="locked" />
  </div>
</template>
`,
  solid: `import { Collapsible } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const closed: Child[] = ["This content cannot be revealed from the trigger."];
const locked: Child[] = ["Already open, and the trigger cannot close it."];

/** disabled refuses the transition; an already-open panel stays open. */
export function Example() {
  return (
    <div class="stack">
      <Collapsible label="Unavailable section" disabled children={closed} />
      <Collapsible label="Locked open section" defaultOpen disabled children={locked} />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Collapsible } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const closed: Child[] = ["This content cannot be revealed from the trigger."];
  const locked: Child[] = ["Already open, and the trigger cannot close it."];
</script>

<div class="stack">
  <Collapsible label="Unavailable section" disabled children={closed} />
  <Collapsible label="Locked open section" defaultOpen disabled children={locked} />
</div>
`,
};

TEMPLATES["color-picker/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { ColorPicker } from "@ui-kit/vue";

  const color = ref("#3b82f6");

  function changed(value: string): void {
    color.value = value;
  }
</script>

<template>
  <div class="stack">
    <ColorPicker label="Accent colour" default-value="#3b82f6" :on-value-change="changed" />
    <p class="muted" data-log>reported: {{ color }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { ColorPicker } from "@ui-kit/solid";

/** Uncontrolled: the picker keeps its value and reports each accepted change. */
export function Example() {
  const [color, setColor] = createSignal("#3b82f6");
  return (
    <div class="stack">
      <ColorPicker label="Accent colour" defaultValue="#3b82f6" onValueChange={setColor} />
      <p class="muted" data-log>reported: {color()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { ColorPicker } from "@ui-kit/svelte";

  let color = $state("#3b82f6");

  function changed(value: string): void {
    color = value;
  }
</script>

<div class="stack">
  <ColorPicker label="Accent colour" defaultValue="#3b82f6" onValueChange={changed} />
  <p class="muted" data-log>reported: {color}</p>
</div>
`,
};

TEMPLATES["combobox/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Combobox } from "@ui-kit/vue";

  const options = [
    { value: "apple", label: "Apple" },
    { value: "banana", label: "Banana" },
    { value: "cherry", label: "Cherry" },
    { value: "durian", label: "Durian", disabled: true },
  ];
  const value = ref("banana");

  function changed(next: string): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <Combobox
      label="Fruit"
      default-value="banana"
      :options="options"
      :on-value-change="changed"
    />
    <p class="muted" data-log>value: {{ value }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Combobox } from "@ui-kit/solid";
import type { ListboxOption } from "@ui-kit/core";

const options: readonly ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
  { value: "durian", label: "Durian", disabled: true },
];

/** Uncontrolled: the input text and the selection are the combobox's own. */
export function Example() {
  const [value, setValue] = createSignal("banana");
  return (
    <div class="stack">
      <Combobox label="Fruit" defaultValue="banana" options={options} onValueChange={setValue} />
      <p class="muted" data-log>value: {value()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Combobox } from "@ui-kit/svelte";
  import type { ListboxOption } from "@ui-kit/core";

  const options: readonly ListboxOption[] = [
    { value: "apple", label: "Apple" },
    { value: "banana", label: "Banana" },
    { value: "cherry", label: "Cherry" },
    { value: "durian", label: "Durian", disabled: true },
  ];
  let value = $state("banana");

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <Combobox label="Fruit" defaultValue="banana" {options} onValueChange={changed} />
  <p class="muted" data-log>value: {value}</p>
</div>
`,
};

TEMPLATES["command/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Command } from "@ui-kit/vue";
  import type { CommandGroup } from "@ui-kit/core";

  const open = ref(false);
  const last = ref("nothing run yet");
  const groups: CommandGroup[] = [
    {
      id: "file",
      label: "File",
      items: [
        { id: "new-file", label: "New file", shortcut: "mod+n" },
        { id: "save", label: "Save", shortcut: "mod+s" },
      ],
    },
    {
      id: "edit",
      label: "Edit",
      items: [
        { id: "rename", label: "Rename", keywords: ["title", "name"] },
        { id: "delete", label: "Delete permanently", disabled: true },
      ],
    },
  ];

  function changed(next: boolean): void {
    open.value = next;
  }

  function ran(id: string): void {
    last.value = id;
  }
</script>

<template>
  <div class="stack">
    <button type="button" @click="open = true">Open command palette</button>
    <p class="muted" data-log>last run: {{ last }}</p>
    <Command :open="open" :groups="groups" :on-open-change="changed" :on-run="ran" />
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Command } from "@ui-kit/solid";
import type { CommandGroup } from "@ui-kit/core";

const groups: readonly CommandGroup[] = [
  {
    id: "file",
    label: "File",
    items: [
      { id: "new-file", label: "New file", shortcut: "mod+n" },
      { id: "save", label: "Save", shortcut: "mod+s" },
    ],
  },
  {
    id: "edit",
    label: "Edit",
    items: [
      { id: "rename", label: "Rename", keywords: ["title", "name"] },
      { id: "delete", label: "Delete permanently", disabled: true },
    ],
  },
];

/** Controlled: the host opens the palette and writes the close request back. */
export function Example() {
  const [open, setOpen] = createSignal(false);
  const [last, setLast] = createSignal("nothing run yet");
  return (
    <div class="stack">
      <button type="button" onClick={() => setOpen(true)}>Open command palette</button>
      <p class="muted" data-log>last run: {last()}</p>
      <Command
        open={open()}
        groups={groups}
        onOpenChange={(next) => setOpen(next)}
        onRun={(id) => setLast(id)}
      />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Command } from "@ui-kit/svelte";
  import type { CommandGroup } from "@ui-kit/core";

  const groups: readonly CommandGroup[] = [
    {
      id: "file",
      label: "File",
      items: [
        { id: "new-file", label: "New file", shortcut: "mod+n" },
        { id: "save", label: "Save", shortcut: "mod+s" },
      ],
    },
    {
      id: "edit",
      label: "Edit",
      items: [
        { id: "rename", label: "Rename", keywords: ["title", "name"] },
        { id: "delete", label: "Delete permanently", disabled: true },
      ],
    },
  ];

  let open = $state(false);
  let last = $state("nothing run yet");

  function changed(next: boolean): void {
    open = next;
  }

  function ran(id: string): void {
    last = id;
  }
</script>

<div class="stack">
  <button type="button" onclick={() => (open = true)}>Open command palette</button>
  <p class="muted" data-log>last run: {last}</p>
  <Command {open} {groups} onOpenChange={changed} onRun={ran} />
</div>
`,
};

TEMPLATES["date-input/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { DateInput } from "@ui-kit/vue";

  interface Day {
    year: number;
    month: number;
    day: number;
  }

  const last = ref("2026-03-18");

  function iso(date: Day | undefined): string {
    if (date === undefined) {
      return "nothing selected";
    }
    const month = String(date.month).padStart(2, "0");
    const day = String(date.day).padStart(2, "0");
    return date.year + "-" + month + "-" + day;
  }

  function changed(date: Day | undefined): void {
    last.value = iso(date);
  }
</script>

<template>
  <div class="stack">
    <DateInput
      label="Start date"
      :default-value="{ year: 2026, month: 3, day: 18 }"
      :on-value-change="changed"
    />
    <p class="muted" data-log>reported: {{ last }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { DateInput } from "@ui-kit/solid";
/** A civil date: the shape the calendar and the date fields take. */
interface CivilDate {
  year: number;
  month: number;
  day: number;
}

function iso(date: CivilDate | undefined): string {
  if (date === undefined) {
    return "nothing selected";
  }
  const month = String(date.month).padStart(2, "0");
  const day = String(date.day).padStart(2, "0");
  return date.year + "-" + month + "-" + day;
}

/** Uncontrolled: the field keeps its date, the report is the parsed value. */
export function Example() {
  const [last, setLast] = createSignal("2026-03-18");
  return (
    <div class="stack">
      <DateInput
        label="Start date"
        defaultValue={{ year: 2026, month: 3, day: 18 }}
        onValueChange={(date) => setLast(iso(date))}
      />
      <p class="muted" data-log>reported: {last()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { DateInput } from "@ui-kit/svelte";

  interface Day {
    year: number;
    month: number;
    day: number;
  }

  let last = $state("2026-03-18");

  function iso(date: Day | undefined): string {
    if (date === undefined) {
      return "nothing selected";
    }
    const month = String(date.month).padStart(2, "0");
    const day = String(date.day).padStart(2, "0");
    return date.year + "-" + month + "-" + day;
  }

  function changed(date: Day | undefined): void {
    last = iso(date);
  }
</script>

<div class="stack">
  <DateInput
    label="Start date"
    defaultValue={{ year: 2026, month: 3, day: 18 }}
    onValueChange={changed}
  />
  <p class="muted" data-log>reported: {last}</p>
</div>
`,
};


TEMPLATES["date-picker/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { DatePicker } from "@ui-kit/vue";

  interface Day {
    year: number;
    month: number;
    day: number;
  }

  const last = ref("2026-03-18");

  function iso(date: Day | undefined): string {
    if (date === undefined) {
      return "nothing selected";
    }
    const month = String(date.month).padStart(2, "0");
    const day = String(date.day).padStart(2, "0");
    return date.year + "-" + month + "-" + day;
  }

  function changed(date: Day | undefined): void {
    last.value = iso(date);
  }
</script>

<template>
  <div class="stack">
    <DatePicker
      label="Start date"
      :default-value="{ year: 2026, month: 3, day: 18 }"
      :on-value-change="changed"
    />
    <p class="muted" data-log>reported: {{ last }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { DatePicker } from "@ui-kit/solid";
/** A civil date: the shape the calendar and the date fields take. */
interface CivilDate {
  year: number;
  month: number;
  day: number;
}

function iso(date: CivilDate | undefined): string {
  if (date === undefined) {
    return "nothing selected";
  }
  const month = String(date.month).padStart(2, "0");
  const day = String(date.day).padStart(2, "0");
  return date.year + "-" + month + "-" + day;
}

/** Uncontrolled: the panel and the field share the picker's own date. */
export function Example() {
  const [last, setLast] = createSignal("2026-03-18");
  return (
    <div class="stack">
      <DatePicker
        label="Start date"
        defaultValue={{ year: 2026, month: 3, day: 18 }}
        onValueChange={(date) => setLast(iso(date))}
      />
      <p class="muted" data-log>reported: {last()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { DatePicker } from "@ui-kit/svelte";

  interface Day {
    year: number;
    month: number;
    day: number;
  }

  let last = $state("2026-03-18");

  function iso(date: Day | undefined): string {
    if (date === undefined) {
      return "nothing selected";
    }
    const month = String(date.month).padStart(2, "0");
    const day = String(date.day).padStart(2, "0");
    return date.year + "-" + month + "-" + day;
  }

  function changed(date: Day | undefined): void {
    last = iso(date);
  }
</script>

<div class="stack">
  <DatePicker
    label="Start date"
    defaultValue={{ year: 2026, month: 3, day: 18 }}
    onValueChange={changed}
  />
  <p class="muted" data-log>reported: {last}</p>
</div>
`,
};

TEMPLATES["drawer/right"] = {
  // The panel body is description children, including its own close button.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Drawer } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const open = ref(false);
  const log = ref("nothing has happened yet");

  const body: Child[] = [
    {
      tag: "p",
      children: ["The width comes from size, so this panel is 320px wide on any screen."],
    },
    {
      tag: "button",
      attrs: { type: "button" },
      on: { click: () => (open.value = false) },
      children: ["Close drawer"],
    },
  ];

  function changed(next: boolean, reason: string): void {
    open.value = next;
    log.value = "onOpenChange(" + next + ", " + reason + ")";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="open = true">Open right drawer</button>
    </div>
    <Drawer
      :open="open"
      side="right"
      :size="320"
      label="Filters"
      description="Narrow the list without leaving it."
      :children="body"
      :on-open-change="changed"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Drawer } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

/** Controlled: the host owns open, and the body's own button asks to close. */
export function Example() {
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("nothing has happened yet");
  const body: Child[] = [
    {
      tag: "p",
      children: ["The width comes from size, so this panel is 320px wide on any screen."],
    },
    {
      tag: "button",
      attrs: { type: "button" },
      on: { click: () => setOpen(false) },
      children: ["Close drawer"],
    },
  ];
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => setOpen(true)}>Open right drawer</button>
      </div>
      <Drawer
        open={open()}
        side="right"
        size={320}
        label="Filters"
        description="Narrow the list without leaving it."
        children={body}
        onOpenChange={(next, reason) => {
          setOpen(next);
          setLog("onOpenChange(" + next + ", " + reason + ")");
        }}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Drawer } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  let open = $state(false);
  let log = $state("nothing has happened yet");

  const body: Child[] = [
    {
      tag: "p",
      children: ["The width comes from size, so this panel is 320px wide on any screen."],
    },
    {
      tag: "button",
      attrs: { type: "button" },
      on: { click: () => (open = false) },
      children: ["Close drawer"],
    },
  ];

  function changed(next: boolean, reason: string): void {
    open = next;
    log = "onOpenChange(" + next + ", " + reason + ")";
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={() => (open = true)}>Open right drawer</button>
  </div>
  <Drawer
    {open}
    side="right"
    size={320}
    label="Filters"
    description="Narrow the list without leaving it."
    children={body}
    onOpenChange={changed}
  />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["field/basic"] = {
  // The control is host content, passed as description children like React does.
  vue: `<script setup lang="ts">
  import { Field } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const control: Child[] = [
    {
      tag: "input",
      attrs: {
        type: "email",
        id: "account-email",
        name: "email",
        autocomplete: "email",
        required: true,
        "aria-describedby": "account-email-hint",
      },
    },
  ];
</script>

<template>
  <Field
    id="account-email"
    label="Email"
    hint="We use it for sign-in only."
    required
    :children="control"
  />
</template>
`,
  solid: `import { Field } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const control: Child[] = [
  {
    tag: "input",
    attrs: {
      type: "email",
      id: "account-email",
      name: "email",
      autocomplete: "email",
      required: true,
      "aria-describedby": "account-email-hint",
    },
  },
];

/** The field names and describes a control the host owns. */
export function Example() {
  return (
    <Field
      id="account-email"
      label="Email"
      hint="We use it for sign-in only."
      required
      children={control}
    />
  );
}
`,
  svelte: `<script lang="ts">
  import { Field } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const control: Child[] = [
    {
      tag: "input",
      attrs: {
        type: "email",
        id: "account-email",
        name: "email",
        autocomplete: "email",
        required: true,
        "aria-describedby": "account-email-hint",
      },
    },
  ];
</script>

<Field
  id="account-email"
  label="Email"
  hint="We use it for sign-in only."
  required
  children={control}
/>
`,
};

TEMPLATES["file-input/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { FileInput } from "@ui-kit/vue";

  const log = ref("no files chosen");

  function chosen(files: File[]): void {
    log.value = files.length === 0 ? "no files chosen" : files.map((file) => file.name).join(", ");
  }

  function rejected(file: File, reason: string): void {
    log.value = file.name + " refused: " + reason;
  }
</script>

<template>
  <div class="stack">
    <FileInput label="Attachment" :on-files-change="chosen" :on-reject="rejected" />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { FileInput } from "@ui-kit/solid";

/** Uncontrolled: choosing or dropping files is reported, refusals included. */
export function Example() {
  const [log, setLog] = createSignal("no files chosen");
  return (
    <div class="stack">
      <FileInput
        label="Attachment"
        onFilesChange={(files) =>
          setLog(files.length === 0 ? "no files chosen" : files.map((file) => file.name).join(", "))
        }
        onReject={(rejected) =>
          setLog(
            rejected.map((item) => item.file.name + " refused: " + item.reasons.join(", ")).join("; "),
          )
        }
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { FileInput } from "@ui-kit/svelte";

  let log = $state("no files chosen");

  function chosen(files: File[]): void {
    log = files.length === 0 ? "no files chosen" : files.map((file) => file.name).join(", ");
  }

  function rejected(items: readonly { file: File; reasons: readonly string[] }[]): void {
    log = items.map((item) => item.file.name + " refused: " + item.reasons.join(", ")).join("; ");
  }
</script>

<div class="stack">
  <FileInput label="Attachment" onFilesChange={chosen} onReject={rejected} />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["file-input/constraints"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { FileInput } from "@ui-kit/vue";
  import { formatFileSize } from "@ui-kit/core";

  const log = ref("nothing chosen yet");

  function describe(files: readonly File[]): string {
    return files.length === 0
      ? "nothing chosen yet"
      : files.map((file) => file.name + " (" + formatFileSize(file.size) + ")").join(", ");
  }

  function chosen(files: File[]): void {
    log.value = describe(files);
  }

  function rejected(items: readonly { file: File; reasons: readonly string[] }[]): void {
    log.value = items
      .map((item) => item.file.name + " refused (" + formatFileSize(item.file.size) + "): " + item.reasons.join(", "))
      .join("; ");
  }
</script>

<template>
  <div class="stack">
    <FileInput
      label="Screenshot"
      accept=".png,.jpg,.jpeg,image/webp"
      :max-size="150000"
      :on-files-change="chosen"
      :on-reject="rejected"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { FileInput } from "@ui-kit/solid";
import { formatFileSize } from "@ui-kit/core";

function describe(files: readonly File[]): string {
  return files.length === 0
    ? "nothing chosen yet"
    : files.map((file) => file.name + " (" + formatFileSize(file.size) + ")").join(", ");
}

/** accept and maxSize are one rule for the picker and the drop zone alike. */
export function Example() {
  const [log, setLog] = createSignal("nothing chosen yet");
  return (
    <div class="stack">
      <FileInput
        label="Screenshot"
        accept=".png,.jpg,.jpeg,image/webp"
        maxSize={150000}
        onFilesChange={(files) => setLog(describe(files))}
        onReject={(rejected) =>
          setLog(
            rejected
              .map(
                (item) =>
                  item.file.name +
                  " refused (" +
                  formatFileSize(item.file.size) +
                  "): " +
                  item.reasons.join(", "),
              )
              .join("; "),
          )
        }
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { FileInput } from "@ui-kit/svelte";
  import { formatFileSize } from "@ui-kit/core";

  let log = $state("nothing chosen yet");

  function describe(files: readonly File[]): string {
    return files.length === 0
      ? "nothing chosen yet"
      : files.map((file) => file.name + " (" + formatFileSize(file.size) + ")").join(", ");
  }

  function chosen(files: File[]): void {
    log = describe(files);
  }

  function rejected(file: File, reason: string): void {
    log = file.name + " refused (" + formatFileSize(file.size) + "): " + reason;
  }
</script>

<div class="stack">
  <FileInput
    label="Screenshot"
    accept=".png,.jpg,.jpeg,image/webp"
    maxSize={150000}
    onFilesChange={chosen}
    onReject={rejected}
  />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["file-input/multiple-dropzone"] = {
  // The React variant also clears the selection through the instance api; no
  // adapter exposes the api, so the port keeps multiple and dropzone and drops
  // the api-clear button.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { FileInput } from "@ui-kit/vue";

  const log = ref("no files chosen");

  function chosen(files: File[]): void {
    log.value = files.length === 0 ? "no files chosen" : files.map((file) => file.name).join(", ");
  }
</script>

<template>
  <div class="stack">
    <FileInput label="Evidence" multiple dropzone :on-files-change="chosen" />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { FileInput } from "@ui-kit/solid";

/** multiple keeps every accepted file; dropzone adds the drag target. */
export function Example() {
  const [log, setLog] = createSignal("no files chosen");
  return (
    <div class="stack">
      <FileInput
        label="Evidence"
        multiple
        dropzone
        onFilesChange={(files) =>
          setLog(files.length === 0 ? "no files chosen" : files.map((file) => file.name).join(", "))
        }
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { FileInput } from "@ui-kit/svelte";

  let log = $state("no files chosen");

  function chosen(files: File[]): void {
    log = files.length === 0 ? "no files chosen" : files.map((file) => file.name).join(", ");
  }
</script>

<div class="stack">
  <FileInput label="Evidence" multiple dropzone onFilesChange={chosen} />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["file-input/disabled"] = {
  vue: `<script setup lang="ts">
  import { FileInput } from "@ui-kit/vue";

  function chosen(): void {
    // Refused before this can run; kept here so the callback is a real one.
  }
</script>

<template>
  <FileInput label="Read-only receipt" disabled dropzone :on-files-change="chosen" />
</template>
`,
  solid: `import { FileInput } from "@ui-kit/solid";

/** disabled refuses the picker and drops; the control renders the same. */
export function Example() {
  return (
    <FileInput label="Read-only receipt" disabled dropzone onFilesChange={() => {}} />
  );
}
`,
  svelte: `<script lang="ts">
  import { FileInput } from "@ui-kit/svelte";

  function chosen(): void {
    // Refused before this can run; kept here so the callback is a real one.
  }
</script>

<FileInput label="Read-only receipt" disabled dropzone onFilesChange={chosen} />
`,
};

TEMPLATES["hover-card/basic"] = {
  // The React variant opens through the instance api on pointer handlers; no
  // adapter exposes the api, so the port is the controlled form: the trigger's
  // own pointer events own open.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { HoverCard } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);
  const preview: Child[] = [
    { tag: "strong", children: ["Ada Lovelace"] },
    { tag: "p", children: ["Mathematician"] },
    { tag: "p", children: ["Wrote the first published algorithm intended for a machine."] },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(next: boolean): void {
    open.value = next;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button
        ref="trigger"
        type="button"
        @pointerenter="open = true"
        @pointerleave="open = false"
      >
        Ada Lovelace
      </button>
    </div>
    <HoverCard
      :open="open"
      :anchor="anchor"
      label="Ada Lovelace"
      :children="preview"
      :on-open-change="changed"
    />
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { HoverCard } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const preview: Child[] = [
  { tag: "strong", children: ["Ada Lovelace"] },
  { tag: "p", children: ["Mathematician"] },
  { tag: "p", children: ["Wrote the first published algorithm intended for a machine."] },
];

/** Controlled: the trigger's pointer events own open, the card reports the rest. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  return (
    <div class="stack">
      <div class="row">
        <button
          ref={trigger}
          type="button"
          onPointerEnter={() => setOpen(true)}
          onPointerLeave={() => setOpen(false)}
        >
          Ada Lovelace
        </button>
      </div>
      <HoverCard
        open={open()}
        anchor={() => trigger}
        label="Ada Lovelace"
        children={preview}
        onOpenChange={(next) => setOpen(next)}
      />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { HoverCard } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const preview: Child[] = [
    { tag: "strong", children: ["Ada Lovelace"] },
    { tag: "p", children: ["Mathematician"] },
    { tag: "p", children: ["Wrote the first published algorithm intended for a machine."] },
  ];

  let trigger: HTMLButtonElement;
  let open = $state(false);

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="stack">
  <div class="row">
    <button
      bind:this={trigger}
      type="button"
      onpointerenter={() => (open = true)}
      onpointerleave={() => (open = false)}
    >
      Ada Lovelace
    </button>
  </div>
  <HoverCard
    {open}
    anchor={() => trigger}
    label="Ada Lovelace"
    children={preview}
    onOpenChange={changed}
  />
</div>
`,
};

TEMPLATES["hover-card/controlled"] = {
  // Same api-to-controlled adaptation as hover-card/basic: the host writes open.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { HoverCard } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);
  const preview: Child[] = [
    { tag: "strong", children: ["Grace Hopper"] },
    { tag: "p", children: ["Rear admiral, compiler pioneer"] },
    { tag: "p", children: ["Popularised the term debugging after a moth in a relay."] },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(next: boolean): void {
    open.value = next;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button
        ref="trigger"
        type="button"
        @pointerenter="open = true"
        @pointerleave="open = false"
      >
        Grace Hopper
      </button>
    </div>
    <HoverCard
      :open="open"
      :anchor="anchor"
      label="Grace Hopper"
      :children="preview"
      :on-open-change="changed"
    />
    <p class="muted" data-log>{{ open ? "open (host owns the value)" : "closed (host owns the value)" }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { HoverCard } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const preview: Child[] = [
  { tag: "strong", children: ["Grace Hopper"] },
  { tag: "p", children: ["Rear admiral, compiler pioneer"] },
  { tag: "p", children: ["Popularised the term debugging after a moth in a relay."] },
];

/** Controlled: the pointer handlers ask, the host's open is the only truth. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  return (
    <div class="stack">
      <div class="row">
        <button
          ref={trigger}
          type="button"
          onPointerEnter={() => setOpen(true)}
          onPointerLeave={() => setOpen(false)}
        >
          Grace Hopper
        </button>
      </div>
      <HoverCard
        open={open()}
        onOpenChange={setOpen}
        anchor={() => trigger}
        label="Grace Hopper"
        children={preview}
      />
      <p class="muted" data-log>{open() ? "open (host owns the value)" : "closed (host owns the value)"}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { HoverCard } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  let trigger = $state<HTMLButtonElement | undefined>(undefined);
  let open = $state(false);
  const preview: Child[] = [
    { tag: "strong", children: ["Grace Hopper"] },
    { tag: "p", children: ["Rear admiral, compiler pioneer"] },
    { tag: "p", children: ["Popularised the term debugging after a moth in a relay."] },
  ];

  function anchor(): Element | undefined {
    return trigger;
  }

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="stack">
  <div class="row">
    <button
      bind:this={trigger}
      type="button"
      onpointerenter={() => (open = true)}
      onpointerleave={() => (open = false)}
    >
      Grace Hopper
    </button>
  </div>
  <HoverCard {open} anchor={anchor} label="Grace Hopper" children={preview} onOpenChange={changed} />
  <p class="muted" data-log>{open ? "open (host owns the value)" : "closed (host owns the value)"}</p>
</div>
`,
};

TEMPLATES["hover-card/focus"] = {
  // Same api-to-controlled adaptation; focus and blur join the pointer pair.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { HoverCard } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);
  const log = ref("not shown yet");
  const preview: Child[] = [
    { tag: "strong", children: ["Preview by focus"] },
    { tag: "p", children: ["No focus is moved"] },
    { tag: "p", children: ["Tab away and the card goes with it."] },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(next: boolean): void {
    open.value = next;
    log.value = next ? "opened" : "closed";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button
        ref="trigger"
        type="button"
        @pointerenter="open = true"
        @pointerleave="open = false"
        @focus="open = true"
        @blur="open = false"
      >
        Keyboard-reachable trigger
      </button>
    </div>
    <HoverCard
      :open="open"
      :anchor="anchor"
      :open-delay="0"
      :close-delay="0"
      label="Preview"
      :children="preview"
      :on-open-change="changed"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { HoverCard } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const preview: Child[] = [
  { tag: "strong", children: ["Preview by focus"] },
  { tag: "p", children: ["No focus is moved"] },
  { tag: "p", children: ["Tab away and the card goes with it."] },
];

/** Focus shows the card too; Escape still closes it and focus never moves in. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("not shown yet");
  return (
    <div class="stack">
      <div class="row">
        <button
          ref={trigger}
          type="button"
          onPointerEnter={() => setOpen(true)}
          onPointerLeave={() => setOpen(false)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
        >
          Keyboard-reachable trigger
        </button>
      </div>
      <HoverCard
        open={open()}
        onOpenChange={(next) => {
          setOpen(next);
          setLog(next ? "opened" : "closed");
        }}
        anchor={() => trigger}
        openDelay={0}
        closeDelay={0}
        label="Preview"
        children={preview}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { HoverCard } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  let trigger = $state<HTMLButtonElement | undefined>(undefined);
  let open = $state(false);
  let log = $state("not shown yet");
  const preview: Child[] = [
    { tag: "strong", children: ["Preview by focus"] },
    { tag: "p", children: ["No focus is moved"] },
    { tag: "p", children: ["Tab away and the card goes with it."] },
  ];

  function anchor(): Element | undefined {
    return trigger;
  }

  function changed(next: boolean): void {
    open = next;
    log = next ? "opened" : "closed";
  }
</script>

<div class="stack">
  <div class="row">
    <button
      bind:this={trigger}
      type="button"
      onpointerenter={() => (open = true)}
      onpointerleave={() => (open = false)}
      onfocus={() => (open = true)}
      onblur={() => (open = false)}
    >
      Keyboard-reachable trigger
    </button>
  </div>
  <HoverCard
    {open}
    anchor={anchor}
    openDelay={0}
    closeDelay={0}
    label="Preview"
    children={preview}
    onOpenChange={changed}
  />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["hover-card/placement"] = {
  // Same api-to-controlled adaptation; placement is the only new prop.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { HoverCard } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);
  const preview: Child[] = [
    { tag: "strong", children: ["Prefers top"] },
    { tag: "p", children: ['placement="top"'] },
    { tag: "p", children: ["It flips to the bottom when there is not enough room above."] },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(next: boolean): void {
    open.value = next;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button
        ref="trigger"
        type="button"
        @pointerenter="open = true"
        @pointerleave="open = false"
      >
        Placed above
      </button>
    </div>
    <HoverCard
      :open="open"
      :anchor="anchor"
      placement="top"
      label="Placed above"
      :children="preview"
      :on-open-change="changed"
    />
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { HoverCard } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const preview: Child[] = [
  { tag: "strong", children: ["Prefers top"] },
  { tag: "p", children: ['placement="top"'] },
  { tag: "p", children: ["It flips to the bottom when there is not enough room above."] },
];

/** placement is a preference; the engine flips when the side has no room. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  return (
    <div class="stack">
      <div class="row">
        <button
          ref={trigger}
          type="button"
          onPointerEnter={() => setOpen(true)}
          onPointerLeave={() => setOpen(false)}
        >
          Placed above
        </button>
      </div>
      <HoverCard
        open={open()}
        onOpenChange={setOpen}
        anchor={() => trigger}
        placement="top"
        label="Placed above"
        children={preview}
      />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { HoverCard } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  let trigger = $state<HTMLButtonElement | undefined>(undefined);
  let open = $state(false);
  const preview: Child[] = [
    { tag: "strong", children: ["Prefers top"] },
    { tag: "p", children: ['placement="top"'] },
    { tag: "p", children: ["It flips to the bottom when there is not enough room above."] },
  ];

  function anchor(): Element | undefined {
    return trigger;
  }

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="stack">
  <div class="row">
    <button
      bind:this={trigger}
      type="button"
      onpointerenter={() => (open = true)}
      onpointerleave={() => (open = false)}
    >
      Placed above
    </button>
  </div>
  <HoverCard {open} anchor={anchor} placement="top" label="Placed above" children={preview} onOpenChange={changed} />
</div>
`,
};

TEMPLATES["image-cropper/basic"] = {
  // The React variant resets through the instance api, which no adapter exposes.
  // The port keeps the cropper uncontrolled and reports every crop change; the
  // api-driven reset button is the one behaviour it cannot reproduce.
  vue: `<script setup lang="ts">
  import { onMounted, ref } from "vue";
  import { ImageCropper } from "@ui-kit/vue";

  // A data-URI photograph so the example runs offline, as in the React variant.
  const photo =
    "data:image/svg+xml," +
    encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 480 360'>" +
        "<rect width='480' height='360' fill='#2f6fb3'/>" +
        "<circle cx='330' cy='130' r='52' fill='#ffe7b0'/>" +
        "<rect y='250' width='480' height='110' fill='#1d2a33'/>" +
        "</svg>",
    );
  const log = ref("no change yet");
  let ready = false;

  onMounted(() => {
    ready = true;
  });

  function changed(change: { zoom: number; crop: { width: number; height: number } }): void {
    if (ready) {
      log.value =
        "zoom " + change.zoom.toFixed(2) + ", crop " +
        Math.round(change.crop.width) + "x" + Math.round(change.crop.height);
    }
  }
</script>

<template>
  <div class="stack">
    <ImageCropper :src="photo" :aspect="1" label="Portrait crop" :on-crop-change="changed" />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal, onMount } from "solid-js";
import { ImageCropper } from "@ui-kit/solid";

// A data-URI photograph so the example runs offline, as in the React variant.
const photo =
  "data:image/svg+xml," +
  encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 480 360'>" +
      "<rect width='480' height='360' fill='#2f6fb3'/>" +
      "<circle cx='330' cy='130' r='52' fill='#ffe7b0'/>" +
      "<rect y='250' width='480' height='110' fill='#1d2a33'/>" +
      "</svg>",
  );

/** Uncontrolled: every pan, zoom and drag is reported as a crop change. */
export function Example() {
  const [log, setLog] = createSignal("no change yet");
  let ready = false;
  onMount(() => {
    ready = true;
  });
  return (
    <div class="stack">
      <ImageCropper
        src={photo}
        aspect={1}
        label="Portrait crop"
        onCropChange={(change) => {
          if (ready) {
            setLog(
              "zoom " + change.zoom.toFixed(2) + ", crop " +
                Math.round(change.crop.width) + "x" + Math.round(change.crop.height),
            );
          }
        }}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { onMount } from "svelte";
  import { ImageCropper } from "@ui-kit/svelte";

  // A data-URI photograph so the example runs offline, as in the React variant.
  const photo =
    "data:image/svg+xml," +
    encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 480 360'>" +
        "<rect width='480' height='360' fill='#2f6fb3'/>" +
        "<circle cx='330' cy='130' r='52' fill='#ffe7b0'/>" +
        "<rect y='250' width='480' height='110' fill='#1d2a33'/>" +
        "</svg>",
    );
  let log = $state("no change yet");
  let ready = false;

  onMount(() => {
    ready = true;
  });

  function changed(change: { zoom: number; crop: { width: number; height: number } }): void {
    if (ready) {
      log =
        "zoom " + change.zoom.toFixed(2) + ", crop " +
        Math.round(change.crop.width) + "x" + Math.round(change.crop.height);
    }
  }
</script>

<div class="stack">
  <ImageCropper src={photo} aspect={1} label="Portrait crop" onCropChange={changed} />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["field/invalid"] = {
  // Both hint and error render, so describedBy names both, hint first. The
  // control carries aria-invalid itself; the field's data-invalid is styling.
  vue: `<script setup lang="ts">
  import { computed, ref } from "vue";
  import { Field } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const value = ref("4242");
  const invalid = computed(() => value.value.length < 16);

  const children = computed<Child[]>(() => [
    {
      tag: "input",
      attrs: {
        id: "card-number",
        name: "card-number",
        inputmode: "numeric",
        autocomplete: "cc-number",
        "aria-invalid": invalid.value ? "true" : undefined,
        "aria-describedby": invalid.value
          ? "card-number-hint card-number-error"
          : "card-number-hint",
      },
      on: {
        input: (event) => {
          if (event.target instanceof HTMLInputElement) {
            value.value = event.target.value;
          }
        },
      },
    },
  ]);
</script>

<template>
  <Field
    id="card-number"
    label="Card number"
    hint="16 digits, no spaces."
    :error="invalid ? 'That is not 16 digits.' : ''"
    :invalid="invalid"
    :children="children"
  />
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Field } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

/** Error beside a hint: describedBy names both, hint first. */
export function Example() {
  const [value, setValue] = createSignal("4242");
  const invalid = () => value().length < 16;
  const control = (): Child[] => [
    {
      tag: "input",
      attrs: {
        id: "card-number",
        name: "card-number",
        inputmode: "numeric",
        autocomplete: "cc-number",
        "aria-invalid": invalid() ? "true" : undefined,
        "aria-describedby": invalid()
          ? "card-number-hint card-number-error"
          : "card-number-hint",
      },
      on: {
        input: (event) => {
          if (event.target instanceof HTMLInputElement) {
            setValue(event.target.value);
          }
        },
      },
    },
  ];
  return (
    <Field
      id="card-number"
      label="Card number"
      hint="16 digits, no spaces."
      error={invalid() ? "That is not 16 digits." : ""}
      invalid={invalid()}
      children={control()}
    />
  );
}
`,
  svelte: `<script lang="ts">
  import { Field } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  let value = $state("4242");
  const invalid = $derived(value.length < 16);

  const children = $derived<Child[]>([
    {
      tag: "input",
      attrs: {
        id: "card-number",
        name: "card-number",
        inputmode: "numeric",
        autocomplete: "cc-number",
        "aria-invalid": invalid ? "true" : undefined,
        "aria-describedby": invalid
          ? "card-number-hint card-number-error"
          : "card-number-hint",
      },
      on: {
        input: (event) => {
          if (event.target instanceof HTMLInputElement) {
            value = event.target.value;
          }
        },
      },
    },
  ]);
</script>

<Field
  id="card-number"
  label="Card number"
  hint="16 digits, no spaces."
  error={invalid ? "That is not 16 digits." : ""}
  {invalid}
  {children}
/>
`,
};

TEMPLATES["field/disabled"] = {
  // The field marks itself disabled and swallows caption clicks, but the
  // control is still the host's to disable — shown together here.
  vue: `<script setup lang="ts">
  import { Field } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const control: Child[] = [
    {
      tag: "input",
      attrs: {
        id: "workspace-name",
        value: "acme",
        readonly: true,
        disabled: true,
        "aria-describedby": "workspace-name-hint",
      },
    },
  ];
</script>

<template>
  <Field
    id="workspace-name"
    label="Workspace name"
    hint="Read-only for the free plan."
    disabled
    :children="control"
  />
</template>
`,
  solid: `import { Field } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const control: Child[] = [
  {
    tag: "input",
    attrs: {
      id: "workspace-name",
      value: "acme",
      readonly: true,
      disabled: true,
      "aria-describedby": "workspace-name-hint",
    },
  },
];

/** The field disables its caption; the control is the host's to disable too. */
export function Example() {
  return (
    <Field
      id="workspace-name"
      label="Workspace name"
      hint="Read-only for the free plan."
      disabled
      children={control}
    />
  );
}
`,
  svelte: `<script lang="ts">
  import { Field } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const control: Child[] = [
    {
      tag: "input",
      attrs: {
        id: "workspace-name",
        value: "acme",
        readonly: true,
        disabled: true,
        "aria-describedby": "workspace-name-hint",
      },
    },
  ];
</script>

<Field
  id="workspace-name"
  label="Workspace name"
  hint="Read-only for the free plan."
  disabled
  children={control}
/>
`,
};

TEMPLATES["label/basic"] = {
  vue: `<script setup lang="ts">
  import { Input, Label } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Label label="Email address" for="label-basic-email" />
    <Input id="label-basic-email" type="email" placeholder="you@example.com" />
  </div>
</template>
`,
  solid: `import { Input, Label } from "@ui-kit/solid";

/** The label names a control the host places; both use one id. */
export function Example() {
  return (
    <div class="stack">
      <Label label="Email address" for="label-basic-email" />
      <Input id="label-basic-email" type="email" placeholder="you@example.com" />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Input, Label } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Label label="Email address" for="label-basic-email" />
  <Input id="label-basic-email" type="email" placeholder="you@example.com" />
</div>
`,
};

TEMPLATES["label/required"] = {
  vue: `<script setup lang="ts">
  import { Input, Label } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Label label="Full name" for="label-required-name" required />
    <Input id="label-required-name" required autocomplete="name" />
    <p class="muted">The marker is visual only; the control carries required.</p>
  </div>
</template>
`,
  solid: `import { Input, Label } from "@ui-kit/solid";

/** required marks the control; the label only draws the marker. */
export function Example() {
  return (
    <div class="stack">
      <Label label="Full name" for="label-required-name" required />
      <Input id="label-required-name" required autocomplete="name" />
      <p class="muted">The marker is visual only; the control carries required.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Input, Label } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Label label="Full name" for="label-required-name" required />
  <Input id="label-required-name" required autocomplete="name" />
  <p class="muted">The marker is visual only; the control carries required.</p>
</div>
`,
};

TEMPLATES["label/disabled"] = {
  vue: `<script setup lang="ts">
  import { Input, Label } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Label label="Account number" for="label-disabled-account" disabled />
    <Input id="label-disabled-account" default-value="GB29 NWBK 6016 1331" disabled />
  </div>
</template>
`,
  solid: `import { Input, Label } from "@ui-kit/solid";

/** The label swallows its click so the words cannot reach a disabled control. */
export function Example() {
  return (
    <div class="stack">
      <Label label="Account number" for="label-disabled-account" disabled />
      <Input id="label-disabled-account" defaultValue="GB29 NWBK 6016 1331" disabled />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Input, Label } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Label label="Account number" for="label-disabled-account" disabled />
  <Input id="label-disabled-account" defaultValue="GB29 NWBK 6016 1331" disabled />
</div>
`,
};

TEMPLATES["listbox/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Listbox } from "@ui-kit/vue";

  const options = [
    { value: "apple", label: "Apple" },
    { value: "pear", label: "Pear" },
    { value: "plum", label: "Plum" },
    { value: "peach", label: "Peach" },
  ];
  const value = ref("nothing selected");

  function changed(next: string | string[] | undefined): void {
    if (next === undefined) {
      value.value = "nothing selected";
    } else if (Array.isArray(next)) {
      value.value = next.length === 0 ? "nothing selected" : next.join(", ");
    } else {
      value.value = next;
    }
  }
</script>

<template>
  <div class="stack">
    <Listbox label="Fruit" :options="options" :on-value-change="changed" />
    <p data-log class="muted">{{ value }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Listbox } from "@ui-kit/solid";
import type { ListboxOption } from "@ui-kit/core";

const options: readonly ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "pear", label: "Pear" },
  { value: "plum", label: "Plum" },
  { value: "peach", label: "Peach" },
];

/** Uncontrolled: the listbox keeps the selection and every choice is reported. */
export function Example() {
  const [value, setValue] = createSignal("nothing selected");
  return (
    <div class="stack">
      <Listbox
        label="Fruit"
        options={options}
        onValueChange={(next) => {
          if (Array.isArray(next)) {
            setValue(next.length === 0 ? "nothing selected" : next.join(", "));
          } else {
            setValue(next === undefined ? "nothing selected" : next);
          }
        }}
      />
      <p data-log class="muted">{value()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Listbox } from "@ui-kit/svelte";

  const options = [
    { value: "apple", label: "Apple" },
    { value: "pear", label: "Pear" },
    { value: "plum", label: "Plum" },
    { value: "peach", label: "Peach" },
  ];
  let value = $state("nothing selected");

  function changed(next: string | string[] | undefined): void {
    if (next === undefined) {
      value = "nothing selected";
    } else if (Array.isArray(next)) {
      value = next.length === 0 ? "nothing selected" : next.join(", ");
    } else {
      value = next;
    }
  }
</script>

<div class="stack">
  <Listbox label="Fruit" {options} onValueChange={changed} />
  <p data-log class="muted">{value}</p>
</div>
`,
};

TEMPLATES["menubar/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Menubar } from "@ui-kit/vue";

  const items = [
    { value: "file", label: "File" },
    { value: "edit", label: "Edit" },
    { value: "view", label: "View" },
  ];
  const expanded = ref("");
  const log = ref("nothing reported yet");

  function opened(value: string): void {
    expanded.value = value;
    log.value = "open requested: " + value;
  }

  function closed(): void {
    expanded.value = "";
    log.value = "close requested";
  }
</script>

<template>
  <div class="stack">
    <Menubar
      label="Editor"
      :items="items"
      :expanded="expanded"
      :on-menu-open="opened"
      :on-menu-close="closed"
    />
    <p data-log class="muted">{{ log }}</p>
    <p class="muted">expanded: {{ expanded === "" ? "none" : expanded }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Menubar } from "@ui-kit/solid";
import type { MenubarItem } from "@ui-kit/core";

const items: readonly MenubarItem[] = [
  { value: "file", label: "File" },
  { value: "edit", label: "Edit" },
  { value: "view", label: "View" },
];

/** The bar reports intent; the host owns which menu the popup shows. */
export function Example() {
  const [expanded, setExpanded] = createSignal("");
  const [log, setLog] = createSignal("nothing reported yet");
  return (
    <div class="stack">
      <Menubar
        label="Editor"
        items={items}
        expanded={expanded()}
        onMenuOpen={(value) => {
          setExpanded(value);
          setLog("open requested: " + value);
        }}
        onMenuClose={() => {
          setExpanded("");
          setLog("close requested");
        }}
      />
      <p data-log class="muted">{log()}</p>
      <p class="muted">expanded: {expanded() === "" ? "none" : expanded()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Menubar } from "@ui-kit/svelte";

  const items = [
    { value: "file", label: "File" },
    { value: "edit", label: "Edit" },
    { value: "view", label: "View" },
  ];
  let expanded = $state("");
  let log = $state("nothing reported yet");

  function opened(value: string): void {
    expanded = value;
    log = "open requested: " + value;
  }

  function closed(): void {
    expanded = "";
    log = "close requested";
  }
</script>

<div class="stack">
  <Menubar label="Editor" {items} {expanded} onMenuOpen={opened} onMenuClose={closed} />
  <p data-log class="muted">{log}</p>
  <p class="muted">expanded: {expanded === "" ? "none" : expanded}</p>
</div>
`,
};

TEMPLATES["meter/basic"] = {
  vue: `<script setup lang="ts">
  import { Meter } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Meter :value="62" label="Disk used" value-text="62 percent" />
    <p class="muted">62 of 100</p>
  </div>
</template>
`,
  solid: `import { Meter } from "@ui-kit/solid";

/** valueText wins over the number when the meter is announced. */
export function Example() {
  return (
    <div class="stack">
      <Meter value={62} label="Disk used" valueText="62 percent" />
      <p class="muted">62 of 100</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Meter } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Meter value={62} label="Disk used" valueText="62 percent" />
  <p class="muted">62 of 100</p>
</div>
`,
};

TEMPLATES["meter/thresholds"] = {
  // The state is computed with the HTML <meter> rules: optimal where the
  // optimum lives, critical opposite it, suboptimal between.
  vue: `<script setup lang="ts">
  import { Meter } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Meter :value="90" :low="20" :high="80" :optimum="10" label="Response time" value-text="90 ms" />
    <p class="muted">Optimum below low: 90 is in the high region, so critical.</p>
    <Meter :value="90" :low="20" :high="80" :optimum="50" label="Stock level" value-text="90 units" />
    <p class="muted">Optimum in the middle: 90 is outside the middle, so critical too.</p>
    <Meter :value="90" :low="20" :high="80" :optimum="95" label="Capacity" value-text="90 percent" />
    <p class="muted">Optimum above high: 90 is in the high region, so optimal.</p>
  </div>
</template>
`,
  solid: `import { Meter } from "@ui-kit/solid";

/** Same value, three optimum placements: the state follows the HTML rules. */
export function Example() {
  return (
    <div class="stack">
      <Meter value={90} low={20} high={80} optimum={10} label="Response time" valueText="90 ms" />
      <p class="muted">Optimum below low: 90 is in the high region, so critical.</p>
      <Meter value={90} low={20} high={80} optimum={50} label="Stock level" valueText="90 units" />
      <p class="muted">Optimum in the middle: 90 is outside the middle, so critical too.</p>
      <Meter value={90} low={20} high={80} optimum={95} label="Capacity" valueText="90 percent" />
      <p class="muted">Optimum above high: 90 is in the high region, so optimal.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Meter } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Meter value={90} low={20} high={80} optimum={10} label="Response time" valueText="90 ms" />
  <p class="muted">Optimum below low: 90 is in the high region, so critical.</p>
  <Meter value={90} low={20} high={80} optimum={50} label="Stock level" valueText="90 units" />
  <p class="muted">Optimum in the middle: 90 is outside the middle, so critical too.</p>
  <Meter value={90} low={20} high={80} optimum={95} label="Capacity" valueText="90 percent" />
  <p class="muted">Optimum above high: 90 is in the high region, so optimal.</p>
</div>
`,
};

TEMPLATES["meter/out-of-range"] = {
  // A value beyond max is clamped before it is announced; swapped
  // thresholds are ordered, not treated as a broken range.
  vue: `<script setup lang="ts">
  import { Meter } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Meter :value="150" :max="100" label="Over quota" value-text="150 percent requested" />
    <p class="muted">value 150 with max 100 is announced as 100.</p>
    <Meter :value="40" :low="80" :high="20" label="Swapped thresholds" value-text="40" />
    <p class="muted">low 80 and high 20 are ordered to low 20 and high 80.</p>
  </div>
</template>
`,
  solid: `import { Meter } from "@ui-kit/solid";

/** Out-of-range clamps; swapped low/high are ordered before use. */
export function Example() {
  return (
    <div class="stack">
      <Meter value={150} max={100} label="Over quota" valueText="150 percent requested" />
      <p class="muted">value 150 with max 100 is announced as 100.</p>
      <Meter value={40} low={80} high={20} label="Swapped thresholds" valueText="40" />
      <p class="muted">low 80 and high 20 are ordered to low 20 and high 80.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Meter } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Meter value={150} max={100} label="Over quota" valueText="150 percent requested" />
  <p class="muted">value 150 with max 100 is announced as 100.</p>
  <Meter value={40} low={80} high={20} label="Swapped thresholds" valueText="40" />
  <p class="muted">low 80 and high 20 are ordered to low 20 and high 80.</p>
</div>
`,
};

TEMPLATES["navigation-menu/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { NavigationMenu } from "@ui-kit/vue";
  import type { NavigationMenuItem } from "@ui-kit/core";

  const items: NavigationMenuItem[] = [
    {
      id: "learn",
      label: "Learn",
      content: [
        { tag: "p", children: ["Start here, then read the guides in order."] },
        { tag: "a", attrs: { href: "#learn-getting-started" }, children: ["Getting started"] },
        { tag: "a", attrs: { href: "#learn-tokens" }, children: ["Design tokens"] },
      ],
    },
    {
      id: "components",
      label: "Components",
      content: [
        { tag: "p", children: ["Every component, with its props and examples."] },
        { tag: "a", attrs: { href: "#components-listbox" }, children: ["Listbox"] },
        { tag: "a", attrs: { href: "#components-menu" }, children: ["Menu"] },
      ],
    },
    {
      id: "about",
      label: "About",
      content: [
        { tag: "p", children: ["A small kit built on one runtime, with a React adapter only."] },
      ],
    },
  ];
  const openId = ref<string | undefined>(undefined);

  function changed(next: string | undefined): void {
    openId.value = next;
  }
</script>

<template>
  <div class="stack">
    <NavigationMenu label="Documentation" :items="items" :on-open-change="changed" />
    <p data-log class="muted">open: {{ openId === undefined ? "none" : openId }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { NavigationMenu } from "@ui-kit/solid";
import type { NavigationMenuItem } from "@ui-kit/core";

const items: readonly NavigationMenuItem[] = [
  {
    id: "learn",
    label: "Learn",
    content: [
      { tag: "p", children: ["Start here, then read the guides in order."] },
      { tag: "a", attrs: { href: "#learn-getting-started" }, children: ["Getting started"] },
      { tag: "a", attrs: { href: "#learn-tokens" }, children: ["Design tokens"] },
    ],
  },
  {
    id: "components",
    label: "Components",
    content: [
      { tag: "p", children: ["Every component, with its props and examples."] },
      { tag: "a", attrs: { href: "#components-listbox" }, children: ["Listbox"] },
      { tag: "a", attrs: { href: "#components-menu" }, children: ["Menu"] },
    ],
  },
  {
    id: "about",
    label: "About",
    content: [
      { tag: "p", children: ["A small kit built on one runtime, with a React adapter only."] },
    ],
  },
];

/** Uncontrolled: hover intent and the arrow keys move the panel, every move is reported. */
export function Example() {
  const [openId, setOpenId] = createSignal<string | undefined>(undefined);
  return (
    <div class="stack">
      <NavigationMenu label="Documentation" items={items} onOpenChange={setOpenId} />
      <p data-log class="muted">open: {openId() === undefined ? "none" : openId()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { NavigationMenu } from "@ui-kit/svelte";
  import type { NavigationMenuItem } from "@ui-kit/core";

  const items: readonly NavigationMenuItem[] = [
    {
      id: "learn",
      label: "Learn",
      content: [
        { tag: "p", children: ["Start here, then read the guides in order."] },
        { tag: "a", attrs: { href: "#learn-getting-started" }, children: ["Getting started"] },
        { tag: "a", attrs: { href: "#learn-tokens" }, children: ["Design tokens"] },
      ],
    },
    {
      id: "components",
      label: "Components",
      content: [
        { tag: "p", children: ["Every component, with its props and examples."] },
        { tag: "a", attrs: { href: "#components-listbox" }, children: ["Listbox"] },
        { tag: "a", attrs: { href: "#components-menu" }, children: ["Menu"] },
      ],
    },
    {
      id: "about",
      label: "About",
      content: [
        { tag: "p", children: ["A small kit built on one runtime, with a React adapter only."] },
      ],
    },
  ];
  let openId = $state<string | undefined>(undefined);

  function changed(next: string | undefined): void {
    openId = next;
  }
</script>

<div class="stack">
  <NavigationMenu label="Documentation" {items} onOpenChange={changed} />
  <p data-log class="muted">open: {openId === undefined ? "none" : openId}</p>
</div>
`,
};

TEMPLATES["number-input/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { NumberInput } from "@ui-kit/vue";

  const value = ref<number | undefined>(3);

  function changed(next: number | undefined): void {
    value.value = next;
  }

  function show(current: number | undefined): string {
    return current === undefined ? "nothing" : String(current);
  }
</script>

<template>
  <div class="stack">
    <NumberInput
      label="Seats"
      :default-value="3"
      :min="1"
      :max="8"
      :on-value-change="changed"
    />
    <p data-log class="muted">reported: {{ show(value) }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { NumberInput } from "@ui-kit/solid";

function show(value: number | undefined): string {
  return value === undefined ? "nothing" : String(value);
}

/** Uncontrolled: the field keeps its value, arrows and typing are both reported. */
export function Example() {
  const [value, setValue] = createSignal<number | undefined>(3);
  return (
    <div class="stack">
      <NumberInput label="Seats" defaultValue={3} min={1} max={8} onValueChange={setValue} />
      <p data-log class="muted">reported: {show(value())}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { NumberInput } from "@ui-kit/svelte";

  let value = $state<number | undefined>(3);

  function changed(next: number | undefined): void {
    value = next;
  }

  function show(current: number | undefined): string {
    return current === undefined ? "nothing" : String(current);
  }
</script>

<div class="stack">
  <NumberInput label="Seats" defaultValue={3} min={1} max={8} onValueChange={changed} />
  <p data-log class="muted">reported: {show(value)}</p>
</div>
`,
};


TEMPLATES["number-input/decimal"] = {
  // Controlled with step 0.1: precision follows the step so repeated steps
  // never render 0.30000000000000004.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { NumberInput } from "@ui-kit/vue";

  const value = ref<number | undefined>(0.5);
  const log = ref("reported: 0.5");

  function changed(next: number | undefined): void {
    value.value = next;
    log.value = "reported: " + (next === undefined ? "no value" : String(next));
  }
</script>

<template>
  <div class="stack">
    <NumberInput
      label="Opacity"
      :value="value"
      :step="0.1"
      :min="0"
      :max="1"
      :on-value-change="changed"
    />
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { NumberInput } from "@ui-kit/solid";

/** Controlled decimals: the host writes back what onValueChange reports. */
export function Example() {
  const [value, setValue] = createSignal<number | undefined>(0.5);
  const [log, setLog] = createSignal("reported: 0.5");
  return (
    <div class="stack">
      <NumberInput
        label="Opacity"
        value={value()}
        step={0.1}
        min={0}
        max={1}
        onValueChange={(next) => {
          setValue(next);
          setLog("reported: " + (next === undefined ? "no value" : String(next)));
        }}
      />
      <p data-log class="muted">{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { NumberInput } from "@ui-kit/svelte";

  let value = $state<number | undefined>(0.5);
  let log = $state("reported: 0.5");

  function changed(next: number | undefined): void {
    value = next;
    log = "reported: " + (next === undefined ? "no value" : String(next));
  }
</script>

<div class="stack">
  <NumberInput
    label="Opacity"
    {value}
    step={0.1}
    min={0}
    max={1}
    onValueChange={changed}
  />
  <p data-log class="muted">{log}</p>
</div>
`,
};

TEMPLATES["number-input/empty"] = {
  // No value: clearing the field reports undefined, never zero, so the host
  // can tell "none entered" from "zero".
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { NumberInput } from "@ui-kit/vue";

  const value = ref<number | undefined>(undefined);
  const log = ref("reported: no value");

  function changed(next: number | undefined): void {
    value.value = next;
    log.value = "reported: " + (next === undefined ? "no value" : String(next));
  }
</script>

<template>
  <div class="stack">
    <NumberInput label="Optional width" :min="0" :on-value-change="changed" />
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { NumberInput } from "@ui-kit/solid";

/** Empty: an emptied or unparseable field commits undefined on blur. */
export function Example() {
  const [value, setValue] = createSignal<number | undefined>(undefined);
  const [log, setLog] = createSignal("reported: no value");
  return (
    <div class="stack">
      <NumberInput
        label="Optional width"
        min={0}
        onValueChange={(next) => {
          setValue(next);
          setLog("reported: " + (next === undefined ? "no value" : String(next)));
        }}
      />
      <p data-log class="muted">{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { NumberInput } from "@ui-kit/svelte";

  let value = $state<number | undefined>(undefined);
  let log = $state("reported: no value");

  function changed(next: number | undefined): void {
    value = next;
    log = "reported: " + (next === undefined ? "no value" : String(next));
  }
</script>

<div class="stack">
  <NumberInput label="Optional width" min={0} onValueChange={changed} />
  <p data-log class="muted">{log}</p>
</div>
`,
};

TEMPLATES["number-input/formatted"] = {
  // format and parse are a pair: format writes the committed value, parse
  // reads typed text; parse runs on blur and Enter, never per keystroke.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { NumberInput } from "@ui-kit/vue";

  const value = ref<number | undefined>(12.5);
  const log = ref("reported: 12.5");

  function format(amount: number): string {
    return "GBP " + amount.toFixed(2);
  }

  function parse(text: string): number | undefined {
    const cleaned = text.replace(/[^0-9.-]/g, "");
    const parsed = Number(cleaned);
    return cleaned === "" || !Number.isFinite(parsed) ? undefined : parsed;
  }

  function changed(next: number | undefined): void {
    value.value = next;
    log.value = "reported: " + (next === undefined ? "no value" : String(next));
  }
</script>

<template>
  <div class="stack">
    <NumberInput
      label="Price"
      :value="value"
      :step="0.25"
      :min="0"
      :format="format"
      :parse="parse"
      :on-value-change="changed"
    />
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { NumberInput } from "@ui-kit/solid";

function format(amount: number): string {
  return "GBP " + amount.toFixed(2);
}

function parse(text: string): number | undefined {
  const cleaned = text.replace(/[^0-9.-]/g, "");
  const parsed = Number(cleaned);
  return cleaned === "" || !Number.isFinite(parsed) ? undefined : parsed;
}

/** format writes, parse reads: the field can show a symbol Number() would refuse. */
export function Example() {
  const [value, setValue] = createSignal<number | undefined>(12.5);
  const [log, setLog] = createSignal("reported: 12.5");
  return (
    <div class="stack">
      <NumberInput
        label="Price"
        value={value()}
        step={0.25}
        min={0}
        format={format}
        parse={parse}
        onValueChange={(next) => {
          setValue(next);
          setLog("reported: " + (next === undefined ? "no value" : String(next)));
        }}
      />
      <p data-log class="muted">{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { NumberInput } from "@ui-kit/svelte";

  let value = $state<number | undefined>(12.5);
  let log = $state("reported: 12.5");

  function format(amount: number): string {
    return "GBP " + amount.toFixed(2);
  }

  function parse(text: string): number | undefined {
    const cleaned = text.replace(/[^0-9.-]/g, "");
    const parsed = Number(cleaned);
    return cleaned === "" || !Number.isFinite(parsed) ? undefined : parsed;
  }

  function changed(next: number | undefined): void {
    value = next;
    log = "reported: " + (next === undefined ? "no value" : String(next));
  }
</script>

<div class="stack">
  <NumberInput
    label="Price"
    {value}
    step={0.25}
    min={0}
    {format}
    {parse}
    onValueChange={changed}
  />
  <p data-log class="muted">{log}</p>
</div>
`,
};

TEMPLATES["number-input/states"] = {
  // disabled leaves the tab order and the form; readOnly stays focusable
  // and submittable but still refuses steps and writes.
  vue: `<script setup lang="ts">
  import { NumberInput } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <NumberInput label="Disabled quantity" :default-value="5" disabled />
    <p class="muted">disabled: no focus, no steps.</p>
    <NumberInput label="Read-only tax rate" :default-value="20" read-only />
    <p class="muted">readOnly: focusable, value kept, still refuses steps.</p>
  </div>
</template>
`,
  solid: `import { NumberInput } from "@ui-kit/solid";

/** disabled and readOnly both refuse steps; only disabled leaves the tab order. */
export function Example() {
  return (
    <div class="stack">
      <NumberInput label="Disabled quantity" defaultValue={5} disabled />
      <p class="muted">disabled: no focus, no steps.</p>
      <NumberInput label="Read-only tax rate" defaultValue={20} readOnly />
      <p class="muted">readOnly: focusable, value kept, still refuses steps.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { NumberInput } from "@ui-kit/svelte";
</script>

<div class="stack">
  <NumberInput label="Disabled quantity" defaultValue={5} disabled />
  <p class="muted">disabled: no focus, no steps.</p>
  <NumberInput label="Read-only tax rate" defaultValue={20} readOnly />
  <p class="muted">readOnly: focusable, value kept, still refuses steps.</p>
</div>
`,
};

TEMPLATES["otp-input/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { OtpInput } from "@ui-kit/vue";

  const code = ref("");
  const completed = ref("nothing completed yet");

  function changed(next: string): void {
    code.value = next;
  }

  function finished(next: string): void {
    completed.value = next;
  }
</script>

<template>
  <div class="stack">
    <OtpInput :on-value-change="changed" :on-complete="finished" />
    <p data-log>value: {{ code === "" ? "(empty)" : code }}</p>
    <p data-log>completed: {{ completed }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { OtpInput } from "@ui-kit/solid";

/** Uncontrolled: every keystroke is reported and completion is reported once. */
export function Example() {
  const [code, setCode] = createSignal("");
  const [completed, setCompleted] = createSignal("nothing completed yet");
  return (
    <div class="stack">
      <OtpInput onValueChange={setCode} onComplete={setCompleted} />
      <p data-log>value: {code() === "" ? "(empty)" : code()}</p>
      <p data-log>completed: {completed()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { OtpInput } from "@ui-kit/svelte";

  let code = $state("");
  let completed = $state("nothing completed yet");

  function changed(next: string): void {
    code = next;
  }

  function finished(next: string): void {
    completed = next;
  }
</script>

<div class="stack">
  <OtpInput onValueChange={changed} onComplete={finished} />
  <p data-log>value: {code === "" ? "(empty)" : code}</p>
  <p data-log>completed: {completed}</p>
</div>
`,
};

TEMPLATES["otp-input/alphanumeric"] = {
  // type=alphanumeric accepts letters as well as digits — what a backup code
  // printed on paper usually is.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { OtpInput } from "@ui-kit/vue";

  const code = ref("");

  function changed(next: string): void {
    code.value = next;
  }
</script>

<template>
  <div class="stack">
    <OtpInput type="alphanumeric" label="Backup code" :on-value-change="changed" />
    <p data-log>value: {{ code === "" ? "(empty)" : code }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { OtpInput } from "@ui-kit/solid";

/** alphanumeric: letters are accepted where a numeric code would refuse them. */
export function Example() {
  const [code, setCode] = createSignal("");
  return (
    <div class="stack">
      <OtpInput type="alphanumeric" label="Backup code" onValueChange={setCode} />
      <p data-log>value: {code() === "" ? "(empty)" : code()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { OtpInput } from "@ui-kit/svelte";

  let code = $state("");

  function changed(next: string): void {
    code = next;
  }
</script>

<div class="stack">
  <OtpInput type="alphanumeric" label="Backup code" onValueChange={changed} />
  <p data-log>value: {code === "" ? "(empty)" : code}</p>
</div>
`,
};

TEMPLATES["otp-input/controlled"] = {
  // value makes the host the source of truth; the buttons write from outside
  // and a host that ignored onValueChange would keep the old code.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Button, OtpInput } from "@ui-kit/vue";

  const code = ref("");

  function changed(next: string): void {
    code.value = next;
  }

  function fill(): void {
    code.value = "123456";
  }

  function clear(): void {
    code.value = "";
  }
</script>

<template>
  <div class="stack">
    <OtpInput :value="code" label="Verification code" :on-value-change="changed" />
    <div class="row">
      <Button label="Fill 123456" :on-press="fill" />
      <Button label="Clear" :on-press="clear" />
    </div>
    <p data-log>value: {{ code === "" ? "(empty)" : code }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Button, OtpInput } from "@ui-kit/solid";

/** Controlled: the cells render what the host passes; buttons write it directly. */
export function Example() {
  const [code, setCode] = createSignal("");
  return (
    <div class="stack">
      <OtpInput value={code()} label="Verification code" onValueChange={setCode} />
      <div class="row">
        <Button label="Fill 123456" onPress={() => setCode("123456")} />
        <Button label="Clear" onPress={() => setCode("")} />
      </div>
      <p data-log>value: {code() === "" ? "(empty)" : code()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button, OtpInput } from "@ui-kit/svelte";

  let code = $state("");

  function changed(next: string): void {
    code = next;
  }
</script>

<div class="stack">
  <OtpInput {code} label="Verification code" onValueChange={changed} />
  <div class="row">
    <Button label="Fill 123456" onClick={() => (code = "123456")} />
    <Button label="Clear" onClick={() => (code = "")} />
  </div>
  <p data-log>value: {code === "" ? "(empty)" : code}</p>
</div>
`,
};

TEMPLATES["otp-input/readonly"] = {
  // readOnly keeps the cells focusable and readable but refuses typing,
  // Backspace and paste.
  vue: `<script setup lang="ts">
  import { OtpInput } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <OtpInput :value="'482915'" read-only label="Code sent to your phone" />
    <p class="muted">
      Typing, Backspace and paste are refused; the cells keep their tab stop and carry
      aria-readonly.
    </p>
  </div>
</template>
`,
  solid: `import { OtpInput } from "@ui-kit/solid";

/** readOnly: the code stays readable and focusable, nothing can change it. */
export function Example() {
  return (
    <div class="stack">
      <OtpInput value="482915" readOnly label="Code sent to your phone" />
      <p class="muted">
        Typing, Backspace and paste are refused; the cells keep their tab stop and carry
        aria-readonly.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { OtpInput } from "@ui-kit/svelte";
</script>

<div class="stack">
  <OtpInput value="482915" readOnly label="Code sent to your phone" />
  <p class="muted">
    Typing, Backspace and paste are refused; the cells keep their tab stop and carry
    aria-readonly.
  </p>
</div>
`,
};

TEMPLATES["otp-input/disabled"] = {
  // disabled keeps the cells it was given but leaves the tab order entirely;
  // a partial code is a normal state for a host-supplied value.
  vue: `<script setup lang="ts">
  import { OtpInput } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <OtpInput :value="'48'" disabled label="Verification code" />
    <p class="muted">
      The group is aria-disabled and every cell has tabindex -1; the stylesheet dims the
      group through data-disabled.
    </p>
  </div>
</template>
`,
  solid: `import { OtpInput } from "@ui-kit/solid";

/** disabled with a partial code: cells stay rendered, tab stops are gone. */
export function Example() {
  return (
    <div class="stack">
      <OtpInput value="48" disabled label="Verification code" />
      <p class="muted">
        The group is aria-disabled and every cell has tabindex -1; the stylesheet dims the
        group through data-disabled.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { OtpInput } from "@ui-kit/svelte";
</script>

<div class="stack">
  <OtpInput value="48" disabled label="Verification code" />
  <p class="muted">
    The group is aria-disabled and every cell has tabindex -1; the stylesheet dims the
    group through data-disabled.
  </p>
</div>
`,
};

TEMPLATES["pagination/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Pagination } from "@ui-kit/vue";

  const page = ref(3);

  function changed(next: number): void {
    page.value = next;
  }
</script>

<template>
  <div class="stack">
    <Pagination :page="page" :page-count="8" :on-page-change="changed" />
    <p data-log>page: {{ page }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Pagination } from "@ui-kit/solid";

/** Controlled: the host owns the page, every request is already clamped. */
export function Example() {
  const [page, setPage] = createSignal(3);
  return (
    <div class="stack">
      <Pagination page={page()} pageCount={8} onPageChange={setPage} />
      <p data-log>page: {page()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Pagination } from "@ui-kit/svelte";

  let page = $state(3);

  function changed(next: number): void {
    page = next;
  }
</script>

<div class="stack">
  <Pagination {page} pageCount={8} onPageChange={changed} />
  <p data-log>page: {page}</p>
</div>
`,
};

TEMPLATES["pagination/truncated"] = {
  // First and last pages always show; gaps become ellipses that are read as
  // nothing rather than as controls.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Pagination } from "@ui-kit/vue";

  const page = ref(12);

  function changed(next: number): void {
    page.value = next;
  }
</script>

<template>
  <div class="stack">
    <Pagination :page="page" :page-count="24" :on-page-change="changed" />
    <p class="muted">
      siblingCount defaults to 1; the range is a pure function of page, pageCount and
      siblingCount.
    </p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Pagination } from "@ui-kit/solid";

/** Twenty-four pages: first and last stay, one neighbour each side, gaps ellipsize. */
export function Example() {
  const [page, setPage] = createSignal(12);
  return (
    <div class="stack">
      <Pagination page={page()} pageCount={24} onPageChange={setPage} />
      <p class="muted">
        siblingCount defaults to 1; the range is a pure function of page, pageCount and
        siblingCount.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Pagination } from "@ui-kit/svelte";

  let page = $state(12);

  function changed(next: number): void {
    page = next;
  }
</script>

<div class="stack">
  <Pagination {page} pageCount={24} onPageChange={changed} />
  <p class="muted">
    siblingCount defaults to 1; the range is a pure function of page, pageCount and
    siblingCount.
  </p>
</div>
`,
};

TEMPLATES["pagination/siblings"] = {
  // siblingCount is how many pages sit on each side of the current one, in
  // addition to first and last.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Pagination } from "@ui-kit/vue";

  const narrow = ref(15);
  const wide = ref(15);

  function narrowChanged(next: number): void {
    narrow.value = next;
  }

  function wideChanged(next: number): void {
    wide.value = next;
  }
</script>

<template>
  <div class="stack">
    <Pagination :page="narrow" :page-count="30" :sibling-count="0" :on-page-change="narrowChanged" />
    <Pagination :page="wide" :page-count="30" :sibling-count="2" :on-page-change="wideChanged" />
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Pagination } from "@ui-kit/solid";

/** siblingCount 0 and 2 on the same page count: neighbours on each side. */
export function Example() {
  const [narrow, setNarrow] = createSignal(15);
  const [wide, setWide] = createSignal(15);
  return (
    <div class="stack">
      <Pagination page={narrow()} pageCount={30} siblingCount={0} onPageChange={setNarrow} />
      <Pagination page={wide()} pageCount={30} siblingCount={2} onPageChange={setWide} />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Pagination } from "@ui-kit/svelte";

  let narrow = $state(15);
  let wide = $state(15);

  function narrowChanged(next: number): void {
    narrow = next;
  }

  function wideChanged(next: number): void {
    wide = next;
  }
</script>

<div class="stack">
  <Pagination {narrow} pageCount={30} siblingCount={0} onPageChange={narrowChanged} />
  <Pagination {wide} pageCount={30} siblingCount={2} onPageChange={wideChanged} />
</div>
`,
};

TEMPLATES["pagination/clamped"] = {
  // The page is controlled by contract: a stale page renders clamped, and the
  // first press reports the clamped page back.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Pagination } from "@ui-kit/vue";

  const page = ref(999);

  function changed(next: number): void {
    page.value = next;
  }
</script>

<template>
  <div class="stack">
    <Pagination :page="page" :page-count="5" :on-page-change="changed" />
    <p data-log>page held by the host: {{ page }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Pagination } from "@ui-kit/solid";

/** page=999 on five pages renders page 5; the first press reports 5 back. */
export function Example() {
  const [page, setPage] = createSignal(999);
  return (
    <div class="stack">
      <Pagination page={page()} pageCount={5} onPageChange={setPage} />
      <p data-log>page held by the host: {page()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Pagination } from "@ui-kit/svelte";

  let page = $state(999);

  function changed(next: number): void {
    page = next;
  }
</script>

<div class="stack">
  <Pagination {page} pageCount={5} onPageChange={changed} />
  <p data-log>page held by the host: {page}</p>
</div>
`,
};

TEMPLATES["pagination/disabled"] = {
  // disabled marks the nav aria-disabled and disables every control, which
  // leaves no tab stop at all.
  vue: `<script setup lang="ts">
  import { Pagination } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Pagination :page="3" :page-count="10" disabled />
    <p class="muted">The nav carries aria-disabled and data-disabled.</p>
  </div>
</template>
`,
  solid: `import { Pagination } from "@ui-kit/solid";

/** disabled: one landmark, every control disabled, no tab stop remains. */
export function Example() {
  return (
    <div class="stack">
      <Pagination page={3} pageCount={10} disabled />
      <p class="muted">The nav carries aria-disabled and data-disabled.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Pagination } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Pagination page={3} pageCount={10} disabled />
  <p class="muted">The nav carries aria-disabled and data-disabled.</p>
</div>
`,
};

TEMPLATES["password-input/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { PasswordInput } from "@ui-kit/vue";

  const length = ref(0);

  function changed(next: string): void {
    length.value = next.length;
  }
</script>

<template>
  <div class="stack">
    <PasswordInput :on-value-change="changed" />
    <p data-log>{{ length === 0 ? "empty" : length + " characters typed" }}</p>
    <p class="muted">
      The Show/Hide button is part of the component; pressing it keeps the caret in the field.
    </p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { PasswordInput } from "@ui-kit/solid";

/** Uncontrolled: the field keeps the password, the host only sees its length. */
export function Example() {
  const [length, setLength] = createSignal(0);
  return (
    <div class="stack">
      <PasswordInput onValueChange={(next) => setLength(next.length)} />
      <p data-log>{length() === 0 ? "empty" : length() + " characters typed"}</p>
      <p class="muted">
        The Show/Hide button is part of the component; pressing it keeps the caret in the field.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { PasswordInput } from "@ui-kit/svelte";

  let length = $state(0);

  function changed(next: string): void {
    length = next.length;
  }
</script>

<div class="stack">
  <PasswordInput onValueChange={changed} />
  <p data-log>{length === 0 ? "empty" : length + " characters typed"}</p>
  <p class="muted">
    The Show/Hide button is part of the component; pressing it keeps the caret in the field.
  </p>
</div>
`,
};

TEMPLATES["password-input/controlled"] = {
  // Controlled: writing value from outside changes the field; the reveal
  // state is the user's and is unaffected.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Button, PasswordInput } from "@ui-kit/vue";

  const value = ref("correct horse");

  function changed(next: string): void {
    value.value = next;
  }

  function suggest(): void {
    value.value = "battery-staple-19";
  }

  function clear(): void {
    value.value = "";
  }
</script>

<template>
  <div class="stack">
    <PasswordInput :value="value" label="New password" :on-value-change="changed" />
    <div class="row">
      <Button label="Suggest one" :on-press="suggest" />
      <Button label="Clear" :on-press="clear" />
    </div>
    <p data-log>{{ value === "" ? "empty" : value.length + " characters held by the host" }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Button, PasswordInput } from "@ui-kit/solid";

/** Controlled: the host owns the text; reveal stays the user's. */
export function Example() {
  const [value, setValue] = createSignal("correct horse");
  return (
    <div class="stack">
      <PasswordInput value={value()} label="New password" onValueChange={setValue} />
      <div class="row">
        <Button label="Suggest one" onPress={() => setValue("battery-staple-19")} />
        <Button label="Clear" onPress={() => setValue("")} />
      </div>
      <p data-log>{value() === "" ? "empty" : value().length + " characters held by the host"}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button, PasswordInput } from "@ui-kit/svelte";

  let value = $state("correct horse");

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <PasswordInput {value} label="New password" onValueChange={changed} />
  <div class="row">
    <Button label="Suggest one" onClick={() => (value = "battery-staple-19")} />
    <Button label="Clear" onClick={() => (value = "")} />
  </div>
  <p data-log>{value === "" ? "empty" : value.length + " characters held by the host"}</p>
</div>
`,
};

TEMPLATES["password-input/visible"] = {
  // visible is the starting state only: once mounted the toggle belongs to
  // the user and a later prop change is ignored.
  vue: `<script setup lang="ts">
  import { PasswordInput } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <PasswordInput default-value="trial-code-4821" visible label="Trial password" />
    <p class="muted">
      Only the starting state comes from the prop; after mount the toggle belongs to the
      user.
    </p>
  </div>
</template>
`,
  solid: `import { PasswordInput } from "@ui-kit/solid";

/** visible=true swaps the starting state; the user owns the toggle after mount. */
export function Example() {
  return (
    <div class="stack">
      <PasswordInput defaultValue="trial-code-4821" visible label="Trial password" />
      <p class="muted">
        Only the starting state comes from the prop; after mount the toggle belongs to the
        user.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { PasswordInput } from "@ui-kit/svelte";
</script>

<div class="stack">
  <PasswordInput defaultValue="trial-code-4821" visible label="Trial password" />
  <p class="muted">
    Only the starting state comes from the prop; after mount the toggle belongs to the
    user.
  </p>
</div>
`,
};

TEMPLATES["password-input/disabled"] = {
  // A disabled field cannot be typed into or revealed: the input is disabled
  // and the toggle is disabled and outside the tab order.
  vue: `<script setup lang="ts">
  import { PasswordInput } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <PasswordInput default-value="cannot-edit" disabled label="Password" />
    <p class="muted">The wrapper carries data-disabled.</p>
  </div>
</template>
`,
  solid: `import { PasswordInput } from "@ui-kit/solid";

/** disabled: no typing, no reveal, the toggle leaves the tab order. */
export function Example() {
  return (
    <div class="stack">
      <PasswordInput defaultValue="cannot-edit" disabled label="Password" />
      <p class="muted">The wrapper carries data-disabled.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { PasswordInput } from "@ui-kit/svelte";
</script>

<div class="stack">
  <PasswordInput defaultValue="cannot-edit" disabled label="Password" />
  <p class="muted">The wrapper carries data-disabled.</p>
</div>
`,
};

TEMPLATES["preferences/basic"] = {
  vue: `<script setup lang="ts">
  import { createAttributePreference } from "@ui-kit/core";
  import { Preferences, SegmentedControl, usePreference } from "@ui-kit/vue";

  const view = createAttributePreference({
    key: "ui-kit-docs-files-view",
    attribute: "data-view",
    values: ["list", "grid"],
    defaultValue: "list",
  });

  const files = [
    { name: "Q3 roadmap.pdf", detail: "2.4 MB" },
    { name: "Launch checklist.md", detail: "12 KB" },
    { name: "Offsite photos", detail: "24 items" },
    { name: "Brand assets.zip", detail: "18 MB" },
  ];

  const items = [
    { value: "list", label: "List" },
    { value: "grid", label: "Grid" },
  ];
  const state = usePreference(view);

  function choose(next: string): void {
    if (next === "list" || next === "grid") {
      view.set(next);
    }
  }
</script>

<template>
  <Preferences :preferences="[view]">
    <div data-slot="stack">
      <SegmentedControl
        label="View"
        :value="state"
        :items="items"
        :on-value-change="choose"
      />
      <ul data-slot="files" aria-label="Files">
        <li v-for="file in files" :key="file.name">
          <span>{{ file.name }}</span>
          <span data-slot="hint">{{ file.detail }}</span>
        </li>
      </ul>
    </div>
  </Preferences>
</template>
`,
  solid: `import { createAttributePreference } from "@ui-kit/core";
import { Preferences, SegmentedControl, usePreference } from "@ui-kit/solid";
import type { SegmentedItem } from "@ui-kit/core";

const view = createAttributePreference({
  key: "ui-kit-docs-files-view",
  attribute: "data-view",
  values: ["list", "grid"],
  defaultValue: "list",
});

const files = [
  { name: "Q3 roadmap.pdf", detail: "2.4 MB" },
  { name: "Launch checklist.md", detail: "12 KB" },
  { name: "Offsite photos", detail: "24 items" },
  { name: "Brand assets.zip", detail: "18 MB" },
];

const items: readonly SegmentedItem[] = [
  { value: "list", label: "List" },
  { value: "grid", label: "Grid" },
];

/** The preference writes data-view; the stylesheet turns the list into rows or a grid. */
export function Example() {
  const state = usePreference(view);
  return (
    <Preferences preferences={[view]}>
      <div data-slot="stack">
        <SegmentedControl
          label="View"
          value={state()}
          items={items}
          onValueChange={(next) => {
            if (next === "list" || next === "grid") {
              view.set(next);
            }
          }}
        />
        <ul data-slot="files" aria-label="Files">
          {files.map((file) => (
            <li>
              <span>{file.name}</span>
              <span data-slot="hint">{file.detail}</span>
            </li>
          ))}
        </ul>
      </div>
    </Preferences>
  );
}
`,
  svelte: `<script lang="ts">
  import { createAttributePreference } from "@ui-kit/core";
  import { Preferences, SegmentedControl, usePreference } from "@ui-kit/svelte";

  const view = createAttributePreference({
    key: "ui-kit-docs-files-view",
    attribute: "data-view",
    values: ["list", "grid"],
    defaultValue: "list",
  });

  const files = [
    { name: "Q3 roadmap.pdf", detail: "2.4 MB" },
    { name: "Launch checklist.md", detail: "12 KB" },
    { name: "Offsite photos", detail: "24 items" },
    { name: "Brand assets.zip", detail: "18 MB" },
  ];

  const items = [
    { value: "list", label: "List" },
    { value: "grid", label: "Grid" },
  ];
  const state = usePreference(view);

  function choose(next: string): void {
    if (next === "list" || next === "grid") {
      view.set(next);
    }
  }
</script>

<Preferences preferences={[view]}>
  <div data-slot="stack">
    <SegmentedControl label="View" value={state.current} {items} onValueChange={choose} />
    <ul data-slot="files" aria-label="Files">
      {#each files as file (file.name)}
        <li>
          <span>{file.name}</span>
          <span data-slot="hint">{file.detail}</span>
        </li>
      {/each}
    </ul>
  </div>
</Preferences>
`,
};

TEMPLATES["popover/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Popover } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const open = ref(false);
  const log = ref("nothing opened yet");
  const trigger = ref<HTMLButtonElement | null>(null);
  const body: Child[] = [
    { tag: "p", children: ["Dispatched on Tuesday. Two of the three parcels are on the van."] },
    { tag: "a", attrs: { href: "#popover-basic" }, children: ["Track it"] },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(next: boolean): void {
    open.value = next;
    log.value = next ? "open" : "closed by the user";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button ref="trigger" type="button" @click="open = true">Show details</button>
    </div>
    <Popover
      :open="open"
      label="Delivery details"
      :anchor="anchor"
      :children="body"
      :on-open-change="changed"
    />
    <p data-log>panel: {{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Popover } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const body: Child[] = [
  { tag: "p", children: ["Dispatched on Tuesday. Two of the three parcels are on the van."] },
  { tag: "a", attrs: { href: "#popover-basic" }, children: ["Track it"] },
];

/** Controlled: the trigger and the panel report through one open value. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("nothing opened yet");
  return (
    <div class="stack">
      <div class="row">
        <button ref={trigger} type="button" onClick={() => setOpen(true)}>
          Show details
        </button>
      </div>
      <Popover
        open={open()}
        label="Delivery details"
        anchor={() => trigger}
        children={body}
        onOpenChange={(next) => {
          setOpen(next);
          setLog(next ? "open" : "closed by the user");
        }}
      />
      <p data-log>panel: {log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Popover } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const body: Child[] = [
    { tag: "p", children: ["Dispatched on Tuesday. Two of the three parcels are on the van."] },
    { tag: "a", attrs: { href: "#popover-basic" }, children: ["Track it"] },
  ];

  let trigger: HTMLButtonElement;
  let open = $state(false);
  let log = $state("nothing opened yet");

  function changed(next: boolean): void {
    open = next;
    log = next ? "open" : "closed by the user";
  }
</script>

<div class="stack">
  <div class="row">
    <button bind:this={trigger} type="button" onclick={() => (open = true)}>Show details</button>
  </div>
  <Popover
    {open}
    label="Delivery details"
    anchor={() => trigger}
    children={body}
    onOpenChange={changed}
  />
  <p data-log>panel: {log}</p>
</div>
`,
};

TEMPLATES["popover/modal"] = {
  // modal moves focus into the panel, traps Tab, makes the page behind inert
  // and restores focus to the trigger on close.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Popover } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const open = ref(false);
  const trigger = ref<HTMLButtonElement | null>(null);

  const body: Child[] = [
    { tag: "p", children: ["One field, one button, and the page behind cannot be reached."] },
    {
      tag: "input",
      attrs: { type: "text", "aria-label": "Project name", placeholder: "Quarterly plan" },
    },
    {
      tag: "button",
      attrs: { type: "button" },
      on: {
        click: () => {
          open.value = false;
        },
      },
      children: ["Save and close"],
    },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(next: boolean): void {
    open.value = next;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button ref="trigger" type="button" @click="open = true">Rename project</button>
    </div>
    <Popover
      :open="open"
      modal
      label="Rename project"
      :anchor="anchor"
      :children="body"
      :on-open-change="changed"
    />
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Popover } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

/** modal: focus moves in, Tab is trapped, the page behind goes inert. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  const body: Child[] = [
    { tag: "p", children: ["One field, one button, and the page behind cannot be reached."] },
    {
      tag: "input",
      attrs: { type: "text", "aria-label": "Project name", placeholder: "Quarterly plan" },
    },
    {
      tag: "button",
      attrs: { type: "button" },
      on: {
        click: () => setOpen(false),
      },
      children: ["Save and close"],
    },
  ];
  return (
    <div class="stack">
      <div class="row">
        <button ref={trigger} type="button" onClick={() => setOpen(true)}>
          Rename project
        </button>
      </div>
      <Popover
        open={open()}
        modal
        label="Rename project"
        anchor={() => trigger}
        children={body}
        onOpenChange={setOpen}
      />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Popover } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  let open = $state(false);
  let trigger: HTMLButtonElement | undefined;

  const body: Child[] = [
    { tag: "p", children: ["One field, one button, and the page behind cannot be reached."] },
    {
      tag: "input",
      attrs: { type: "text", "aria-label": "Project name", placeholder: "Quarterly plan" },
    },
    {
      tag: "button",
      attrs: { type: "button" },
      on: {
        click: () => {
          open = false;
        },
      },
      children: ["Save and close"],
    },
  ];

  function anchor(): Element | undefined {
    return trigger;
  }

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="stack">
  <div class="row">
    <button bind:this={trigger} type="button" onclick={() => (open = true)}>Rename project</button>
  </div>
  <Popover
    {open}
    modal
    label="Rename project"
    {anchor}
    children={body}
    onOpenChange={changed}
  />
</div>
`,
};

TEMPLATES["popover/placement"] = {
  // placement is a preference, not a promise: the engine flips the panel when
  // there is no room on the asked side.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Popover } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const open = ref(false);
  const trigger = ref<HTMLButtonElement | null>(null);

  const body: Child[] = [
    {
      tag: "p",
      children: ["Asked for top with a 16px gap; near the top of the page it flips."],
    },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button ref="trigger" type="button" @click="open = true">Open upwards</button>
    </div>
    <Popover
      :open="open"
      placement="top"
      :offset="16"
      label="Above the trigger"
      :anchor="anchor"
      :children="body"
      :on-open-change="(next: boolean) => (open = next)"
    />
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Popover } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const body: Child[] = [
  { tag: "p", children: ["Asked for top with a 16px gap; near the top of the page it flips."] },
];

/** placement="top" + offset=16: a preference the engine may flip. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  return (
    <div class="stack">
      <div class="row">
        <button ref={trigger} type="button" onClick={() => setOpen(true)}>
          Open upwards
        </button>
      </div>
      <Popover
        open={open()}
        placement="top"
        offset={16}
        label="Above the trigger"
        anchor={() => trigger}
        children={body}
        onOpenChange={setOpen}
      />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Popover } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  let open = $state(false);
  let trigger: HTMLButtonElement | undefined;

  const body: Child[] = [
    { tag: "p", children: ["Asked for top with a 16px gap; near the top of the page it flips."] },
  ];

  function anchor(): Element | undefined {
    return trigger;
  }

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="stack">
  <div class="row">
    <button bind:this={trigger} type="button" onclick={() => (open = true)}>Open upwards</button>
  </div>
  <Popover
    {open}
    placement="top"
    offset={16}
    label="Above the trigger"
    {anchor}
    children={body}
    onOpenChange={changed}
  />
</div>
`,
};

TEMPLATES["popover/disabled"] = {
  // disabled refuses the open: the trigger still runs its own handler and
  // onOpenChange is never called.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Popover } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const open = ref(false);
  const log = ref("no request yet");
  const trigger = ref<HTMLButtonElement | null>(null);

  const body: Child[] = [
    { tag: "p", children: ["This text is never shown while the panel is disabled."] },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function requested(): void {
    open.value = true;
    log.value = "the trigger asked to open";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button ref="trigger" type="button" @click="requested">Open a disabled panel</button>
    </div>
    <Popover
      :open="open"
      disabled
      label="Unavailable"
      :anchor="anchor"
      :children="body"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Popover } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const body: Child[] = [
  { tag: "p", children: ["This text is never shown while the panel is disabled."] },
];

/** disabled vetoes the open; the trigger's own handler still runs. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("no request yet");
  return (
    <div class="stack">
      <div class="row">
        <button
          ref={trigger}
          type="button"
          onClick={() => {
            setOpen(true);
            setLog("the trigger asked to open");
          }}
        >
          Open a disabled panel
        </button>
      </div>
      <Popover
        open={open()}
        disabled
        label="Unavailable"
        anchor={() => trigger}
        children={body}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Popover } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  let open = $state(false);
  let log = $state("no request yet");
  let trigger: HTMLButtonElement | undefined;

  const body: Child[] = [
    { tag: "p", children: ["This text is never shown while the panel is disabled."] },
  ];

  function anchor(): Element | undefined {
    return trigger;
  }

  function requested(): void {
    open = true;
    log = "the trigger asked to open";
  }
</script>

<div class="stack">
  <div class="row">
    <button bind:this={trigger} type="button" onclick={requested}>Open a disabled panel</button>
  </div>
  <Popover {open} disabled label="Unavailable" {anchor} children={body} />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["rating/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Rating } from "@ui-kit/vue";

  const value = ref(3);

  function changed(next: number): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <Rating :value="value" label="How was the delivery?" :on-value-change="changed" />
    <p data-log>{{ value + " of 5" }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Rating } from "@ui-kit/solid";

/** Controlled: the host owns the value, a half star is reported only when allowed. */
export function Example() {
  const [value, setValue] = createSignal(3);
  return (
    <div class="stack">
      <Rating value={value()} label="How was the delivery?" onValueChange={setValue} />
      <p data-log>{value() + " of 5"}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Rating } from "@ui-kit/svelte";

  let value = $state(3);

  function changed(next: number): void {
    value = next;
  }
</script>

<div class="stack">
  <Rating {value} label="How was the delivery?" onValueChange={changed} />
  <p data-log>{value + " of 5"}</p>
</div>
`,
};

TEMPLATES["rating/half"] = {
  // allowHalf moves the step, the rounding and the click target together.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Rating } from "@ui-kit/vue";

  const value = ref(2.5);

  function changed(next: number): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <Rating :value="value" allow-half label="Quality" :on-value-change="changed" />
    <p data-log>{{ value + " of 5" }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Rating } from "@ui-kit/solid";

/** allowHalf: arrows step by half a star and clicks snap to the half grid. */
export function Example() {
  const [value, setValue] = createSignal(2.5);
  return (
    <div class="stack">
      <Rating value={value()} allowHalf label="Quality" onValueChange={setValue} />
      <p data-log>{value() + " of 5"}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Rating } from "@ui-kit/svelte";

  let value = $state(2.5);

  function changed(next: number): void {
    value = next;
  }
</script>

<div class="stack">
  <Rating {value} allowHalf label="Quality" onValueChange={changed} />
  <p data-log>{value + " of 5"}</p>
</div>
`,
};

TEMPLATES["rating/readonly"] = {
  // readOnly keeps the tab stop and claims the arrows, but refuses every
  // change; the stars drop out of the accessibility tree.
  vue: `<script setup lang="ts">
  import { Rating } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Rating :value="4" read-only label="Average rating" />
    <p class="muted">
      The arrow keys are still claimed, so the page does not scroll, but the value does not
      change.
    </p>
  </div>
</template>
`,
  solid: `import { Rating } from "@ui-kit/solid";

/** readOnly: focusable and announced, but no change can land. */
export function Example() {
  return (
    <div class="stack">
      <Rating value={4} readOnly label="Average rating" />
      <p class="muted">
        The arrow keys are still claimed, so the page does not scroll, but the value does not
        change.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Rating } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Rating value={4} readOnly label="Average rating" />
  <p class="muted">
    The arrow keys are still claimed, so the page does not scroll, but the value does not
    change.
  </p>
</div>
`,
};

TEMPLATES["rating/disabled"] = {
  // disabled refuses changes and leaves the tab order entirely — the
  // visible difference from readOnly.
  vue: `<script setup lang="ts">
  import { Rating } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Rating :value="2" disabled label="Your last rating" />
    <p class="muted">The root carries aria-disabled and data-disabled.</p>
  </div>
</template>
`,
  solid: `import { Rating } from "@ui-kit/solid";

/** disabled: no tab stop, no change; for a rating out of reach, not fixed. */
export function Example() {
  return (
    <div class="stack">
      <Rating value={2} disabled label="Your last rating" />
      <p class="muted">The root carries aria-disabled and data-disabled.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Rating } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Rating value={2} disabled label="Your last rating" />
  <p class="muted">The root carries aria-disabled and data-disabled.</p>
</div>
`,
};

TEMPLATES["rating/max"] = {
  // max sets the scale: End reaches 10, values clamp to 0..10, and the digit
  // shortcuts can only name the first nine stars.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Rating } from "@ui-kit/vue";

  const value = ref(7);

  function changed(next: number): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <Rating :value="value" :max="10" label="Willingness to recommend" :on-value-change="changed" />
    <p data-log>{{ value + " of 10" }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Rating } from "@ui-kit/solid";

/** max=10: End jumps to the tenth star; digit keys stop at nine. */
export function Example() {
  const [value, setValue] = createSignal(7);
  return (
    <div class="stack">
      <Rating
        value={value()}
        max={10}
        label="Willingness to recommend"
        onValueChange={setValue}
      />
      <p data-log>{value() + " of 10"}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Rating } from "@ui-kit/svelte";

  let value = $state(7);

  function changed(next: number): void {
    value = next;
  }
</script>

<div class="stack">
  <Rating {value} max={10} label="Willingness to recommend" onValueChange={changed} />
  <p data-log>{value + " of 10"}</p>
</div>
`,
};

TEMPLATES["resizable/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Resizable } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const panels = [
    { id: "sidebar", defaultSize: 30, min: 15 },
    { id: "main", defaultSize: 70 },
  ];
  const labels: Child[] = ["Sidebar", "Editor"];
  const log = ref("no gesture yet");

  function format(sizes: number[]): string {
    return sizes.map((size) => size + "%").join(" / ");
  }

  function changed(sizes: number[]): void {
    log.value = format(sizes);
  }
</script>

<template>
  <div>
    <Resizable
      label="Editor layout"
      :panels="panels"
      :children="labels"
      :on-resize="changed"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Resizable } from "@ui-kit/solid";
import type { Child, ResizablePanel } from "@ui-kit/core";

const panels: readonly ResizablePanel[] = [
  { id: "sidebar", defaultSize: 30, min: 15 },
  { id: "main", defaultSize: 70 },
];
const labels: Child[] = ["Sidebar", "Editor"];

/** The separator reports the sizes after a gesture; the host owns nothing to apply. */
export function Example() {
  const [log, setLog] = createSignal("no gesture yet");
  return (
    <div>
      <Resizable
        label="Editor layout"
        panels={panels}
        children={labels}
        onResize={(sizes) => setLog(sizes.map((size) => size + "%").join(" / "))}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Resizable } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const panels = [
    { id: "sidebar", defaultSize: 30, min: 15 },
    { id: "main", defaultSize: 70 },
  ];
  const labels: Child[] = ["Sidebar", "Editor"];
  let log = $state("no gesture yet");

  function changed(sizes: number[]): void {
    log = sizes.map((size) => size + "%").join(" / ");
  }
</script>

<div>
  <Resizable label="Editor layout" {panels} children={labels} onResize={changed} />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["scroll-area/vertical"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { ScrollArea } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const rows: Child[] = Array.from({ length: 24 }, (_, index) => ({
    tag: "p",
    children: ["Row " + String(index + 1) + " — enough text to overflow the viewport."],
  }));
  const log = ref("no scroll yet");

  function changed(position: { x: number; y: number }): void {
    log.value = "scrolled to " + Math.round(position.y) + "px";
  }
</script>

<template>
  <div class="stack">
    <div :style="{ height: '180px', width: '260px' }">
      <ScrollArea label="Activity log" :children="rows" :on-scroll="changed" />
    </div>
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { ScrollArea } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const rows: Child[] = Array.from({ length: 24 }, (_, index) => ({
  tag: "p",
  children: ["Row " + String(index + 1) + " — enough text to overflow the viewport."],
}));

/** The viewport scrolls; the host owns the box it is given and hears every position. */
export function Example() {
  const [log, setLog] = createSignal("no scroll yet");
  return (
    <div class="stack">
      <div style={{ height: "180px", width: "260px" }}>
        <ScrollArea
          label="Activity log"
          children={rows}
          onScroll={(position) => setLog("scrolled to " + Math.round(position.y) + "px")}
        />
      </div>
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { ScrollArea } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const rows: Child[] = Array.from({ length: 24 }, (_, index) => ({
    tag: "p",
    children: ["Row " + String(index + 1) + " — enough text to overflow the viewport."],
  }));
  let log = $state("no scroll yet");

  function changed(position: { x: number; y: number }): void {
    log = "scrolled to " + Math.round(position.y) + "px";
  }
</script>

<div class="stack">
  <div style="height: 180px; width: 260px">
    <ScrollArea label="Activity log" children={rows} onScroll={changed} />
  </div>
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["scroll-area/horizontal"] = {
  vue: `<script setup lang="ts">
  import { ScrollArea } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const wideRows: Child[] = Array.from({ length: 8 }, (_, index) => ({
    tag: "p",
    children: ["row-" + String(index + 1) + "-" + "0123456789".repeat(4)],
  }));
</script>

<template>
  <div style="width: 280px">
    <ScrollArea label="Wide data" orientation="horizontal" :children="wideRows" />
  </div>
</template>
`,
  solid: `import { ScrollArea } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const wideRows: Child[] = Array.from({ length: 8 }, (_, index) => ({
  tag: "p",
  children: ["row-" + String(index + 1) + "-" + "0123456789".repeat(4)],
}));

export function Example() {
  return (
    <div style={{ width: "280px" }}>
      <ScrollArea label="Wide data" orientation="horizontal" children={wideRows} />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { ScrollArea } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const wideRows: Child[] = Array.from({ length: 8 }, (_, index) => ({
    tag: "p",
    children: ["row-" + String(index + 1) + "-" + "0123456789".repeat(4)],
  }));
</script>

<div style="width: 280px">
  <ScrollArea label="Wide data" orientation="horizontal" children={wideRows} />
</div>
`,
};

TEMPLATES["scroll-area/both"] = {
  vue: `<script setup lang="ts">
  import { ScrollArea } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const wideRows: Child[] = Array.from({ length: 18 }, (_, index) => ({
    tag: "p",
    children: ["row-" + String(index + 1) + "-" + "0123456789".repeat(4)],
  }));
</script>

<template>
  <div style="height: 180px; width: 260px">
    <ScrollArea
      label="Code sample"
      orientation="both"
      :scrollbar-size="12"
      :children="wideRows"
    />
  </div>
</template>
`,
  solid: `import { ScrollArea } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const wideRows: Child[] = Array.from({ length: 18 }, (_, index) => ({
  tag: "p",
  children: ["row-" + String(index + 1) + "-" + "0123456789".repeat(4)],
}));

export function Example() {
  return (
    <div style={{ height: "180px", width: "260px" }}>
      <ScrollArea
        label="Code sample"
        orientation="both"
        scrollbarSize={12}
        children={wideRows}
      />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { ScrollArea } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const wideRows: Child[] = Array.from({ length: 18 }, (_, index) => ({
    tag: "p",
    children: ["row-" + String(index + 1) + "-" + "0123456789".repeat(4)],
  }));
</script>

<div style="height: 180px; width: 260px">
  <ScrollArea
    label="Code sample"
    orientation="both"
    scrollbarSize={12}
    children={wideRows}
  />
</div>
`,
};

TEMPLATES["scroll-area/fits"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { ScrollArea } from "@ui-kit/vue";
  import type { Child } from "@ui-kit/core";

  const rows: Child[] = Array.from({ length: 2 }, (_, index) => ({
    tag: "p",
    children: ["Row " + String(index + 1) + " — enough text to overflow the viewport."],
  }));
  const log = ref("at rest");

  function changed(position: { x: number; y: number }): void {
    log.value = "x " + position.x + ", y " + position.y;
  }
</script>

<template>
  <div class="stack">
    <div :style="{ height: '140px', width: '260px' }">
      <ScrollArea label="Short content" :children="rows" :on-scroll="changed" />
    </div>
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { ScrollArea } from "@ui-kit/solid";
import type { Child } from "@ui-kit/core";

const rows: Child[] = Array.from({ length: 2 }, (_, index) => ({
  tag: "p",
  children: ["Row " + String(index + 1) + " — enough text to overflow the viewport."],
}));

export function Example() {
  const [log, setLog] = createSignal("at rest");
  return (
    <div class="stack">
      <div style={{ height: "140px", width: "260px" }}>
        <ScrollArea
          label="Short content"
          children={rows}
          onScroll={(position) => setLog("x " + position.x + ", y " + position.y)}
        />
      </div>
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { ScrollArea } from "@ui-kit/svelte";
  import type { Child } from "@ui-kit/core";

  const rows: Child[] = Array.from({ length: 2 }, (_, index) => ({
    tag: "p",
    children: ["Row " + String(index + 1) + " — enough text to overflow the viewport."],
  }));
  let log = $state("at rest");

  function changed(position: { x: number; y: number }): void {
    log = "x " + position.x + ", y " + position.y;
  }
</script>

<div class="stack">
  <div style="height: 140px; width: 260px">
    <ScrollArea label="Short content" children={rows} onScroll={changed} />
  </div>
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["segmented-control/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { SegmentedControl } from "@ui-kit/vue";

  const items = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
    { value: "month", label: "Month" },
  ];
  const log = ref("week");

  function changed(next: string): void {
    log.value = next;
  }
</script>

<template>
  <div class="stack">
    <SegmentedControl
      label="Range"
      default-value="week"
      :items="items"
      :on-value-change="changed"
    />
    <p data-log>selected: {{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { SegmentedControl } from "@ui-kit/solid";
import type { SegmentedItem } from "@ui-kit/core";

const items: readonly SegmentedItem[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

/** Uncontrolled: arrows move the selection, every change is reported. */
export function Example() {
  const [log, setLog] = createSignal("week");
  return (
    <div class="stack">
      <SegmentedControl label="Range" defaultValue="week" items={items} onValueChange={setLog} />
      <p data-log>selected: {log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { SegmentedControl } from "@ui-kit/svelte";

  const items = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
    { value: "month", label: "Month" },
  ];
  let log = $state("week");

  function changed(next: string): void {
    log = next;
  }
</script>

<div class="stack">
  <SegmentedControl label="Range" defaultValue="week" {items} onValueChange={changed} />
  <p data-log>selected: {log}</p>
</div>
`,
};

TEMPLATES["segmented-control/controlled"] = {
  // Controlled: the host owns the value and can reset it from a Button the
  // control does not own.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Button, SegmentedControl } from "@ui-kit/vue";

  const value = ref("day");
  const items = [
    { value: "hour", label: "Hour" },
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
  ];

  function changed(next: string): void {
    value.value = next;
  }

  function reset(): void {
    value.value = "day";
  }
</script>

<template>
  <div class="stack">
    <SegmentedControl
      label="Granularity"
      :value="value"
      :items="items"
      :on-value-change="changed"
    />
    <div class="row">
      <Button label="Reset to day" :on-press="reset" />
      <span class="muted">value: {{ value }}</span>
    </div>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Button, SegmentedControl } from "@ui-kit/solid";
import type { SegmentedItem } from "@ui-kit/core";

const items: readonly SegmentedItem[] = [
  { value: "hour", label: "Hour" },
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
];

/** Controlled: a host Button resets the selection the control reports. */
export function Example() {
  const [value, setValue] = createSignal("day");
  return (
    <div class="stack">
      <SegmentedControl
        label="Granularity"
        value={value()}
        items={items}
        onValueChange={setValue}
      />
      <div class="row">
        <Button label="Reset to day" onPress={() => setValue("day")} />
        <span class="muted">value: {value()}</span>
      </div>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Button, SegmentedControl } from "@ui-kit/svelte";
  import type { SegmentedItem } from "@ui-kit/core";

  let value = $state("day");

  const items: readonly SegmentedItem[] = [
    { value: "hour", label: "Hour" },
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
  ];

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <SegmentedControl label="Granularity" {value} {items} onValueChange={changed} />
  <div class="row">
    <Button label="Reset to day" onClick={() => (value = "day")} />
    <span class="muted">value: {value}</span>
  </div>
</div>
`,
};

TEMPLATES["segmented-control/disabled"] = {
  // A disabled control has no tab stop; a disabled item is announced but
  // skipped by every movement.
  vue: `<script setup lang="ts">
  import { SegmentedControl } from "@ui-kit/vue";

  const all = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
    { value: "month", label: "Month" },
  ];
  const partial = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week (unavailable)", disabled: true },
    { value: "month", label: "Month" },
  ];
</script>

<template>
  <div class="stack">
    <SegmentedControl
      label="Disabled control"
      disabled
      default-value="week"
      :items="all"
    />
    <SegmentedControl
      label="Partially available"
      default-value="day"
      :items="partial"
    />
  </div>
</template>
`,
  solid: `import { SegmentedControl } from "@ui-kit/solid";
import type { SegmentedItem } from "@ui-kit/core";

const all: readonly SegmentedItem[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];
const partial: readonly SegmentedItem[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week (unavailable)", disabled: true },
  { value: "month", label: "Month" },
];

/** Root disabled removes the tab stop; an item disabled is skipped. */
export function Example() {
  return (
    <div class="stack">
      <SegmentedControl label="Disabled control" disabled defaultValue="week" items={all} />
      <SegmentedControl label="Partially available" defaultValue="day" items={partial} />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { SegmentedControl } from "@ui-kit/svelte";
  import type { SegmentedItem } from "@ui-kit/core";

  const all: readonly SegmentedItem[] = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week" },
    { value: "month", label: "Month" },
  ];
  const partial: readonly SegmentedItem[] = [
    { value: "day", label: "Day" },
    { value: "week", label: "Week (unavailable)", disabled: true },
    { value: "month", label: "Month" },
  ];
</script>

<div class="stack">
  <SegmentedControl label="Disabled control" disabled defaultValue="week" items={all} />
  <SegmentedControl label="Partially available" defaultValue="day" items={partial} />
</div>
`,
};

TEMPLATES["segmented-control/rtl"] = {
  // Inside dir=rtl the arrow pair follows the reading direction: ArrowLeft
  // moves to the next segment.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { SegmentedControl } from "@ui-kit/vue";

  const log = ref("small");
  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];

  function changed(next: string): void {
    log.value = next;
  }
</script>

<template>
  <div dir="rtl" class="stack">
    <SegmentedControl
      label="Size"
      default-value="small"
      :items="sizes"
      :on-value-change="changed"
    />
    <p data-log>selected: {{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { SegmentedControl } from "@ui-kit/solid";
import type { SegmentedItem } from "@ui-kit/core";

const sizes: readonly SegmentedItem[] = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

/** dir=rtl swaps the arrow pair; nothing else about the control changes. */
export function Example() {
  const [log, setLog] = createSignal("small");
  return (
    <div dir="rtl" class="stack">
      <SegmentedControl
        label="Size"
        defaultValue="small"
        items={sizes}
        onValueChange={setLog}
      />
      <p data-log>selected: {log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { SegmentedControl } from "@ui-kit/svelte";
  import type { SegmentedItem } from "@ui-kit/core";

  let log = $state("small");

  const sizes: readonly SegmentedItem[] = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];

  function changed(next: string): void {
    log = next;
  }
</script>

<div dir="rtl" class="stack">
  <SegmentedControl label="Size" defaultValue="small" {sizes} onValueChange={changed} />
  <p data-log>selected: {log}</p>
</div>
`,
};

TEMPLATES["separator/horizontal"] = {
  vue: `<script setup lang="ts">
  import { Separator } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <p>Above the line: the first block of content.</p>
    <Separator label="Section break" />
    <p>Below the line: the next block of content.</p>
  </div>
</template>
`,
  solid: `import { Separator } from "@ui-kit/solid";

/** A semantic separator: it has a role and the name the host gives it. */
export function Example() {
  return (
    <div class="stack">
      <p>Above the line: the first block of content.</p>
      <Separator label="Section break" />
      <p>Below the line: the next block of content.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Separator } from "@ui-kit/svelte";
</script>

<div class="stack">
  <p>Above the line: the first block of content.</p>
  <Separator label="Section break" />
  <p>Below the line: the next block of content.</p>
</div>
`,
};

TEMPLATES["sortable/vertical"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Sortable } from "@ui-kit/vue";

  interface Row {
    id: string;
    label: string;
  }

  const initial: Row[] = [
    { id: "design", label: "Design the empty state" },
    { id: "copy", label: "Write the release note" },
    { id: "ship", label: "Ship the release" },
  ];
  const rows = ref<Row[]>(initial);
  const log = ref("initial order");

  function inOrder(items: Row[], ids: string[]): Row[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const next: Row[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item !== undefined) {
        next.push(item);
      }
    }
    return next;
  }

  function reordered(ids: string[]): void {
    rows.value = inOrder(rows.value, ids);
    log.value = ids.join(" → ");
  }
</script>

<template>
  <div class="stack">
    <Sortable label="Tasks" :items="rows" :on-reorder="reordered" />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Sortable } from "@ui-kit/solid";
import type { SortableItem } from "@ui-kit/core";

const initial: readonly SortableItem[] = [
  { id: "design", label: "Design the empty state" },
  { id: "copy", label: "Write the release note" },
  { id: "ship", label: "Ship the release" },
];

function inOrder(items: readonly SortableItem[], ids: string[]): SortableItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const next: SortableItem[] = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (item !== undefined) {
      next.push(item);
    }
  }
  return next;
}

/** The host owns the order: the list reports the ids a drag settled on. */
export function Example() {
  const [rows, setRows] = createSignal<readonly SortableItem[]>(initial);
  const [log, setLog] = createSignal("initial order");
  return (
    <div class="stack">
      <Sortable
        label="Tasks"
        items={rows()}
        onReorder={(ids) => {
          setRows(inOrder(rows(), ids));
          setLog(ids.join(" → "));
        }}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Sortable } from "@ui-kit/svelte";
  import type { SortableItem } from "@ui-kit/core";

  const initial: readonly SortableItem[] = [
    { id: "design", label: "Design the empty state" },
    { id: "copy", label: "Write the release note" },
    { id: "ship", label: "Ship the release" },
  ];
  let rows = $state<readonly SortableItem[]>(initial);
  let log = $state("initial order");

  function inOrder(items: readonly SortableItem[], ids: string[]): SortableItem[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const next: SortableItem[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item !== undefined) {
        next.push(item);
      }
    }
    return next;
  }

  function reordered(ids: string[]): void {
    rows = inOrder(rows, ids);
    log = ids.join(" → ");
  }
</script>

<div class="stack">
  <Sortable label="Tasks" items={rows} onReorder={reordered} />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["sortable/horizontal"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Sortable } from "@ui-kit/vue";

  interface Row {
    id: string;
    label: string;
  }

  const initial: Row[] = [
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Audit the tokens" },
    { id: "motion", label: "Tune the motion" },
  ];
  const rows = ref<Row[]>(initial);
  const log = ref("initial order");

  function inOrder(items: Row[], ids: string[]): Row[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const next: Row[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item !== undefined) {
        next.push(item);
      }
    }
    return next;
  }

  function reordered(ids: string[]): void {
    rows.value = inOrder(rows.value, ids);
    log.value = ids.join(" → ");
  }
</script>

<template>
  <div class="stack">
    <Sortable
      label="Steps"
      orientation="horizontal"
      :items="rows"
      :on-reorder="reordered"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Sortable } from "@ui-kit/solid";
import type { SortableItem } from "@ui-kit/core";

const initial: readonly SortableItem[] = [
  { id: "guide", label: "Write the guide" },
  { id: "tokens", label: "Audit the tokens" },
  { id: "motion", label: "Tune the motion" },
];

function inOrder(items: readonly SortableItem[], ids: string[]): SortableItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const next: SortableItem[] = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (item !== undefined) {
      next.push(item);
    }
  }
  return next;
}

/** The host owns the order: the list reports the ids a drag settled on. */
export function Example() {
  const [rows, setRows] = createSignal<readonly SortableItem[]>(initial);
  const [log, setLog] = createSignal("initial order");
  return (
    <div class="stack">
      <Sortable
        label="Steps"
        orientation="horizontal"
        items={rows()}
        onReorder={(ids) => {
          setRows(inOrder(rows(), ids));
          setLog(ids.join(" → "));
        }}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Sortable } from "@ui-kit/svelte";
  import type { SortableItem } from "@ui-kit/core";

  const initial: readonly SortableItem[] = [
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Audit the tokens" },
    { id: "motion", label: "Tune the motion" },
  ];
  let rows = $state<readonly SortableItem[]>(initial);
  let log = $state("initial order");

  function inOrder(items: readonly SortableItem[], ids: string[]): SortableItem[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const next: SortableItem[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item !== undefined) {
        next.push(item);
      }
    }
    return next;
  }

  function reordered(ids: string[]): void {
    rows = inOrder(rows, ids);
    log = ids.join(" → ");
  }
</script>

<div class="stack">
  <Sortable label="Steps" orientation="horizontal" items={rows} onReorder={reordered} />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["sortable/disabled"] = {
  vue: `<script setup lang="ts">
  import { Sortable } from "@ui-kit/vue";

  interface Row {
    id: string;
    label: string;
  }

  const rows: Row[] = [
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Audit the tokens" },
    { id: "motion", label: "Tune the motion" },
    { id: "release", label: "Cut the release" },
  ];
</script>

<template>
  <Sortable label="Locked order" :items="rows" disabled />
</template>
`,
  solid: `import { Sortable } from "@ui-kit/solid";
import type { SortableItem } from "@ui-kit/core";

const rows: readonly SortableItem[] = [
  { id: "guide", label: "Write the guide" },
  { id: "tokens", label: "Audit the tokens" },
  { id: "motion", label: "Tune the motion" },
  { id: "release", label: "Cut the release" },
];

/** Disabled: no tab stop, no drag; the rows stay in the rendered order. */
export function Example() {
  return <Sortable label="Locked order" items={rows} disabled />;
}
`,
  svelte: `<script lang="ts">
  import { Sortable } from "@ui-kit/svelte";
  import type { SortableItem } from "@ui-kit/core";

  const rows: readonly SortableItem[] = [
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Audit the tokens" },
    { id: "motion", label: "Tune the motion" },
    { id: "release", label: "Cut the release" },
  ];
</script>

<Sortable label="Locked order" items={rows} disabled />
`,
};

TEMPLATES["sortable/distance"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Sortable } from "@ui-kit/vue";

  interface Row {
    id: string;
    label: string;
  }

  const initial: Row[] = [
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Audit the tokens" },
    { id: "motion", label: "Tune the motion" },
    { id: "release", label: "Cut the release" },
  ];
  const rows = ref<Row[]>(initial);
  const log = ref("no drag yet");

  function inOrder(items: Row[], ids: string[]): Row[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const next: Row[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item !== undefined) {
        next.push(item);
      }
    }
    return next;
  }

  function reordered(ids: string[]): void {
    rows.value = inOrder(rows.value, ids);
    log.value = "dragged: " + ids.join(" → ");
  }
</script>

<template>
  <div class="stack">
    <Sortable
      label="Links"
      :items="rows"
      :activation-distance="24"
      :on-reorder="reordered"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Sortable } from "@ui-kit/solid";
import type { SortableItem } from "@ui-kit/core";

const initial: readonly SortableItem[] = [
  { id: "guide", label: "Write the guide" },
  { id: "tokens", label: "Audit the tokens" },
  { id: "motion", label: "Tune the motion" },
  { id: "release", label: "Cut the release" },
];

function inOrder(items: readonly SortableItem[], ids: string[]): SortableItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const next: SortableItem[] = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (item !== undefined) {
      next.push(item);
    }
  }
  return next;
}

/** A 24px activation distance: a short press never becomes a drag. */
export function Example() {
  const [rows, setRows] = createSignal<readonly SortableItem[]>(initial);
  const [log, setLog] = createSignal("no drag yet");
  return (
    <div class="stack">
      <Sortable
        label="Links"
        items={rows()}
        activationDistance={24}
        onReorder={(ids) => {
          setRows(inOrder(rows(), ids));
          setLog("dragged: " + ids.join(" → "));
        }}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Sortable } from "@ui-kit/svelte";
  import type { SortableItem } from "@ui-kit/core";

  const initial: readonly SortableItem[] = [
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Audit the tokens" },
    { id: "motion", label: "Tune the motion" },
    { id: "release", label: "Cut the release" },
  ];
  let rows = $state<readonly SortableItem[]>(initial);
  let log = $state("no drag yet");

  function inOrder(items: readonly SortableItem[], ids: string[]): SortableItem[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const next: SortableItem[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item !== undefined) {
        next.push(item);
      }
    }
    return next;
  }

  function reordered(ids: string[]): void {
    rows = inOrder(rows, ids);
    log = "dragged: " + ids.join(" → ");
  }
</script>

<div class="stack">
  <Sortable
    label="Links"
    items={rows}
    activationDistance={24}
    onReorder={reordered}
  />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["sortable/gap-speed"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Sortable } from "@ui-kit/vue";

  interface Row {
    id: string;
    label: string;
  }

  const initial: Row[] = [
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Audit the tokens" },
    { id: "motion", label: "Tune the motion" },
    { id: "release", label: "Cut the release" },
  ];
  const rows = ref<Row[]>(initial);
  const instant = ref(false);

  function inOrder(items: Row[], ids: string[]): Row[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const next: Row[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item !== undefined) {
        next.push(item);
      }
    }
    return next;
  }

  function reordered(ids: string[]): void {
    rows.value = inOrder(rows.value, ids);
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button type="button" @click="instant = !instant">
        {{ instant ? "Animate the gaps" : "Make the gaps instant" }}
      </button>
      <span class="muted">{{ instant ? "animateGaps: false" : "gapDurationMs: 400" }}</span>
    </div>
    <Sortable
      label="Rows with configurable gaps"
      :items="rows"
      :animate-gaps="!instant"
      :gap-duration-ms="400"
      :on-reorder="reordered"
    />
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Sortable } from "@ui-kit/solid";
import type { SortableItem } from "@ui-kit/core";

const initial: readonly SortableItem[] = [
  { id: "guide", label: "Write the guide" },
  { id: "tokens", label: "Audit the tokens" },
  { id: "motion", label: "Tune the motion" },
  { id: "release", label: "Cut the release" },
];

function inOrder(items: readonly SortableItem[], ids: string[]): SortableItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const next: SortableItem[] = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (item !== undefined) {
      next.push(item);
    }
  }
  return next;
}

/** gapDurationMs sets the slide; animateGaps={false} removes it entirely. */
export function Example() {
  const [rows, setRows] = createSignal<readonly SortableItem[]>(initial);
  const [instant, setInstant] = createSignal(false);
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => setInstant((value) => !value)}>
          {instant() ? "Animate the gaps" : "Make the gaps instant"}
        </button>
        <span class="muted">{instant() ? "animateGaps: false" : "gapDurationMs: 400"}</span>
      </div>
      <Sortable
        label="Rows with configurable gaps"
        items={rows()}
        animateGaps={!instant()}
        gapDurationMs={400}
        onReorder={(ids) => setRows(inOrder(rows(), ids))}
      />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Sortable } from "@ui-kit/svelte";
  import type { SortableItem } from "@ui-kit/core";

  const initial: readonly SortableItem[] = [
    { id: "guide", label: "Write the guide" },
    { id: "tokens", label: "Audit the tokens" },
    { id: "motion", label: "Tune the motion" },
    { id: "release", label: "Cut the release" },
  ];
  let rows = $state<readonly SortableItem[]>(initial);
  let instant = $state(false);

  function inOrder(items: readonly SortableItem[], ids: string[]): SortableItem[] {
    const byId = new Map(items.map((item) => [item.id, item]));
    const next: SortableItem[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item !== undefined) {
        next.push(item);
      }
    }
    return next;
  }

  function reordered(ids: string[]): void {
    rows = inOrder(rows, ids);
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={() => (instant = !instant)}>
      {instant ? "Animate the gaps" : "Make the gaps instant"}
    </button>
    <span class="muted">{instant ? "animateGaps: false" : "gapDurationMs: 400"}</span>
  </div>
  <Sortable
    label="Rows with configurable gaps"
    items={rows}
    animateGaps={!instant}
    gapDurationMs={400}
    onReorder={reordered}
  />
</div>
`,
};

TEMPLATES["textarea/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Textarea } from "@ui-kit/vue";

  const log = ref("no Enter yet");

  function entered(value: string): void {
    log.value =
      value === "" ? "Enter on an empty field" : "Enter with " + value.length + " characters";
  }
</script>

<template>
  <div class="stack">
    <Textarea
      label="Release notes"
      placeholder="What changed?"
      :rows="4"
      :on-enter="entered"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Textarea } from "@ui-kit/solid";

/** Uncontrolled: Enter is reported, the textarea keeps its own text. */
export function Example() {
  const [log, setLog] = createSignal("no Enter yet");
  return (
    <div class="stack">
      <Textarea
        label="Release notes"
        placeholder="What changed?"
        rows={4}
        onEnter={(value) =>
          setLog(value === "" ? "Enter on an empty field" : "Enter with " + value.length + " characters")
        }
      />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Textarea } from "@ui-kit/svelte";

  let log = $state("no Enter yet");

  function entered(value: string): void {
    log = value === "" ? "Enter on an empty field" : "Enter with " + value.length + " characters";
  }
</script>

<div class="stack">
  <Textarea label="Release notes" placeholder="What changed?" rows={4} onEnter={entered} />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["textarea/count"] = {
  // showCount adds a polite live region; maxLength caps typing natively and
  // the over state is reached only by a host-supplied value.
  vue: `<script setup lang="ts">
  import { Textarea } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Textarea
      label="Summary"
      :rows="3"
      :max-length="120"
      show-count
      default-value="The queue drained twice as fast after the retry window was cut to thirty seconds."
    />
    <p class="muted">
      Delete some text: the count drops. Type past 120 characters: the field refuses the input.
    </p>
  </div>
</template>
`,
  solid: `import { Textarea } from "@ui-kit/solid";

/** showCount reads used / limit; native maxlength caps typing. */
export function Example() {
  return (
    <div class="stack">
      <Textarea
        label="Summary"
        rows={3}
        maxLength={120}
        showCount
        defaultValue="The queue drained twice as fast after the retry window was cut to thirty seconds."
      />
      <p class="muted">
        Delete some text: the count drops. Type past 120 characters: the field refuses the input.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Textarea } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Textarea
    label="Summary"
    rows={3}
    maxLength={120}
    showCount
    defaultValue="The queue drained twice as fast after the retry window was cut to thirty seconds."
  />
  <p class="muted">
    Delete some text: the count drops. Type past 120 characters: the field refuses the input.
  </p>
</div>
`,
};

TEMPLATES["textarea/autoresize"] = {
  // autoResize fits height to content on mount and after every input; rows
  // still sets the attribute but the measured height overwrites it.
  vue: `<script setup lang="ts">
  import { Textarea } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Textarea
      label="What changed?"
      placeholder="Start typing; the box follows the text."
      :rows="1"
      auto-resize
    />
    <p class="muted">
      rows still sets the attribute, but the measured height overwrites it as soon as the
      field is fitted.
    </p>
  </div>
</template>
`,
  solid: `import { Textarea } from "@ui-kit/solid";

/** autoResize: the box grows with the text and shrinks when it is deleted. */
export function Example() {
  return (
    <div class="stack">
      <Textarea
        label="What changed?"
        placeholder="Start typing; the box follows the text."
        rows={1}
        autoResize
      />
      <p class="muted">
        rows still sets the attribute, but the measured height overwrites it as soon as the
        field is fitted.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Textarea } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Textarea
    label="What changed?"
    placeholder="Start typing; the box follows the text."
    rows={1}
    autoResize
  />
  <p class="muted">
    rows still sets the attribute, but the measured height overwrites it as soon as the
    field is fitted.
  </p>
</div>
`,
};

TEMPLATES["textarea/clearable"] = {
  // clearable adds a clear button once the field has a value; Escape does the
  // same. Both are refused while disabled or read-only.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Textarea } from "@ui-kit/vue";

  const log = ref("nothing cleared yet");

  function cleared(): void {
    log.value = "cleared by the component; the host was told";
  }
</script>

<template>
  <div class="stack">
    <Textarea
      label="Search notes"
      :rows="2"
      clearable
      default-value="deploy log"
      :on-clear="cleared"
    />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Textarea } from "@ui-kit/solid";

/** clearable: the button appears with a value; Escape clears from the keyboard. */
export function Example() {
  const [log, setLog] = createSignal("nothing cleared yet");
  return (
    <div class="stack">
      <Textarea
        label="Search notes"
        rows={2}
        clearable
        defaultValue="deploy log"
        onClear={() => setLog("cleared by the component; the host was told")}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Textarea } from "@ui-kit/svelte";

  let log = $state("nothing cleared yet");

  function cleared(): void {
    log = "cleared by the component; the host was told";
  }
</script>

<div class="stack">
  <Textarea
    label="Search notes"
    rows={2}
    clearable
    defaultValue="deploy log"
    onClear={cleared}
  />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["textarea/states"] = {
  // invalid is only the host's verdict written as aria-invalid; required and
  // describedBy wire semantics without validating anything.
  vue: `<script setup lang="ts">
  import { Textarea } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <Textarea label="Disabled" disabled default-value="Cannot be edited or focused" />
    <Textarea label="Read-only" read-only default-value="Selectable and copyable, not editable" />
    <div>
      <Textarea
        label="Email"
        id="contact-email"
        required
        invalid
        described-by="contact-email-hint"
        :rows="2"
        default-value="not-an-address"
      />
      <p id="contact-email-hint" class="muted">Enter a full address, including the domain.</p>
    </div>
  </div>
</template>
`,
  solid: `import { Textarea } from "@ui-kit/solid";

/** The three states that stop a textarea behaving like an editor. */
export function Example() {
  return (
    <div class="stack">
      <Textarea label="Disabled" disabled defaultValue="Cannot be edited or focused" />
      <Textarea label="Read-only" readOnly defaultValue="Selectable and copyable, not editable" />
      <div>
        <Textarea
          label="Email"
          id="contact-email"
          required
          invalid
          describedBy="contact-email-hint"
          rows={2}
          defaultValue="not-an-address"
        />
        <p id="contact-email-hint" class="muted">
          Enter a full address, including the domain.
        </p>
      </div>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Textarea } from "@ui-kit/svelte";
</script>

<div class="stack">
  <Textarea label="Disabled" disabled defaultValue="Cannot be edited or focused" />
  <Textarea label="Read-only" readOnly defaultValue="Selectable and copyable, not editable" />
  <div>
    <Textarea
      label="Email"
      id="contact-email"
      required
      invalid
      describedBy="contact-email-hint"
      rows={2}
      defaultValue="not-an-address"
    />
    <p id="contact-email-hint" class="muted">Enter a full address, including the domain.</p>
  </div>
</div>
`,
};

TEMPLATES["time-input/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { TimeInput } from "@ui-kit/vue";

  interface Time {
    hour: number;
    minute: number;
  }

  const log = ref("no change yet");

  function format(value: Time | undefined): string {
    if (value === undefined) {
      return "nothing";
    }
    return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
  }

  function changed(value: Time | undefined): void {
    log.value = format(value);
  }
</script>

<template>
  <div class="stack">
    <TimeInput
      label="Starts at"
      :default-value="{ hour: 9, minute: 30 }"
      :on-value-change="changed"
    />
    <p data-log>reported: {{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { TimeInput } from "@ui-kit/solid";
import type { TimeValue } from "@ui-kit/core";

function format(value: TimeValue | undefined): string {
  if (value === undefined) {
    return "nothing";
  }
  return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
}

/** Uncontrolled: the spinbuttons keep the time and report each committed change. */
export function Example() {
  const [log, setLog] = createSignal("no change yet");
  return (
    <div class="stack">
      <TimeInput
        label="Starts at"
        defaultValue={{ hour: 9, minute: 30 }}
        onValueChange={(value) => setLog(format(value))}
      />
      <p data-log>reported: {log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { TimeInput } from "@ui-kit/svelte";

  interface Time {
    hour: number;
    minute: number;
  }

  let log = $state("no change yet");

  function format(value: Time | undefined): string {
    if (value === undefined) {
      return "nothing";
    }
    return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
  }

  function changed(value: Time | undefined): void {
    log = format(value);
  }
</script>

<div class="stack">
  <TimeInput label="Starts at" defaultValue={{ hour: 9, minute: 30 }} onValueChange={changed} />
  <p data-log>reported: {log}</p>
</div>
`,
};


TEMPLATES["time-input/hour12"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { TimeInput } from "@ui-kit/vue";
  import type { TimeValue } from "@ui-kit/core";

  const log = ref("14:05");

  function format(value: TimeValue | undefined): string {
    if (value === undefined) {
      return "no time";
    }
    return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
  }

  function changed(value: TimeValue | undefined): void {
    log.value = format(value);
  }
</script>

<template>
  <div class="stack">
    <TimeInput
      label="Reminder"
      hour12
      :minute-step="5"
      :default-value="{ hour: 14, minute: 5 }"
      :on-value-change="changed"
    />
    <p data-log>reported: {{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { TimeInput } from "@ui-kit/solid";
import type { TimeValue } from "@ui-kit/core";

function format(value: TimeValue | undefined): string {
  if (value === undefined) {
    return "no time";
  }
  return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
}

/** hour12 is presentation only; the reported value stays 0 to 23. */
export function Example() {
  const [log, setLog] = createSignal("14:05");
  return (
    <div class="stack">
      <TimeInput
        label="Reminder"
        hour12
        minuteStep={5}
        defaultValue={{ hour: 14, minute: 5 }}
        onValueChange={(value) => setLog(format(value))}
      />
      <p data-log>reported: {log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { TimeInput } from "@ui-kit/svelte";
  import type { TimeValue } from "@ui-kit/core";

  let log = $state("14:05");

  function format(value: TimeValue | undefined): string {
    if (value === undefined) {
      return "no time";
    }
    return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
  }

  function changed(value: TimeValue | undefined): void {
    log = format(value);
  }
</script>

<div class="stack">
  <TimeInput
    label="Reminder"
    hour12
    minuteStep={5}
    defaultValue={{ hour: 14, minute: 5 }}
    onValueChange={changed}
  />
  <p data-log>reported: {log}</p>
</div>
`,
};

TEMPLATES["time-input/single-field"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { TimeInput } from "@ui-kit/vue";
  import type { TimeValue } from "@ui-kit/core";

  const log = ref("no change yet");

  function format(value: TimeValue | undefined): string {
    if (value === undefined) {
      return "no time";
    }
    return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
  }

  function changed(value: TimeValue | undefined): void {
    log.value = format(value);
  }
</script>

<template>
  <div class="stack">
    <TimeInput
      label="Doors open"
      single-field
      :minute-step="15"
      :default-value="{ hour: 9, minute: 0 }"
      :on-value-change="changed"
    />
    <p data-log>reported: {{ log }}</p>
    <p class="muted">
      Type nonsense and press Enter: the text settles back to the time already in effect.
    </p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { TimeInput } from "@ui-kit/solid";
import type { TimeValue } from "@ui-kit/core";

function format(value: TimeValue | undefined): string {
  if (value === undefined) {
    return "no time";
  }
  return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
}

/** One field parses H:MM; plain arrows step minutes, Shift+Arrow steps the hour. */
export function Example() {
  const [log, setLog] = createSignal("no change yet");
  return (
    <div class="stack">
      <TimeInput
        label="Doors open"
        singleField
        minuteStep={15}
        defaultValue={{ hour: 9, minute: 0 }}
        onValueChange={(value) => setLog(format(value))}
      />
      <p data-log>reported: {log()}</p>
      <p class="muted">
        Type nonsense and press Enter: the text settles back to the time already in effect.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { TimeInput } from "@ui-kit/svelte";
  import type { TimeValue } from "@ui-kit/core";

  let log = $state("no change yet");

  function format(value: TimeValue | undefined): string {
    if (value === undefined) {
      return "no time";
    }
    return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
  }

  function changed(value: TimeValue | undefined): void {
    log = format(value);
  }
</script>

<div class="stack">
  <TimeInput
    label="Doors open"
    singleField
    minuteStep={15}
    defaultValue={{ hour: 9, minute: 0 }}
    onValueChange={changed}
  />
  <p data-log>reported: {log}</p>
  <p class="muted">
    Type nonsense and press Enter: the text settles back to the time already in effect.
  </p>
</div>
`,
};

TEMPLATES["time-input/controlled"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { TimeInput } from "@ui-kit/vue";
  import type { TimeValue } from "@ui-kit/core";

  const value = ref<TimeValue | undefined>({ hour: 7, minute: 45 });

  function format(next: TimeValue | undefined): string {
    if (next === undefined) {
      return "no time";
    }
    return String(next.hour).padStart(2, "0") + ":" + String(next.minute).padStart(2, "0");
  }

  function changed(next: TimeValue | undefined): void {
    value.value = next;
  }

  function set(): void {
    value.value = { hour: 16, minute: 20 };
  }
</script>

<template>
  <div class="stack">
    <TimeInput
      label="Stand-up"
      :value="value"
      :minute-step="15"
      :on-value-change="changed"
    />
    <p data-log>host value: {{ format(value) }}</p>
    <button type="button" @click="set">Set 16:20 from the host</button>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { TimeInput } from "@ui-kit/solid";
import type { TimeValue } from "@ui-kit/core";

function format(value: TimeValue | undefined): string {
  if (value === undefined) {
    return "no time";
  }
  return String(value.hour).padStart(2, "0") + ":" + String(value.minute).padStart(2, "0");
}

/** The host owns the time; the fields render whatever the host writes. */
export function Example() {
  const [value, setValue] = createSignal<TimeValue | undefined>({ hour: 7, minute: 45 });
  return (
    <div class="stack">
      <TimeInput
        label="Stand-up"
        value={value()}
        minuteStep={15}
        onValueChange={setValue}
      />
      <p data-log>host value: {format(value())}</p>
      <button type="button" onClick={() => setValue({ hour: 16, minute: 20 })}>
        Set 16:20 from the host
      </button>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { TimeInput } from "@ui-kit/svelte";
  import type { TimeValue } from "@ui-kit/core";

  let value = $state<TimeValue | undefined>({ hour: 7, minute: 45 });

  function format(next: TimeValue | undefined): string {
    if (next === undefined) {
      return "no time";
    }
    return String(next.hour).padStart(2, "0") + ":" + String(next.minute).padStart(2, "0");
  }
</script>

<div class="stack">
  <TimeInput label="Stand-up" {value} minuteStep={15} onValueChange={(next) => (value = next)} />
  <p data-log>host value: {format(value)}</p>
  <button type="button" onclick={() => (value = { hour: 16, minute: 20 })}>
    Set 16:20 from the host
  </button>
</div>
`,
};

TEMPLATES["time-input/states"] = {
  vue: `<script setup lang="ts">
  import { TimeInput } from "@ui-kit/vue";
</script>

<template>
  <div class="stack">
    <TimeInput label="Disabled" disabled :default-value="{ hour: 8, minute: 0 }" />
    <TimeInput label="Read-only" read-only :default-value="{ hour: 8, minute: 0 }" />
  </div>
</template>
`,
  solid: `import { TimeInput } from "@ui-kit/solid";

/** disabled leaves the tab order; readOnly stays focusable but refuses writes. */
export function Example() {
  return (
    <div class="stack">
      <TimeInput label="Disabled" disabled defaultValue={{ hour: 8, minute: 0 }} />
      <TimeInput label="Read-only" readOnly defaultValue={{ hour: 8, minute: 0 }} />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { TimeInput } from "@ui-kit/svelte";
</script>

<div class="stack">
  <TimeInput label="Disabled" disabled defaultValue={{ hour: 8, minute: 0 }} />
  <TimeInput label="Read-only" readOnly defaultValue={{ hour: 8, minute: 0 }} />
</div>
`,
};

TEMPLATES["timeline/basic"] = {
  vue: `<script setup lang="ts">
  import { Timeline } from "@ui-kit/vue";
  import type { TimelineItem } from "@ui-kit/core";

  const items: TimelineItem[] = [
    {
      id: "scheduled",
      title: "Release scheduled",
      description: "Tag v2.4.0 was cut from main.",
      time: "08:40",
      status: "complete",
    },
    {
      id: "migrated",
      title: "Database migrated",
      description: "Twelve migrations applied without a lock timeout.",
      time: "08:52",
      status: "complete",
    },
    {
      id: "deploying",
      title: "Deploying web",
      description: "Three of five instances are on the new build.",
      time: "09:03",
      status: "active",
    },
    { id: "verify", title: "Verify smoke tests", time: "09:15", status: "pending" },
  ];
</script>

<template>
  <Timeline label="Deployment history" :items="items" />
</template>
`,
  solid: `import { Timeline } from "@ui-kit/solid";
import type { TimelineItem } from "@ui-kit/core";

const items: readonly TimelineItem[] = [
  {
    id: "scheduled",
    title: "Release scheduled",
    description: "Tag v2.4.0 was cut from main.",
    time: "08:40",
    status: "complete",
  },
  {
    id: "migrated",
    title: "Database migrated",
    description: "Twelve migrations applied without a lock timeout.",
    time: "08:52",
    status: "complete",
  },
  {
    id: "deploying",
    title: "Deploying web",
    description: "Three of five instances are on the new build.",
    time: "09:03",
    status: "active",
  },
  { id: "verify", title: "Verify smoke tests", time: "09:15", status: "pending" },
];

/** A status is a value the host passes; the timeline renders it, it does not decide it. */
export function Example() {
  return <Timeline label="Deployment history" items={items} />;
}
`,
  svelte: `<script lang="ts">
  import { Timeline } from "@ui-kit/svelte";
  import type { TimelineItem } from "@ui-kit/core";

  const items: readonly TimelineItem[] = [
    {
      id: "scheduled",
      title: "Release scheduled",
      description: "Tag v2.4.0 was cut from main.",
      time: "08:40",
      status: "complete",
    },
    {
      id: "migrated",
      title: "Database migrated",
      description: "Twelve migrations applied without a lock timeout.",
      time: "08:52",
      status: "complete",
    },
    {
      id: "deploying",
      title: "Deploying web",
      description: "Three of five instances are on the new build.",
      time: "09:03",
      status: "active",
    },
    { id: "verify", title: "Verify smoke tests", time: "09:15", status: "pending" },
  ];
</script>

<Timeline label="Deployment history" {items} />
`,
};

TEMPLATES["timeline/statuses"] = {
  vue: `<script setup lang="ts">
  import { Timeline } from "@ui-kit/vue";
  import type { TimelineItem } from "@ui-kit/core";

  const items: TimelineItem[] = [
    { id: "done", title: "Read the file", description: "18,204 rows parsed.", status: "complete" },
    { id: "running", title: "Writing contacts", description: "11,900 of 18,204 written.", status: "active" },
    { id: "queued", title: "Writing companies", description: "Waits for contacts to finish.", status: "pending" },
    { id: "failed", title: "Deduplicate", description: "Stopped: 214 rows share one email.", status: "error" },
  ];
</script>

<template>
  <Timeline label="Import run" :items="items" />
</template>
`,
  solid: `import { Timeline } from "@ui-kit/solid";
import type { TimelineItem } from "@ui-kit/core";

const items: readonly TimelineItem[] = [
  { id: "done", title: "Read the file", description: "18,204 rows parsed.", status: "complete" },
  { id: "running", title: "Writing contacts", description: "11,900 of 18,204 written.", status: "active" },
  { id: "queued", title: "Writing companies", description: "Waits for contacts to finish.", status: "pending" },
  { id: "failed", title: "Deduplicate", description: "Stopped: 214 rows share one email.", status: "error" },
];

export function Example() {
  return <Timeline label="Import run" items={items} />;
}
`,
  svelte: `<script lang="ts">
  import { Timeline } from "@ui-kit/svelte";
  import type { TimelineItem } from "@ui-kit/core";

  const items: readonly TimelineItem[] = [
    { id: "done", title: "Read the file", description: "18,204 rows parsed.", status: "complete" },
    { id: "running", title: "Writing contacts", description: "11,900 of 18,204 written.", status: "active" },
    { id: "queued", title: "Writing companies", description: "Waits for contacts to finish.", status: "pending" },
    { id: "failed", title: "Deduplicate", description: "Stopped: 214 rows share one email.", status: "error" },
  ];
</script>

<Timeline label="Import run" {items} />
`,
};

TEMPLATES["timeline/horizontal"] = {
  vue: `<script setup lang="ts">
  import { Timeline } from "@ui-kit/vue";
  import type { TimelineItem } from "@ui-kit/core";

  const items: TimelineItem[] = [
    { id: "placed", title: "Placed", time: "10:02", status: "complete" },
    { id: "packed", title: "Packed", time: "13:40", status: "complete" },
    { id: "shipped", title: "Shipped", time: "17:15", status: "active" },
    { id: "delivered", title: "Delivered", status: "pending" },
  ];
</script>

<template>
  <Timeline label="Order stages" orientation="horizontal" :items="items" />
</template>
`,
  solid: `import { Timeline } from "@ui-kit/solid";
import type { TimelineItem } from "@ui-kit/core";

const items: readonly TimelineItem[] = [
  { id: "placed", title: "Placed", time: "10:02", status: "complete" },
  { id: "packed", title: "Packed", time: "13:40", status: "complete" },
  { id: "shipped", title: "Shipped", time: "17:15", status: "active" },
  { id: "delivered", title: "Delivered", status: "pending" },
];

export function Example() {
  return <Timeline label="Order stages" orientation="horizontal" items={items} />;
}
`,
  svelte: `<script lang="ts">
  import { Timeline } from "@ui-kit/svelte";
  import type { TimelineItem } from "@ui-kit/core";

  const items: readonly TimelineItem[] = [
    { id: "placed", title: "Placed", time: "10:02", status: "complete" },
    { id: "packed", title: "Packed", time: "13:40", status: "complete" },
    { id: "shipped", title: "Shipped", time: "17:15", status: "active" },
    { id: "delivered", title: "Delivered", status: "pending" },
  ];
</script>

<Timeline label="Order stages" orientation="horizontal" {items} />
`,
};

TEMPLATES["timeline/times"] = {
  vue: `<script setup lang="ts">
  import { Timeline } from "@ui-kit/vue";
  import type { TimelineItem } from "@ui-kit/core";

  const items: TimelineItem[] = [
    { id: "date", title: "Workspace created", time: "2024-03-01", status: "complete" },
    { id: "datetime", title: "First deploy", time: "2024-03-02T09:30:00Z", status: "complete" },
    { id: "daytime", title: "Cache warmed", time: "09:30", status: "complete" },
    { id: "relative", title: "Last edit", time: "yesterday", status: "active" },
  ];
</script>

<template>
  <Timeline label="Audit log" :items="items" />
</template>
`,
  solid: `import { Timeline } from "@ui-kit/solid";
import type { TimelineItem } from "@ui-kit/core";

const items: readonly TimelineItem[] = [
  { id: "date", title: "Workspace created", time: "2024-03-01", status: "complete" },
  { id: "datetime", title: "First deploy", time: "2024-03-02T09:30:00Z", status: "complete" },
  { id: "daytime", title: "Cache warmed", time: "09:30", status: "complete" },
  { id: "relative", title: "Last edit", time: "yesterday", status: "active" },
];

export function Example() {
  return <Timeline label="Audit log" items={items} />;
}
`,
  svelte: `<script lang="ts">
  import { Timeline } from "@ui-kit/svelte";
  import type { TimelineItem } from "@ui-kit/core";

  const items: readonly TimelineItem[] = [
    { id: "date", title: "Workspace created", time: "2024-03-01", status: "complete" },
    { id: "datetime", title: "First deploy", time: "2024-03-02T09:30:00Z", status: "complete" },
    { id: "daytime", title: "Cache warmed", time: "09:30", status: "complete" },
    { id: "relative", title: "Last edit", time: "yesterday", status: "active" },
  ];
</script>

<Timeline label="Audit log" {items} />
`,
};

TEMPLATES["timeline/empty"] = {
  vue: `<script setup lang="ts">
  import { Timeline } from "@ui-kit/vue";
  import type { TimelineItem } from "@ui-kit/core";

  const items: TimelineItem[] = [];
</script>

<template>
  <div class="stack">
    <Timeline label="Deployment history" :items="items" />
    <p class="muted">No deployments yet. Nothing is rendered for the list itself.</p>
  </div>
</template>
`,
  solid: `import { Timeline } from "@ui-kit/solid";
import type { TimelineItem } from "@ui-kit/core";

const items: readonly TimelineItem[] = [];

/** The component renders an empty ordered list; the host owns the empty message. */
export function Example() {
  return (
    <div class="stack">
      <Timeline label="Deployment history" items={items} />
      <p class="muted">No deployments yet. Nothing is rendered for the list itself.</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Timeline } from "@ui-kit/svelte";
  import type { TimelineItem } from "@ui-kit/core";

  const items: readonly TimelineItem[] = [];
</script>

<div class="stack">
  <Timeline label="Deployment history" {items} />
  <p class="muted">No deployments yet. Nothing is rendered for the list itself.</p>
</div>
`,
};

TEMPLATES["toggle/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Toggle } from "@ui-kit/vue";

  const log = ref("never pressed");

  function changed(pressed: boolean): void {
    log.value = "pressed=" + pressed;
  }
</script>

<template>
  <div class="stack">
    <Toggle label="Pin to top" :on-pressed-change="changed" />
    <p data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Toggle } from "@ui-kit/solid";

/** Uncontrolled: onPressedChange reports the state the toggle moved to. */
export function Example() {
  const [log, setLog] = createSignal("never pressed");
  return (
    <div class="stack">
      <Toggle label="Pin to top" onPressedChange={(pressed) => setLog("pressed=" + pressed)} />
      <p data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Toggle } from "@ui-kit/svelte";

  let log = $state("never pressed");

  function changed(pressed: boolean): void {
    log = "pressed=" + pressed;
  }
</script>

<div class="stack">
  <Toggle label="Pin to top" onPressedChange={changed} />
  <p data-log>{log}</p>
</div>
`,
};

TEMPLATES["toggle-group/multiple"] = {
  // type="multiple" keeps a set: every button is independent and the
  // reported value list grows and shrinks.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { ToggleGroup } from "@ui-kit/vue";

  const log = ref("bold + underline pressed");
  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];

  function changed(values: string[]): void {
    log.value = values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed";
  }
</script>

<template>
  <div class="stack">
    <ToggleGroup
      label="Text style"
      type="multiple"
      :items="formatting"
      :default-value="['bold', 'underline']"
      :on-value-change="changed"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { ToggleGroup } from "@ui-kit/solid";

const formatting = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];

/** multiple: the value is a set and every button toggles independently. */
export function Example() {
  const [log, setLog] = createSignal("bold + underline pressed");
  return (
    <div class="stack">
      <ToggleGroup
        label="Text style"
        type="multiple"
        items={formatting}
        defaultValue={["bold", "underline"]}
        onValueChange={(values) =>
          setLog(values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed")
        }
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { ToggleGroup } from "@ui-kit/svelte";

  let log = $state("bold + underline pressed");

  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];

  function changed(values: string[]): void {
    log = values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed";
  }
</script>

<div class="stack">
  <ToggleGroup
    label="Text style"
    type="multiple"
    items={formatting}
    defaultValue={["bold", "underline"]}
    onValueChange={changed}
  />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["toggle-group/disabled"] = {
  // Group disabled has no tab stop at all; an item-level disabled button is
  // skipped by the arrows and cannot be pressed.
  vue: `<script setup lang="ts">
  import { ToggleGroup } from "@ui-kit/vue";

  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
  const alignment = [
    { value: "left", label: "Left" },
    { value: "center", label: "Centre", disabled: true },
    { value: "right", label: "Right" },
  ];
</script>

<template>
  <div class="stack">
    <ToggleGroup
      label="Disabled group"
      :items="formatting"
      :default-value="['italic']"
      disabled
    />
    <ToggleGroup label="One disabled button" :items="alignment" :default-value="['left']" />
    <p class="muted">
      Tab skips the first group. In the second, ArrowRight moves from Left to Right.
    </p>
  </div>
</template>
`,
  solid: `import { ToggleGroup } from "@ui-kit/solid";

const formatting = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];
const alignment = [
  { value: "left", label: "Left" },
  { value: "center", label: "Centre", disabled: true },
  { value: "right", label: "Right" },
];

/** Group disabled has no tab stop; an item disabled is skipped by the arrows. */
export function Example() {
  return (
    <div class="stack">
      <ToggleGroup
        label="Disabled group"
        items={formatting}
        defaultValue={["italic"]}
        disabled
      />
      <ToggleGroup label="One disabled button" items={alignment} defaultValue={["left"]} />
      <p class="muted">
        Tab skips the first group. In the second, ArrowRight moves from Left to Right.
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { ToggleGroup } from "@ui-kit/svelte";

  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
  const alignment = [
    { value: "left", label: "Left" },
    { value: "center", label: "Centre", disabled: true },
    { value: "right", label: "Right" },
  ];
</script>

<div class="stack">
  <ToggleGroup label="Disabled group" items={formatting} defaultValue={["italic"]} disabled />
  <ToggleGroup label="One disabled button" items={alignment} defaultValue={["left"]} />
  <p class="muted">
    Tab skips the first group. In the second, ArrowRight moves from Left to Right.
  </p>
</div>
`,
};

TEMPLATES["toggle-group/controlled"] = {
  // Controlled: value puts the host in charge; a host button can clear the
  // set from outside.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { ToggleGroup } from "@ui-kit/vue";

  const pressed = ref<string[]>(["italic"]);
  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];

  function changed(values: string[]): void {
    pressed.value = values;
  }

  function clear(): void {
    pressed.value = [];
  }
</script>

<template>
  <div class="stack">
    <ToggleGroup
      label="Controlled formatting"
      :items="formatting"
      :value="pressed"
      :on-value-change="changed"
    />
    <div class="row">
      <button type="button" @click="clear">Clear from the host</button>
      <p class="muted" data-log>{{ pressed.length === 0 ? "nothing pressed" : pressed.join(" + ") }}</p>
    </div>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { ToggleGroup } from "@ui-kit/solid";

const formatting = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];

/** Controlled: the host owns the list and can clear it without a press. */
export function Example() {
  const [pressed, setPressed] = createSignal<string[]>(["italic"]);
  return (
    <div class="stack">
      <ToggleGroup
        label="Controlled formatting"
        items={formatting}
        value={pressed()}
        onValueChange={setPressed}
      />
      <div class="row">
        <button type="button" onClick={() => setPressed([])}>
          Clear from the host
        </button>
        <p class="muted" data-log>
          {pressed().length === 0 ? "nothing pressed" : pressed().join(" + ")}
        </p>
      </div>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { ToggleGroup } from "@ui-kit/svelte";

  let pressed = $state<string[]>(["italic"]);

  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];

  function changed(values: string[]): void {
    pressed = values;
  }
</script>

<div class="stack">
  <ToggleGroup
    label="Controlled formatting"
    items={formatting}
    {pressed}
    onValueChange={changed}
  />
  <div class="row">
    <button type="button" onclick={() => (pressed = [])}>Clear from the host</button>
    <p class="muted" data-log>{pressed.length === 0 ? "nothing pressed" : pressed.join(" + ")}</p>
  </div>
</div>
`,
};

TEMPLATES["toggle-group/vertical-rtl"] = {
  // orientation changes which arrow pair moves; a horizontal group inside
  // dir=rtl follows the reading direction.
  vue: `<script setup lang="ts">
  import { ToggleGroup } from "@ui-kit/vue";

  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
</script>

<template>
  <div class="row">
    <ToggleGroup
      label="Vertical formatting"
      orientation="vertical"
      :items="formatting"
      :default-value="['bold']"
    />
    <div dir="rtl">
      <ToggleGroup
        label="Formatting, right to left"
        :items="formatting"
        :default-value="['underline']"
      />
    </div>
  </div>
</template>
`,
  solid: `import { ToggleGroup } from "@ui-kit/solid";

const formatting = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];

/** Vertical moves on the up/down pair; RTL swaps the horizontal pair. */
export function Example() {
  return (
    <div class="row">
      <ToggleGroup
        label="Vertical formatting"
        orientation="vertical"
        items={formatting}
        defaultValue={["bold"]}
      />
      <div dir="rtl">
        <ToggleGroup
          label="Formatting, right to left"
          items={formatting}
          defaultValue={["underline"]}
        />
      </div>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { ToggleGroup } from "@ui-kit/svelte";

  const formatting = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
</script>

<div class="row">
  <ToggleGroup
    label="Vertical formatting"
    orientation="vertical"
    items={formatting}
    defaultValue={["bold"]}
  />
  <div dir="rtl">
    <ToggleGroup
      label="Formatting, right to left"
      items={formatting}
      defaultValue={["underline"]}
    />
  </div>
</div>
`,
};

TEMPLATES["toggle/icon"] = {
  // The icon is decorative next to a label: wrapped in aria-hidden, the
  // label stays the accessible name.
  vue: `<script setup lang="ts">
  import { Toggle } from "@ui-kit/vue";
</script>

<template>
  <div class="row">
    <Toggle label="Bold" :icon="[{ tag: 'span', children: ['B'] }]" />
    <Toggle label="Italic" :icon="[{ tag: 'span', children: ['I'] }]" />
  </div>
</template>
`,
  solid: `import { Toggle } from "@ui-kit/solid";

const bold = [{ tag: "span" as const, children: ["B"] }];
const italic = [{ tag: "span" as const, children: ["I"] }];

/** icon before the label: aria-hidden decoration, the label names the button. */
export function Example() {
  return (
    <div class="row">
      <Toggle label="Bold" icon={bold} />
      <Toggle label="Italic" icon={italic} />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Toggle } from "@ui-kit/svelte";

  const bold = [{ tag: "span" as const, children: ["B"] }];
  const italic = [{ tag: "span" as const, children: ["I"] }];
</script>

<div class="row">
  <Toggle label="Bold" icon={bold} />
  <Toggle label="Italic" icon={italic} />
</div>
`,
};

TEMPLATES["toggle/icon-only"] = {
  // With no label the icon's own text becomes the accessible name; an
  // SVG-only icon would leave the toggle nameless.
  vue: `<script setup lang="ts">
  import { Toggle } from "@ui-kit/vue";
</script>

<template>
  <Toggle :icon="[{ tag: 'span', children: ['★'] }]" />
</template>
`,
  solid: `import { Toggle } from "@ui-kit/solid";

const star = [{ tag: "span" as const, children: ["★"] }];

/** Icon-only: the glyph's text is the name, so a text glyph works. */
export function Example() {
  return <Toggle icon={star} />;
}
`,
  svelte: `<script lang="ts">
  import { Toggle } from "@ui-kit/svelte";

  const star = [{ tag: "span" as const, children: ["★"] }];
</script>

<Toggle icon={star} />
`,
};

TEMPLATES["toggle/controlled"] = {
  // Controlled: the host owns pressed and can flip it from outside; the
  // toggle renders whatever the host holds.
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Toggle } from "@ui-kit/vue";

  const pressed = ref(false);

  function changed(next: boolean): void {
    pressed.value = next;
  }

  function flip(): void {
    pressed.value = !pressed.value;
  }
</script>

<template>
  <div class="stack">
    <Toggle label="Show outlines" :pressed="pressed" :on-pressed-change="changed" />
    <p data-log>host state: pressed={{ pressed }}</p>
    <button type="button" @click="flip">Change it from the host</button>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Toggle } from "@ui-kit/solid";

/** Controlled: the host owns the value and can set it without a press. */
export function Example() {
  const [pressed, setPressed] = createSignal(false);
  return (
    <div class="stack">
      <Toggle label="Show outlines" pressed={pressed()} onPressedChange={setPressed} />
      <p data-log>host state: pressed={String(pressed())}</p>
      <button type="button" onClick={() => setPressed((current) => !current)}>
        Change it from the host
      </button>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Toggle } from "@ui-kit/svelte";

  let pressed = $state(false);

  function changed(next: boolean): void {
    pressed = next;
  }
</script>

<div class="stack">
  <Toggle label="Show outlines" {pressed} onPressedChange={changed} />
  <p data-log>host state: pressed={String(pressed)}</p>
  <button type="button" onclick={() => (pressed = !pressed)}>Change it from the host</button>
</div>
`,
};

TEMPLATES["toggle/disabled"] = {
  // disabled writes the native attribute and aria-disabled: out of the tab
  // order, and a press changes nothing.
  vue: `<script setup lang="ts">
  import { Toggle } from "@ui-kit/vue";
</script>

<template>
  <div class="row">
    <Toggle label="Locked on" default-pressed disabled />
    <Toggle label="Locked off" disabled />
  </div>
</template>
`,
  solid: `import { Toggle } from "@ui-kit/solid";

/** disabled: shows the state it holds but leaves the tab order entirely. */
export function Example() {
  return (
    <div class="row">
      <Toggle label="Locked on" defaultPressed disabled />
      <Toggle label="Locked off" disabled />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Toggle } from "@ui-kit/svelte";
</script>

<div class="row">
  <Toggle label="Locked on" defaultPressed disabled />
  <Toggle label="Locked off" disabled />
</div>
`,
};

TEMPLATES["toggle-group/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { ToggleGroup } from "@ui-kit/vue";

  const items = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
  const log = ref("bold pressed");

  function changed(values: string[]): void {
    log.value = values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed";
  }
</script>

<template>
  <div class="stack">
    <ToggleGroup
      label="Text formatting"
      :items="items"
      :default-value="['bold']"
      :on-value-change="changed"
    />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { ToggleGroup } from "@ui-kit/solid";
import type { ToggleGroupItem } from "@ui-kit/core";

const items: readonly ToggleGroupItem[] = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];

/** Single mode: pressing one button releases the other, and every set is reported. */
export function Example() {
  const [log, setLog] = createSignal("bold pressed");
  return (
    <div class="stack">
      <ToggleGroup
        label="Text formatting"
        items={items}
        defaultValue={["bold"]}
        onValueChange={(values) =>
          setLog(values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed")
        }
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { ToggleGroup } from "@ui-kit/svelte";

  const items = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
  let log = $state("bold pressed");

  function changed(values: string[]): void {
    log = values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed";
  }
</script>

<div class="stack">
  <ToggleGroup
    label="Text formatting"
    {items}
    defaultValue={["bold"]}
    onValueChange={changed}
  />
  <p class="muted" data-log>{log}</p>
</div>
`,
};

TEMPLATES["token-input/basic"] = {
  vue: `<script setup lang="ts">
  import { computed, ref } from "vue";
  import { TokenInput } from "@ui-kit/vue";
  import type { Token } from "@ui-kit/core";

  const tokens = ref<Token[]>([
    { id: "design", label: "design" },
    { id: "api", label: "api" },
  ]);
  const summary = computed(
    () => tokens.value.length + " tokens: " + tokens.value.map((token) => token.label).join(", "),
  );

  function changed(next: readonly Token[]): void {
    tokens.value = [...next];
  }
</script>

<template>
  <div class="stack">
    <TokenInput
      label="Labels"
      placeholder="Type a label and press Enter"
      :tokens="tokens"
      :on-tokens-change="changed"
    />
    <p class="muted" data-log>{{ summary }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { TokenInput } from "@ui-kit/solid";
import type { Token } from "@ui-kit/core";

/** The host owns the tokens; every added or removed token is reported as a list. */
export function Example() {
  const [tokens, setTokens] = createSignal<readonly Token[]>([
    { id: "design", label: "design" },
    { id: "api", label: "api" },
  ]);
  const summary = () =>
    tokens().length + " tokens: " + tokens().map((token) => token.label).join(", ");
  return (
    <div class="stack">
      <TokenInput
        label="Labels"
        placeholder="Type a label and press Enter"
        tokens={tokens()}
        onTokensChange={(next) => setTokens([...next])}
      />
      <p class="muted" data-log>{summary()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { TokenInput } from "@ui-kit/svelte";
  import type { Token } from "@ui-kit/core";

  let tokens = $state<Token[]>([
    { id: "design", label: "design" },
    { id: "api", label: "api" },
  ]);
  const summary = $derived(
    tokens.length + " tokens: " + tokens.map((token) => token.label).join(", "),
  );

  function changed(next: readonly Token[]): void {
    tokens = [...next];
  }
</script>

<div class="stack">
  <TokenInput
    label="Labels"
    placeholder="Type a label and press Enter"
    {tokens}
    onTokensChange={changed}
  />
  <p class="muted" data-log>{summary}</p>
</div>
`,
};

TEMPLATES["toolbar/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Toolbar } from "@ui-kit/vue";
  import type { ToolbarItem } from "@ui-kit/core";

  const items: ToolbarItem[] = [
    { value: "cut", label: "Cut" },
    { value: "copy", label: "Copy" },
    { value: "paste", label: "Paste" },
    { value: "paste-special", label: "Paste special", disabled: true },
    { value: "clear", label: "Clear" },
  ];
  const log = ref("nothing activated");

  function changed(value: string): void {
    log.value = value;
  }
</script>

<template>
  <div class="stack">
    <Toolbar label="Clipboard" :items="items" :on-action="changed" />
    <p class="muted" data-log>last action: {{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Toolbar } from "@ui-kit/solid";
import type { ToolbarItem } from "@ui-kit/core";

const items: readonly ToolbarItem[] = [
  { value: "cut", label: "Cut" },
  { value: "copy", label: "Copy" },
  { value: "paste", label: "Paste" },
  { value: "paste-special", label: "Paste special", disabled: true },
  { value: "clear", label: "Clear" },
];

/** One tab stop for the whole bar; the arrows move inside it. */
export function Example() {
  const [log, setLog] = createSignal("nothing activated");
  return (
    <div class="stack">
      <Toolbar label="Clipboard" items={items} onAction={setLog} />
      <p class="muted" data-log>last action: {log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Toolbar } from "@ui-kit/svelte";
  import type { ToolbarItem } from "@ui-kit/core";

  const items: readonly ToolbarItem[] = [
    { value: "cut", label: "Cut" },
    { value: "copy", label: "Copy" },
    { value: "paste", label: "Paste" },
    { value: "paste-special", label: "Paste special", disabled: true },
    { value: "clear", label: "Clear" },
  ];
  let log = $state("nothing activated");

  function changed(value: string): void {
    log = value;
  }
</script>

<div class="stack">
  <Toolbar label="Clipboard" {items} onAction={changed} />
  <p class="muted" data-log>last action: {log}</p>
</div>
`,
};

TEMPLATES["toolbar/vertical"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Toolbar } from "@ui-kit/vue";
  import type { ToolbarItem } from "@ui-kit/core";

  const items: ToolbarItem[] = [
    { value: "undo", label: "Undo" },
    { value: "redo", label: "Redo", disabled: true },
  ];
  const log = ref("nothing activated");

  function changed(value: string): void {
    log.value = value;
  }
</script>

<template>
  <div class="stack">
    <Toolbar label="History" orientation="vertical" :items="items" :on-action="changed" />
    <p class="muted" data-log>last action: {{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Toolbar } from "@ui-kit/solid";
import type { ToolbarItem } from "@ui-kit/core";

const items: readonly ToolbarItem[] = [
  { value: "undo", label: "Undo" },
  { value: "redo", label: "Redo", disabled: true },
];

/** orientation swaps the arrow pair to Up and Down; the look stays the host's. */
export function Example() {
  const [log, setLog] = createSignal("nothing activated");
  return (
    <div class="stack">
      <Toolbar
        label="History"
        orientation="vertical"
        items={items}
        onAction={setLog}
      />
      <p class="muted" data-log>last action: {log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Toolbar } from "@ui-kit/svelte";
  import type { ToolbarItem } from "@ui-kit/core";

  const items: readonly ToolbarItem[] = [
    { value: "undo", label: "Undo" },
    { value: "redo", label: "Redo", disabled: true },
  ];
  let log = $state("nothing activated");

  function changed(value: string): void {
    log = value;
  }
</script>

<div class="stack">
  <Toolbar label="History" orientation="vertical" {items} onAction={changed} />
  <p class="muted" data-log>last action: {log}</p>
</div>
`,
};

TEMPLATES["toolbar/disabled"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Toolbar } from "@ui-kit/vue";
  import type { ToolbarItem } from "@ui-kit/core";

  const items: ToolbarItem[] = [
    { value: "cut", label: "Cut" },
    { value: "copy", label: "Copy" },
    { value: "paste", label: "Paste" },
    { value: "paste-special", label: "Paste special", disabled: true },
    { value: "clear", label: "Clear" },
  ];
  const log = ref("nothing activated");

  function changed(value: string): void {
    log.value = value;
  }
</script>

<template>
  <div class="stack">
    <Toolbar label="Clipboard" :items="items" disabled :on-action="changed" />
    <p class="muted" data-log>last action: {{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Toolbar } from "@ui-kit/solid";
import type { ToolbarItem } from "@ui-kit/core";

const items: readonly ToolbarItem[] = [
  { value: "cut", label: "Cut" },
  { value: "copy", label: "Copy" },
  { value: "paste", label: "Paste" },
  { value: "paste-special", label: "Paste special", disabled: true },
  { value: "clear", label: "Clear" },
];

/** disabled removes the roving engine: no tab stop, no arrows, no report. */
export function Example() {
  const [log, setLog] = createSignal("nothing activated");
  return (
    <div class="stack">
      <Toolbar label="Clipboard" items={items} disabled onAction={setLog} />
      <p class="muted" data-log>last action: {log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Toolbar } from "@ui-kit/svelte";
  import type { ToolbarItem } from "@ui-kit/core";

  const items: readonly ToolbarItem[] = [
    { value: "cut", label: "Cut" },
    { value: "copy", label: "Copy" },
    { value: "paste", label: "Paste" },
    { value: "paste-special", label: "Paste special", disabled: true },
    { value: "clear", label: "Clear" },
  ];
  let log = $state("nothing activated");

  function changed(value: string): void {
    log = value;
  }
</script>

<div class="stack">
  <Toolbar label="Clipboard" {items} disabled onAction={changed} />
  <p class="muted" data-log>last action: {log}</p>
</div>
`,
};

TEMPLATES["toolbar/icons"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Toolbar } from "@ui-kit/vue";
  import type { ToolbarItem } from "@ui-kit/core";

  const items: ToolbarItem[] = [
    {
      value: "undo",
      label: "Undo",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u21b6"] }],
    },
    {
      value: "redo",
      label: "Redo",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u21b7"] }],
    },
    {
      value: "zoom-in",
      label: "Zoom in",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["+"] }],
    },
    {
      value: "zoom-out",
      label: "Zoom out",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["-"] }],
    },
  ];
  const log = ref("nothing activated");

  function changed(value: string): void {
    log.value = value;
  }
</script>

<template>
  <div class="stack">
    <Toolbar label="Zoom and history" :items="items" :on-action="changed" />
    <p class="muted" data-log>last action: {{ log }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Toolbar } from "@ui-kit/solid";
import type { ToolbarItem } from "@ui-kit/core";

const items: readonly ToolbarItem[] = [
  {
    value: "undo",
    label: "Undo",
    icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u21b6"] }],
  },
  {
    value: "redo",
    label: "Redo",
    icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u21b7"] }],
  },
  {
    value: "zoom-in",
    label: "Zoom in",
    icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["+"] }],
  },
  {
    value: "zoom-out",
    label: "Zoom out",
    icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["-"] }],
  },
];

/** icon is description content; the label stays the accessible name. */
export function Example() {
  const [log, setLog] = createSignal("nothing activated");
  return (
    <div class="stack">
      <Toolbar label="Zoom and history" items={items} onAction={setLog} />
      <p class="muted" data-log>last action: {log()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Toolbar } from "@ui-kit/svelte";
  import type { ToolbarItem } from "@ui-kit/core";

  const items: readonly ToolbarItem[] = [
    {
      value: "undo",
      label: "Undo",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u21b6"] }],
    },
    {
      value: "redo",
      label: "Redo",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u21b7"] }],
    },
    {
      value: "zoom-in",
      label: "Zoom in",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["+"] }],
    },
    {
      value: "zoom-out",
      label: "Zoom out",
      icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["-"] }],
    },
  ];
  let log = $state("nothing activated");

  function changed(value: string): void {
    log = value;
  }
</script>

<div class="stack">
  <Toolbar label="Zoom and history" {items} onAction={changed} />
  <p class="muted" data-log>last action: {log}</p>
</div>
`,
};

TEMPLATES["tree/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Tree } from "@ui-kit/vue";
  import type { TreeItem } from "@ui-kit/core";

  const project: TreeItem[] = [
    {
      id: "src",
      label: "src",
      children: [
        { id: "components", label: "components", children: [
          { id: "button.ts", label: "button.ts" },
          { id: "tree.ts", label: "tree.ts" },
        ] },
        { id: "index.ts", label: "index.ts" },
      ],
    },
    { id: "docs", label: "docs", children: [{ id: "guide.md", label: "guide.md" }] },
    { id: "readme.md", label: "readme.md" },
  ];
  const expanded = ["src", "components"];
  const selected = ref("readme.md");

  function changed(id: string): void {
    selected.value = id;
  }
</script>

<template>
  <div class="stack">
    <Tree
      label="Project files"
      :items="project"
      :default-expanded="expanded"
      :selected="selected"
      :on-select="changed"
    />
    <p class="muted" data-log>selected: {{ selected }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Tree } from "@ui-kit/solid";
import type { TreeItem } from "@ui-kit/core";

const project: readonly TreeItem[] = [
  {
    id: "src",
    label: "src",
    children: [
      {
        id: "components",
        label: "components",
        children: [
          { id: "button.ts", label: "button.ts" },
          { id: "tree.ts", label: "tree.ts" },
        ],
      },
      { id: "index.ts", label: "index.ts" },
    ],
  },
  { id: "docs", label: "docs", children: [{ id: "guide.md", label: "guide.md" }] },
  { id: "readme.md", label: "readme.md" },
];

/** The tree renders the visible rows of the host's data; the host owns expansion. */
export function Example() {
  const [selected, setSelected] = createSignal("readme.md");
  return (
    <div class="stack">
      <Tree
        label="Project files"
        items={project}
        defaultExpanded={["src", "components"]}
        selected={selected()}
        onSelect={setSelected}
      />
      <p class="muted" data-log>selected: {selected()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Tree } from "@ui-kit/svelte";
  import type { TreeItem } from "@ui-kit/core";

  const project: readonly TreeItem[] = [
    {
      id: "src",
      label: "src",
      children: [
        {
          id: "components",
          label: "components",
          children: [
            { id: "button.ts", label: "button.ts" },
            { id: "tree.ts", label: "tree.ts" },
          ],
        },
        { id: "index.ts", label: "index.ts" },
      ],
    },
    { id: "docs", label: "docs", children: [{ id: "guide.md", label: "guide.md" }] },
    { id: "readme.md", label: "readme.md" },
  ];
  let selected = $state("readme.md");

  function changed(id: string): void {
    selected = id;
  }
</script>

<div class="stack">
  <Tree
    label="Project files"
    items={project}
    defaultExpanded={["src", "components"]}
    {selected}
    onSelect={changed}
  />
  <p class="muted" data-log>selected: {selected}</p>
</div>
`,
};

TEMPLATES["tree-grid/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { TreeGrid } from "@ui-kit/vue";
  import type { TreeGridColumn, TreeItem } from "@ui-kit/core";

  const sizes = new Map<string, string>([
    ["src", "—"],
    ["components", "—"],
    ["button.ts", "7.4 kB"],
    ["table.ts", "21.8 kB"],
    ["tree-grid.ts", "15.2 kB"],
    ["index.ts", "2.1 kB"],
    ["docs", "—"],
    ["guide.md", "9.6 kB"],
    ["package.json", "1.3 kB"],
  ]);
  const project: TreeItem[] = [
    {
      id: "src",
      label: "src",
      children: [
        {
          id: "components",
          label: "components",
          children: [
            { id: "button.ts", label: "button.ts" },
            { id: "table.ts", label: "table.ts" },
            { id: "tree-grid.ts", label: "tree-grid.ts" },
          ],
        },
        { id: "index.ts", label: "index.ts" },
      ],
    },
    { id: "docs", label: "docs", children: [{ id: "guide.md", label: "guide.md" }] },
    { id: "package.json", label: "package.json" },
  ];
  const columns: TreeGridColumn[] = [
    { id: "name", header: "Name" },
    {
      id: "size",
      header: "Size",
      kind: "number",
      align: "right",
      width: 90,
      cell: (item) => sizes.get(item.id) ?? "",
    },
  ];
  const selected = ref<readonly string[]>(["index.ts"]);

  function changed(ids: string[]): void {
    selected.value = ids;
  }
</script>

<template>
  <div class="stack">
    <TreeGrid
      label="Project files"
      :columns="columns"
      :items="project"
      :default-expanded="['src', 'components']"
      selection="single"
      :selected="selected"
      :on-selection-change="changed"
    />
    <p class="muted" data-log>
      selected: {{ selected.length === 0 ? "none" : selected.join(", ") }}
    </p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { TreeGrid } from "@ui-kit/solid";
import type { TreeGridColumn, TreeItem } from "@ui-kit/core";

const sizes = new Map<string, string>([
  ["src", "—"],
  ["components", "—"],
  ["button.ts", "7.4 kB"],
  ["table.ts", "21.8 kB"],
  ["tree-grid.ts", "15.2 kB"],
  ["index.ts", "2.1 kB"],
  ["docs", "—"],
  ["guide.md", "9.6 kB"],
  ["package.json", "1.3 kB"],
]);
const project: readonly TreeItem[] = [
  {
    id: "src",
    label: "src",
    children: [
      {
        id: "components",
        label: "components",
        children: [
          { id: "button.ts", label: "button.ts" },
          { id: "table.ts", label: "table.ts" },
          { id: "tree-grid.ts", label: "tree-grid.ts" },
        ],
      },
      { id: "index.ts", label: "index.ts" },
    ],
  },
  { id: "docs", label: "docs", children: [{ id: "guide.md", label: "guide.md" }] },
  { id: "package.json", label: "package.json" },
];
const columns: readonly TreeGridColumn[] = [
  { id: "name", header: "Name" },
  {
    id: "size",
    header: "Size",
    kind: "number",
    align: "right",
    width: 90,
    cell: (item) => sizes.get(item.id) ?? "",
  },
];

/** The first column is the tree; the others are facts the tree's data does not carry. */
export function Example() {
  const [selected, setSelected] = createSignal<readonly string[]>(["index.ts"]);
  return (
    <div class="stack">
      <TreeGrid
        label="Project files"
        columns={columns}
        items={project}
        defaultExpanded={["src", "components"]}
        selection="single"
        selected={selected()}
        onSelectionChange={(ids) => setSelected(ids)}
      />
      <p class="muted" data-log>
        selected: {selected().length === 0 ? "none" : selected().join(", ")}
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { TreeGrid } from "@ui-kit/svelte";
  import type { TreeGridColumn, TreeItem } from "@ui-kit/core";

  const sizes = new Map<string, string>([
    ["src", "—"],
    ["components", "—"],
    ["button.ts", "7.4 kB"],
    ["table.ts", "21.8 kB"],
    ["tree-grid.ts", "15.2 kB"],
    ["index.ts", "2.1 kB"],
    ["docs", "—"],
    ["guide.md", "9.6 kB"],
    ["package.json", "1.3 kB"],
  ]);
  const project: readonly TreeItem[] = [
    {
      id: "src",
      label: "src",
      children: [
        {
          id: "components",
          label: "components",
          children: [
            { id: "button.ts", label: "button.ts" },
            { id: "table.ts", label: "table.ts" },
            { id: "tree-grid.ts", label: "tree-grid.ts" },
          ],
        },
        { id: "index.ts", label: "index.ts" },
      ],
    },
    { id: "docs", label: "docs", children: [{ id: "guide.md", label: "guide.md" }] },
    { id: "package.json", label: "package.json" },
  ];
  const columns: readonly TreeGridColumn[] = [
    { id: "name", header: "Name" },
    {
      id: "size",
      header: "Size",
      kind: "number",
      align: "right",
      width: 90,
      cell: (item) => sizes.get(item.id) ?? "",
    },
  ];
  let selected = $state<readonly string[]>(["index.ts"]);

  function changed(ids: string[]): void {
    selected = ids;
  }
</script>

<div class="stack">
  <TreeGrid
    label="Project files"
    {columns}
    items={project}
    defaultExpanded={["src", "components"]}
    selection="single"
    {selected}
    onSelectionChange={changed}
  />
  <p class="muted" data-log>
    selected: {selected.length === 0 ? "none" : selected.join(", ")}
  </p>
</div>
`,
};

TEMPLATES["trigger-menu/basic"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { TriggerMenu } from "@ui-kit/vue";
  import type { MenuItem } from "@ui-kit/core";

  const items: MenuItem[] = [
    { id: "new", label: "New file", shortcut: "mod+N" },
    { id: "open", label: "Open...", shortcut: "mod+O" },
    { id: "save", label: "Save", shortcut: "mod+S" },
    { id: "separator-1", label: "", kind: "separator" },
    { id: "delete", label: "Delete", disabled: true },
  ];
  const chosen = ref("nothing chosen");

  function selected(id: string): void {
    chosen.value = id;
  }
</script>

<template>
  <div class="stack">
    <TriggerMenu trigger-label="File actions" :items="items" :on-select="selected" />
    <p class="muted" data-log>chosen: {{ chosen }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { TriggerMenu } from "@ui-kit/solid";
import type { MenuItem } from "@ui-kit/core";

const items: readonly MenuItem[] = [
  { id: "new", label: "New file", shortcut: "mod+N" },
  { id: "open", label: "Open...", shortcut: "mod+O" },
  { id: "save", label: "Save", shortcut: "mod+S" },
  { id: "separator-1", label: "", kind: "separator" },
  { id: "delete", label: "Delete", disabled: true },
];

/** Uncontrolled: the trigger owns the panel, the chosen id is reported. */
export function Example() {
  const [chosen, setChosen] = createSignal("nothing chosen");
  return (
    <div class="stack">
      <TriggerMenu triggerLabel="File actions" items={items} onSelect={setChosen} />
      <p class="muted" data-log>chosen: {chosen()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { TriggerMenu } from "@ui-kit/svelte";
  import type { MenuItem } from "@ui-kit/core";

  const items: readonly MenuItem[] = [
    { id: "new", label: "New file", shortcut: "mod+N" },
    { id: "open", label: "Open...", shortcut: "mod+O" },
    { id: "save", label: "Save", shortcut: "mod+S" },
    { id: "separator-1", label: "", kind: "separator" },
    { id: "delete", label: "Delete", disabled: true },
  ];
  let chosen = $state("nothing chosen");

  function selected(id: string): void {
    chosen = id;
  }
</script>

<div class="stack">
  <TriggerMenu triggerLabel="File actions" {items} onSelect={selected} />
  <p class="muted" data-log>chosen: {chosen}</p>
</div>
`,
};

TEMPLATES["virtual-list/basic"] = {
  // The React variant measures the rendered window through the instance api,
  // which no adapter exposes. The port renders real rows through renderRow and
  // says so in the log line instead of inventing a measurement.
  vue: `<script setup lang="ts">
  import { VirtualList } from "@ui-kit/vue";

  function row(index: number): string[] {
    return ["Invoice " + (index + 1)];
  }
</script>

<template>
  <div class="stack">
    <VirtualList
      label="Invoices"
      :count="1000"
      :item-size="28"
      :height="200"
      :render-row="row"
    />
    <p class="muted" data-log>
      rendered window: measured through the instance api, which no adapter exposes
    </p>
  </div>
</template>
`,
  solid: `import { VirtualList } from "@ui-kit/solid";

/** The scroller renders a window of 1000 rows; renderRow fills the visible ones. */
export function Example() {
  return (
    <div class="stack">
      <VirtualList
        label="Invoices"
        count={1000}
        itemSize={28}
        height={200}
        renderRow={(index) => ["Invoice " + (index + 1)]}
      />
      <p class="muted" data-log>
        rendered window: measured through the instance api, which no adapter exposes
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { VirtualList } from "@ui-kit/svelte";

  function row(index: number): string[] {
    return ["Invoice " + (index + 1)];
  }
</script>

<div class="stack">
  <VirtualList label="Invoices" count={1000} itemSize={28} height={200} renderRow={row} />
  <p class="muted" data-log>
    rendered window: measured through the instance api, which no adapter exposes
  </p>
</div>
`,
};

TEMPLATES["virtual-list/empty"] = {
  // The React variant fills the data-empty slot and reads data-visible through
  // the instance. The port reaches the same public attributes through a
  // MutationObserver on the wrapper: data-visible is the documented contract,
  // not adapter-private state.
  vue: `<script setup lang="ts">
  import { onMounted, onUnmounted, ref } from "vue";
  import { VirtualList } from "@ui-kit/vue";

  const wrap = ref<HTMLElement | null>(null);
  const windowText = ref("");
  let observer: MutationObserver | undefined;

  onMounted(() => {
    const root = wrap.value;
    if (root === null) {
      return;
    }
    const scroller = root.querySelector<HTMLElement>("[data-visible]");
    if (scroller === null) {
      return;
    }
    const fill = (): void => {
      const empty = scroller.querySelector<HTMLElement>("[data-empty]");
      if (empty !== null && empty.textContent !== "No invoices match this filter") {
        empty.textContent = "No invoices match this filter";
      }
      windowText.value = scroller.getAttribute("data-visible") ?? "";
    };
    fill();
    observer = new MutationObserver(fill);
    observer.observe(scroller, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-visible"],
    });
  });
  onUnmounted(() => observer?.disconnect());
</script>

<template>
  <div ref="wrap" class="stack">
    <VirtualList label="Invoices" :count="0" :item-size="28" :height="80" />
    <p class="muted" data-log>
      data-visible: {{ windowText === "" ? "not measured yet" : windowText }}
    </p>
  </div>
</template>
`,
  solid: `import { createSignal, onCleanup, onMount } from "solid-js";
import { VirtualList } from "@ui-kit/solid";

/** count=0 renders the data-empty slot; the host fills it and reads data-visible. */
export function Example() {
  const [windowText, setWindowText] = createSignal("");
  let wrap: HTMLDivElement | undefined;

  onMount(() => {
    const scroller = wrap?.querySelector<HTMLElement>("[data-visible]");
    if (scroller === undefined || scroller === null) {
      return;
    }
    const fill = (): void => {
      const empty = scroller.querySelector<HTMLElement>("[data-empty]");
      if (empty !== null && empty.textContent !== "No invoices match this filter") {
        empty.textContent = "No invoices match this filter";
      }
      setWindowText(scroller.getAttribute("data-visible") ?? "");
    };
    fill();
    const observer = new MutationObserver(fill);
    observer.observe(scroller, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-visible"],
    });
    onCleanup(() => observer.disconnect());
  });

  return (
    <div ref={wrap} class="stack">
      <VirtualList label="Invoices" count={0} itemSize={28} height={80} />
      <p class="muted" data-log>
        data-visible: {windowText() === "" ? "not measured yet" : windowText()}
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { onMount } from "svelte";
  import { VirtualList } from "@ui-kit/svelte";

  let wrap: HTMLDivElement | undefined;
  let windowText = $state("");

  onMount(() => {
    const scroller = wrap?.querySelector<HTMLElement>("[data-visible]");
    if (scroller === undefined || scroller === null) {
      return;
    }
    const fill = (): void => {
      const empty = scroller.querySelector<HTMLElement>("[data-empty]");
      if (empty !== null && empty.textContent !== "No invoices match this filter") {
        empty.textContent = "No invoices match this filter";
      }
      windowText = scroller.getAttribute("data-visible") ?? "";
    };
    fill();
    const observer = new MutationObserver(fill);
    observer.observe(scroller, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-visible"],
    });
    return () => observer.disconnect();
  });
</script>

<div bind:this={wrap} class="stack">
  <VirtualList label="Invoices" count={0} itemSize={28} height={80} />
  <p class="muted" data-log>
    data-visible: {windowText === "" ? "not measured yet" : windowText}
  </p>
</div>
`,
};

TEMPLATES["virtual-list/overscan"] = {
  // Same public-attribute read as empty: two scrollers under one wrapper,
  // matched to their log lines by DOM order.
  vue: `<script setup lang="ts">
  import { onMounted, onUnmounted, ref } from "vue";
  import { VirtualList } from "@ui-kit/vue";

  const wrap = ref<HTMLElement | null>(null);
  const tightWindow = ref("");
  const looseWindow = ref("");
  let observer: MutationObserver | undefined;

  onMounted(() => {
    const root = wrap.value;
    if (root === null) {
      return;
    }
    const scrollers = [...root.querySelectorAll<HTMLElement>("[data-visible]")];
    const fill = (): void => {
      for (const row of root.querySelectorAll<HTMLElement>("[data-index]")) {
        const index = Number(row.dataset.index ?? "");
        if (!Number.isFinite(index)) {
          continue;
        }
        const text = "Invoice " + (index + 1);
        if (row.textContent !== text) {
          row.textContent = text;
        }
      }
      scrollers.forEach((scroller, position) => {
        const text = scroller.getAttribute("data-visible") ?? "";
        if (position === 0) {
          tightWindow.value = text;
        } else {
          looseWindow.value = text;
        }
      });
    };
    fill();
    observer = new MutationObserver(fill);
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-visible"],
    });
  });
  onUnmounted(() => observer?.disconnect());
</script>

<template>
  <div ref="wrap" class="stack">
    <VirtualList
      label="Invoices, no overscan"
      :count="500"
      :item-size="28"
      :height="140"
      :overscan="0"
    />
    <p class="muted" data-log>
      overscan 0: {{ tightWindow === "" ? "not measured yet" : tightWindow }}
    </p>
    <VirtualList
      label="Invoices, overscan three"
      :count="500"
      :item-size="28"
      :height="140"
      :overscan="3"
    />
    <p class="muted" data-log>
      overscan 3: {{ looseWindow === "" ? "not measured yet" : looseWindow }}
    </p>
  </div>
</template>
`,
  solid: `import { createSignal, onCleanup, onMount } from "solid-js";
import { VirtualList } from "@ui-kit/solid";

/** overscan is the extra rows above and below the viewport: 0 tight, 3 roomy. */
export function Example() {
  const [tightWindow, setTightWindow] = createSignal("");
  const [looseWindow, setLooseWindow] = createSignal("");
  let wrap: HTMLDivElement | undefined;

  onMount(() => {
    if (wrap === undefined) {
      return;
    }
    const scrollers = [...wrap.querySelectorAll<HTMLElement>("[data-visible]")];
    const fill = (): void => {
      for (const row of wrap?.querySelectorAll<HTMLElement>("[data-index]") ?? []) {
        const index = Number(row.dataset.index ?? "");
        if (!Number.isFinite(index)) {
          continue;
        }
        const text = "Invoice " + (index + 1);
        if (row.textContent !== text) {
          row.textContent = text;
        }
      }
      scrollers.forEach((scroller, position) => {
        const text = scroller.getAttribute("data-visible") ?? "";
        if (position === 0) {
          setTightWindow(text);
        } else {
          setLooseWindow(text);
        }
      });
    };
    fill();
    const observer = new MutationObserver(fill);
    observer.observe(wrap, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-visible"],
    });
    onCleanup(() => observer.disconnect());
  });

  return (
    <div ref={wrap} class="stack">
      <VirtualList
        label="Invoices, no overscan"
        count={500}
        itemSize={28}
        height={140}
        overscan={0}
      />
      <p class="muted" data-log>
        overscan 0: {tightWindow() === "" ? "not measured yet" : tightWindow()}
      </p>
      <VirtualList
        label="Invoices, overscan three"
        count={500}
        itemSize={28}
        height={140}
        overscan={3}
      />
      <p class="muted" data-log>
        overscan 3: {looseWindow() === "" ? "not measured yet" : looseWindow()}
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { onMount } from "svelte";
  import { VirtualList } from "@ui-kit/svelte";

  let wrap: HTMLDivElement | undefined;
  let tightWindow = $state("");
  let looseWindow = $state("");

  onMount(() => {
    if (wrap === undefined) {
      return;
    }
    const scrollers = [...wrap.querySelectorAll<HTMLElement>("[data-visible]")];
    const fill = (): void => {
      for (const row of wrap?.querySelectorAll<HTMLElement>("[data-index]") ?? []) {
        const index = Number(row.dataset.index ?? "");
        if (!Number.isFinite(index)) {
          continue;
        }
        const text = "Invoice " + (index + 1);
        if (row.textContent !== text) {
          row.textContent = text;
        }
      }
      scrollers.forEach((scroller, position) => {
        const text = scroller.getAttribute("data-visible") ?? "";
        if (position === 0) {
          tightWindow = text;
        } else {
          looseWindow = text;
        }
      });
    };
    fill();
    const observer = new MutationObserver(fill);
    observer.observe(wrap, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-visible"],
    });
    return () => observer.disconnect();
  });
</script>

<div bind:this={wrap} class="stack">
  <VirtualList
    label="Invoices, no overscan"
    count={500}
    itemSize={28}
    height={140}
    overscan={0}
  />
  <p class="muted" data-log>
    overscan 0: {tightWindow === "" ? "not measured yet" : tightWindow}
  </p>
  <VirtualList
    label="Invoices, overscan three"
    count={500}
    itemSize={28}
    height={140}
    overscan={3}
  />
  <p class="muted" data-log>
    overscan 3: {looseWindow === "" ? "not measured yet" : looseWindow}
  </p>
</div>
`,
};

TEMPLATES["virtual-list/render-row"] = {
  // renderRow fills the rows, so the observer only reads data-visible —
  // the same split the React variant's useVisibleWindow makes.
  vue: `<script setup lang="ts">
  import { onMounted, onUnmounted, ref } from "vue";
  import { VirtualList } from "@ui-kit/vue";

  const wrap = ref<HTMLElement | null>(null);
  const windowText = ref("");
  let observer: MutationObserver | undefined;

  function row(index: number): string[] {
    const invoice = String(index + 1).padStart(4, "0");
    return ["INV-" + invoice + " · £" + ((index % 9) + 1) * 25 + ".00"];
  }

  onMounted(() => {
    const scroller = wrap.value?.querySelector<HTMLElement>("[data-visible]");
    if (scroller === undefined || scroller === null) {
      return;
    }
    const read = (): void => {
      windowText.value = scroller.getAttribute("data-visible") ?? "";
    };
    read();
    observer = new MutationObserver(read);
    observer.observe(scroller, { attributes: true, attributeFilter: ["data-visible"] });
  });
  onUnmounted(() => observer?.disconnect());
</script>

<template>
  <div ref="wrap" class="stack">
    <VirtualList
      label="Invoices, rendered from JSX"
      :count="1000"
      :item-size="28"
      :height="200"
      :render-row="row"
    />
    <p class="muted" data-log>
      rendered window (end exclusive): {{ windowText === "" ? "not measured yet" : windowText }}
    </p>
  </div>
</template>
`,
  solid: `import { createSignal, onCleanup, onMount } from "solid-js";
import { VirtualList } from "@ui-kit/solid";

/** renderRow is a function of the data index; the window is read off data-visible. */
export function Example() {
  const [windowText, setWindowText] = createSignal("");
  let wrap: HTMLDivElement | undefined;

  onMount(() => {
    const scroller = wrap?.querySelector<HTMLElement>("[data-visible]");
    if (scroller === undefined || scroller === null) {
      return;
    }
    const read = (): void => {
      setWindowText(scroller.getAttribute("data-visible") ?? "");
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(scroller, { attributes: true, attributeFilter: ["data-visible"] });
    onCleanup(() => observer.disconnect());
  });

  return (
    <div ref={wrap} class="stack">
      <VirtualList
        label="Invoices, rendered from JSX"
        count={1000}
        itemSize={28}
        height={200}
        renderRow={(index) => [
          "INV-" + String(index + 1).padStart(4, "0") + " · £" + ((index % 9) + 1) * 25 + ".00",
        ]}
      />
      <p class="muted" data-log>
        rendered window (end exclusive): {windowText() === "" ? "not measured yet" : windowText()}
      </p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { onMount } from "svelte";
  import { VirtualList } from "@ui-kit/svelte";

  let wrap: HTMLDivElement | undefined;
  let windowText = $state("");

  function row(index: number): string[] {
    const invoice = String(index + 1).padStart(4, "0");
    return ["INV-" + invoice + " · £" + ((index % 9) + 1) * 25 + ".00"];
  }

  onMount(() => {
    const scroller = wrap?.querySelector<HTMLElement>("[data-visible]");
    if (scroller === undefined || scroller === null) {
      return;
    }
    const read = (): void => {
      windowText = scroller.getAttribute("data-visible") ?? "";
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(scroller, { attributes: true, attributeFilter: ["data-visible"] });
    return () => observer.disconnect();
  });
</script>

<div bind:this={wrap} class="stack">
  <VirtualList
    label="Invoices, rendered from JSX"
    count={1000}
    itemSize={28}
    height={200}
    renderRow={row}
  />
  <p class="muted" data-log>
    rendered window (end exclusive): {windowText === "" ? "not measured yet" : windowText}
  </p>
</div>
`,
};

TEMPLATES["waterfall/basic"] = {
  vue: `<script setup lang="ts">
  import { Waterfall } from "@ui-kit/vue";
  import type { Child, WaterfallItem } from "@ui-kit/core";

  const notes: WaterfallItem[] = [
    { id: "welcome", height: 96 },
    { id: "release", height: 140 },
    { id: "design", height: 72 },
    { id: "api", height: 112 },
    { id: "keyboard", height: 160 },
    { id: "testing", height: 84 },
  ];
  const cards: Child[] = notes.map((note) => ({
    tag: "div",
    attrs: {
      style:
        "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
    },
    children: [note.id],
  }));
</script>

<template>
  <Waterfall label="Notes" :items="notes" :columns="2" :gap="8" :children="cards" />
</template>
`,
  solid: `import { Waterfall } from "@ui-kit/solid";
import type { Child, WaterfallItem } from "@ui-kit/core";

const notes: readonly WaterfallItem[] = [
  { id: "welcome", height: 96 },
  { id: "release", height: 140 },
  { id: "design", height: 72 },
  { id: "api", height: 112 },
  { id: "keyboard", height: 160 },
  { id: "testing", height: 84 },
];
const cards: Child[] = notes.map((note) => ({
  tag: "div",
  attrs: {
    style:
      "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
  },
  children: [note.id],
}));

/** Items carry the height they should be rendered at; children are the cards. */
export function Example() {
  return <Waterfall label="Notes" items={notes} columns={2} gap={8} children={cards} />;
}
`,
  svelte: `<script lang="ts">
  import { Waterfall } from "@ui-kit/svelte";
  import type { Child, WaterfallItem } from "@ui-kit/core";

  const notes: readonly WaterfallItem[] = [
    { id: "welcome", height: 96 },
    { id: "release", height: 140 },
    { id: "design", height: 72 },
    { id: "api", height: 112 },
    { id: "keyboard", height: 160 },
    { id: "testing", height: 84 },
  ];
  const cards: Child[] = notes.map((note) => ({
    tag: "div",
    attrs: {
      style:
        "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
    },
    children: [note.id],
  }));
</script>

<Waterfall label="Notes" items={notes} columns={2} gap={8} children={cards} />
`,
};

TEMPLATES["waterfall/visible"] = {
  vue: `<script setup lang="ts">
  import { ref } from "vue";
  import { Waterfall } from "@ui-kit/vue";
  import type { Child, WaterfallItem } from "@ui-kit/core";

  const archive: WaterfallItem[] = Array.from({ length: 12 }, (_, index) => ({
    id: "note-" + String(index + 1),
    height: 110,
  }));
  const cards: Child[] = archive.map((item) => ({
    tag: "div",
    attrs: {
      style:
        "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
    },
    children: [item.id],
  }));
  const visible = ref("nothing reported yet");

  function changed(ids: string[]): void {
    visible.value = ids.length === 0 ? "nothing visible" : ids.join(", ");
  }
</script>

<template>
  <div class="stack">
    <div :style="{ display: 'grid', gridTemplateRows: 'minmax(0, 1fr)', height: '200px' }">
      <Waterfall
        label="Archive"
        :items="archive"
        :columns="2"
        :gap="8"
        :children="cards"
        :on-visible-change="changed"
      />
    </div>
    <p class="muted" data-log>visible: {{ visible }}</p>
  </div>
</template>
`,
  solid: `import { createSignal } from "solid-js";
import { Waterfall } from "@ui-kit/solid";
import type { Child, WaterfallItem } from "@ui-kit/core";

const archive: readonly WaterfallItem[] = Array.from({ length: 12 }, (_, index) => ({
  id: "note-" + String(index + 1),
  height: 110,
}));
const cards: Child[] = archive.map((item) => ({
  tag: "div",
  attrs: {
    style:
      "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
  },
  children: [item.id],
}));

/** The host constrains the root's height; the component reports what scrolls into view. */
export function Example() {
  const [visible, setVisible] = createSignal("nothing reported yet");
  return (
    <div class="stack">
      <div style={{ display: "grid", "grid-template-rows": "minmax(0, 1fr)", height: "200px" }}>
        <Waterfall
          label="Archive"
          items={archive}
          columns={2}
          gap={8}
          children={cards}
          onVisibleChange={(ids) =>
            setVisible(ids.length === 0 ? "nothing visible" : ids.join(", "))
          }
        />
      </div>
      <p class="muted" data-log>visible: {visible()}</p>
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Waterfall } from "@ui-kit/svelte";
  import type { Child, WaterfallItem } from "@ui-kit/core";

  const archive: readonly WaterfallItem[] = Array.from({ length: 12 }, (_, index) => ({
    id: "note-" + String(index + 1),
    height: 110,
  }));
  const cards: Child[] = archive.map((item) => ({
    tag: "div",
    attrs: {
      style:
        "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
    },
    children: [item.id],
  }));
  let visible = $state("nothing reported yet");

  function changed(ids: string[]): void {
    visible = ids.length === 0 ? "nothing visible" : ids.join(", ");
  }
</script>

<div class="stack">
  <div style="display: grid; grid-template-rows: minmax(0, 1fr); height: 200px">
    <Waterfall
      label="Archive"
      items={archive}
      columns={2}
      gap={8}
      children={cards}
      onVisibleChange={changed}
    />
  </div>
  <p class="muted" data-log>visible: {visible}</p>
</div>
`,
};

TEMPLATES["waterfall/columns"] = {
  vue: `<script setup lang="ts">
  import { Waterfall } from "@ui-kit/vue";
  import type { Child, WaterfallItem } from "@ui-kit/core";

  const samples: WaterfallItem[] = [
    { id: "one", height: 60 },
    { id: "two", height: 78 },
    { id: "three", height: 44 },
  ];
  const cards: Child[] = samples.map((item) => ({
    tag: "div",
    attrs: {
      style:
        "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
    },
    children: [item.id],
  }));
</script>

<template>
  <div class="stack">
    <p class="muted">columns=&quot;{0}&quot;, three items</p>
    <Waterfall label="One column" :items="samples" :columns="0" :gap="8" :children="cards" />
    <p class="muted">columns=&quot;{4}&quot;, the same three items</p>
    <Waterfall label="Four columns" :items="samples" :columns="4" :gap="8" :children="cards" />
  </div>
</template>
`,
  solid: `import { Waterfall } from "@ui-kit/solid";
import type { Child, WaterfallItem } from "@ui-kit/core";

const samples: readonly WaterfallItem[] = [
  { id: "one", height: 60 },
  { id: "two", height: 78 },
  { id: "three", height: 44 },
];
const cards: Child[] = samples.map((item) => ({
  tag: "div",
  attrs: {
    style:
      "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
  },
  children: [item.id],
}));

/** columns is clamped to at least one; extra columns stay empty. */
export function Example() {
  return (
    <div class="stack">
      <p class="muted">columns={"{0}"}, three items</p>
      <Waterfall label="One column" items={samples} columns={0} gap={8} children={cards} />
      <p class="muted">columns={"{4}"}, the same three items</p>
      <Waterfall label="Four columns" items={samples} columns={4} gap={8} children={cards} />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Waterfall } from "@ui-kit/svelte";
  import type { Child, WaterfallItem } from "@ui-kit/core";

  const samples: readonly WaterfallItem[] = [
    { id: "one", height: 60 },
    { id: "two", height: 78 },
    { id: "three", height: 44 },
  ];
  const cards: Child[] = samples.map((item) => ({
    tag: "div",
    attrs: {
      style:
        "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
    },
    children: [item.id],
  }));
</script>

<div class="stack">
  <p class="muted">columns="{'{0}'}", three items</p>
  <Waterfall label="One column" items={samples} columns={0} gap={8} children={cards} />
  <p class="muted">columns="{'{4}'}", the same three items</p>
  <Waterfall label="Four columns" items={samples} columns={4} gap={8} children={cards} />
</div>
`,
};

TEMPLATES["waterfall/gap"] = {
  vue: `<script setup lang="ts">
  import { Waterfall } from "@ui-kit/vue";
  import type { Child, WaterfallItem } from "@ui-kit/core";

  const samples: WaterfallItem[] = [
    { id: "one", height: 60 },
    { id: "two", height: 78 },
    { id: "three", height: 44 },
  ];
  const cards: Child[] = samples.map((item) => ({
    tag: "div",
    attrs: {
      style:
        "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
    },
    children: [item.id],
  }));
</script>

<template>
  <div class="stack">
    <p class="muted">gap=&quot;{0}&quot;</p>
    <Waterfall label="Tight" :items="samples" :columns="2" :gap="0" :children="cards" />
    <p class="muted">gap=&quot;{24}&quot;</p>
    <Waterfall label="Loose" :items="samples" :columns="2" :gap="24" :children="cards" />
  </div>
</template>
`,
  solid: `import { Waterfall } from "@ui-kit/solid";
import type { Child, WaterfallItem } from "@ui-kit/core";

const samples: readonly WaterfallItem[] = [
  { id: "one", height: 60 },
  { id: "two", height: 78 },
  { id: "three", height: 44 },
];
const cards: Child[] = samples.map((item) => ({
  tag: "div",
  attrs: {
    style:
      "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
  },
  children: [item.id],
}));

/** gap is the vertical space between stacked items; the gutter is the card's padding. */
export function Example() {
  return (
    <div class="stack">
      <p class="muted">gap={"{0}"}</p>
      <Waterfall label="Tight" items={samples} columns={2} gap={0} children={cards} />
      <p class="muted">gap={"{24}"}</p>
      <Waterfall label="Loose" items={samples} columns={2} gap={24} children={cards} />
    </div>
  );
}
`,
  svelte: `<script lang="ts">
  import { Waterfall } from "@ui-kit/svelte";
  import type { Child, WaterfallItem } from "@ui-kit/core";

  const samples: readonly WaterfallItem[] = [
    { id: "one", height: 60 },
    { id: "two", height: 78 },
    { id: "three", height: 44 },
  ];
  const cards: Child[] = samples.map((item) => ({
    tag: "div",
    attrs: {
      style:
        "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
    },
    children: [item.id],
  }));
</script>

<div class="stack">
  <p class="muted">gap="{'{0}'}"</p>
  <Waterfall label="Tight" items={samples} columns={2} gap={0} children={cards} />
  <p class="muted">gap="{'{24}'}"</p>
  <Waterfall label="Loose" items={samples} columns={2} gap={24} children={cards} />
</div>
`,
};

/** The React variant file a port mirrors, relative to the examples package. */
function reactPathOf(component, variant) {
  return "components/" + component + "/react/" + variant + ".tsx";
}

/**
 * The example id a generated React variant file names.
 *
 * Reading it (rather than assuming "<component>-<variant>") is what keeps the
 * template table honest: if the React tree renames or drops a variant, this
 * script fails instead of writing a port of a file that no longer exists.
 */
function reactExampleId(component, variant) {
  const path = join(examplesRoot, reactPathOf(component, variant));
  if (!existsSync(path)) {
    throw new Error("no React variant to port: " + path + " does not exist");
  }
  const source = readFileSync(path, "utf8");
  const match = /variantOf\(doc,\s*"([^"]+)"\)/.exec(source);
  if (match === null) {
    throw new Error("cannot read the variant id from " + path + ": no variantOf(doc, \"...\") call");
  }
  return match[1];
}

/** One template, or a failure that names the key the table is missing. */
function templateFor(component, variant) {
  const template = TEMPLATES[component + "/" + variant];
  if (template === undefined) {
    throw new Error("no template for " + component + "/" + variant + "; add one to TEMPLATES");
  }
  return template;
}

/** The file name a port gets: the React variant slug plus the framework extension. */
function fileNameFor(framework, variant) {
  return variant + framework.extension;
}

/** One generated port file: its banner, then the template body. */
function fileText(framework, entry, id) {
  const body = templateFor(entry.component, entry.variant)[framework.id];
  if (body === undefined) {
    throw new Error("the " + framework.id + " template for " + entry.component + "/" + entry.variant + " is missing");
  }
  return headerFor(framework, reactPathOf(entry.component, entry.variant), id) + body;
}

/** Writes a file only when its content differs; returns "written" or "unchanged". */
function writeIfChanged(path, content) {
  if (existsSync(path) && readFileSync(path, "utf8") === content) {
    return "unchanged";
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  return "written";
}

// Validate the table before writing anything: a curated variant with no template
// and a template with no curated variant are both curator errors, and a partial
// tree written before the failure would be worse than no tree at all.
for (const entry of CURATED) {
  for (const framework of FRAMEWORKS) {
    if (templateFor(entry.component, entry.variant)[framework.id] === undefined) {
      throw new Error("no " + framework.id + " template for " + entry.component + "/" + entry.variant);
    }
  }
}
for (const key of Object.keys(TEMPLATES)) {
  const parts = key.split("/");
  const component = parts[0];
  const variant = parts[1];
  if (component === undefined || variant === undefined) {
    throw new Error("template key " + key + " is not <component>/<variant>");
  }
  const curated = CURATED.some((entry) => entry.component === component && entry.variant === variant);
  if (!curated) {
    throw new Error("template " + key + " has no CURATED entry, so it would never be written");
  }
  reactExampleId(component, variant);
}

const counts = { written: 0, unchanged: 0, removed: 0 };
const expected = new Set();
for (const entry of CURATED) {
  const id = reactExampleId(entry.component, entry.variant);
  for (const framework of FRAMEWORKS) {
    const relativePath = join(entry.component, framework.id, fileNameFor(framework, entry.variant));
    expected.add(relativePath);
    const outcome = writeIfChanged(join(treeDir, relativePath), fileText(framework, entry, id));
    counts[outcome] += 1;
    if (outcome === "written") {
      console.log("framework-examples: wrote " + relativePath);
    }
  }
}

// Remove only files this script owns: a .vue/.tsx/.svelte file in one of the
// three framework directories under a curated component. Anything else in the
// tree is left alone, and the shape check keeps the removal inside the curated
// directories so a sibling generator file is never touched.
for (const entry of CURATED) {
  for (const framework of FRAMEWORKS) {
    const directory = join(treeDir, entry.component, framework.id);
    if (!existsSync(directory) || !statSync(directory).isDirectory()) {
      continue;
    }
    for (const name of readdirSync(directory)) {
      const relativePath = join(entry.component, framework.id, name);
      if (expected.has(relativePath)) {
        continue;
      }
      const usable = name.endsWith(".vue") || name.endsWith(".tsx") || name.endsWith(".svelte");
      if (!usable) {
        continue;
      }
      rmSync(join(directory, name), { force: true });
      counts.removed += 1;
      console.log("framework-examples: removed " + relativePath);
    }
  }
}

console.log(
  "framework-examples: " + CURATED.length + " curated variants x " + FRAMEWORKS.length +
    " frameworks = " + expected.size + " files",
);
console.log(
  "framework-examples: " + counts.written + " written, " + counts.unchanged + " unchanged, " +
    counts.removed + " removed -> " + relative(repoRoot, treeDir),
);
