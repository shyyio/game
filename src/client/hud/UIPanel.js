import {Container, Graphics, Text, Rectangle} from "pixi.js";
import {clamp} from "@/common/util.js";
import {GAME_FONT} from "@/client/constants.js";
import {swallowClicks, trackWindowDrag} from "@/client/layers/pixiUtils.js";
import {PanelStack} from "@/client/hud/PanelStack.js";
import {CLOSE_WIDTH, CLOSE_HEIGHT} from "@/client/hud/UiScale.js";
import {FRAME_BORDER_WIDTH, RAISE_HEIGHT, drawFrame, hardShadowSprite, wellSprite, slotSprite} from "@/client/hud/slotFrame.js";
import {buildButtonFace, wireButtonPress, ButtonStyle} from "@/client/hud/panelButton.js";
import {FRAME_LINE, GRIP_DOT} from "@/client/Theme.js";
import Mobile from "@/client/Mobile.js";

const TITLE_ROW_HEIGHT = 36;
// Inside the frame's outline, around the title bar and the body.
const PADDING = 6;
// Gap between the title bar and the body.
const BODY_GAP = 6;
// Clearance every HUD panel keeps from the screen edges.
export const PANEL_SCREEN_MARGIN = 12;
// On touch the on-screen keyboard covers the lower screen, so panels sit in the top third.
const KEYBOARD_CLEAR_FRACTION = 1 / 3;
export const PANEL_TITLE_FONT_SIZE = 16;
const PANEL_TITLE_LETTER_SPACING = 0.64;
const TITLE_PADDING_LEFT = 6;
const TITLE_ICON_SIZE = 20;
const TITLE_ICON_GAP = 8;
const CLOSE_CROSS_SIZE = 12;
const CLOSE_LINE_WIDTH = 2.5;

// The dot texture marking a bar as draggable.
const GRIP_DOT_RADIUS = 1.8;
const GRIP_PITCH = 7;
const GRIP_ROWS = 3;
const GRIP_MARGIN = 8;

// Gap between an outer frame and its content, for every framed HUD box.
export const FRAME_MARGIN = 6;

// A panel anchored under an overlay button hangs this far in from the right edge, this far below it.
const ANCHOR_MARGIN_RIGHT = 16;
const ANCHOR_GAP = 12;

// Keep a dragged panel at least this far from the screen edges.
const EDGE_MARGIN = 3;

// Every frame casts a hard shadow down and right; tooltips and popovers a darker one.
const SHADOW_OFFSET = 4;
const SHADOW_ALPHA = 0.22;
export const LIFTED_SHADOW_ALPHA = 0.3;
// The body's inset from the frame's outer edge.
const BODY_INSET = FRAME_BORDER_WIDTH + PADDING;

/**
 * A HUD window: a framed body under a draggable title bar with a close button. A press on it raises
 * it over the other panels through its {@link PanelHost}.
 */
export class UIPanel extends Container {

    /**
     * @param {object} options
     * @param {Application} options.app - for clamping drags to the screen
     * @param {string} options.title
     * @param {number} options.titleColor - the title's color, and the outline's
     * @param {Container|null} [options.titleIcon] - drawn before the title
     * @param {number} options.width
     * @param {number} options.height
     * @param {function(): void} [options.onClose] - invoked when the close button is pressed
     */
    constructor(options) {
        super();
        this._app = options.app;
        this._title = options.title;
        this._titleColor = options.titleColor;
        this._titleIcon = null;
        if (options.titleIcon !== undefined) {
            this._titleIcon = options.titleIcon;
        }
        this._width = options.width;
        this._height = options.height;
        this._onClose = options.onClose === undefined ? null : options.onClose;

        // Caller children; its origin is the body's top-left corner.
        this.content = new Container();
        this.content.x = BODY_INSET;
        this.content.y = BODY_INSET + TITLE_ROW_HEIGHT + BODY_GAP;

        // Title bar container, exposed so the host can attach drag handlers.
        this.dragHandle = null;

        this._build();
        this._makeDraggable();
    }

    /**
     * Wires the title bar to drag the panel.
     * @returns {void}
     * @private
     */
    _makeDraggable() {
        this.dragHandle.eventMode = "static";
        this.dragHandle.cursor = "move";
        this.dragHandle.on("pointerdown", (e) => {
            e.stopPropagation();
            e.nativeEvent.stopPropagation();
            this._startDrag(e.nativeEvent);
        });
    }

    /**
     * Tracks a title-bar drag through window pointer events until release, clamped to the screen.
     * @param {PointerEvent} event
     * @returns {void}
     * @private
     */
    _startDrag(event) {
        const originX = this.x;
        const originY = this.y;
        const screen = this._app.screen;
        trackWindowDrag(event, (deltaX, deltaY) => {
            const maxX = screen.width - EDGE_MARGIN - this._width;
            const maxY = screen.height - EDGE_MARGIN - this._height;
            this.x = Math.min(Math.max(originX + deltaX, EDGE_MARGIN), maxX);
            this.y = Math.min(Math.max(originY + deltaY, EDGE_MARGIN), maxY);
        });
    }

    /**
     * The total panel height that fits a body content area of the given height.
     * @param {number} contentHeight
     * @returns {number}
     */
    static heightForContent(contentHeight) {
        return contentHeight + TITLE_ROW_HEIGHT + BODY_GAP + 2 * BODY_INSET;
    }

    /**
     * The content width available inside a panel of the given outer width, before it exists (for
     * sizing content ahead of construction).
     * @param {number} width
     * @returns {number}
     */
    static getContentWidth(width) {
        return width - 2 * BODY_INSET;
    }

    /**
     * A window's frame over its hard shadow, with a hit area on the face.
     * @param {number} width
     * @param {number} height
     * @param {number} [outline]
     * @param {number} [shadowAlpha]
     * @returns {Container}
     */
    static frameSprite(width, height, outline = FRAME_LINE, shadowAlpha = SHADOW_ALPHA) {
        const frame = new Container();
        frame.addChild(hardShadowSprite(width, height, SHADOW_OFFSET, shadowAlpha));
        frame.addChild(drawFrame(new Graphics(), width, height, outline));
        frame.hitArea = new Rectangle(0, 0, width, height);
        return frame;
    }

    /**
     * A recessed paper well, the content area inside a window.
     * @param {number} width
     * @param {number} height
     * @returns {Graphics}
     */
    static wellSprite(width, height) {
        return wellSprite(width, height);
    }

    /**
     * A recessed cell inside a well.
     * @param {number} width
     * @param {number} height
     * @returns {Graphics}
     */
    static slotSprite(width, height) {
        return slotSprite(width, height);
    }

    /**
     * An unruled tinted area.
     * @param {number} width
     * @param {number} height
     * @param {number} tint
     * @returns {Graphics}
     */
    static insetSprite(width, height, tint) {
        return new Graphics().rect(0, 0, width, height).fill(tint);
    }

    /**
     * The dot texture filling a `width` x `height` draggable area, centered in it.
     * @param {number} width
     * @param {number} height
     * @returns {Graphics}
     */
    static gripSprite(width, height) {
        const grip = new Graphics();
        const columns = Math.floor(width / GRIP_PITCH);
        const rows = Math.floor(height / GRIP_PITCH);
        const left = (width - columns * GRIP_PITCH) / 2;
        const top = (height - rows * GRIP_PITCH) / 2;
        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                grip.circle(left + (column + 0.5) * GRIP_PITCH, top + (row + 0.5) * GRIP_PITCH, GRIP_DOT_RADIUS);
            }
        }
        if (rows > 0 && columns > 0) {
            grip.fill(GRIP_DOT);
        }
        return grip;
    }

    /**
     * Default `position` fallback for {@link UIPanel.managed}/{@link ManagedPanel#show}: centered on screen.
     * @param {Application} app
     * @param {number} width
     * @returns {function(height: number): {x: number, y: number}}
     */
    static centerPosition(app, width) {
        return (height) => ({
            x: (app.screen.width - width) / 2,
            y: clamp((app.screen.height - height) / 2, PANEL_SCREEN_MARGIN, UIPanel.maxTop(app, height)),
        });
    }

    /**
     * Where a panel opened by an overlay button sits: right-aligned, hanging below the button, or
     * centered while the button that opens it is not yet wired up.
     * @param {Application} app
     * @param {CircleButtonLayer|null} anchorButton
     * @param {number} width
     * @returns {function(height: number): {x: number, y: number}}
     */
    static anchoredPosition(app, anchorButton, width) {
        if (anchorButton === null) {
            return UIPanel.centerPosition(app, width);
        }
        return () => ({
            x: app.screen.width - ANCHOR_MARGIN_RIGHT - width,
            y: anchorButton.bottomY + ANCHOR_GAP,
        });
    }

    /**
     * A panel's width on this screen: the preferred one, or what fits inside the screen margins.
     * @param {Application} app
     * @param {number} preferredWidth
     * @returns {number}
     */
    static fitWidth(app, preferredWidth) {
        return Math.min(preferredWidth, app.screen.width - PANEL_SCREEN_MARGIN * 2);
    }

    /**
     * The lowest a panel's top may sit: clear of the on-screen keyboard on touch, clear of the
     * bottom edge otherwise.
     * @param {Application} app
     * @param {number} height
     * @returns {number}
     */
    static maxTop(app, height) {
        if (Mobile.isEnabled) {
            return app.screen.height * KEYBOARD_CLEAR_FRACTION - height;
        }
        return app.screen.height - height - PANEL_SCREEN_MARGIN;
    }

    /**
     * Replaces `previous` (destroyed if given) with a fresh {@link UIPanel.frameSprite} at index 0; call last so it ends up behind everything else.
     * @param {object} options
     * @param {Container} options.container
     * @param {Container|null} options.previous
     * @param {number} options.width
     * @param {number} options.height
     * @param {{x: number, y: number}} [options.position]
     * @returns {Container}
     */
    static rebuildFrame({container, previous, width, height, position = {x: 0, y: 0}}) {
        return UIPanel._rebuildSprite(container, previous,
            () => UIPanel.frameSprite(width, height), position);
    }

    /**
     * Shared "destroy previous, build fresh, position, insert" step for the rebuild* helpers.
     * @private
     * @param {Container} container
     * @param {Container|null} previous
     * @param {function(): Container} factory
     * @param {{x: number, y: number}} position
     * @returns {Container}
     */
    static _rebuildSprite(container, previous, factory, position) {
        if (previous !== null) {
            previous.destroy();
        }
        const sprite = factory();
        sprite.position.set(position.x, position.y);
        container.addChildAt(sprite, 0);
        return sprite;
    }

    /**
     * Builds (or rebuilds) a panel from declarative content: `buildBody` fills a {@link PanelStack} that sizes the panel's height.
     * @param {UIPanel|null} previous
     * @param {object} options
     * @param {Application} options.app
     * @param {TextureCache} options.textureCache
     * @param {string} options.title
     * @param {number} options.titleColor
     * @param {Container|null} [options.titleIcon]
     * @param {number} options.width
     * @param {function(): void} [options.onClose]
     * @param {function(height: number): {x: number, y: number}} options.position
     * @param {function(PanelStack): void} buildBody
     * @returns {UIPanel}
     */
    static managed(previous, options, buildBody) {
        const stack = new PanelStack(options.textureCache, UIPanel.getContentWidth(options.width));
        buildBody(stack);
        if (stack.overflow > 0) {
            throw new Error(`Panel "${options.title}" has a row overflowing by ${stack.overflow}px`);
        }

        const height = UIPanel.heightForContent(stack.contentHeight);
        let x;
        let y;
        if (previous !== null) {
            x = previous.x;
            y = previous.y;
            previous.destroy({children: true});
        } else {
            ({x, y} = options.position(height));
        }

        const panel = new UIPanel({
            app: options.app,
            title: options.title,
            titleColor: options.titleColor,
            titleIcon: options.titleIcon,
            width: options.width,
            height: height,
            onClose: options.onClose,
        });
        panel.x = x;
        panel.y = y;
        panel.addContent(stack);
        return panel;
    }

    /**
     * Adds a child to the panel body; its (0, 0) is the body's top-left corner after padding.
     * @param {Container} child
     * @returns {void}
     */
    addContent(child) {
        this.content.addChild(child);
    }

    /**
     * Removes all body content (for a rebuild).
     * @returns {void}
     */
    clearContent() {
        for (const child of this.content.removeChildren()) {
            child.destroy({children: true});
        }
    }

    /** @returns {number} width available to content inside the padded body */
    get contentWidth() {
        return UIPanel.getContentWidth(this._width);
    }

    /**
     * The panel's outer width; named `outerWidth` to avoid shadowing {@link Container#width}.
     * @returns {number}
     */
    get outerWidth() {
        return this._width;
    }

    /**
     * The panel's outer height; named `outerHeight` for the same reason as {@link UIPanel#outerWidth}.
     * @returns {number}
     */
    get outerHeight() {
        return this._height;
    }

    /**
     * Repaints the frame and title bar for a new palette; the body's content belongs to the owner,
     * which rebuilds it separately.
     * @param {number} titleColor
     * @returns {void}
     */
    restyle(titleColor) {
        this._titleColor = titleColor;
        this._frameSprite.destroy({children: true});
        this._frameSprite = this._buildFrame();
        // The icon outlives the bar it sits in.
        if (this._titleIcon !== null) {
            this._titleIcon.removeFromParent();
        }
        this._titleBar.destroy({children: true});
        this._buildTitleBar();
    }

    /**
     * @returns {void}
     * @private
     */
    _build() {
        this._frameSprite = this._buildFrame();
        this.addChild(this.content);
        this._buildTitleBar();
    }

    /**
     * Builds the frame behind everything else, swallowing presses so they don't reach the map.
     * @returns {Container}
     * @private
     */
    _buildFrame() {
        const frame = UIPanel.frameSprite(this._width, this._height, this._titleColor);
        swallowClicks(frame, {native: true});
        this.addChildAt(frame, 0);
        return frame;
    }

    /**
     * The title bar: the draggable title and grip, and the close button at its end.
     * @returns {void}
     * @private
     */
    _buildTitleBar() {
        const bar = new Container();
        bar.position.set(BODY_INSET, BODY_INSET);
        const barWidth = this._width - BODY_INSET * 2;
        const close = this._buildCloseButton();
        close.x = barWidth - CLOSE_WIDTH;
        close.y = (TITLE_ROW_HEIGHT - CLOSE_HEIGHT) / 2;

        const handle = new Container();
        handle.hitArea = new Rectangle(0, 0, close.x, TITLE_ROW_HEIGHT);
        let x = TITLE_PADDING_LEFT;
        if (this._titleIcon !== null) {
            const icon = this._titleIcon;
            icon.width = TITLE_ICON_SIZE;
            icon.height = TITLE_ICON_SIZE;
            icon.position.set(x, (TITLE_ROW_HEIGHT - TITLE_ICON_SIZE) / 2);
            handle.addChild(icon);
            x += TITLE_ICON_SIZE + TITLE_ICON_GAP;
        }
        const title = new Text({
            text: this._title.toUpperCase(),
            style: {
                fontFamily: GAME_FONT,
                fontSize: PANEL_TITLE_FONT_SIZE,
                fill: this._titleColor,
                fontWeight: "600",
                letterSpacing: PANEL_TITLE_LETTER_SPACING,
            },
        });
        title.position.set(x, Math.round((TITLE_ROW_HEIGHT - title.height) / 2));
        handle.addChild(title);
        const gripLeft = x + title.width + GRIP_MARGIN;
        const gripWidth = close.x - GRIP_MARGIN - gripLeft;
        if (gripWidth > 0) {
            const gripHeight = GRIP_ROWS * GRIP_PITCH;
            const grip = UIPanel.gripSprite(gripWidth, gripHeight);
            grip.position.set(gripLeft, (TITLE_ROW_HEIGHT - gripHeight) / 2);
            handle.addChild(grip);
        }
        bar.addChild(handle);
        bar.addChild(close);
        this.dragHandle = handle;
        this._titleBar = bar;
        this.addChild(bar);
    }

    /**
     * A raised plain button with a cross in the title color.
     * @returns {Container}
     * @private
     */
    _buildCloseButton() {
        const buttonFace = buildButtonFace(CLOSE_WIDTH, CLOSE_HEIGHT, ButtonStyle.PLAIN);
        const arm = CLOSE_CROSS_SIZE / 2;
        const cross = new Graphics()
            .moveTo(-arm, -arm)
            .lineTo(arm, arm)
            .moveTo(arm, -arm)
            .lineTo(-arm, arm)
            .stroke({color: this._titleColor, width: CLOSE_LINE_WIDTH});
        cross.position.set(CLOSE_WIDTH / 2, (CLOSE_HEIGHT - RAISE_HEIGHT) / 2);
        buttonFace.cap.addChild(cross);
        wireButtonPress(buttonFace, () => {
            if (this._onClose !== null) {
                this._onClose();
            }
        });
        buttonFace.button.on("pointerdown", (event) => {
            event.stopPropagation();
            event.nativeEvent.stopPropagation();
        });
        return buttonFace.button;
    }
}

/**
 * Owns a {@link UIPanel} across hide/show cycles, remembering the dragged position between them.
 */
export class ManagedPanel {

    constructor() {
        this.panel = null;
        this._savedX = null;
        this._savedY = null;
    }

    /**
     * Builds (or rebuilds, keeping the dragged position) the panel via {@link UIPanel.managed}.
     * @param {object} options - same as {@link UIPanel.managed}'s `options`, minus `position`
     * @param {function(height: number): Point} fallback - position when nothing's remembered yet
     * @param {function(PanelStack): void} buildBody
     * @returns {UIPanel}
     */
    show(options, fallback, buildBody) {
        const position = height => this._getPositionByHeight(height, fallback);
        this.panel = UIPanel.managed(this.panel, {...options, position}, buildBody);
        return this.panel;
    }

    /**
     * The remembered position, else the fallback's for a panel of `height`.
     * @private
     * @param {number} height
     * @param {function(height: number): Point} fallback
     * @returns {Point}
     */
    _getPositionByHeight(height, fallback) {
        if (this._savedX !== null) {
            return {x: this._savedX, y: this._savedY};
        }
        return fallback(height);
    }

    /**
     * Drops the remembered position, so the next show falls back to its own placement — for a panel
     * whose target changed under it.
     * @returns {void}
     */
    forgetPosition() {
        this._savedX = null;
        this._savedY = null;
    }

    /**
     * Remembers the dragged position and destroys the panel; a no-op while already hidden.
     * @returns {void}
     */
    hide() {
        if (this.panel === null) {
            return;
        }
        this._savedX = this.panel.x;
        this._savedY = this.panel.y;
        this.panel.destroy({children: true});
        this.panel = null;
    }
}
