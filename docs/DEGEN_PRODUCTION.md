# DeØen production specification

DeØen is the NetwØrk’s modular collectible avatar. The workshop lives at `/degen`. THE VAULT, THE EXCHANGE and Home link to it. One account can save five named builds and publish one active DeØen. The account’s existing profile photo and profile cosmetics remain separate.

## Authoring files

- [Authoring template](../public/assets/degen/v2/authoring-template.glb) contains the neutral Designer Vinyl reference figure, complete joint hierarchy and example sockets. Blender’s glTF importer may display rigid joints as empties. Preserve their transforms and the segment metadata during exports.
- [Rig coordinates and proportions](../src/degen/standard.json) are the machine-readable source of truth. [Catalog](../src/degen/catalog.json) contains real examples of body parts, accessories and coordinated sets.
- [Procedural model source](../scripts/degen/models.mjs) generates the three launch collections. Designer Vinyl uses rounded resin, Street Icons uses an angular head and fitted streetwear, and Little Menaces uses a wide mascot head and mechanical armor. The v2 release candidate meshes use original procedural sculpts and PBR materials developed from the collection references. The source includes the fixed head sculpts in `scripts/degen/heads.mjs` and garment lofts, trim and surface maps in `scripts/degen/surfaces.mjs`.

## Space, joints and pose

Use glTF 2.0 binary with meters, right-handed axes, +Y up, +Z forward. The avatar’s left is +X. At rest, feet are parallel facing +Z and the soles touch Y=0. Legs are straight. Arms point down and outward by 0.22 rad at each shoulder. Keep joint scale at 1 and author silhouettes directly on each model.

| Interface | Joint and neutral location in parent space |
| --- | --- |
| Root | `hips` at world Y = 0.17 m + thigh length + shin length |
| Waist | `torso` at `hips` origin |
| Neck | `head` at (0, 0.59, 0) in `torso` |
| Shoulder pair | `upper_arm.L` and `upper_arm.R` at (±shoulder half-width, 0.47, 0) in `torso` |
| Elbows | `forearm.L` and `forearm.R` at (0, −0.32, 0) in their upper arms |
| Wrists | `hand.L` and `hand.R` at (0, −0.28, 0) in their forearms |
| Hips | `thigh.L` and `thigh.R` at (±0.16, 0, 0) in `hips` |
| Knees | `shin.L` and `shin.R` at (0, −thigh length, 0) in their thighs |
| Ankles | `foot.L` and `foot.R` at (0, −shin length, 0) in their shins, world Y 0.17 m in neutral pose |

The runtime names bones with underscores before L and R for Three.js animation track paths. GLB segment metadata uses the dotted names in the table. Export each body item as one asset with one named root and direct child wrapper nodes as specified by `segments` in the rig JSON. Set each wrapper’s glTF `extras.segment` to the exact segment name, with identity translation, rotation and scale. Put the meshes in that wrapper’s local space. The root must also have identity transforms. Export both sides together for arms, legs and feet.

The current contract supports rigid bone attachments. Geometry can deform through separate articulated segments such as forearms and shins. Weighted cloth, facial rigs, arbitrary NPC skeletons and animation retargeting need a future rig version. The current shared preview library provides Idle, Walk and Wave through named joint tracks. Walk is an in-place pose cycle without foot locking. Other clips can follow the same track convention. Separately collectible clips and effects are reserved through `animationRefs` and `effectRefs`; playback of those references requires a future runtime.

## Proportions and connection zones

| Profile | Shoulder half-width | Thigh | Shin |
| --- | --- | --- | --- |
| standard | 0.36 m | 0.36 m | 0.35 m |
| street | 0.34 m | 0.40 m | 0.39 m |
| compact | 0.39 m | 0.30 m | 0.29 m |

The torso selects shoulder width and the legs select knee, ankle and overall hip height. Parts use these authored translations with no mesh scaling. Head, arm, hand and shoe proportions can vary around their fixed local joints. Keep shoe soles at local Y −0.17 m and the base of each head near the neck origin.

Author closures as overlapping surface geometry. Keep exposed joints visibly connected through the sample poses. The automated fit checks allow up to 6 mm of joint-box separation in the neutral pose. That check catches detached segment envelopes and needs a rendered review for the actual surfaces. Keep bulky silhouettes away from adjacent parts and the sweep of the arms and feet. The supplied profile table is the set accepted by the current runtime. To add a profile, verify its bind offsets, every supported incoming and outgoing seam, and worst-case alternate styles from the front, rear and side through the pose library.

## Accessories

A host lists sockets with `id`, parent `bone`, local `position` in meters, optional XYZ `rotation` in radians and a `fit` token. An accessory declares a slot, category, required socket, fit, local offset, optional rotation and category exclusions. Its GLB has an identity wrapper with `extras.segment = "accessory"`. The runtime applies the host socket transform and then the accessory’s local transform. Validate clearance through poses, especially at shoulders and with back-mounted parts.

| Region | Launch socket | Typical extensions |
| --- | --- | --- |
| Head | `crown` | Temple, ears, face or nape for glasses, masks and headphones |
| Arms | `wrist` on right hand | Opposite wrist and upper-arm sockets for bands and watches |
| Torso | `back` | Separate collar and chest for chains and harnesses |
| Legs | `thigh` on left thigh | Belt, right thigh and shin for pouches and straps |
| Feet | `ankle` on right foot | Toe, heel and sole to support charms and effects |

A non-universal fit must equal the host socket’s token. Use `universal` only when clearance has been verified across compatible hosts. The launch head accessories use collection-specific tokens to handle different head shapes. One accessory per category and one per socket per region can be active. Equip displaces conflicting pieces, and a body-part swap removes accessories that lose their socket or fit. Server saves reject incompatible combinations. Adding a category requires a manifest and authored sockets. The workshop finds items in their existing body region.

## Materials and delivery budgets

Use embedded glTF metallic-roughness PBR with sRGB base color and emissive inputs and linear normal and data maps. Prefer opaque surfaces. Use shared material batches, one or two reusable atlases where useful and mip-safe padding. Ship 1K textures by default and review any texture above 2K. Keep unlit or transparent accents local to the accessory or effect. Preserve distinctive shapes and materials in the lighting of the real stage.

Current ingestion limits are 384 KiB, 30,000 triangles and 38 mesh primitives per separate GLB. Aim well below those caps, particularly for five-piece builds with accessories. Restrict GLBs to embedded buffers and images. Use stable, lowercase hyphenated item IDs. Model and thumbnail filenames use the item ID in a version directory such as `/assets/degen/v2/02-head-vanta-riot.glb`. Keep older versioned files available during rollout. Supply a transparent WebP thumbnail for each item and a transparent set poster showing the included accessories. A collection may supply a separate `basePoster` for its five primary pieces. The renderer supports embedded Meshopt-compressed GLBs. The build lazy-loads the renderer, independently loads and reuses each piece, limits device pixel ratio and pauses offscreen rendering. Profiles and Home use static head thumbnails through a block-aware batch API. Feeds, lobbies and leaderboards can reuse that API and portrait component without instantiating a canvas per player.

## Manifest and intake

A shortened accessory example follows. The validator requires the complete manifest used in the catalog.

```json
{
  "id": "02-head-night-visor",
  "name": "Night Visor",
  "description": "A crown collectible from Street Icons.",
  "collection": "street-icons",
  "kind": "accessory",
  "slot": "head",
  "category": "head-crown",
  "socket": "crown",
  "fit": "street-icons",
  "offset": [0, 0, 0],
  "excludes": [],
  "rarity": "rare",
  "rig": "degen-rigid-v1",
  "profile": "street",
  "model": "/assets/degen/v2/02-head-night-visor.glb",
  "preview": "/assets/degen/v2/02-head-night-visor.webp",
  "assetVersion": 2,
  "materials": "embedded-pbr",
  "unlock": "exchange"
}
```

1. Model against the authoring template. Export one GLB per primary item or accessory. Check units, wrapper nodes, transforms and metadata in a raw glTF inspector.
2. Add a collection and items to the runtime catalog. Declare the exact set members with `setItems`, or use an empty array for a collection of individual pieces. Each release can include individual parts that are outside its coordinated set. Run `npm run degen:generate -- --portraits-only` when adding or versioning a head. The renderer does not need collection-specific logic.
3. Run `npm run degen:validate`. It validates paths, GLB envelopes, required segments, sockets, fit, set membership and model budgets. `npm run degen:generate` regenerates the three procedural collections and their source manifests. Add externally authored releases directly to the catalog or extend the generator input before running that generator.
4. Create a Supabase migration. Generate the catalog SQL with `node scripts/degen/ingest.mjs src/degen/catalog.json --collection=collection-id` and review it before applying. The current SKU generator requires the uppercase `DEGEN-` SKU to fit the 48-character shop limit. The ingestion script is for new item identities. For revisions, retain the product UUID and stable item ID and migrate the model URL and registered definition together.
5. Start the app locally. Run `npm run degen:render` against its development URL. The default is port 3000 with optional `DEGEN_RENDER_URL`, `ASSET08_CHROMIUM` and `DEGEN_EVIDENCE`. Chromium and ImageMagick render transparent item art, the authoring template and the baseline combinations. For a new externally authored pack, extend the render matrix and inspect the extremes at the widest and narrowest joints, in motion and with obstructive accessories.
6. Use the existing NetwØrk economy admin to set availability, prices, rarity, ownership prerequisites and earned rewards. Publish after verifying prices, catalog visibility, asset versions and safety of the visual fits. Designate normal earned releases as `earned`. Only the ten intended Designer Vinyl starter items use `starter`.

## Persistence and verification

Supabase validates every saved item against the signed-in member’s `player_inventory`, verifies all five primary slots and accessory compatibility, and serializes active-slot updates with the existing economy member lock. Each preset has a revision for stale-write detection. If an entitlement is revoked, it is filtered out of loaded builds. A public portrait is suppressed if the active loadout loses a primary entitlement. Saving or purchasing requires a configured NetwØrk account.

The launch catalog registers 30 cosmetics and two complete-set purchase products. Designer Vinyl is an idempotent starter grant. Street Icons and Little Menaces can be published in THE EXCHANGE as separate items and full sets. The migration seeds their offers unpublished. Mission and milestone awards reference the same existing cosmetic product UUIDs and grant to the shared inventory. Purchases run through the existing idempotent CØIN shop and wallet. DeØen catalog items are excluded from game entitlements.

- The render fixture checks all 243 primary combinations and 39 compatible accessory and host pairs. It verifies slot count, joint positions, finite non-empty geometry, neutral foot placement, joint envelope overlap and the absence of an accessory mount when a socket is incompatible.
- The fixture also renders coherent sets and mixed styles for Idle, Walk and Wave, with front and back coverage for two extreme mixes. The geometric checks measure bounding envelopes. Review surface clearance and the look of the assembled figure in the rendered poses before publishing.
- Browser tests cover slot swaps, GLB reuse, set equip, accessory fit and removal, guest and mobile behavior and a no-WebGL fallback. The database regression covers ownership, stale saves, slot validation, shared CØIN checkout, blocked-viewer privacy and revoked entitlements.

For the v2 release, deploy the frontend and its versioned assets before applying the DeØen presentation migration. The migration updates the 30 launch item definitions and both bundle images in place, along with display names for the rarity and rank. Existing shop product IDs, ownership, published offer state and saved loadouts carry forward. Check the Exchange image URLs after the migration and open a previously saved loadout. Keep the v1 files for during-rollout clients. The official game name DEGEN KILLERS CLUB is separate from the avatar workshop.

The v2 artwork is a release candidate for visual approval. The launch rig uses articulated rigid parts. Additional character placements and weighted deformation require separate production validation.

## Exchange Drop 01

The release catalog in `docs/deoen-exchange-drop-01.csv` maps every SKU to its price, geometry brief and bundle grants. It contains 95 primary parts, 50 accessories and 19 five-piece bundles. Each accessory fits the corresponding body region across the 22 available bodies. Partially owned Drop 01 sets charge the bundle price multiplied by the fraction of parts still missing.

The sculpt sources are in `scripts/degen/drop/`. To reproduce the release, run `node scripts/degen/drop/register.mjs`, then `npm run build`. The build creates the self-contained v4 GLBs. With the app running, set `DEGEN_RENDER_URL` to the development server and run `node scripts/degen/drop/render.mjs opening` and `node scripts/degen/drop/render.mjs remaining`. The renderer writes individual thumbnails, transparent fallback layers and set posters. It also checks all pairings of body slots across the catalog and attaches each accessory to every matching host. Run `npm run degen:validate` to check the exported files.
