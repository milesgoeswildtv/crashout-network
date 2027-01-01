# DeØen Starter Originals R2

NØ CHANGE, PAVEMENT PØSSUM and MØLD MØNEY form the three-choice Starter Originals release. All three use the existing five-slot `degen-rigid-v1` rig. NØ CHANGE uses its three generated modules and warm colorways of the retired Rift Trousers and Alley Stompers. Pocket Change and Hard Miles retain their reserved registry IDs for later asset upgrades. The generated meshes and the source pieces used for the colorways retain their independent attachment geometry.

## Claim and equip

New accounts reach the Workshop after the first-arrival welcome. The database only offers the free selection to accounts created from the starter release onward. Any eligible account can claim one set when all three choices are ready. The Workshop allows deferring the choice and returning to it later.

Confirming a set claims all five pieces and equips them together for zero CØin. The existing per-account lock, claim record and inventory grants protect against repeat or concurrent claims. The set occupies the dedicated sixth loadout entry. The five ordinary save slots retain their outfits. Buying individual pieces before making a free choice also preserves their existing inventory records.

## Exchange

Starter Originals are Ð Tier at 500 CØin per piece and 2,000 CØin for five, a 20% bundle discount. Each missing piece contributes 400 CØin to the existing proportional completion quote. The inventory records for earned and purchased pieces refer to the same products. The nine A Tier collections keep their existing pricing and entitlements.

Deploy the additive migration after the three sets' versioned assets are reachable on production. To pause new claims, set `ready=false` for the three sets in `network_economy.degen_starter_sets`. Existing claims, grants and loadouts remain usable. Starter storefront listings can be unpublished independently through the existing catalog.

## Verification

Run the production claim, checkout and concurrency functions in an isolated PostgreSQL fixture.

```sh
node scripts/degen/originals/claim-check.mjs PATH_TO_EMBEDDED_POSTGRES_JS REPORT_PATH
npm run degen:validate
npm run build
```

The claim fixture covers newcomer eligibility, competing claims, atomic rollback, loadout persistence, portraits, exact single and set prices, stale quotes, partial completion and idempotent checkout.

## Continue Revision 2 production

`node scripts/degen/originals/prepare.mjs PACK_DIRECTORY WORKSPACE` verifies every isolated PNG and keeps the remaining production order in the private ledger. The two unreleased collections are HAND-ME-DØWN and CØUCH SURFER. To resume generation, use the recorded task references and verified funding. Archive the untouched model, PBR maps and source reference separately from the fitted Blender master and runtime asset.

```sh
node scripts/degen/launch/archive-source.mjs WORKSPACE ITEM_ID
node scripts/degen/launch/process.mjs WORKSPACE ITEM_ID --catalog WORKSPACE/starter-catalog.json
node scripts/degen/launch/qa.mjs WORKSPACE --catalog WORKSPACE/starter-catalog.json --use-released
```

Review actual animated and mixed outfits alongside the bounding-envelope report. Pay particular attention to creature neck and collar seams, the opossum muzzle, root-hand accessories and mushroom stalks over platform footwear.
