import {Application, Graphics, Container, FillGradient} from "pixi.js";
import {ClientViewport} from "@/client/ClientViewport.js";
import Mouse from "@/client/input/Mouse.js";
import Fullscreen from "@/client/Fullscreen.js";
import WindowFocus from "@/client/WindowFocus.js";
import Mobile from "@/client/Mobile.js";
import {MobileTouchInput} from "@/client/input/MobileTouchInput.js";
import {GAME_FONT, MAX_VIEWPORT_SCALE, MIN_VIEWPORT_SCALE, FPS_CAP_VALUES, FPS_CAP_DEFAULT} from "@/client/constants.js";
import DeviceSettings, {DEVICE_SETTING_FPS_CAP} from "@/client/state/DeviceSettings.js";
import {PAPER} from "@/client/schematic/schematicStyle.js";

const gameWidth = () => window.innerWidth;
const gameHeight = () => window.innerHeight + 64;

function createShadowOverlay(width, height) {
    const container = new Container();
    // Decorative only; an "auto" full-screen overlay would swallow viewport hits.
    container.eventMode = "none";

    const leftGradient = new FillGradient({
        type: "linear",
        start: {x: 0, y: 0},
        end: {x: 1, y: 0},
        colorStops: [
            {offset: 0, color: "0x00000011"},
            {offset: 0.9, color: "0x00000000"},
        ],
    });

    const rightGradient = new FillGradient({
        type: "linear",
        start: {x: 0, y: 0},
        end: {x: 1, y: 0},
        colorStops: [
            {offset: 0.9, color: "0x00000000"},
            {offset: 1, color: "0x00000011"},
        ],
    });

    container.addChild(
        new Graphics()
            .rect(0, 0, width, height)
            .fill(leftGradient)
    );

    container.addChild(
        new Graphics()
            .rect(0, 0, width, height)
            .fill(rightGradient)
    );

    return container;
}

/**
 * The stored frame-rate cap option, falling back when localStorage holds an index this build
 * no longer offers.
 * @returns {number}
 */
export function fpsCapIndex() {
    const stored = DeviceSettings.getNumber(DEVICE_SETTING_FPS_CAP, FPS_CAP_DEFAULT);
    if (stored < 0 || stored >= FPS_CAP_VALUES.length) {
        return FPS_CAP_DEFAULT;
    }
    return stored;
}

/**
 * The pixi Application and viewport {@link createPixiApp} booted, and the teardown that reverses it.
 */
export class BootedPixiApp {

    /**
     * @param {Application} app
     * @param {ClientViewport} viewport
     * @param {function(): void} applyMobileTouchInput
     * @param {function(): void} destroy
     */
    constructor(app, viewport, applyMobileTouchInput, destroy) {
        this.app = app;
        this.viewport = viewport;
        this.applyMobileTouchInput = applyMobileTouchInput;
        this.destroy = destroy;
    }
}

/**
 * Boots the pixi Application and world viewport: canvas mount, resize handling, drag/wheel/zoom,
 * and live touch-input toggling off the "Touchscreen input" device setting.
 * @returns {Promise<BootedPixiApp>}
 */
export async function createPixiApp() {
    const app = new Application();

    await app.init({
        background: PAPER,
        resolution: window.devicePixelRatio,
        resizeTo: window,
        autoDensity: true,
        roundPixels: true
    });

    // Default 0: the ticker rides requestAnimationFrame, so frames land on vsync. A cap below the
    // refresh rate paces them unevenly; sprite sequences keep their own clock (see animation.js).
    app.ticker.maxFPS = FPS_CAP_VALUES[fpsCapIndex()];

    // Load the game font before pixi rasterizes any text; a Text drawn before the face
    // is ready caches at the fallback and never re-rasterizes on its own.
    await document.fonts.load(`1em ${GAME_FONT}`);

    const viewport = new ClientViewport({
        screenWidth: gameWidth(),
        screenHeight: gameHeight(),
        worldWidth: gameWidth(),
        worldHeight: gameHeight(),
        events: app.renderer.events,
        threshold: 20,
        // Drags ride globalpointermove: crossing the HUD or leaving the canvas keeps the pan alive.
        allowPreserveDragOutside: true,
    });

    // The world's transform is the one thing that changes every pan and zoom frame. As a render
    // group the viewport carries it as a group matrix applied on the GPU.
    viewport.enableRenderGroup();

    app.stage.addChild(viewport);

    let overlay = createShadowOverlay(gameWidth(), gameHeight());
    app.stage.addChild(overlay);

    function onResize() {
        viewport.resize(gameWidth(), gameHeight(), gameWidth(), gameHeight());

        app.stage.removeChild(overlay);
        overlay.destroy();
        overlay = createShadowOverlay(gameWidth(), gameHeight());
        app.stage.addChild(overlay);
    }

    const onWindowResize = () => {
        onResize();
    };
    window.addEventListener("resize", onWindowResize);
    // Window resize fires before fullscreen dimensions are real; the visual-viewport resize
    // re-runs the sizing afterward.
    const onVisualViewportResize = () => {
        app.resize();
        onResize();
    };
    if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", onVisualViewportResize);
    }

    viewport
        // The wheel zooms, never pans; the right button pans through Mouse, so only the left one here.
        .drag({wheel: false, mouseButtons: "left"})
        .wheel()
        .clampZoom({
            maxScale: MAX_VIEWPORT_SCALE,
            minScale: MIN_VIEWPORT_SCALE
        });

    // Live-toggled by the "Touchscreen input" device setting: adds/removes the pinch plugin and the
    // HUD-touch routing glue.
    let touchInput = null;
    const applyMobileTouchInput = () => {
        if (Mobile.isEnabled) {
            if (touchInput === null) {
                viewport.pinch();
                touchInput = new MobileTouchInput(app, viewport);
                touchInput.install();
            }
            return;
        }
        if (touchInput !== null) {
            viewport.plugins.remove("pinch");
            touchInput.uninstall();
            touchInput = null;
        }
    };
    applyMobileTouchInput();

    Fullscreen.install();

    Mouse.init(app, viewport);
    WindowFocus.init();

    document.getElementById("game").appendChild(app.canvas);

    /**
     * Reverses everything above: touch-input glue, window listeners, and the pixi Application
     * itself (which recursively destroys the viewport, its plugins, and every HUD layer mounted
     * under app.stage).
     * @returns {void}
     */
    function destroy() {
        if (touchInput !== null) {
            touchInput.uninstall();
            touchInput = null;
        }
        window.removeEventListener("resize", onWindowResize);
        if (window.visualViewport) {
            window.visualViewport.removeEventListener("resize", onVisualViewportResize);
        }
        Mouse.reset();
        app.destroy({removeView: true}, {children: true});
    }

    return new BootedPixiApp(app, viewport, applyMobileTouchInput, destroy);
}
