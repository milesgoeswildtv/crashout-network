# DeØen launch review

The launch keeps the original 15 part IDs and three bundle SKUs, and assigns 30 unique part IDs and six bundle SKUs from the approved manifests. Every piece and five-piece bundle is A-tier. The database's existing proportional quote and idempotent CØIN checkout remain the transaction authority.

## Source, ledger, and asset candidates

- Preserve the Dropbox ZIPs and SHA-256 values in a private production directory. Run `references.mjs FIRST_15_FOLDER NEXT_30_FOLDER` to rebuild the storefront art and declarative catalogue from the two approved packs. It verifies every generation input hash. Full outfit artwork is used for the storefront only.
- The Meshy ledger records each unique request intent before submission, the returned task ID, the final status, and the original archive. Recover ambiguous requests by that same Meshy request ID within its idempotency window. Never spend on an ambiguous or failed generation automatically.
- `archive-source.mjs WORKSPACE ITEM_ID` validates the original Meshy GLB, extracts its embedded source maps and copies the exact isolated references. `process.mjs WORKSPACE ITEM_ID` preserves source UVs and bakes no replacement color where the existing maps already provide it. It builds a canonical Blender master and a decimated, Meshopt/WebP runtime GLB under the per-module high-fidelity profile. An earlier near-black atlas-transfer failure was rejected by visual inspection and the revised packing step checks the actual base texture.
- Preserve master and source files when resolving a fit. Use `WORKSPACE/fit-overrides/ITEM_ID.json` for source anchors, scale, segment assignment and motion-node metadata. Use `--retain-master` only to re-export a master that already reflects those settings.
- The launch corrections in `clearance-fits.json` fit the affected shoulder and sleeve interfaces, and `motion-clearance.json` describes the local relief for each moving part. The two trouser fittings use host-specific positions with the existing thigh socket ID, fit class and bone.

## Review and testing

Start the authenticated development preview with `VITE_DEOEN_LAUNCH_REVIEW=true`. Its review route does not authenticate against a production account or expose checkout. The development-only asset middleware serves candidate GLBs and thumbnails outside the application's public directory. The normal site has no review route or model endpoint unless this flag is enabled.

Run `qa.mjs WORKSPACE` with the local preview running to render the fitted GLBs and capture seams, samples from all shared pose families, neutral combinations, accessory checks and WebGL metrics. Run again with `--mobile` for mobile-size rendering and `--baseline` for the original three collections. The neutral screen enumerates every combination of the supplied candidate pieces against the exact shared neutral joint transforms. The shared-pose screen uses both matching and mixed sets. These are bounding-envelope checks and are distinct from visual approval or precise triangle-level contact detection. Use `motion-mesh-audit.py` in Blender to identify independently separable source parts. Generic motion curves live in `mechanisms.json` and bind to declared local pivots, leaving shared bones stationary. Fused mechanisms require art-directed separation and clearance review.

Run `qa.mjs WORKSPACE --fit-images` to capture close-ups of the previously flagged joints and accessory fits. Run `qa.mjs WORKSPACE --motion all --motion-sampling` followed by `blender -b --python-exit-code 1 --python scripts/degen/launch/motion-contacts.py -- WORKSPACE` for the expanded mechanism recheck. It samples the local pivots at 24 Hz with four deterministic timing variants during idle, walk, sit and smoke. The contact report retains boundary overlaps and separately counts triangle crossings. Run `qa.mjs WORKSPACE --motion drop-torso-zero-hour` to capture the roulette assembly in the complete outfit during those four animations.

`stage-review.mjs WORKSPACE` exposes physically exported, texture-checked candidates for owner review. It requires actual candidate thumbnails and renders. None of those checks grants release approval. Run `archives.py WORKSPACE DOWNLOAD_FOLDER sources` and `archives.py WORKSPACE DOWNLOAD_FOLDER runtime` to create integrity-checked per-wave ZIP shards.

`checkout-check.mjs PGLITE_ENTRY REPORT_PATH` runs the actual server quote and purchase functions against a local PostgreSQL fixture. The fixture implements the wallet and entitlement primitives locally. This exercises exact prices, full bundle grants, stale quote rejection, retired products and idempotent retries without production transactions.

## Launch gate

`exchange-release.mjs WORKSPACE` emits the offer and retirement index. Only call it with an explicit release approval manifest after all 45 asset hashes, all nine poster hashes and the full 59,049-outfit pass are recorded. It then stages versioned files and a reviewed SQL activation script. The script preserves original product UUIDs and receipts and only retires the identified purchasable DeØen products. Owned retired parts stay registered for saved loadouts. Starter, earned and unrelated catalogue merchandise remain outside the retirement updates. Merge, deploy and run the activation SQL only after separate production authorization.
