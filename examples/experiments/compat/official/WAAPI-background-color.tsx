// @ts-nocheck -- Upstream runtime fixture; compat APIs are typechecked in their own packages.
import { useState } from "react"
import { motion } from "@bevelo/react/compat"

const style = {
    width: 100,
    height: 100,
    background: "white",
}

export const App = () => {
    const [state, setState] = useState(false)

    return (
        <motion.div
            initial={{ backgroundColor: "#00f" }}
            animate={{ backgroundColor: state ? "#00f" : "#f00" }}
            onClick={() => setState(!state)}
            transition={{ duration: 1 }}
            style={style}
        />
    )
}
