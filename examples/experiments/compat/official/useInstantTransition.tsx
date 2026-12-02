// @ts-nocheck -- Upstream runtime fixture; compat APIs are typechecked in their own packages.
import { motion, useInstantTransition } from "@bevelo/react/compat"
import { useState, useEffect } from "react"

const style = {
    width: 100,
    height: 100,
    background: "white",
}

export const App = () => {
    const [x, setX] = useState(0)
    const startInstantTransition = useInstantTransition()

    useEffect(() => {
        startInstantTransition(() => setX(100))
    }, [])

    return <motion.div initial={false} style={style} animate={{ x }} />
}
