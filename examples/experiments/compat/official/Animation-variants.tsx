// @ts-nocheck -- Upstream runtime fixture; compat APIs are typechecked in their own packages.
import { Fragment, useState } from "react"
import { motion, useMotionValue } from "@bevelo/react/compat"

const MotionFragment = motion.create(Fragment)

export function App() {
    const backgroundColor = useMotionValue("#f00")
    const [isActive, setIsActive] = useState(true)
    return (
        <MotionFragment initial="initial" animate={isActive ? "to" : "initial"}>
            <motion.div>
                <motion.div
                    variants={{
                        initial: {
                            backgroundColor: "#f00",
                        },
                        to: {
                            backgroundColor: "#00f",
                        },
                    }}
                    onClick={() => setIsActive(!isActive)}
                    style={{ ...box, backgroundColor }}
                />
            </motion.div>
        </MotionFragment>
    )
}

const box = {
    width: 100,
    height: 100,
    backgroundColor: "#fff",
}
