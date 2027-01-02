# CrashØut FM

A framework-independent browser player and catalog parser for CrashØut NetwØrk. PØker imports the package source directly. Another repository can pin this package from a reviewed release or use a tarball built with `npm pack ./packages/crashout-station`. Publish it to a Network-controlled package registry when multiple games consume it.

```js
import { createStation, STATION_NAME, stationManifestUrl } from '@crashout-network/station';

const station = createStation({ manifestUrl: stationManifestUrl, defaultPlaylistId: 'folded' });
const unsubscribe = station.subscribe(() => updateUI(STATION_NAME, station.getSnapshot()));
await station.load();

// Call play from a user click once getSnapshot().track exists.
// Wire other controls to pause(), previous(), next(), setPlaylist(id) and setPreferences({ volume, muted, enabled }).
// Wire a host-wide gain to setMix({ master: 0.75 }) if the app has one.
// Call unsubscribe() and station.destroy() when the host application exits.
```

Use one instance per app shell, above game routes. Every compact and expanded player should use the same instance. Create an audio element only after Play. The player reuses it for the ordered playlist and supports alternate browser-compatible sources. Disabling playback pauses it. Enabling playback leaves it paused until Play. Apply visual skins independently.

The snapshot exposes the current status, error, playlist, track metadata, elapsed time, duration, output mode, and playback preferences. Render `empty`, `loading`, `buffering`, `error`, and `blocked` states. Call `load()` to retry a catalog failure. Call `play()` to retry media. If an OS interruption stops audio, offer Play again. Track navigation is independent of the application route.

Provide an optional `getAudioContext` callback to share the host’s browser context. The player inserts an independent gain stage when Web Audio is available. This is the supported path for adjustable station volume on iPhone, where media-element volume can be fixed by the device. Native media playback is the fallback. Use browser-compatible media with the CORS headers documented below.

## Catalog and upload workflow

1. Run the CrashØut NetwØrk repository’s FM import command on the authorized Dropbox library. MP3s are published as supplied at content-addressed paths.
2. Upload media and artwork to public HTTPS storage, such as a dedicated Cloudflare R2 custom domain or a Network-controlled static host. Serve media with the right MIME type, byte-range support, and `Access-Control-Allow-Origin` for the consuming game origins or `*` for public audio. Allow `GET` and `HEAD` and expose range metadata when configuring CORS. Serve the catalog with the same cross-origin access and a short cache lifetime. Playable resources must be public and fetchable without credentials.
3. Build a version 1 JSON catalog and use stable IDs. Publish media first, then upload the updated catalog at its existing URL. Point each game at this same catalog. Later updates to the catalog or library require an upload only. Running players keep the queue they loaded until the catalog is loaded again.
4. From the PØker repository, verify the hosted schema with `npm run station:check`. Then test actual media playback on the game’s preview URL. Use the browser Network panel to confirm the correct MIME type, CORS, and range responses.

```json
{
  "version": 1,
  "defaultPlaylist": "main",
  "tracks": [
    {
      "id": "owner-audio-id",
      "title": "Owner-supplied title",
      "creator": "Owner-supplied creator",
      "program": "",
      "kind": "track",
      "categories": [],
      "enabled": true,
      "duration": 34.2,
      "artwork": "media/artwork-v1.webp",
      "sources": [{ "url": "media/owner-audio-v1.mp3", "type": "audio/mpeg" }]
    }
  ],
  "playlists": [{ "id": "main", "title": "Main playlist", "tracks": ["owner-audio-id"] }]
}
```

Tracks require an ID, title and one or more sources. `kind` accepts `track`, `announcement`, and `interlude`. Creator, program, category, artwork, and duration are optional. Duration is in seconds and is updated from the playable file. `enabled: false` removes an entry from playback. Relative URLs resolve against the catalog’s public URL. `playlists[].tracks` determines playback order, and the player loops after the last track. The JSON above documents the schema.

## Shared preferences and playback

Hosts store volume, mute and enabled state in local storage under `crashout.station.v1`. The manual playlist selection uses session storage. The app default applies in a fresh tab session. PØker also applies mixer updates across its own tabs. Each app on a separate origin has separate local storage. For future account sync, supply a preference adapter with synchronous `read()` and `write(prefs)`. A host can hydrate from a previously fetched Network profile, forward writes to its account service, and apply remote changes with `setPreferences(values, { persist: false })`. Browser playback intent stays local. Do not sync an instruction to autoplay to other game instances.

Shared library and preferences are independent of the media session. A running app can keep its one player alive across routes. Moving to a different app or tab creates a separate media session. An uninterrupted handoff would require a persistent Network shell or another coordinated playback host, identity and playback arbitration across origins, and browser-approved user activation. A synchronized station would also need server scheduling or a streaming backend with an authoritative clock.
