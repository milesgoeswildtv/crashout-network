# PRØFILE production standards

Master canvases describe publishing targets for the implemented compositions. Keep equivalent aspect ratios for retina exports. Use sRGB and provide a still for each animated asset.

## Layout canvases

| Layout | Structural placement | Master → standard export | Safe area and crop | Phone behavior |
| --- | --- | --- | --- | --- |
| THE ORIGINAL | Horizontal header, overlapping round avatar, identity and lower showcases | 2400×800 → 1920×640 | 3:1 wide role. Center 80% of width and upper 75% of height. The avatar overlaps the lower left. | Same 3:1 strip with avatar and identity stacked. |
| CENTERSTAGE | Symmetrical stage, large centered avatar, centered identity and badge | 1600×1600 → 1280×1280 | Square role in a 2:1 window. Protect the middle 50% of height and keep the center lower edge quiet. | Centered stage and overlap remain. |
| MONOLITH | Portrait beside a vertical identity column and soft-square avatar | 1800×2400 → 1350×1800 | 3:4 portrait. Protect the middle 55% of height and central 80% of width. | Artwork becomes a 4:3 plate. Identity precedes avatar. |
| OFF KILTER | Left identity and showcases, offset 16:9 plate, right-overlapping round avatar | 2400×1350 → 1920×1080 | Keep the central 80% and avoid critical detail at the lower-right overlap. | Identity, plate and right-aligned avatar stack. |
| IMMERSION | Full-profile environmental artwork and layered identity | 2560×1440 → 1920×1080 | Background cover. Protect the central 40% of width and middle 70% of height. Leave text areas quiet. | Art covers the taller composition at the same focal point. |
| OBSESSION | Gallery artwork beside identity with a wide showcase row | 2000×1500 → 1600×1200 | 4:3 showcase role. Keep the central 80% of width and 70% of height. | Identity first, 16:9 gallery, then showcases. |

Variants accept X/Y focal points from 0 to 100%, proportional cover or contain, scale from 1 to 1.2, and top/right/bottom/left safe insets. Center is the default anchor. The Creator Studio draws the safe guide and allows inspection of transparency. The renderer prioritizes a compatible role and shape, then an explicit layout, then a higher priority. Equal priorities follow manifest order. Dimensions describe the production source.

## Cosmetic production

| Categories | Master → recommended export | Anchor and safe area | Format and transparency |
| --- | --- | --- | --- |
| Avatar | 1024×1024 → 512×512 | Center. Keep identity details inside the central 68%. Round and soft-square masks share a center. | WebP, PNG, JPEG or self-contained SVG. |
| Avatar ring | 1024×1024 → 512×512 | Center. Transparent inner opening 80% of diameter, main band inside 92%. Decorative extensions use the perimeter. | Transparent PNG, WebP, SVG or animated WebP/sprite with a still. Match the ring variant shape to the avatar. |
| Banner and feature artwork | See layout table | Compatible role and layout crop. | WebP/JPEG preferred. PNG/SVG where needed. Animated WebP or approved video with a still. |
| Background and theme | 2560×1440 → 1920×1080 | Full profile. Protect the same core as Immersion. Independent text contrast layer. | Opaque WebP/JPEG or transparent PNG/WebP for layering. |
| Border and decorative foreground | 1920×1080 → 1280×720 | Edge-centered. Identity and controls occupy the transparent core. | Transparent PNG, WebP, SVG or sprite strip. |
| Ambient and entrance effects | 1920×1080 → 1280×720, or procedural | Clip to profile bounds. Keep identity and controls legible. Entrance plays for the first profile mount. | Approved haze, embers or illumination. Animated asset recipes require a still. |
| Nameplate | 1280×256 → 640×128 | Center and contain. Keep the middle 75% transparent. Live display names can wrap. | Transparent PNG, WebP, SVG. |
| Title | Text record | Renderer typography. | Plain database text. |
| Badge | 512×512 → 192×192 | Center and contain. Keep the design inside the central 70%. | Transparent still PNG, WebP or SVG. Design for 22 CSS px. |
| Showcase art | 1600×1200 → 1280×960 | 4:3 master and 16:9 mobile crop. Keep the lower third quiet for verified labels. | WebP, PNG, JPEG. |

Avatars render at 96–152 CSS px in desktop layouts and adapt at smaller widths. Creator Studio includes a 44 CSS px preview. The sidebar retains its existing sizing. Reserve the lower-right avatar corner for future indicators and limit ring extensions to 12.5% per side. The renderer clips decoration at the outer profile boundary.

## Files and motion

- Target 250 KiB per still avatar or badge, 800 KiB per large artwork, 500 KiB per overlay or nameplate, 2 MiB per animated raster or sprite, and 6 MiB per video. These are production budgets. The temporary studio allows 20 MiB per file and 48 MiB total. Source dimension metadata supports up to 4096 px.
- Aim for 24 fps in video and 12 fps in animated WebP or sprites. Use 4–12 seconds for seamless ambient loops and 0.4–1.2 seconds for entrance effects. Avoid rapid flashes. Sprite strips hold 2–60 equal-width frames in one horizontal row.
- Supply a still JPEG, PNG, SVG, or verified still WebP fallback. Use silent WebM with an H.264 MP4 alternate for portability. Use transparent WebP or sprites with a transparent PNG still for alpha-dependent cosmetics. Explicitly register animated WebP, GIF and APNG as animated images. Keep SVG assets self-contained.
- Motion media loads while visible and is replaced by a still when offscreen, hidden or reduced. CSS and browser media handle the supported effects. Physical iOS Safari, transparent video decoding, GPU memory and battery behavior need device testing before media-heavy releases.

## Compatibility matrix

| Layout | Feature artwork | Environment | Avatar and ring shape | Badge, title, nameplate | Showcases |
| --- | --- | --- | --- | --- | --- |
| THE ORIGINAL | Wide | Background | Round | Yes | Game, achievement |
| CENTERSTAGE | Square | Background | Round | Yes | Achievement |
| MONOLITH | Portrait | Background | Soft square | Yes | Game, REP |
| OFF KILTER | Wide | Background | Round | Yes | Game, collectible |
| IMMERSION | Background | Background | Round | Yes | Achievement, REP |
| OBSESSION | Showcase | Background | Soft square | Yes | Game, achievement, collectible, REP |

Legacy banners use the wide role and legacy rings are circular. Incompatible selections stay equipped. The profile uses its default artwork or geometry and the Studio labels hidden slots. Showcase sharing is off until the owner opts in. Progress visibility independently applies to achievements and REP.

## Registration

Use [the manifest schema](asset-manifest.schema.json) and the [artwork](example-manifest.json) and [ring](example-ring.json) examples. Export a manifest per product from Creator Studio, associate the final hosted files, and attach it to an existing product through the administrator-only network_admin_profile_manifest_v1 RPC. This validates the asset manifest and records an audit entry. Temporary previews do not create a product.

The existing marketplace and reward records control pricing, publication, prerequisites, REP, Objectives and administrative grants. The five collectible layouts start unpublished and unpriced. Add new layouts through a controlled grid definition and a registered product mapping. They share the same renderer and equipment slots.
