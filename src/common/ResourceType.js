/**
 * One resource a mod declares: what an extractor on its patches produces, the noise ranges a patch
 * site must fall in to carry it, and how often it is drawn among the others that fit there;
 * resourceTypeId is positional at ModRegistry.freeze().
 */
export class ResourceType {

    /**
     * @param {object} config
     * @param {string} config.name unique across the loadout
     * @param {string} config.label
     * @param {number} config.product the item type an extractor on its patches produces
     * @param {NoiseRange[]} [config.ranges] all must hold at a patch site; none = every site
     * @param {number} [config.weight] its odds against the other resource types fitting a site
     */
    constructor({
        name,
        label,
        product,
        ranges = [],
        weight = 1,
    }) {
        this.name = name;
        this.label = label;
        this.product = product;
        this.ranges = ranges;
        this.weight = weight;
        this._resourceTypeId = null;
    }

    /**
     * @returns {number}
     */
    get resourceTypeId() {
        if (this._resourceTypeId === null) {
            throw new Error(`ResourceType "${this.name}" has no resourceTypeId; freeze the ModRegistry first`);
        }
        return this._resourceTypeId;
    }

    /**
     * Called by ModRegistry.freeze(); reassignment to a different id throws.
     * @param {number} resourceTypeId
     * @returns {void}
     */
    _assignResourceTypeId(resourceTypeId) {
        if (this._resourceTypeId !== null && this._resourceTypeId !== resourceTypeId) {
            throw new Error(`ResourceType "${this.name}" resourceTypeId reassigned: ${this._resourceTypeId} -> ${resourceTypeId}`);
        }
        this._resourceTypeId = resourceTypeId;
    }
}
