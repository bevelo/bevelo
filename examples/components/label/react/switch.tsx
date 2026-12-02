import { Label } from "@bevelo/react/label"
import { Switch, SwitchThumb } from "@bevelo/react/switch"

function Example() {
  return (
    <div data-slot="row">
      <Switch id="updates">
        <SwitchThumb />
      </Switch>
      <Label for="updates">Email me product updates</Label>
    </div>
  )
}

export { Example }
