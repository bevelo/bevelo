import { Autocomplete, AutocompleteInput } from "@bevelo/react/autocomplete";
import { Combobox, ComboboxInput } from "@bevelo/react/combobox";
import { Command, CommandInput } from "@bevelo/react/command";
import { Input } from "@bevelo/react/input";
import { MentionMenu } from "@bevelo/react/mention-menu";
import { PasswordInput, PasswordInputControl } from "@bevelo/react/password-input";
import { Textarea } from "@bevelo/react/textarea";
import { TokenInput } from "@bevelo/react/token-input";
import * as React from "react";
import { createRoot } from "react-dom/client";

/** Holds one control's text, so a keystroke goes through the page's state and back. */
function Held({ children }: { children: (text: string, setText: (text: string) => void) => React.ReactNode }) {
  const [text, setText] = React.useState("");
  return <div>{children(text, setText)}</div>;
}

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Held>{(text, set) => <Input label="Input" value={text} onChange={set} />}</Held>
      <Held>{(text, set) => <Textarea label="Textarea" value={text} onChange={set} />}</Held>
      <Held>{(text, set) => <PasswordInput label="Password" value={text} onChange={set} />}</Held>
      <Held>
        {(text, set) => (
          <PasswordInput value={text} onChange={set}>
            <PasswordInputControl aria-label="Password parts" />
          </PasswordInput>
        )}
      </Held>
      <Held>{(text, set) => <Combobox label="Combobox" options={[]} inputValue={text} onInput={set as never} />}</Held>
      <Held>
        {(text, set) => (
          <Combobox inputValue={text} onInput={set as never}>
            <ComboboxInput aria-label="Combobox parts" />
          </Combobox>
        )}
      </Held>
      <Held>{(text, set) => <Autocomplete label="Autocomplete" options={[]} value={text} onChange={set} />}</Held>
      <Held>
        {(text, set) => (
          <Autocomplete value={text} onChange={set}>
            <AutocompleteInput aria-label="Autocomplete parts" />
          </Autocomplete>
        )}
      </Held>
      <Held>
        {(text, set) => (
          <Command query={text} onInput={set}>
            <CommandInput aria-label="Command parts" />
          </Command>
        )}
      </Held>
      <Held>{(text, set) => <TokenInput label="Tokens" tokens={[]} inputValue={text} onInput={set} />}</Held>
      <Held>{(text, set) => <MentionMenu label="Mention" items={[]} text={text} onTextChange={set} />}</Held>
    </div>
  );
}

/** A palette covers the page, so it opens on a page of its own. */
function Palette() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Held>{(text, set) => <Command defaultOpen label="Palette" groups={[]} query={text} onInput={set} />}</Held>
    </div>
  );
}

export function mount(root: HTMLElement): void {
  const palette = new URLSearchParams(location.search).has("palette");
  createRoot(root).render(palette ? <Palette /> : <Fixture />);
}
