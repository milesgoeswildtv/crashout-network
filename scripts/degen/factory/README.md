# DeØen cosmetic production factory

The factory runs from an isolated checkout with Node 22.13+, the locked npm dependencies, Blender 4.3+, and Chromium. It uses the Meshy v2 Multi-Image to 3D, Tasks and Balance APIs. Credentials belong in the server process's `MESHY_API_KEY` environment secret. In Codex Cloud, scope the HTTP secret to `api.meshy.ai`. Result files download from `assets.meshy.ai` without the credential. On a proxy-managed Node 24 worker, set `NODE_USE_ENV_PROXY=1` at process startup. The CLI never prints API response bodies, request bodies, authorization headers or signed download URLs. Keep queue storage private and back up its SQLite database and artifacts together.

## Prepare and estimate

Extract the approved reference ZIP outside the repository. The opening manifest uses masked crops from the approved turnaround and the modular sheets, tied to the 15 existing item IDs. Look through the generated views before authorizing submission, especially shared seams and asymmetrical left/right details. Full-body concept drawings leave some hidden surfaces ambiguous. Supply better isolated views through the manifest wherever available.

```sh
npm ci
npm run degen:validate
npm run degen:factory -- opening --source "$APPROVED_REFS" --out "$BATCH_REFS"
npm run degen:factory -- plan --manifest "$BATCH_REFS/batch.json"
npm run degen:factory -- init --manifest "$BATCH_REFS/batch.json" --queue "$MOCK_QUEUE" --cap 525
```

A future batch only needs an item ID already registered in the authoritative catalog, a design brief and two to four views in submission order, front first. Paths are relative to the manifest. `module` is an optional comparison reference. Per-item generation settings can select model `meshy-7.5` or `meshy-7.1`, geometry `standard`/`2k`/`4k` (4K requires 7.5), and textures `2k`/`4k`/`8k`. The factory requests Meshy 7 PBR maps, GLB only, and leaves optimization to Blender. The default opening configuration is 35 credits per piece according to the [published API pricing](https://docs.meshy.ai/api/pricing). The queue snapshots the exact submitted bytes, model choices, catalog entries and quote digest at initialization.

```json
{
  "name": "future-series",
  "items": [{
    "id": "drop-head-snake-eyes",
    "brief": "Distressed ivory enamel dice embedded into an asymmetrical cast-vinyl face.",
    "references": {"front": "face-front.png", "left": "face-left.webp", "rear": "face-rear.png"},
    "views": ["front", "left", "rear"],
    "fit": {"rotate": [0, 0, 0], "targetHeight": 0.63}
  }]
}
```

## Run and resume

```sh
node --test scripts/degen/factory/factory.test.mjs
npm run degen:factory -- quote --queue "$MOCK_QUEUE"
npm run degen:factory -- approve-spend --queue "$MOCK_QUEUE" --digest "$MOCK_DIGEST" --cap 525 --operator local-test
npm run degen:factory -- work --queue "$MOCK_QUEUE" --fixture "$FIXTURE_GLB_DIRECTORY" --limit 60
npm run degen:factory -- status --queue "$MOCK_QUEUE"
```

The fixture directory uses `<item-id>.glb` filenames. A single fixture GLB also works for a one-piece dry run. The mock worker has no provider network path and cannot stage an Exchange release.

For an explicitly approved paid run, initialize a separate queue with `--live` and a lifetime cap. Confirm the proposed credit estimate with the owner, then record the approved quote with `approve-spend --live --digest … --cap … --operator …`. Run `work --live` only in that queue. The worker reserves credits in SQLite before submitting and checks the Meshy balance. The default concurrency is four pending tasks. Use `--watch` in a supervised process or schedule bounded `--limit` runs. Keep a single operator or worker active against a queue at a time. Use one live queue for this batch so its lifetime limit covers all retries and regenerations. Configure a Meshy account-side spend cap as well if other tools can spend from the same account.

Definite rejections and read-side failures can be retried. The worker honors Retry-After. An ambiguous create response is held for manual reconciliation so an interrupted POST cannot trigger a duplicate charge. Find the task in Meshy, verify the work and use `reconcile --live --id … --task …`. An operator can close a lost or expired task with `close-task` after checking Meshy. Its credits stay reserved. Use `raise-cap` only after explicit approval of a higher lifetime budget. A failed or rejected piece can be regenerated into a new attempt with `regenerate --id … --notes …`. Quote and explicitly approve those credits separately.

## Fit, bake and review

The first fitting pass normalizes scale and front orientation and maps the neutral pose against `degen-rigid-v1`, keeping the catalog's profile and sockets. Arms, legs and paired feet can be separated using canonical joint planes. Automated slicing is a starting point for generated topology. Fused parts, poorly located shoulders or knees, or art spanning a moving joint can need a Blender correction. Use `refit --id … --metadata … --notes …` with an existing downloaded attempt. Optional `--source edited.glb` supplies a locally corrected derivative while retaining the original download. A refit does not spend credits and invalidates the old review.

Overrides are declarative. `rotate` is an XYZ Euler correction in degrees after Blender glTF import. `scale` is a uniform multiplier and `targetHeight` is a meter-based alternative. `sourceAnchor` and `targetAnchor` are Blender XYZ coordinates before rotation and in the canonical neutral world respectively, with +X character-left, −Y forward and +Z up. `segments` maps each canonical segment to a list of unique imported mesh object names. `seamOverlap` and `hipCutDepth` tune the automatic split in meters. See `src/degen/standard.json` and the existing authoring template for attachment positions.

For local animation, metadata declares a registered `behavior`, its owning `segment`, and ordered `nodes`. Each node names a unique GLB pivot, a parent segment or previous pivot, a parent-relative glTF XYZ `pivot` in meters, and an array of assigned mesh object names. The `rigid-spin` behavior also accepts `settings` with `node`, `axis` and `radiansPerSecond`. The Zero Hour roulette behavior uses the verified rotor, race and ball names and calibrated travel settings. A fused roulette result needs a human to separate the three parts and align those pivots before approval. The imported motion remains cosmetic-local and uses the same visibility and reduced-motion controls as the existing system.

The worker preserves the Blender master, bakes color/normal/roughness/metalness/AO, and runs the existing GLB packer with current production limits. It opens a local-only Chromium fixture with the actual rig, slot loader, posing, stage lighting and accessories. For every successful attempt, open `review.html` and inspect the render comparisons, shared-pose captures, socket and mesh reports, and triangle contact screens. The contact reports capture overlaps, which can include intended seams. Some intersections or containment can evade any sampled check. Review the visual fit, not just the report counts. For the complete opening set, `matrix` tests all 243 neutral five-slot combinations and is required for Exchange staging.

Record review against the evidence digest from `status` using `review --id … --decision approve|reject --digest … --operator … --notes …`. Cover design fidelity and applicability of the compatibility findings in the review. The decision is tied to the exact reviewed artifacts. Any failed budget or required motion check blocks approval until corrected.

## Stage an approved Exchange batch

After all pieces are explicitly approved, run `exchange-quote --version …` in the live queue. Confirm the exact release digest and compatibility findings with the owner before running `stage-exchange --version … --digest … --operator … --notes …`. This produces a local versioned asset directory, a catalog version map, and guarded SQL for updating existing model and preview paths by SKU and item ID. The SQL preserves product UUIDs, ownership, prices, rarity, set membership and publication status. Its rollback restores the previous paths.

Once separately authorized for release, add the staged versioned files, merge the map into `src/degen/asset-versions.json`, run `node scripts/degen/drop/register.mjs` and validate the checkout. Versioned GLBs and thumbnails need to be available before the database update. Keep previous files available for rollback. The factory stages deliverables and has no production database credentials or deployment step.
