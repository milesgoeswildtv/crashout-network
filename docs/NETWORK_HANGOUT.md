# Network hangout

The home page leads with What’s Happening and CrashØut Royalty. The Ø keeps the four approved destinations accessible below them. The desktop panels collapse independently and remember their state on the current device. The hangout panel opens as a drawer on smaller screens.

## Events and My Lock-In’s

Admins use **Admin → Network events** to publish, edit, or cancel events. The event type also supports shop drops, discounts, and new game announcements. Dates are saved as timestamps and displayed in the viewer’s local time. Optional HTTPS launch links appear on the event detail when the event is live. A recap can link to a Network post ID.

Signed-in players can lock in an upcoming or live event and remove it from their own itinerary. My Lock-In’s replaces the calendar preview in the same panel space. Past events stay in the archive. Event attendance does not enter a giveaway or create a game reservation.

## Clips and Royalty

An MP4 or WebM attachment up to 25 MB can go on a feed post. Its account, audience, blocking rules, and moderation follow the post. The private Storage bucket issues five-minute playback URLs only to eligible readers. A URL already issued may work until it expires. The Clips tab and Royalty only discover Network-audience posts. Friends-only clips stay on their posts.

Royalty ranks visible clips uploaded on the current UTC day by likes. Ties go to the earliest post, then the lowest ID. A top text post needs at least one like. Leaderboard highlights use verified game achievement progress shared by players who opt in on Progression. Empty categories are skipped.

## Challenges

Send from the player directory or Challenges using a Player ID, game, and message. An invite expires after 24 hours. The recipient can accept or decline and both players can open the game after acceptance. The game still owns its lobby and match state. Wagers, payment handling, and automatic matchmaking are outside this release.

## CrashØut FM

The station reads [the playlist manifest](../public/audio/playlist.json). Add approved tracks under `public/audio/` and add an entry for each track. Each entry has a `title`, `artist`, and `src`. Source paths can point to a local file under `/audio/` or to an HTTPS media URL. A file added under `public/audio/` is served as a public asset. Use this only for tracks approved for public playback.

```json
[
  { "title": "Track title", "artist": "Artist name", "src": "/audio/track.mp3" }
]
```

Playback starts when the listener presses play and continues when the panel is minimized or the listener changes Network pages. The shipped playlist is empty until the owner’s music is supplied.
