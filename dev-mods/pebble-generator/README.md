# pebble-generator

The example mod for [Shy's Power-Up Factory](https://spupgame.com): one machine that makes an
item, its art, and a small example of everything else a mod can do. Copy it to start your own.

A mod is named after its directory. From the game checkout:

```
cp -r dev-mods/pebble-generator dev-mods/my-mod
npm run dev                                          # game client + local play, my-mod loaded
npm run serve                                        # game server, my-mod loaded
npm test                                             # the game's specs and every dev-mod's
npm run build:mod -- dev-mods/my-mod out --version 1.0.0
npm run check:mod -- out                             # what the registry checks before publishing
```

`dev-mods/` is gitignored apart from this example, so `my-mod` is its own repository: `git init`
in it, or clone your repository there.

## Structure

```
declaration.js              what the mod adds: machines, items, wire classes. The only required file.
sim.js                      server code (optional)
client.js, client/          browser code (optional)
common/                     code both sides import
*.spec.js                   specs, beside the module they test
```

Import the game as `@spup/sdk` (and `@spup/sdk/client` in browser code) and your own files by
path; nothing else may be imported. Specs may also reach the game's test harness through `@/test/`.

## Art

The game draws its art as a schematic. A machine with no art of its own shows as a symbol: a body
sized to its footprint, a pad at each port lettered with the items it takes, its label, and an icon
your client part strokes in `symbolIcons()` (see `client.js`). An item shows as a ring lettered with
the code its `ItemType` declares. A mod that wants other art draws it in `drawnTextures()`: a
`DrawnTextureEntry` named for an object type's `textureName` replaces that type's symbol.

## Publishing

Push your mod to a public repository, then open a PR against
[shyyio/spup-mods](https://github.com/shyyio/spup-mods#listing-a-mod). The listing's `toolchain`
is the game version you built against: the registry checks the game out at that tag and builds your
pinned commit with it.
