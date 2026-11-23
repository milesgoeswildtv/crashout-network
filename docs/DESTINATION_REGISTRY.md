# Destination registry

CRASHØUT is the central hub. The catalog lists the independent applications accessible from that hub.

| Destination | Slug | Release gate |
|---|---|---|
| SHYST | `shyst` | Existing hosted integration and launch. |
| CRASHOUT Poker | `poker` | Verify the deployed OIDC bridge and adapter credentials. |
| REALMS | `realms` | Deploy and verify a server adapter with ownership proof. |
| RITUALS | `rituals` | Verify its deployment and implement its adapter. |
| DEGEN | `degen` | Verify its deployment and implement its adapter. |
| CRASHØUT Guest Łist | `guest-list` | Catalog entry established. Product and adapter pending. |
| MMO | `mmo` | Existing planned entry with integration disabled. |

Add a `network_destinations` row in a migration. Supply a stable slug, name, category, description, sort order, and an approved cover URL when available. Leave `game_key` null until the identity integration is ready to be mapped to an existing game. A brand-new game integration extends the existing enum and server adapter separately from discovery.

Availability shown in the directory is Available, Coming soon, Maintenance, Private, or Disabled. The server chooses availability from the integration and any administrative override. Automatic mode honors the verified registry. A Private entry is discoverable without a hub launch. Access control inside the destination belongs to the destination. See [hosted integration status](DESTINATION_STATUS.md).
