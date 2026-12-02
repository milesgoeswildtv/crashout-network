# Destination registry

CRASHØUT is the central hub. The catalog lists the independent applications accessible from that hub.

| Destination | Slug | Public availability |
|---|---|---|
| Guest Łist | `guest-list` | Available. |
| Shyst | `shyst` | Available. |
| Pokeя | `poker` | Available. |
| Killeя Amøng Us | `killer-among-us` | Available as an in-development playtest through CrashØut Network sign-in. |

Add a `network_destinations` row in a migration. Supply a stable slug, name, category, description, sort order, and an approved cover URL when available. The `listed` flag controls public discovery and direct public table reads. Set `website_network_sign_in` after the website’s hosted gateway is verified. The shared identity and statistics adapter has its own readiness state. Leave `game_key` null until the identity integration is ready to be mapped to an existing game. A brand-new game integration extends the existing enum and server adapter separately from discovery.

Availability shown in the directory is Available, Coming soon, Maintenance, Private, or Disabled. The server chooses availability from the integration and any administrative override. Automatic mode honors the verified registry. A Private entry is discoverable without a hub launch. Access control inside the destination belongs to the destination. See [hosted integration status](DESTINATION_STATUS.md).
