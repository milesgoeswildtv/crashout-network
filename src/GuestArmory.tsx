import { useEffect, useState } from "react";
import { supabase } from "./lib";

type Family = { fighter_id: string; weapon_id: string; display_name: string };
type Loadout = { fighter_id: string; slot: string; cosmetic_id: string };
type Item = Loadout & {
  is_default: boolean;
  compatibility: string[];
  display_name: string;
  description: string;
  weapon_id: string | null;
  product_id: string | null;
  collection_id: string;
  rarity: string;
  asset_manifest: { images: Record<string, string> };
};
type Product = {
  id: string;
  price: number;
  currency_code: string;
  stock_remaining: number | null;
};
const categories = {
  weapon: "WEAPON SKINS",
  character: "CHARACTER SKINS",
  vfx: "COMBAT VFX",
  bundle: "BUNDLES",
};
export default function GuestArmory({
  signedIn,
  owned,
  products,
  purchase,
  busy,
}: {
  signedIn: boolean;
  owned: Set<string>;
  products: Product[];
  purchase: (id: string) => void;
  busy: boolean;
}) {
  const [families, setFamilies] = useState<Family[]>([]),
    [items, setItems] = useState<Item[]>([]),
    [loadouts, setLoadouts] = useState<Loadout[]>([]);
  const [preview, setPreview] = useState<Item | null>(null);
  const [look, setLook] = useState("default");
  const [effect, setEffect] = useState("");
  const [slot, setSlot] = useState("weapon"),
    [filters, setFilters] = useState<Record<string, string>>({});
  const [grants, setGrants] = useState<string[]>([]);
  const [error, setError] = useState(""),
    [revision, reload] = useState(0),
    [saving, setSaving] = useState(false),
    [code, setCode] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) return;
      const [f, c, l, g] = await Promise.all([
        supabase
          .from("guest_weapon_families")
          .select("*")
          .order("display_name"),
        supabase.from("guest_armory_catalog").select("*"),
        signedIn
          ? supabase.from("guest_loadouts").select("*")
          : Promise.resolve({ data: [], error: null }),
        signedIn
          ? supabase.from("guest_owned_cosmetics").select("cosmetic_id")
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (!active) return;
      if (f.error || c.error || l.error || g.error) {
        setError("Armøry catalog unavailable.");
        return;
      }
      setGrants((g.data ?? []).map((row) => row.cosmetic_id));
      setFamilies(f.data || []);
      setItems(c.data || []);
      setLoadouts(l.data || []);
      setError("");
    }
    void load();
    const focus = () => reload((n) => n + 1);
    window.addEventListener("focus", focus);
    return () => {
      active = false;
      window.removeEventListener("focus", focus);
    };
  }, [revision, signedIn, owned]);
  const equipped = (fighter: string, category: string) =>
    loadouts.find((l) => l.fighter_id === fighter && l.slot === category)
      ?.cosmetic_id;
  const owns = (i: Item) =>
    !i.product_id || owned.has(i.cosmetic_id) || grants.includes(i.cosmetic_id);
  function matches(key: string, value: string) {
    return !filters[key] || filters[key] === value;
  }
  async function equip(fighter: string, id: string | null) {
    if (!supabase) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc("equip_guest_cosmetic", {
        p_fighter: fighter,
        p_slot: slot,
        p_cosmetic: id,
      });
      if (error) throw error;
      reload((n) => n + 1);
    } catch {
      setError("Equip declined. Refresh your inventory and try again.");
    } finally {
      setSaving(false);
    }
  }
  function openPreview(item: Item) {
    setPreview(item);
    setLook("default");
    setEffect(item.slot === "vfx" ? item.cosmetic_id : "");
  }
  function filter(key: string, values: string[]) {
    return (
      <label key={key}>
        {key}
        <select
          aria-label={key}
          value={filters[key] || ""}
          onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}
        >
          <option value="">All</option>
          {[...new Set(values)].sort().map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <section>
      <h2>SIGNATURE ARMØRY</h2>
      <div className="shop-toolbar">
        {Object.entries(categories).map(([k, v]) => (
          <button key={k} aria-pressed={slot === k} onClick={() => setSlot(k)}>
            {v}
          </button>
        ))}
      </div>
      <div className="shop-toolbar">
        {filter(
          "Fighter",
          families.map((f) => f.fighter_id),
        )}
        {filter(
          "Family",
          families.map((f) => f.weapon_id),
        )}
        {filter("Collection", [
          "DEFAULT",
          ...items.map((i) => i.collection_id),
        ])}
        {filter("Rarity", ["Standard", ...items.map((i) => i.rarity)])}
        {filter("Ownership", ["Owned", "Unowned"])}
        {filter("Equipment", ["Equipped", "Unequipped"])}
      </div>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <section className="shop-product" aria-label="Equipment preview">
          <h3>{preview.display_name}</h3>
          <label>
            Outfit preview
            <select value={look} onChange={(e) => setLook(e.target.value)}>
              {["default", "killer"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Combat VFX preview
            <select value={effect} onChange={(e) => setEffect(e.target.value)}>
              <option value="">DEFAULT</option>
              {items
                .filter(
                  (i) =>
                    i.slot === "vfx" && i.fighter_id === preview.fighter_id,
                )
                .map((i) => (
                  <option key={i.cosmetic_id} value={i.cosmetic_id}>
                    {i.display_name}
                  </option>
                ))}
            </select>
          </label>
          <div style={{ position: "relative", width: "min(100%,360px)" }}>
            <img
              width="360"
              style={{ width: "100%" }}
              alt={preview.display_name + " on " + look}
              src={
                preview.asset_manifest.images["preview_" + look] ??
                preview.asset_manifest.images.hero
              }
            />
            {effect &&
              items.find((i) => i.cosmetic_id === effect)?.asset_manifest
                .images["overlay_" + look] && (
                <img
                  style={{ position: "absolute", inset: 0, width: "100%" }}
                  alt="Selected combat VFX"
                  src={
                    items.find((i) => i.cosmetic_id === effect)?.asset_manifest
                      .images["overlay_" + look]
                  }
                />
              )}
          </div>
          <button onClick={() => setPreview(null)}>Close preview</button>
        </section>
      )}
      {signedIn && (
        <details>
          <summary>Link your Guest Łist fighter account</summary>
          <button
            disabled={saving}
            onClick={async () => {
              const r = await supabase?.rpc("start_destination_link", {
                p_game_key: "guest-list",
                p_flow: "existing",
              });
              if (r?.data?.token) setCode(r.data.token);
              else setError("Account linking is unavailable.");
            }}
          >
            Get link code
          </button>
          {code && (
            <p>
              Paste this code in the fighter dossier within ten minutes.{" "}
              <code>{code}</code>
            </p>
          )}
        </details>
      )}
      <div className="shop-grid">
        {families
          .filter(
            (f) =>
              matches("Fighter", f.fighter_id) &&
              matches("Family", f.weapon_id),
          )
          .map((f) => {
            const selected =
              equipped(f.fighter_id, slot) ??
              items.find(
                (i) =>
                  i.is_default &&
                  i.fighter_id === f.fighter_id &&
                  i.slot === slot,
              )?.cosmetic_id;
            const defaults =
              !items.some(
                (i) =>
                  i.fighter_id === f.fighter_id &&
                  i.slot === slot &&
                  i.is_default,
              ) &&
              slot !== "bundle" &&
              matches("Collection", "DEFAULT") &&
              matches("Rarity", "Standard") &&
              matches("Ownership", "Owned") &&
              matches("Equipment", selected ? "Unequipped" : "Equipped");
            const listings = items.filter(
              (i) =>
                i.slot === slot &&
                (i.fighter_id === f.fighter_id ||
                  i.compatibility.includes(f.fighter_id)) &&
                matches("Collection", i.collection_id) &&
                matches("Rarity", i.rarity) &&
                matches("Ownership", owns(i) ? "Owned" : "Unowned") &&
                matches(
                  "Equipment",
                  selected === i.cosmetic_id ? "Equipped" : "Unequipped",
                ),
            );
            if (!defaults && !listings.length) return null;
            return (
              <article className="shop-product" key={f.fighter_id}>
                <small>{f.fighter_id}</small>
                <h3>{f.display_name}</h3>
                {defaults && (
                  <div>
                    <b>DEFAULT</b>
                    <p>Included{!selected ? " · Equipped" : ""}</p>
                    {selected && (
                      <button
                        disabled={!signedIn || saving}
                        onClick={() => void equip(f.fighter_id, null)}
                      >
                        Equip DEFAULT
                      </button>
                    )}
                  </div>
                )}
                {listings.map((i) => {
                  const product = products.find((p) => p.id === i.product_id);
                  return (
                    <section key={i.cosmetic_id}>
                      <h4>{i.display_name}</h4>
                      <p>
                        {i.collection_id} · {i.rarity} ·{" "}
                        {owns(i) ? "Owned" : "Unowned"}
                      </p>
                      <p>{i.description}</p>
                      <button onClick={() => openPreview(i)}>
                        Preview equipment
                      </button>
                      {Object.entries(i.asset_manifest.images)
                        .filter(
                          ([k]) =>
                            [
                              "hero",
                              "thumbnail",
                              "companion",
                              "portrait",
                              "left",
                              "right",
                            ].includes(k) || k.startsWith("preview_"),
                        )
                        .map(([k, url]) => (
                          <img
                            key={k}
                            src={url}
                            alt={i.display_name + " " + k}
                            width="120"
                            loading="lazy"
                          />
                        ))}
                      {owns(i)
                        ? slot !== "bundle" && (
                            <button
                              disabled={
                                !signedIn ||
                                saving ||
                                selected === i.cosmetic_id
                              }
                              onClick={() =>
                                void equip(f.fighter_id, i.cosmetic_id)
                              }
                            >
                              {selected === i.cosmetic_id
                                ? "Equipped"
                                : "Equip"}
                            </button>
                          )
                        : product && (
                            <button
                              disabled={
                                !signedIn ||
                                busy ||
                                (!product.stock_remaining &&
                                  product.stock_remaining !== null)
                              }
                              onClick={() => purchase(product.id)}
                            >
                              Buy · {product.price} {product.currency_code}
                            </button>
                          )}
                    </section>
                  );
                })}
              </article>
            );
          })}
      </div>
      {slot === "bundle" && !items.some((i) => i.slot === slot) && (
        <p>No published bundles.</p>
      )}
    </section>
  );
}
