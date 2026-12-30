/**
 * The optional client part of a mod: draw layers, tools, and input hooks. Every hook receives the
 * client, giving access to the shared surfaces (cache, itemLayer, session, ...).
 * @abstract
 */
export class AbstractClientMod {

    /**
     * One-time wiring against the shared client surfaces (cache listeners, layer references),
     * called before the mod's draw layers are collected.
     * @param {Client} client
     * @returns {void}
     */
    init(client) {

    }

    /**
     * The texture atlases this mod ships. A packaged bundle carries its own art inline (images as
     * data URLs), so this is the same list in both the static and the packaged loadout.
     * @returns {TextureAtlas[]}
     */
    textureAtlases() {
        return [];
    }

    /**
     * Optional hook: the art placed objects draw with; art named for one of this mod's object types
     * replaces the symbol the core would draw for it. Its colors are opaque `#rrggbb`.
     * @returns {DrawnTextureEntry[]}
     */
    objectArt() {
        return [];
    }

    /**
     * The textures this mod's sprites and buttons show.
     * @returns {DrawnTextureEntry[]}
     */
    drawnTextures() {
        return [];
    }

    /**
     * The icons inside the symbols the core draws for this mod's object types.
     * @returns {SymbolIconEntry[]}
     */
    symbolIcons() {
        return [];
    }

    /**
     * The icons this mod's resource patches show.
     * @returns {ResourceIconEntry[]}
     */
    resourceIcons() {
        return [];
    }

    /**
     * The draw layers this mod contributes, bound to the shared client surfaces.
     * @param {Client} client
     * @returns {AbstractDrawLayer[]}
     */
    drawLayers(client) {
        return [];
    }

    /**
     * The screen-space HUD layers this mod contributes (pixi Containers mounted directly on
     * app.stage, unlike drawLayers() which mount into the world viewport) — for overlays like a
     * placed object's config panel that must stay screen-anchored regardless of pan/zoom.
     * @param {Client} client
     * @returns {Container[]}
     */
    hudLayers(client) {
        return [];
    }

    /**
     * The tools this mod makes available, bound to the shared client surfaces.
     * @param {Client} client
     * @returns {AbstractTool[]}
     */
    tools(client) {
        return [];
    }

    /**
     * The tool placing one of this mod's object types in its derived tool's stead, or null to
     * derive it.
     * @param {ObjectType} type
     * @param {Client} client
     * @returns {AbstractTool|null}
     */
    createObjectToolOrNull(type, client) {
        return null;
    }

    /**
     * The settings-menu categories this mod contributes; every control key must be a registered
     * client-writable player setting.
     * @param {Client} client
     * @returns {SettingCategory[]}
     */
    settingsCategories(client) {
        return [];
    }

    /**
     * The buttons this mod offers on another player, shown wherever the HUD presents them.
     * @param {number} playerRef
     * @param {Client} client
     * @returns {PlayerAction[]}
     */
    playerActions(playerRef, client) {
        return [];
    }

    /**
     * Handles a client-delivered event, updating the mod's own state and draw layers.
     * @param {AbstractEvent} event
     * @param {Client} client
     * @returns {void}
     */
    onEvent(event, client) {

    }

    /**
     * Optional hook: the zoom-driven view mode changed (draw layers get it separately).
     * @param {ViewMode} mode
     * @param {Client} client
     * @returns {void}
     */
    setViewMode(mode, client) {

    }

    /**
     * Optional hook: the client finished init (textures loaded, layers mounted, session live);
     * the place to start timers.
     * @param {Client} client
     * @returns {void}
     */
    onReady(client) {

    }

    /**
     * Client-side mirror of a sim placement rule the derived ObjectTool cannot know (a pipe
     * bridging fluid types): what blocks the placement, or null to allow it.
     * @param {ObjectType} type
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @param {Client} client
     * @returns {PlacementBlockEntry|null}
     */
    getPlacementBlockOrNull(type, tileX, tileY, direction, client) {
        return null;
    }

    /**
     * Optional hook: where a type whose placement snaps to a site goes for a cursor there, and which
     * way it faces; null to leave it at the cursor.
     * @param {ObjectType} type
     * @param {number} x in tiles
     * @param {number} y in tiles
     * @returns {ObjectPlacement|null}
     */
    getSnappedPlacementOrNull(type, x, y) {
        return null;
    }

    /**
     * Tap hook for tool-less (inspect) mode, before the placed types' own tap actions; the mod's
     * bespoke content answers taps here, and must claim only what the pointer is really on.
     * @param {number} tileX
     * @param {number} tileY
     * @param {Client} client
     * @returns {boolean} whether the tap was consumed
     */
    onObjectTap(tileX, tileY, client) {
        return false;
    }

    /**
     * Context-gesture hook for tool-less (inspect) mode: a long press, or a right-click on desktop.
     * Same claim rule as onObjectTap — claim only what the pointer is really on.
     * @param {number} tileX
     * @param {number} tileY
     * @param {Client} client
     * @returns {boolean} whether the gesture was consumed
     */
    onObjectHold(tileX, tileY, client) {
        return false;
    }

    /**
     * Inspect hook (null coords = cleared); returns the objects to highlight and may update the
     * mod's own draw layers.
     * @param {number|null} tileX
     * @param {number|null} tileY
     * @param {Client} client
     * @returns {InspectHighlightSprite[]}
     */
    onInspect(tileX, tileY, client) {
        return [];
    }
}
