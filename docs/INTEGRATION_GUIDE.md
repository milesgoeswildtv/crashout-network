# Integration guide

1. Register discovery metadata using the [destination registry](DESTINATION_REGISTRY.md).
2. Keep destination gameplay and account storage in the owning application. Configure an isolated OAuth client, exact redirect URL, and server-only adapter credential when onboarding an identity integration.
3. Implement the [integration contract](DESTINATION_INTEGRATION_CONTRACT.md) with stable external player IDs, actual ownership proof and idempotent mapping.
4. Verify account creation, existing account linking, returning OAuth sign-in, wrong token audience, duplicate ownership, replay and unavailable states in that destination.
5. Record the verified launch URL and integration status through trusted maintenance. Leave the hub in automatic mode to reflect the verified state.
6. Add verified progression only when the game owns and emits the underlying data. Use the [achievement contract](ACHIEVEMENT_INTEGRATION.md).

SHYST is the established path. Poker and REALMS keep their own code and rollout gates. See [setup details](INTEGRATION_SETUP.md) and [hosted state](DESTINATION_STATUS.md).
