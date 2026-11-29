// @ts-nocheck -- Upstream runtime fixture; compat APIs are typechecked in their own packages.
import { motion, useCycle } from "@ui-kit/react/compat"

export const App = () => {
    const [isOn, toggleOn] = useCycle(false, true)

    return (
        <div style={{ color: "white" }} onClick={() => toggleOn()}>
            <motion.p
                layout
                style={{
                    fontSize: isOn ? 100 : 24,
                    fontWeight: "bold",
                    fontFamily: "Helvetica",
                }}
            >
                TEXT
            </motion.p>
        </div>
    )
}
