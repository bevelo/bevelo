// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPage,
} from "@bevelo/react/command"
import * as React from "react"
import { useLog } from "../../../shared/react/log"

const themes = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
]

function Example() {
  const [query, setQuery] = React.useState("")
  const [pages, setPages] = React.useState(["theme"])
  const log = useLog()
  return (
    <Command
      onHighlight={(next) => {
        log(`Highlighted ${next ?? "nothing"}`)
      }}
      query={query}
      onInput={(next) => {
        setQuery(next)
        log(`Query “${next}”`)
      }}
      pages={pages}
      onPagesChange={(next) => {
        setPages(next)
        log(`Pages [${next.join(", ")}]`)
      }}
      onRun={(next) => log(`Ran ${next}`)}
    >
      <CommandInput aria-label="Search themes" placeholder="Search themes…" />
      <CommandList>
        <CommandPage>
          <CommandItem value="theme" page="theme">
            Change theme…
          </CommandItem>
        </CommandPage>
        <CommandPage value="theme">
          {themes.map((theme) => (
            <CommandItem key={theme.value} value={theme.value}>
              {theme.label}
            </CommandItem>
          ))}
        </CommandPage>
      </CommandList>
    </Command>
  )
}

export { Example }
