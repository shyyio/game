import {ThemedColor} from "@/common/ThemedColor.js";

// The schematic's palette, shared by the core symbols, the mods' own art and every object's map
// color. Each color lists its default, then its high-contrast value.

export const PAPER = new ThemedColor([0xF3F0E6, 0xFFFFFF]);
export const GRID_DOT = new ThemedColor([0xB4AC98, 0x707070]);
export const BODY_STROKE = new ThemedColor([0x9A3324, 0x500000]);
export const BODY_FILL = new ThemedColor([0xFBF1CC, 0xFFFFFF]);
export const LABEL = new ThemedColor([0x1D5E6B, 0x003838]);
export const WIRE = new ThemedColor([0x2F7D3A, 0x005000]);
export const ELEVATED_WIRE = new ThemedColor([0xC2741C, 0x7A4600]);
// The plum of a tunnel mouth's via.
export const VIA = new ThemedColor([0x8A3A78, 0x4A0040]);
export const BUS = new ThemedColor([0x2F4FB5, 0x000080]);
// Signal pins and the traces that join them.
export const SIGNAL = new ThemedColor([0x23808A, 0x004C4C]);
// Resource patch outlines and their icons.
export const RESOURCE_PATCH = new ThemedColor([0xA0782A, 0x5A3A00]);
export const ROAD_EDGE = new ThemedColor([0x8A8170, 0x505050]);
export const ITEM_STROKE = new ThemedColor([0x7E3A86, 0x500050]);
export const ITEM_TEXT = new ThemedColor([0x29261F, 0x000000]);
export const WHITE = new ThemedColor([0xFFFDF5, 0xFFFFFF]);
// A hollow item, one not yet made: its ring and code without the disc.
export const HOLLOW_ITEM = new ThemedColor([0x4A4234, 0x000000]);
export const WORKER = new ThemedColor([0x35312B, 0x000000]);
