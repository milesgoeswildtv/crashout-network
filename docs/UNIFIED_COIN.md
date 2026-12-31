# Unified CØIN economy

The NetwØrk owns CØIN through the existing `public.game_wallets` and `public.wallet_ledger` tables. The CØIN wallet is the row with no destination. The existing member lock serializes awards, debits, and entitlement changes. Wallet entries carry an immutable transaction ID, source, reference, and idempotency key. The wallet update and ledger entry commit in the same transaction.

Migration `20261230003326_unified_coin.sql` follows DeØen to Life and extends the existing schemas. It moves any legacy game-scoped CØIN to the central wallet while keeping transaction IDs, recording an opening adjustment for any balance that predates its ledger. Existing inventory, receipts, equipped items, profile layouts, and non-CØIN currencies keep their established records. Current incomplete dailies move into the standard queue with their counts. Historical completed missions keep their original claim terms. Weekly, Legacy, and event progression use their existing schedules.

## Balancing and operations

The protected Economy Administration screen exposes Unified CØIN configuration. Saving creates a version and audit entry. Include the current `version` in `network_admin_save_v1('coin_version', payload, reason)` to detect stale edits. Existing missions, started adventures, and funded tables carry their applicable version or terms. Exchange checkout compares the member's quote with the current price.

| Default | Ð Tier | A Tier | Ø Tier |
| --- | ---: | ---: | ---: |
| FØLDED buy-in | 50 | 250 | 1,500 |
| Eight-player pot | 400 | 2,000 | 12,000 |
| Standard cosmetic | 5,000 | 15,000 | 50,000 |
| Cosmetic discovery outcomes per billion | 20,000 | 200 | 2 |
| Days to afford at 200 CØIN per day | 25 | 75 | 250 |

The existing rarity IDs `rare`, `legendary`, and `degen` map to Ð, A, and Ø for these benchmarks. Existing common prices, bundles, and explicit SKU overrides retain their catalog terms, including the proportional quote for Fashion sets with previously owned pieces. Three standard completions generate 150 CØIN. Two Bad Decisiøns generate 50 CØIN on average. These assumptions drive the administration simulator.

Administration reports spending and issuance by UTC day, wallet and escrow circulation, wallet reconciliation, mission and adventure completion, purchases, discoveries, and competitive settlement. Review flags include forfeits, expirations, started-table cancellations and repeated winner/opponent pairs. Flagging never changes prices, rewards, or member balances.

## Objectives and Bad Decisiøns

The standard queue has three active and three reserve positions. The clock uses the account creation or cutover time and reconciles elapsed eight-hour ticks on member reads and verified events. Full-queue ticks are consumed. Standard objectives have no expiry. Completion credits CØIN, REP XP and any configured entitlement and promotes the oldest reserve in the same transaction. Reserves begin accumulating progress when they are promoted. Objective definition eligibility, weight, difficulty, targets and an optional `exclusive_group` control the pool. Publish enough distinct eligible objectives for six slots.

The DeØen to Life service owns adventure completion, DeØen XP, the journal and the discovery feed. A successful settlement pays a uniform whole-CØIN reward from the configured inclusive range and grants the adventure's DeØen XP. It makes one separate billion-outcome roll and stores the draw and rolled tier. If the rolled tier has no eligible unowned item in the premise's loot pool, the adventure still settles its guaranteed rewards. Claim retries return the original report.

Use `acquisition_class` for Fashion or Exchange catalog work. It accepts `exchange`, `adventure`, `event`, or `achievement`. The existing market/earned contract remains available. Adventure exclusives must be published as earned DeØen parts and registered in the premise's pool through the protected Adventure discovery pool control. The product ID stays fixed once an explicit acquisition class is recorded. Event exclusives use event mission awards. Preserve the product ID when adopting an existing item so ownership remains continuous.

## Game integration

The existing `network-game-events` gateway supplies authentication, validated event fields, rate limits and deduplication. It accepts registered destination event codes for match completed, match won, role played, tournament completed, objective completed, adventure completed and achievement unlocked. An objective or role event includes a stable `objective` ID. See [Game events V1](NETWORK_GAME_EVENTS_V1.md) for the envelope and response handling.

| Game | Contract |
| --- | --- |
| DEGEN KILLERS CLUB | Existing `killer-among-us` adapter and verified source events. The new mission queue consumes the same facts. |
| FØLDED | `poker` uses the existing signed NetwØrk seat identity, represented as `network:<subject>`. The Worker owns table state and projects a complete finish order. The adapter supports separate settlement and progression commands. |
| SABØTAGE | `shyst` uses the existing linked player ID. Its authoritative result archive emits completion, role and wins for human finishers in non-practice matches. Transient delivery retries follow the room alarm. |

The game repos use their own Worker release processes. The central database migration belongs to this repository. Game-side changes require no independent CØIN migration or wallet.

### FØLDED table commands

Send `{"operation":"coin-terms"}` with the existing `poker` adapter headers to retrieve the current tables and quotes. Mutations use `{"operation":"coin-table","command":{...}}`. Each command includes `match`, `action`, and a request UUID. Retries reuse both the ID and the payload.

| Action | Additional fields |
| --- | --- |
| `open` | `tier` of `d`, `a`, or `o` |
| `reserve` | Verified `player` and confirmed integer `quote` |
| `withdraw` | Funded `player` before the table starts |
| `start` | Complete `players` array of funded identities |
| `forfeit` | Funded `player` whose authoritative result will rank outside the prizes |
| `settle` | Complete `placements` list, in finish order |
| `cancel` | Terminal cancellation from the trusted game service |

FØLDED permits one funded table per account and up to eight seats per table. Open tables expire after 30 minutes. Started tables have six hours. Before play, withdrawals and kicks return a buy-in. During play, disconnected players use the existing turn-timeout and reconnection rules. The Worker blocks player-directed pauses and endings on funded tables. A valid finish pays 5/8, 2/8, and 1/8 of the funded pot, with the largest fractional remainders receiving the residual whole CØIN and finishing order breaking ties. A cancelled match refunds the outstanding reservations. The Worker retries a failed terminal delivery with a stable command. With an expired reservation, the wallet supplies a member-authorized refund action even if the game is unreachable.

## Verification and rollout

The migration replay and upgrade fixture run against PostgreSQL 15. The fixture verifies a 73 CØIN game wallet merging into a 27 CØIN central wallet without changing the historical transaction ID. The SQL regression suites pass for Objective cadence, verified facts, payout rounding, version administration, DeØen settlement, the Workshop and equipped profile layouts. `node scripts/test-coin-concurrency.mjs` races wallet reads, table funding, settlement, cancellation, purchases, and adventure claims across independent database connections. It also checks an expired hold from two authenticated accounts and retries the eligible refund across connections. It targets an isolated local database.

Production activation requires applying the migration and deploying the updated Edge gateway, then releasing the FØLDED and SABØTAGE Workers. Use the established adapter credentials. In staging, verify the relevant sources, catalog availability, event types and an OAuth-backed match before enabling the corresponding emitters. FØLDED admission starts disabled in the versioned configuration. SABØTAGE emits when `CRASHOUT_ARCADE_PROGRESS=1`. FØLDED match facts emit when `CRASHOUT_POKER_PROGRESS=1`. Their gateway URLs have staging overrides documented by the Worker code. Configure approved discovery inventory through DeØen Fashion using the shared SKU and loot-pool contract. Verify any legacy game CØIN products have shared catalog metadata before enabling their checkout.

Local verification passed 135 SQL assertions, the wallet cutover fixture, and the separate concurrent database acceptance suite. The Network build, the gateway type-check, five Chromium economy scenarios, and the FØLDED build and 28 targeted Worker tests passed. The five Chromium cases passed on a serial run with a 20-second assertion timeout after shorter navigation timeouts. SABØTAGE passed its 87 unit tests and 57 integration tests, then six targeted event and multiplayer tests after delivery moved behind a persisted outbox. The local database used minimal Auth and Storage fixtures. The signed-in DeØen overlay browser scenarios require a full Supabase stack. Production data and hosted OAuth and funded-match verification remain pending.

### Lobby entry and rollout

FØLDED reads quote terms from `network-game-events`. For member balance, the existing
`poker-host-access` adapter accepts `include_coin: true` with a verified Network Auth
subject and returns `coin_balance` from the central wallet. FØLDED exposes that read
only for the signed-in account. Its entry confirmation is informational. The
`reserve` transaction rechecks the buy-in and current wallet before assigning a
funded seat.

New rooms use the approved buy-in as the number of starting chips. Initial
small/big blinds are 1/2, 2/4, and 10/20 for Ð, A, and Ø with the current default
buy-ins. The Worker uses a ten-minute level by default (`CRASHOUT_COIN_BLIND_MINUTES`).
`CRASHOUT_COIN_BLIND_LEVELS` overrides the default progression with ascending integer
multipliers starting at 1, for example `1,2,3,4,6,8,12,16,24,32,48,64`.
The Network’s four-player minimum remains configurable and should be confirmed
with blind timing in staging. Disconnected funded entrants stay seated and
follow normal timeout and reconnection behavior through the final placement.
Before rollout, let older funded rooms complete or release their holds under
the existing expiry rules. Verify a staging match, cancellation, directory
recovery, and refund against the central ledger before enabling funded admission.
