// @ts-nocheck -- Upstream runtime fixture; compat APIs are typechecked in their own packages.
import { motion } from "@bevelo/react/compat"

const styleA = {
    width: 200,
    height: 200,
    background: "white",
    borderRadius: 20,
}

/**
 * This demo needs to be used in mobile emulation mode
 */
export const App = () => {
    return (
        <div style={{ height: "500vh", paddingTop: 100 }}>
            <motion.div dragDirectionLock drag="x" style={styleA} />
        </div>
    )
}
