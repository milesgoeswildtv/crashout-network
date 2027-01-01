type StagingManifest = { items: unknown[]; collections: unknown[] };

const manifests = import.meta.glob<StagingManifest>('./staging.generated.json', { eager: true, import: 'default' });
export default manifests['./staging.generated.json'] ?? { items: [], collections: [] };
