import { Toggle, ToggleGroup, ToggleIcon } from "@bevelo/react/toggle"
import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
} from "lucide-react"

const alignments = [
  {
    value: "start",
    label: "Align start",
    icon: AlignLeftIcon,
  },
  {
    value: "center",
    label: "Align center",
    icon: AlignCenterIcon,
  },
  { value: "end", label: "Align end", icon: AlignRightIcon },
]

function Example() {
  return (
    <ToggleGroup
      defaultValue={["start"]}
      aria-label="Text alignment"
    >
      {alignments.map((item) => (
        <Toggle key={item.value} value={item.value} aria-label={item.label}>
          <ToggleIcon>
            <item.icon />
          </ToggleIcon>
        </Toggle>
      ))}
    </ToggleGroup>
  )
}

export { Example }
