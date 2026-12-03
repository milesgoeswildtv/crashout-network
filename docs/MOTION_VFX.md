# Network motion and VFX

This development branch adds environmental motion to the existing Asset 08 Network shell. Vite and React render the routes. Supabase remains the source of identity, permissions, posts, notifications, challenges, and verified progression. The directory retrieves its existing catalog before playing the entry sequence. External games continue to open through their existing destinations.

## Effects inventory

| Area | Implemented behavior |
| --- | --- |
| Wordmark | The original eight artwork layers remain intact. Independent schedules modulate C upper left, A crossbar, T lower spike, NETWØRK E bottom stroke, and the primary Ø. The W and Ø reflections follow the primary Ø. The supplied drop stretches and falls from one of three contamination points. |
| Network | A decorative violet tube and its reflection fluctuate together. The damaged seam, isolated LED, sparse drifting dust, and violet and green illumination operate behind the interface. |
| Rare events | The scheduler selects local sparks, a seam pulse, a partial decorative power failure, a failed recovery, or a narrow interference pulse. Independent drop releases use the approved wordmark asset. Open dialogs, recent typing, and transitions suppress rare events. |
| Navigation and controls | The old nav indicator fades, the selected section receives a localized pulse, and important actions receive a short ignition. The Ø responds to hover and keyboard focus. Touch activation uses the same nonblocking action path. Native dialogs receive a subtle reveal. |
| Cinematics | Initial ignition lasts 1,800 ms and runs once per tab session. The Ø entry lasts 820 ms after a confirmed catalog response. Network return lasts 640 ms. Game-launch feedback lasts up to 650 ms and can end early when the destination takes over. The match-start hook has a separate 650 ms ignition. |
| Community | Inbox feedback uses violet for social notifications and green for challenge notifications. Pending Call Øuts use a 590 ms localized pulse, and successful acceptance uses a 620 ms pulse. Newly observed posts and newly earned progression awards nudge the environment using verified data. |
| Local time | Daylight from 06:00 to 18:00 has lower activity. Evening from 18:00 to midnight favors residual violet. After midnight the palette has more green and irregularity. Disabling local time selects a fixed dark atmosphere. |
| Preferences | DEAD, RESIDUAL, ALIVE, and OVERLOAD persist locally. ALIVE is the initial selection. Reduced motion pauses decorative motion at all levels. The footer controls expose categories and the five wordmark channels. |

## Engine and integration

- `src/motion/config.ts` defines profiles, time bands, independent categories, the five wordmark channels, and the effect registry. Individual effect IDs also support enabled, duration, and cooldown overrides in the engine constructor.
- `src/motion/engine.ts` owns the decorative timer queue, effect budgets, Web Animations, visibility observation, route sequences, cancellation, and frame pacing. A device under sustained frame pressure gets a lower budget, slower ambient scheduling, and one concurrent custom asset. There are at most 16 native animations, three ambient groups, and two custom players per shell. General app refreshes and carousel controls retain their existing lifecycles. Automatic slideshow rotation pauses with DEAD or reduced motion.
- `src/motion/Motion.tsx` provides the engine and settings, persists `crashout.motion.v1`, and migrates the original Effects toggle. `src/motion/Environment.tsx` and `src/motion/vfx.css` provide decorative layer anchors. They are hidden from assistive technology and ignore pointer input.
- Only the root shell registers visual effects. Out-of-view targets stop running, and switching routes releases transient overlays. Hiding the tab or turning motion off clears the scheduler, cancels native animation and custom playback, and restores the static styling. The legacy Asset 08 artwork and standalone wordmark CSS are byte-identical to the previous release.

## Verified event adapters

| Event | Signal and limits |
| --- | --- |
| Inbox notification | Existing authenticated Supabase change subscription plus a bounded snapshot of eight unread IDs and titles during the normal unread refresh. The first successful snapshot establishes a baseline. Notifications are deduplicated by their row ID. A read-only production check found no notifications table in the Realtime publication, so the hosted project currently relies on the existing refresh points, including window focus. |
| Community activity | New entries observed after the first successful read for the current feed, thread or room. The existing RPC and visibility rules determine which rows may appear. This follows the existing feed refresh lifecycle. |
| Challenge arrival | A pending incoming record from `read_network_challenges_v1`. A mounted card can play once per challenge. The existing provider continues to refresh challenges using its existing cadence. |
| Challenge accepted | A successful `respond_network_challenge_v1` response for the recipient and an authenticated acceptance notification for the sender. Rejected requests produce the existing error UI. |
| Progression milestone | A new server-awarded achievement visible when an open Progression view refreshes after baseline. The initial list does not animate. |
| Member online, offline, idle, private messages and typing | Hooks reserved. Call `engine.emit(cue, { id, target })` only after an authenticated source delivers an event visible to the current player. Prefer a room or inbox target and use the server event ID. No presence state is generated by the client. |
| Room occupancy | Hook reserved. Pass an actual authorized room count via `engine.emit('occupancy', { occupancy })`. It is clamped and influences only decorative illumination and ambient timing. Clear with a verified count on room exit or a change in authorized room. |
| Match start and match end | Hooks reserved. Call `engine.emit('match-start', { id, target })` or `engine.emit('match-end', { id, target })` only from the destination's authenticated lifecycle event. Launching a website and accepting a challenge carry no match-state semantics. |

## Custom artwork deliveries

Register an authored same-origin asset in the null slot at the bottom of `src/motion/playback.ts`. The playback contract accepts alpha PNG frames, sprite-sheet metadata, animated WebP/APNG with frame decoding, static SVG, transparent video, and optional audio. Configure `anchor` as percentages of the target, `origin` as percentages of the frame, and `width` in CSS pixels. The spec also accepts aspect ratio, scale, opacity, compositing, glow, looping, playback speed, and a still fallback. `playCustom` reports completed, cancelled, fallback or unavailable. Route, visibility and preference changes cancel playback. Clips should be self-contained. Export SVG without scripts, remote dependencies or embedded animation timelines. SVG timing is handled by the engine.

| Slot and anchor | Requested master | Playback |
| --- | --- | --- |
| Liquid deformation, primary Ø | 512 × 512 transparent atlas cells, centered around the same Ø source at 61.4% × 62% of the wordmark, pixel origin at the top of the hanging liquid. Keep base lettering out of the export. | 24 fps, 24–36 frames, one shot, normal blend, first frame as transparent WebP fallback |
| Drop separation, wordmark | 256 × 512 transparent frames with the initial attachment centered horizontally at the top. Include hold, necking, release and exit. | 24 fps, 36–42 frames, one shot, normal blend |
| Liquid bubbles, arena | 512 × 512 transparent cells, bottom-center origin at an existing toxic pool. Supply 1–3 isolated bubbles and an unlit resting frame. | 18–24 fps, 24–36 frames, short loop optional |
| Bubble burst and toxic impact, arena | Separate 512 × 512 effects with the hit point centered at 50% × 65%. Transparent edges, no background. | 24–30 fps, 12–24 frames, one shot. Ship a quiet still fallback. |
| Electrical discharge, damaged tube | 512 × 256 transparent frame, wire connection at 76% × 50%. Retain a single bright accent followed by a falloff. | 24 fps, 12–16 frames; anchor stays within the fixture |
| Glass fracture, arena signage | 768 × 432 with the fracture origin at 70% × 45%. Supply initial, spreading, and settled stages with the existing sign removed from the frame. | 24 fps, 12–16 frames, one shot, settled transparent still |
| Fluorescent rupture, damaged tube | 512 × 256 with the existing tube connection at 76% × 50%. Debris silhouette should stay within the frame. | 24 fps, 24–36 frames, one shot, settled transparent still |
| Environmental audio | One mono 48 kHz source per event, with clean trim and an Ogg/Opus or MP3 delivery. Supply 0.4–2.0 s localized events with soft attacks. | Explicit opt-in. Cue after browser user activation. This setting is independent of CrashØut FM. |

Keep animation frames registered on a consistent canvas with straight alpha and clean edges. Prefer an atlas or animated WebP at or below 300 KB per clip, with a transparent PNG or WebP still at or below 60 KB. For longer scenes use alpha WebM with a separately encoded Safari-compatible asset where supported and retain a static fallback. Alpha video support needs validation on target browsers before enabling a slot. All advanced slots ship disabled while the authored assets are pending.

## Release boundary

The effects were developed and tested on `feature/network-vfx`, merged in PR #35, and released to production on 2026-12-03 after approval. The release adds zero migrations and third-party dependencies. [Deployment record](DEPLOYMENT.md#network-motion-release) · [QA record](QA_REPORT.md#network-motion-and-vfx-development)
