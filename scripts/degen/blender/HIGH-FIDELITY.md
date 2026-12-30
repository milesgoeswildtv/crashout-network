# DeØen high-fidelity experiment

The authoring branch changes only experimental code, Blender sources and review tooling. The production asset validator, rig, catalog and listing contracts keep their existing limits and paths. The experimental pack profile sets a 2,097,152-byte ceiling, tests a 65,000-triangle ceiling and retains the 38-primitive ceiling.

## Build and bake

Run from the repository root with the locked Node dependencies and Blender 4.3 or later. Set `out` to an absolute path outside `public`, and set `previous` to an extracted copy of the earlier Blender pilot package's asset folder.

```sh
for spec in snake-eyes:head:42000 zero-hour:torso:49000; do
  IFS=: read -r pilot slot target <<EOF_PART
$spec
EOF_PART
  path="$out/$pilot"
  item="$path/drop-$slot-$pilot"
  blender -b --python-exit-code 1 --python scripts/degen/blender/production.py -- \
    "$pilot" --out "$path" --views none
  blender -b --python-exit-code 1 --python scripts/degen/blender/production.py -- \
    finish --master "$item.blend" --out "$path" --views none --atlas 1024 \
    --triangle-target "$target" --ambient-occlusion
  node scripts/degen/blender/pack.mjs "$item-raw.glb" "$item.glb" "$slot" --high-fidelity
  blender -b --python-exit-code 1 --python scripts/degen/blender/production.py -- \
    render-master --master "$item.blend" --out "$path" --size 760 --samples 24
done
```

The baked red channel stores ambient occlusion. Green and blue store roughness and metallic values. Base color and tangent normals use separate embedded WebP maps. The runtime package uses Meshopt compression and mesh quantization. Each high-resolution master retains editable anatomy and Boolean tools or independent mechanical and fabric parts.

The control deliberately simplifies the same Zero Hour geometry to fewer than 30,000 triangles. It keeps the UVs, PBR bake and stage parameters.

```sh
node scripts/degen/blender/geometry-control.mjs \
  "$out/zero-hour/drop-torso-zero-hour-raw.glb" "$scratch/geometry-control-raw.glb" 29400
node scripts/degen/blender/pack.mjs \
  "$scratch/geometry-control-raw.glb" "$scratch/geometry-control.glb" torso --high-fidelity
```

## Review

Start Vite with `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 3198 --strictPort`. The Playwright fixture intercepts candidate model requests in the test browser. It uses the normal rig, model loader, stage and pose library. Start each benchmark on an idle workstation for a useful relative comparison.

```sh
node scripts/degen/blender/high-fidelity-review.mjs "$out" "$previous" "$scratch/geometry-control.glb" review
node scripts/degen/blender/high-fidelity-review.mjs "$out" "$previous" "$scratch/geometry-control.glb" benchmark
node scripts/degen/blender/high-fidelity-review.mjs "$out" "$previous" "$scratch/geometry-control.glb" footage "$scratch/frames"
node scripts/degen/blender/encode-footage.mjs "$scratch/frames" "$out/zero-hour-roulette.mp4"
blender -b --python-exit-code 1 --python scripts/degen/blender/clearance.py -- --out "$out" --evidence-folder technical
blender -b --python-exit-code 1 --python scripts/degen/blender/mechanical-clearance.py -- "$out"
python scripts/degen/blender/high-fidelity-sheets.py "$out" "$approved_reference_root"
```

## Cosmetic-local motion

A mount declares `cosmeticMotion` in GLB extras. A stage opts into a registry of factories keyed by that declaration. Each factory binds to nodes inside its mounted instance and updates local transforms. Rebind on a model swap. Dispose on unmount. The generic controller tracks canvas intersection, document visibility and reduced-motion preference. It advances time only when playback is permitted. Other cosmetics can register gears, clocks or eye mechanisms with the same interface.

Zero Hour's behavior controls a rotor, ball race and ball. The idle interval is randomized from 4 to 12 seconds after each spin. Each spin lasts 2 to 5 seconds, with ramped acceleration and deceleration. During the inward transition, the ball lifts over the lip, aligns with a randomly selected physical pocket and drops after the rotor slows. Randomized choices affect the display only. The shared mixer continues to drive the body rig independently.

The internal screen samples actual pre-quantization triangles for rotor-to-case contact, and checks a sphere against the fixed and rotating meshes at sampled travel and settling positions. The external screen includes expected mating overlaps at rig joints. Use the comparisons and sampled evidence to review outstanding accessory and pose clearance.
