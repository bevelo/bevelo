import { createParts } from "@bevelo/react/primitive"
import { reactions } from "../reactions-keyboard"

const { Root: Reactions, Reaction } = createParts(reactions, {
  root: "div",
  reaction: "button",
})

function Example() {
  return (
    <Reactions>
      <Reaction scope="thumbs-up">👍</Reaction>
      <Reaction scope="heart">❤️</Reaction>
      <Reaction scope="laugh">😂</Reaction>
      <Reaction scope="celebrate">🎉</Reaction>
    </Reactions>
  )
}

export { Example }
