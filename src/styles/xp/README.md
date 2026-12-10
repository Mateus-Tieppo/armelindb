# XP.css (vendored)

Copied from the `xp.css` npm package v0.2.6 (MIT, https://github.com/botoxparty/XP.css; see LICENSE).

It's vendored rather than imported from node_modules because Next's CSS parser rejects 4 invalid selectors
(`progress:not([value]):after:not([value])` and the `:before` variant).
Patch applied: `:after:not([value])` → `:after` and `:before:not([value])` → `:before`
(the `:not([value])` was redundant; it's already on `progress`).

To update: copy dist/XP.css and the .woff/.woff2 fonts from the new version, then apply the same sed.
