/**
 * A {@link DisplayPool} whose live objects are indexed by key: take binds a pooled object to its
 * key, release by key parks it again.
 */
export class KeyedDisplayPool {

    /**
     * @param {DisplayPool} pool
     */
    constructor(pool) {
        this._pool = pool;
        this._live = new Map();
    }

    /**
     * @returns {number}
     */
    get size() {
        return this._live.size;
    }

    /**
     * @param {number|string} key
     * @returns {boolean}
     */
    has(key) {
        return this._live.has(key);
    }

    /**
     * The live object under a key, or undefined.
     * @param {number|string} key
     * @returns {*}
     */
    get(key) {
        return this._live.get(key);
    }

    /**
     * @returns {IterableIterator<*>} the live objects
     */
    values() {
        return this._live.values();
    }

    /**
     * The live object under the key, or a pooled/fresh one bound to it.
     * @param {number|string} key
     * @param {...*} args
     * @returns {*}
     */
    acquire(key, ...args) {
        let object = this._live.get(key);
        if (object === undefined) {
            object = this._pool.acquire(...args);
            this._live.set(key, object);
        }
        return object;
    }

    /**
     * Releases every live object back to the pool.
     * @returns {void}
     */
    releaseAll() {
        for (const object of this._live.values()) {
            this._pool.release(object);
        }
        this._live.clear();
    }

    /**
     * Removes a live object from the key space without releasing it, so the caller can animate it
     * out and release it to the pool itself later; undefined for an unknown key.
     * @param {number|string} key
     * @returns {*}
     */
    detach(key) {
        const object = this._live.get(key);
        if (object !== undefined) {
            this._live.delete(key);
        }
        return object;
    }

    /**
     * Binds a detached object to a free key.
     * @param {number|string} key
     * @param {*} object
     * @returns {void}
     */
    attach(key, object) {
        if (this._live.has(key)) {
            throw new Error(`Key ${key} is already live`);
        }
        this._live.set(key, object);
    }

    /**
     * Releases a key's object back to the pool; a no-op for an unknown key.
     * @param {number|string} key
     * @returns {void}
     */
    release(key) {
        const object = this._live.get(key);
        if (object === undefined) {
            return;
        }
        this._pool.release(object);
        this._live.delete(key);
    }
}
