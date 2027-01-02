# CrashØut FM

Both apps read the [live catalog](https://crashout-fm.pages.dev/station/manifest.json). NetwØrk vendors FØlded’s reviewed player under `packages/crashout-station`; catalog updates are separate from player releases. The NetwØrk-owned `crashout-fm` Cloudflare Pages project serves the files under `/media/`. The FØlded and NetwØrk app deployments use the same URL.

FM starts after the catalog is ready and the listener clicks, taps, or presses Enter or Space outside the FM controls. Muted and disabled stations stay quiet. After a manual pause, other page interactions leave playback paused. If the browser blocks playback, the listener can press Play in the station.

## Add a track

1. Drop the MP3 into `/CRASHØUT STUDIØ/00 — CRASHØUT NETWØRK/MUSIC/FØlded/` or `/CRASHØUT STUDIØ/00 — CRASHØUT NETWØRK/MUSIC/CrashØut NetwØrk/`. An optional trailing ` - CrashØut NetwØrk` is removed from the display title. Folder membership selects the playlist. The importer keeps Ø, trims surrounding whitespace and displays the artist as CrashØut NetwØrk.
2. From this repository, make Node 22 or newer and `ffprobe` available. Set `DROPBOX_ACCESS_TOKEN` to a current token with `files.metadata.read` and `files.content.read` access to the folders. If the paths are mounted from a namespace, set `DROPBOX_NAMESPACE_ID` to that namespace. Set `CLOUDFLARE_ACCOUNT_ID` to the NetwØrk account and `CLOUDFLARE_API_TOKEN` to a token with Cloudflare Pages Edit for that account. Keep these values in your terminal or secret manager.
3. Run `npm run fm:publish`. The command lists both folders, downloads and verifies the original MP3s, publishes the media to the `media-check` preview, verifies CORS, byte ranges and full MP3 hashes there, and then deploys the media and catalog to the production FM hostname. It verifies the production catalog and audio again.
4. Reload either app to see the updated queue. Every app keeps the current catalog and track in memory during ordinary navigation.

The importer orders tracks by display title. It derives stable track IDs from Dropbox file IDs and derives media URLs from file content. Rerunning against an unchanged library writes the same catalog. Tracks with the same content in a playlist appear once. No MP3s or Dropbox credentials are checked into either app repository.

For an import without deploying, run `node scripts/import-fm.mjs /path/to/fresh-output-directory`. Use the `release` directory for the deployable output. The `media-check` directory contains only the media and its hosting configuration. Run `node scripts/verify-fm.mjs /path/to/import-output https://crashout-fm.pages.dev release` to check production independently.
