// @ts-nocheck -- Upstream runtime fixture; compat APIs are typechecked in their own packages.
import { useState } from "react"
import { motion } from "@ui-kit/react/compat"

const styleA = {
    width: 300,
    height: 300,
    background: "white",
    borderRadius: "10px",
}

export const App = () => {
    const [state, setState] = useState(0)

    const onDrag = () => {
        setState(state + 10)
    }

    return (
        <motion.div
            drag="x"
            dragConstraints={{ left: -500, right: 500 }}
            dragElastic
            dragMomentum
            dragTransition={{ bounceStiffness: 200, bounceDamping: 40 }}
            onDrag={onDrag}
            style={styleA}
        />
    )
}
