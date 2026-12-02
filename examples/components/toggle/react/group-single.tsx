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
    mirror: true,
  },
  {
    value: "center",
    label: "Align center",
    icon: AlignCenterIcon,
    mirror: false,
  },
  { value: "end", label: "Align end", icon: AlignRightIcon, mirror: true },
]

function Example() {
  return (
    <ToggleGroup
      defaultValue={["start"]}
      deselectable={false}
      aria-label="Text alignment"
    >
      {alignments.map((item) => (
        <Toggle key={item.value} value={item.value} aria-label={item.label}>
          <ToggleIcon mirror={item.mirror}>
            <item.icon />
          </ToggleIcon>
        </Toggle>
      ))}
    </ToggleGroup>
  )
}

export { Example }
