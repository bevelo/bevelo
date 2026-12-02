// @ts-nocheck -- Upstream runtime fixture; compat APIs are typechecked in their own packages.
import { useEffect } from "react";
import { animate } from "@bevelo/react/compat"

export const App = () => {
    useEffect(() => {
        let count = 0
        for (let i = 0; i < 2000; i++) {
            count++
            animate(0, 100, { duration: 20, ease: "linear" })
        }

        console.log("started ", count, "animations")
    })

    return null
}
