# Network and Friends feed

The feed uses the signed-in Network session and the existing friend and block lists. No separate key or service is required. The Network tab shows posts shared with signed-in members and the latest active announcement. The Friends tab shows posts from accepted friends and the viewer. Both views order posts newest first and load additional pages on demand.

Players choose Network or Friends only when publishing. An author can edit text or delete their post or reply. The audience stays fixed for the lifetime of a post so a reply retains its original audience. A thread opens at `/#feed/post/{id}` and uses the same permission check as the feed. Removing a friendship removes access to friends-only threads on the next request. Blocks in either direction hide the affected authors and threads.

Replies follow the original post's audience. Reply notifications contain a generic message. Reaction counts exclude blocked accounts. A reaction is unique per player and post. Posting, replying, and reporting are rate-limited server-side.

Players can report posts and replies they can read. The Admin tab shows a private queue to moderators, admins, and superadmins. Moderators can dismiss reports or remove content. A removal also hides the removed post's replies from the feed. Review decisions are written to the audit log.

## Interfaces

Feed records live in the private `network_feed` schema. The authenticated PostgREST RPCs require the Network token audience and obtain the actor from the session.

| RPC | Purpose |
|---|---|
| `read_network_feed_v1` | Read Network or Friends pages, or read a post and its replies. Pass the last item's `created_at` and `id` for the next page. |
| `publish_feed_entry_v1` | Write a Network or Friends post, or reply to a visible parent post. |
| `manage_feed_entry_v1` | Edit the caller's entry or remove it when `p_body` is null. |
| `set_feed_reaction_v1` | Set the caller's reaction on a visible post. |
| `report_feed_entry_v1` | Report another member's readable entry once. |
| `list_feed_reports_v1` | List open reports for staff. |
| `review_feed_report_v1` | Record a staff decision and optionally remove the entry. |

The first release supports text. Media uploads, destination publishing, and ranked discovery are separate stages.
