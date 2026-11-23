# API contracts

| Interface | Access | Behavior |
|---|---|---|
| `GET /rest/v1/network_destination_catalog_v1` | Hub guest or session | Catalog metadata, availability, identity integration state, and approved HTTPS launch URL for available destinations. |
| `GET /rest/v1/network_announcements` | Hub guest or session | Active announcements. Order by `published_at.desc`. |
| `GET /rest/v1/network_destination_visits` | Hub session | Caller-owned per-destination launch totals and latest launch timestamps. |
| `POST /rest/v1/rpc/launch_network_destination_v1` | Hub session | Accepts `p_slug`, records a launch and returns the current approved URL. Returns SQLSTATE `P0002` for an unavailable entry and `42501` for invalid authorization. |
| `POST /rest/v1/rpc/admin_set_destination_availability_v1` | Admin or superadmin | Accepts `p_slug` and `p_override` of automatic, maintenance, private, or disabled. Writes an audit entry for an actual change. |
| `POST /rest/v1/rpc/admin_publish_announcement_v1` | Admin or superadmin | Accepts `p_title` (1–100 chars) and `p_body` (1–3000 chars). Returns an announcement UUID. |
| `POST /rest/v1/rpc/admin_withdraw_announcement_v1` | Admin or superadmin | Accepts `p_id`, removes the notice from public queries, and audits the first withdrawal. |

The usual PostgREST JWT and API key semantics apply. The directory’s launch count records ordinary signed-in clicks through the hub. Guest launches, new-tab gestures, external access, successful gameplay, and achievement events are outside that counter. Existing destination service endpoints are documented in [the integration contract](DESTINATION_INTEGRATION_CONTRACT.md).
