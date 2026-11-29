// @ts-nocheck -- Upstream runtime fixture; compat APIs are typechecked in their own packages.
import { motion } from "@ui-kit/react/compat"

/**
 * An example of creating a `motion` version of a custom element. This will render <global> into the HTML
 */

export const App = () => {
    const CustomComponent = motion.create("global")

    return (
        <CustomComponent
            data-testid="custom-element"
            style={{ width: 100, height: 100, background: "white" }}
        />
    )
}
