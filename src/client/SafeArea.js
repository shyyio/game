// A hidden probe element is the only way to read env(safe-area-inset-*) from script: the values
// resolve in CSS, so they are set as padding and read back computed.
const PROBE_STYLE = "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;"
    + "padding:env(safe-area-inset-top) env(safe-area-inset-right)"
    + " env(safe-area-inset-bottom) env(safe-area-inset-left);";

/**
 * @typedef {Object} SafeAreaInsets
 * @property {number} top
 * @property {number} right
 * @property {number} bottom
 * @property {number} left
 */

/**
 * Singleton reading the device's safe-area insets (notch, rounded corners, home indicator).
 */
class SafeArea {

    constructor() {
        this._probe = null;
        // Read once per window size: the insets only change with it.
        this._insets = null;
    }

    /**
     * The insets in CSS pixels, for HUD layers laying out in screen space.
     * @returns {SafeAreaInsets}
     */
    insets() {
        if (this._insets === null) {
            const style = window.getComputedStyle(this._probeElement());
            this._insets = Object.freeze({
                top: Number.parseFloat(style.paddingTop),
                right: Number.parseFloat(style.paddingRight),
                bottom: Number.parseFloat(style.paddingBottom),
                left: Number.parseFloat(style.paddingLeft),
            });
        }
        return this._insets;
    }

    /**
     * @private
     * @returns {HTMLElement}
     */
    _probeElement() {
        if (this._probe === null) {
            this._probe = document.createElement("div");
            this._probe.setAttribute("style", PROBE_STYLE);
            document.body.appendChild(this._probe);
            window.addEventListener("resize", () => {
                this._insets = null;
            });
        }
        return this._probe;
    }
}

export default new SafeArea();
