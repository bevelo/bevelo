import { createParts } from "@bevelo/react/primitive"
import { reactions } from "../reactions"

const { Root: Reactions, Reaction } = createParts(reactions, {
  root: "div",
  reaction: "button",
})

function Example() {
  return (
    <Reactions aria-label="Reactions">
      <Reaction scope="thumbs-up" aria-label="Thumbs up">
        👍
      </Reaction>
      <Reaction scope="heart" aria-label="Heart">
        ❤️
      </Reaction>
      <Reaction scope="laugh" aria-label="Laugh">
        😂
      </Reaction>
      <Reaction scope="celebrate" aria-label="Celebrate">
        🎉
      </Reaction>
    </Reactions>
  )
}

export { Example }
