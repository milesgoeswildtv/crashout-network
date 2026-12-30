# Native Blender authoring for DeØen V5

This tool directory creates editable Blender meshes and stages exports outside the client catalog. The existing production generator and V4 files serve only as fit references in the review fixture. There is no publishing path in these tools.

## Reproduce the pilots

Run from the repository root with Blender 4.3 or later, the locked Node dependencies, and Chromium. Choose an output directory outside `public` and use absolute paths for Blender outputs.

```bash
npm ci
npm run degen:validate
pilot_output="$PWD/test-results/deoen-blender"
for pilot in snake-eyes zero-hour; do
  if [ "$pilot" = snake-eyes ]; then slot=head; else slot=torso; fi
  part_output="$pilot_output/$pilot"
  base="$part_output/drop-$slot-$pilot"
  blender -b --python-exit-code 1 --python scripts/degen/blender/production.py -- \
    "$pilot" --out "$part_output" --size 720 --samples 28
  blender -b --python-exit-code 1 --python scripts/degen/blender/production.py -- \
    finish --master "$base.blend" --out "$part_output" --views none
  node scripts/degen/blender/pack.mjs "$base-raw.glb" "$base.glb" "$slot"
done
blender -b --python-exit-code 1 --python scripts/degen/blender/production.py -- \
  materials --out "$pilot_output/materials"
```

`production.py` saves the high-resolution sculpt and studio before rendering. The Snake Eyes master retains the original continuous facial mesh, Boolean tools, editable curves, swept locks and separate dice details. Zero Hour retains the open casting, rear gear train, rotor, ball race and ball. Work directly in the masters and run `finish` again to rebuild the runtime derivatives. Construction objects marked `construction_only` stay in the master and feed live Booleans, then drop out of the runtime project. Keep the direct segment wrappers at identity.

The finish pass evaluates modifiers, reduces topology, creates non-overlapping UVs, then bakes color, roughness/metalness and tangent normals. A mesh marked `bake_transfer` gets selected-to-active normal transfer from the original, as demonstrated by the face and main casting. The packed GLB uses the current Three loader's Meshopt, mesh quantization and WebP support. The runtime `.blend` retains baked PNGs for editing. The raw GLB is retained for Blender re-import and geometry inspection.

Use `--atlas` and `--triangle-target` to compare candidate budgets. Stop when pack reports a budget failure. Keep the earlier render, metrics and shape-defining geometry for review. No validator caps are changed by the exporter.

## Materials

The material library file contains 14 named Blender material assets. Append them or add the file to a Blender asset library. Duplicate and relabel a material before changing its color or material parameters. `materials.py` exposes color, wear color, wear strength and grain frequency, with cloth sheen, enamel coat, resin transmission and material-specific roughness and metallic behavior. Replace the default localized wear noise with a painted mask by editing the nodes. The current rigid runtime atlas carries core PBR color, normal and metallic/roughness. Transmission, cloth sheen and coat are editable master shader effects and are approximated by the pilot runtime atlas.

## Import a hand-authored cosmetic

Import GLB, glTF, FBX or OBJ. Open the source first to confirm object names and locate the attachment pivots. Use Blender axes (+X character-left, −Y forward, +Z up) after Blender's import conversion. `--rotate` takes XYZ degrees and `--scale` converts source units to meters. Pivots are given in the imported scene's coordinates, before the scale and rotation correction. The head JSON example below maps two independently authored objects to one canonical segment.

```json
{
  "head": {
    "pivot": [0, 0, 1.476],
    "objects": ["Head sculpt", "Hair and trim"]
  }
}
```

```bash
blender -b --python-exit-code 1 --python scripts/degen/blender/production.py -- \
  import --source /absolute/path/custom-head.glb --slot head --item-id custom-head \
  --pivot-map /absolute/path/head-pivots.json --scale 1 --rotate 0 0 0 \
  --out /absolute/path/output
```

For multi-segment slots, name each wrapper from `src/degen/standard.json` and assign every source mesh to exactly one wrapper. Each mesh preserves its silhouette while the importer aligns it to its authored source pivot. Supply Principled materials, with optional linked texture channels. Each input must retain its own appropriate UVs if its source shaders use texture maps. Finish the resulting master and pack it with the same commands used for the pilots. Check the result against the canonical DeØen Blender import at `public/assets/degen/v2/authoring-template.glb` and the per-item catalog sockets.

## Replay isolated review

Start the local fixture server. This is a loopback-only tool, with no production manifest mutation or account data.

```bash
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 3198 --strictPort
```

From another terminal using the same `pilot_output` path:

```bash
node scripts/degen/blender/review.mjs "$pilot_output"
blender -b --python-exit-code 1 --python scripts/degen/blender/clearance.py -- \
  --out "$pilot_output"
```

`ASSET08_CHROMIUM` overrides the Chromium path and `DEGEN_RENDER_URL` overrides the loopback origin. The harness substitutes the two pilot files only inside Playwright. It uses DeØen's real loader, mounts, poses and lighting. The neutral matrix covers the 135 opening loadouts that include either pilot. The detailed sample uses mixed outfits and catalog accessories, verifies independent transform state on the mounted Zero Hour meshes and takes software-render timings. The BVH pass lists surface contacts using exact shared frames and the optimized pre-compression meshes. Existing overlap at articulated seams is expected. Inspect each contact outside those regions visually, and repeat over complete pose cycles before release.
