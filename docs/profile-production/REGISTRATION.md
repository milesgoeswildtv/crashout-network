# Register a cosmetic

1. Open Profile Creator Studio from Administration. Import a temporary file, pick its slot, and inspect the supported layouts, avatar scales, transparency, and still preview.
2. Export one JSON manifest per product and replace temporary paths with the approved URLs. Place the artwork in the existing asset pipeline or a controlled HTTPS origin. Use the production guides as alignment layers and remove them from the exported cosmetic.
3. Register the item through the existing Economy Administration item editor. Set the cosmetic category, rarity and acquisition source, and keep the existing product ID when replacing artwork.
4. Attach the manifest with an authenticated administrator request to network_admin_profile_manifest_v1. Send p_item as the product UUID and p_manifest as the generated JSON object. Diagnostic artwork can be tried in the creator without creating an item.
5. Apply existing publication controls for a store unlock or assign the product ID to an authorized reward. For a layout, configure a deliberate price or reward path. No prices or milestone requirements are seeded for Phase 01.

Changing a layout uses its own existing inventory equipment slot. The profile reads the visual layout and owned cosmetics together. The Vault can equip a purchased or granted layout. A member can instead compare layouts in the Studio and save a complete draft in a single database transaction.

Production rollout applies 20261216170000_modular_profiles.sql before deploying the client. The migration adds layout mappings, optional validated asset manifests and opt-in showcase preferences. Existing products, balances, entitlements and progression stay in their existing tables.
