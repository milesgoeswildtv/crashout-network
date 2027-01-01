# DeØen Starter Originals R2

The five Ø Tier sets use the existing five-slot `degen-rigid-v1` rig. Imported pieces use `unlock: "starter-original"` so the legacy starter grant continues to recognize its original default items only. The registry in the R2 workspace is a candidate registry; it stays outside the app catalog until the fitted modules have been reviewed.

## Claim and equip

Onboarding opens in the Workshop for an authenticated account with all five choices available and no Originals claim. A previous legacy starter grant does not count as a choice. Accepting the confirmation claims exactly one set through `network_degen_choose_original_v2`. The existing per-account lock and inventory grants protect against duplicate or competing requests. The winning set, five grants and active loadout commit together at zero CØIN.

The Original occupies a dedicated sixth loadout entry. Selecting it never overwrites the five normal save slots. The previously active outfit stays in its original slot and can be equipped again. Players can mix their new parts into the usual save slots. A repeated claim returns the recorded result without resetting a later outfit. Additional paths for acquiring the unchosen sets need a separate product decision.

The migration seeds all five choices with readiness off. A choice is eligible only after all five choices are explicitly ready and each of their five parts resolves to its matching, non-placeholder starter entitlement. Starter pieces are earned inventory and stay outside the purchase catalog. The active loadout and portraits follow the existing NetwØrk identity. Game-specific gameplay entitlements retain their existing rules.

## Resume after Meshy credit coverage

Run `node scripts/degen/originals/prepare.mjs PACK_DIRECTORY WORKSPACE` in the repository. It verifies Revision 2 and each isolated PNG against the manifest, creates the candidate registry and writes the deterministic production order. The private workspace retains the verified original ZIP. The Meshy ledger records the actual balance and committed spend separately from the quote.

Use the connected Meshy single-image route at the recorded settings for one job per module. Check the current balance, pre-existing task history and both wave caps before the batch. Verify each image against its approved hero and preserve an intent with the exact image SHA and request ID before submitting. Store the task ID, outcome and billed amount immediately. Any ambiguous submission must be resolved by that recorded request or task ID before spending again. Stop at a failed generation for review.

With each original GLB saved at `WORKSPACE/raw/ITEM_ID/source.glb` and its task receipts in the ledger, run the shared extraction and fit pipeline.

```sh
node scripts/degen/launch/archive-source.mjs WORKSPACE ITEM_ID
node scripts/degen/launch/process.mjs WORKSPACE ITEM_ID --catalog WORKSPACE/starter-catalog.json
```

Fit in the existing Blender rig. Preserve the nonhuman silhouettes and author any corrections in the editable masters or private `fit-overrides`. Archive each unmodified source GLB and embedded maps separately from the master and packed runtime GLB.

Run the combined rig matrix and targeted poses against the candidate and released parts.

```sh
node scripts/degen/launch/qa.mjs WORKSPACE --catalog WORKSPACE/starter-catalog.json --use-released
node scripts/degen/launch/qa.mjs WORKSPACE --catalog WORKSPACE/starter-catalog.json --use-released --mobile
node scripts/degen/launch/qa.mjs WORKSPACE --catalog WORKSPACE/starter-catalog.json --use-released --clearance-cases scripts/degen/originals/clearance-cases.json
```

The report lists unavailable modules explicitly, and production review requires all 70 modules and 537,824 neutral combinations. Visually inspect the targeted poses, especially cap and ear clearance, muzzle and hands in the smoke and dice animations, and seated garment seams. The bounding-envelope report supplements rendered inspection and cannot establish surface or prop contact by itself.

Only register the actual asset versions, reviewed thumbs and runtime GLBs in the application and isolated catalog after those checks. A future activation needs approval before making the seeded choices ready. This branch does not contain production asset replacements or an activation.

## Local review and test commands

The development-only `/degen/originals-preview` route uses `VITE_DEOEN_ORIGINALS_REVIEW=true` and the approved artwork prepared in the private review directory. It shows the selection UI before the 3D files are available. The portable HTML preview uses the same component with embedded review art.

```sh
node scripts/degen/originals/portable-preview.mjs WORKSPACE Starter-Originals-Preview.html
node scripts/degen/originals/claim-check.mjs PATH_TO_EMBEDDED_POSTGRES_JS REPORT_PATH
```

The claim test was run on PostgreSQL 17.12 in a local fixture with the actual migration and production grant and loadout functions. Two independent connections race the same account, alongside tests for rollback, retries, previous presets, wallet balances, and prior purchase records. The test fixture creates no hosted records.
