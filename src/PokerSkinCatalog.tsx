import './poker-skin-catalog.css';

// IDs match the destination appearance selector. Listings have no purchasable SKU until fulfillment is wired.
const skins = [
  { id: 'default', name: 'Default', theme: 'Teal felt and warm ivory' },
  { id: 'neon', name: 'Neon', theme: 'Network violet and acid lime' },
  { id: 'satanic', name: 'Satanic', theme: 'Crimson candlelight and blackened stone' },
  { id: 'baddie', name: 'Baddie', theme: 'Hot pink velvet and chrome' },
  { id: 'royalty', name: 'Royalty', theme: 'Emerald velvet and engraved gold' },
  { id: 'junkie', name: 'Junkie', theme: 'Grimy felt and late-night fluorescents' },
] as const;

export default function PokerSkinCatalog({ gameName }: { gameName: string }) {
  return <section className="poker-skin-catalog" aria-labelledby="poker-skin-heading">
    <h2 id="poker-skin-heading">{gameName} skins</h2>
    <p>Default is included with {gameName}. Purchases and in-game currency unlocks for the other skins are coming soon.</p>
    <div className="shop-grid poker-skin-grid">
      {skins.map(skin => <article key={skin.id} className="shop-product poker-skin-card" data-skin={skin.id}>
        <img src={`/art/network/poker-skins/${skin.id}.webp`} alt="" width={512} height={512} loading="lazy" decoding="async"/>
        <div className="poker-skin-detail">
          <h3>{skin.name}</h3>
          <p>{skin.theme}</p>
          <span className="poker-skin-status">{skin.id === 'default' ? 'Included' : 'Coming soon'}</span>
        </div>
      </article>)}
    </div>
  </section>;
}
