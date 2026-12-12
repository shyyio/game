import {AbstractSimMod, chunkKeyAt, getOrAdd, NO_EID, PLAYER_REF_NONE, PlayerSettingsUpdateEvent} from "@spup/sdk";
import {MarketBook} from "./sim/MarketBook.js";
import {TradingTerminalType} from "./common/objectTypes.js";
import {ConfigureTradingTerminalMessage, MarketSnapshotRequestMessage} from "./common/messages.js";
import {MarketSnapshotEvent, TradeSettledBatchEvent, MARKET_SNAPSHOT_NONE} from "./common/events.js";
import {
    MARKET_MODE_NONE, MARKET_MODE_SELL, MARKET_MODE_BUY, MARKET_SETTING_BALANCE,
    MARKET_STARTING_BALANCE, METRICS_ENTRY_TYPE_TRADE_EXECUTED, METRICS_TRADE_SIDE_SELL,
    METRICS_TRADE_SIDE_BUY,
} from "./common/constants.js";

/**
 * The Market mod's session/currency layer: configuring a terminal, reporting the tradable catalog,
 * and the per-tick settlement pass (the one place currency and chunk ownership are reachable —
 * TradingTerminalBehavior itself never touches Game). See MarketBook for the matching engine this
 * wraps.
 */
export class MarketSimMod extends AbstractSimMod {

    /**
     * All this mod's ECS content (the MarketTerminal component, its systems, and the engine-scoped
     * MarketBook) is installed by TradingTerminalBehavior.install, since it's shared with the client
     * bundle via the ObjectType — nothing further to register here.
     * @param {GameEngine} engine
     * @returns {void}
     */
    init(engine) {}

    /**
     * Grants a first-time player their starting balance. An unset key means never granted and never
     * traded; a player who spent down to 0 holds a stored 0 and is not topped back up.
     * @param {AbstractSession} session
     * @param {Game} game
     * @returns {void}
     */
    onSessionConnect(session, game) {
        if (session.playerRef === PLAYER_REF_NONE) {
            return;
        }
        if (game.playerSettings.getPlayerValueByKey(session.playerRef, MARKET_SETTING_BALANCE) !== undefined) {
            return;
        }
        game.playerSettings.setPlayerValue(session.playerRef, MARKET_SETTING_BALANCE, MARKET_STARTING_BALANCE);
    }

    /**
     * @param {AbstractMessage} message
     * @param {AbstractSession} session
     * @param {Game} game
     * @returns {boolean}
     */
    onSessionMessage(message, session, game) {
        if (message instanceof ConfigureTradingTerminalMessage) {
            this._configure(message, game);
            return true;
        }
        if (message instanceof MarketSnapshotRequestMessage) {
            this._publishMarketSnapshot(message, session, game);
            return true;
        }
        return false;
    }

    /**
     * Settles trades/purchases, refreshes buy-terminal balances, advances guide-price clock.
     * @param {Game} game
     * @returns {void}
     */
    onTick(game) {
        const engine = game.simEngine;
        const book = engine.resolve(MarketBook);
        // Shared across both passes: one chunk-owner lookup per terminal, not two, and one splat
        // batch per chunk however many passes settle in it.
        const owners = new Map();
        const batches = new Map();
        this._settle({book, engine, game, owners, batches});
        this._settlePurchases({book, engine, game, owners, batches});
        for (const batch of batches.values()) {
            game.bus.publish(batch);
        }
        this._applyBalances(engine, game, owners);
        book.advanceTick();
    }

    /**
     * Applies a configure request: shape was already validated on the wire; here we reject an
     * unknown target/item or a non-positive price on a player-market item (an NPC item's price is
     * fixed and ignored), then write the terminal's live quote and (re)post it to the book.
     * @param {ConfigureTradingTerminalMessage} message
     * @param {Game} game
     * @private
     * @returns {void}
     */
    _configure(message, game) {
        const engine = game.simEngine;
        const eid = engine.placed.getEidByObjectRefOrNull(message.objectRef);
        if (eid === null || engine.placed.getObjectTypeIdByEid(eid) !== TradingTerminalType.objectTypeId) {
            return;
        }
        if (message.mode !== MARKET_MODE_SELL && message.mode !== MARKET_MODE_BUY) {
            return;
        }
        const book = engine.resolve(MarketBook);
        const isFixed = book.isFixedPrice(message.itemTypeId);
        if (!isFixed && message.price <= 0) {
            return;
        }
        const terminals = engine.components.getComponentByName("MarketTerminal");
        const terminal = terminals.store;
        const row = terminals.getRowByEid(eid);
        book.removeBuy(eid);
        book.removeSell(eid);
        terminal.mode[row] = message.mode;
        engine.sync.markDirty(terminals, eid);
        terminal.itemTypeId[row] = message.itemTypeId;
        if (isFixed) {
            terminal.price[row] = book.getFixedPriceByItemTypeIdOrNull(message.itemTypeId);
            return;
        }
        terminal.price[row] = message.price;
        if (message.mode === MARKET_MODE_SELL) {
            book.postSell(eid, message.itemTypeId, message.price);
        } else {
            book.postBuy(eid, message.itemTypeId, message.price, terminal.outputPort[row]);
        }
    }

    /**
     * Publishes the tradable catalog (NPC + player-market items) and the requesting terminal's own
     * current configuration, directly to the requesting session.
     * @param {MarketSnapshotRequestMessage} message
     * @param {AbstractSession} session
     * @param {Game} game
     * @private
     * @returns {void}
     */
    _publishMarketSnapshot(message, session, game) {
        const engine = game.simEngine;
        const book = engine.resolve(MarketBook);
        const itemTypeIds = [];
        const npcPrices = [];
        const bestBidPrices = [];
        const bestAskPrices = [];
        const guidePrices = [];
        for (const listing of engine.modRegistry.marketListings) {
            const itemTypeId = listing.itemTypeId;
            itemTypeIds.push(itemTypeId);
            const npcPrice = book.getFixedPriceByItemTypeIdOrNull(itemTypeId);
            const npcSnapshot = npcPrice === null ? MARKET_SNAPSHOT_NONE : npcPrice;
            npcPrices.push(npcSnapshot);
            const bestBid = book.getBestBidByItemTypeIdOrNull(itemTypeId);
            const bestBidSnapshot = bestBid === null ? MARKET_SNAPSHOT_NONE : bestBid;
            bestBidPrices.push(bestBidSnapshot);
            const bestAsk = book.getBestAskByItemTypeIdOrNull(itemTypeId);
            const bestAskSnapshot = bestAsk === null ? MARKET_SNAPSHOT_NONE : bestAsk;
            bestAskPrices.push(bestAskSnapshot);
            const guidePrice = book.getGuidePriceByItemTypeIdOrNull(itemTypeId);
            const guideSnapshot = guidePrice === null ? MARKET_SNAPSHOT_NONE : guidePrice;
            guidePrices.push(guideSnapshot);
        }

        let currentMode = MARKET_MODE_NONE;
        let currentItemTypeId = MARKET_SNAPSHOT_NONE;
        let currentPrice = MARKET_SNAPSHOT_NONE;
        const eid = engine.placed.getEidByObjectRefOrNull(message.objectRef);
        if (eid !== null && engine.placed.getObjectTypeIdByEid(eid) === TradingTerminalType.objectTypeId) {
            const terminals = engine.components.getComponentByName("MarketTerminal");
            const terminal = terminals.store;
            const row = terminals.getRowByEid(eid);
            currentMode = terminal.mode[row];
            if (currentMode !== MARKET_MODE_NONE) {
                currentItemTypeId = terminal.itemTypeId[row];
                currentPrice = terminal.price[row];
            }
        }

        game.bus.publishTo(session.sessionRef, new MarketSnapshotEvent(
            itemTypeIds, npcPrices, bestBidPrices, bestAskPrices, guidePrices,
            currentMode, currentItemTypeId, currentPrice,
        ));
    }

    /**
     * @param {number} eid a placed terminal
     * @param {GameEngine} engine
     * @param {Game} game
     * @param {Map<number, number>} owners this tick's eid -> playerRef cache, shared across both
     *     _settle and _applyBalances so a terminal touched by both is only looked up once
     * @private
     * @returns {number} the chunk owner's playerRef, or PLAYER_REF_NONE
     */
    _getOwnerByEid(eid, engine, game, owners) {
        let owner = owners.get(eid);
        if (owner === undefined) {
            const position = engine.Position;
            owner = game.claims.getOwnerByChunkKey(chunkKeyAt(position.x[eid], position.y[eid]));
            owners.set(eid, owner);
        }
        return owner;
    }

    /**
     * Pays out this tick's confirmed trades: the seller is always credited (their item is already
     * gone); a real (non-NPC) buyer is debited. Both sides settle against their chunk's current
     * owner — an unclaimed chunk has nobody to pay, so that side of the trade is simply skipped.
     * Deltas are batched per player so a player with several terminals
     * confirming in the same tick gets one balance update, not one per trade.
     * @param {Object} pass
     * @param {MarketBook} pass.book
     * @param {GameEngine} pass.engine
     * @param {Game} pass.game
     * @param {Map<number, number>} pass.owners this tick's eid -> playerRef cache
     * @param {Map<number, TradeSettledBatchEvent>} pass.batches this tick's splat batch per chunk
     * @private
     * @returns {void}
     */
    _settle({
        book,
        engine,
        game,
        owners,
        batches,
    }) {
        const settlements = book.drainSettlements();
        if (settlements.length === 0) {
            return;
        }
        const deltas = new Map();
        for (const settlement of settlements) {
            const sellerOwner = this._getOwnerByEid(settlement.sellerEid, engine, game, owners);
            if (sellerOwner !== PLAYER_REF_NONE) {
                deltas.set(sellerOwner, (deltas.get(sellerOwner) || 0) + settlement.price);
                this._addTradeSplat(batches, engine, settlement.sellerEid, settlement.price);
                engine.emitMetrics(
                    METRICS_ENTRY_TYPE_TRADE_EXECUTED, sellerOwner,
                    settlement.itemTypeId, settlement.price, METRICS_TRADE_SIDE_SELL,
                );
            }
            if (settlement.buyerEid !== NO_EID) {
                const buyerOwner = this._getOwnerByEid(settlement.buyerEid, engine, game, owners);
                if (buyerOwner !== PLAYER_REF_NONE) {
                    deltas.set(buyerOwner, (deltas.get(buyerOwner) || 0) - settlement.price);
                    this._addTradeSplat(batches, engine, settlement.buyerEid, -settlement.price);
                    engine.emitMetrics(
                        METRICS_ENTRY_TYPE_TRADE_EXECUTED, buyerOwner,
                        settlement.itemTypeId, settlement.price, METRICS_TRADE_SIDE_BUY,
                    );
                }
            }
        }
        for (const [playerRef, delta] of deltas) {
            const current = game.playerSettings.getPlayerValueByKey(playerRef, MARKET_SETTING_BALANCE) || 0;
            const next = Math.max(0, current + delta);
            game.playerSettings.setPlayerValue(playerRef, MARKET_SETTING_BALANCE, next);
            game.bus.publishToPlayer(playerRef, new PlayerSettingsUpdateEvent(MARKET_SETTING_BALANCE, next));
        }
    }

    /**
     * Pays out this tick's confirmed NPC purchases: the buyer is debited against its chunk's current
     * owner (an unclaimed chunk has nobody to charge, so the purchase is simply skipped; reachable
     * when the chunk was unclaimed after this terminal's cached owner/balance
     * were last refreshed, since that cache is a tick stale). Deltas are batched per player, same as
     * _settle.
     * @param {Object} pass
     * @param {MarketBook} pass.book
     * @param {GameEngine} pass.engine
     * @param {Game} pass.game
     * @param {Map<number, number>} pass.owners this tick's eid -> playerRef cache
     * @param {Map<number, TradeSettledBatchEvent>} pass.batches this tick's splat batch per chunk
     * @private
     * @returns {void}
     */
    _settlePurchases({
        book,
        engine,
        game,
        owners,
        batches,
    }) {
        const purchases = book.drainPurchases();
        if (purchases.length === 0) {
            return;
        }
        const deltas = new Map();
        for (const purchase of purchases) {
            const buyerOwner = this._getOwnerByEid(purchase.buyerEid, engine, game, owners);
            if (buyerOwner !== PLAYER_REF_NONE) {
                deltas.set(buyerOwner, (deltas.get(buyerOwner) || 0) - purchase.price);
                this._addTradeSplat(batches, engine, purchase.buyerEid, -purchase.price);
                engine.emitMetrics(
                    METRICS_ENTRY_TYPE_TRADE_EXECUTED, buyerOwner,
                    purchase.itemTypeId, purchase.price, METRICS_TRADE_SIDE_BUY,
                );
            }
        }
        for (const [playerRef, delta] of deltas) {
            const current = game.playerSettings.getPlayerValueByKey(playerRef, MARKET_SETTING_BALANCE) || 0;
            const next = Math.max(0, current + delta);
            game.playerSettings.setPlayerValue(playerRef, MARKET_SETTING_BALANCE, next);
            game.bus.publishToPlayer(playerRef, new PlayerSettingsUpdateEvent(MARKET_SETTING_BALANCE, next));
        }
    }

    /**
     * Queues a settled trade's credit movement onto its terminal's chunk batch, so the client floats
     * it over that terminal.
     * @param {Map<number, TradeSettledBatchEvent>} batches chunkKey -> this pass's batch
     * @param {GameEngine} engine
     * @param {number} eid the terminal that traded
     * @param {number} amount credits moved, negative when the terminal bought
     * @private
     * @returns {void}
     */
    _addTradeSplat(batches, engine, eid, amount) {
        const position = engine.Position;
        const x = position.x[eid];
        const y = position.y[eid];
        if (!engine.isTileSubscribed(x, y)) {
            return;
        }
        const batch = getOrAdd(batches, chunkKeyAt(x, y), () => new TradeSettledBatchEvent(x, y));
        batch.add(engine.placed.getObjectRefByEid(eid), amount);
    }

    /**
     * Refreshes every terminal's chunk-ownership-derived cache for next tick's eligibility checks
     * (see TradingTerminalBehavior): a buy terminal's `balance` (from its chunk owner's real
     * balance — an unowned chunk caches 0, so it never wins a match) and a sell terminal's
     * `sellEnabled` (whether its chunk currently has any owner at all — an unclaimed seller must
     * never sell, since nobody could be paid for it).
     * @param {GameEngine} engine
     * @param {Game} game
     * @param {Map<number, number>} owners this tick's eid -> playerRef cache
     * @private
     * @returns {void}
     */
    _applyBalances(engine, game, owners) {
        const terminals = engine.components.getComponentByName("MarketTerminal");
        const terminal = terminals.store;
        const eids = terminals.eids;
        const count = terminals.count;
        for (let row = 0; row < count; row += 1) {
            if (terminal.mode[row] === MARKET_MODE_SELL) {
                const owner = this._getOwnerByEid(eids[row], engine, game, owners);
                if (owner === PLAYER_REF_NONE) {
                    terminal.sellEnabled[row] = 0;
                } else {
                    terminal.sellEnabled[row] = 1;
                }
                continue;
            }
            if (terminal.mode[row] !== MARKET_MODE_BUY) {
                continue;
            }
            const owner = this._getOwnerByEid(eids[row], engine, game, owners);
            let balance = 0;
            if (owner !== PLAYER_REF_NONE) {
                balance = game.playerSettings.getPlayerValueByKey(owner, MARKET_SETTING_BALANCE) || 0;
            }
            terminal.balance[row] = balance;
            terminal.owner[row] = owner;
        }
    }
}
