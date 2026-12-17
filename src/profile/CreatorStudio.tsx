import { useEffect, useRef, useState } from 'react';
import ProfilePresentation from '../ProfilePresentation';
import { cosmeticSlots, artRoles, layoutById, layouts, roleForSlot, studioArt, type LayoutId, type Media, type ProfileSlots, type Slot } from './definitions';

const defaultSource = '/assets/profile/layout-study.svg';
const ringSource = '/assets/profile/ring-study.svg';
const mediaSlots = cosmeticSlots.filter(([slot]) => !!roleForSlot[slot]);
const maxFileBytes = 20 * 1024 * 1024;
const extension = /\.(png|webp|jpg|jpeg|svg|avif|gif|apng|mp4|webm)$/i;
const initial: Partial<Record<Slot, Media[]>> = {
  banner: [
    { role: 'wide', kind: 'image', src: defaultSource },
    { role: 'background', kind: 'image', src: defaultSource, fit: 'cover', safe: [15, 30, 15, 30] },
  ],
  'avatar-frame': [{ role: 'ring', kind: 'image', src: ringSource }],
};

export default function CreatorStudio() {
  const [layout, setLayout] = useState<LayoutId>('original');
  const [slot, setSlot] = useState<Slot>('banner');
  const [variant, setVariant] = useState(0);
  const [assets, setAssets] = useState(initial);
  const [size, setSize] = useState<'desktop' | 'mobile' | 'small'>('desktop');
  const [still, setStill] = useState(false);
  const [guides, setGuides] = useState(true);
  const [replay, setReplay] = useState(0);
  const [message, setMessage] = useState('');
  const urls = useRef(new Map<string, { name: string; size: number }>());

  useEffect(() => () => { urls.current.forEach((_, url) => URL.revokeObjectURL(url)); urls.current.clear(); }, []);
  useEffect(() => {
    const active = new Set(Object.values(assets).flat().flatMap(media => [media.src, media.alternate, media.fallback]));
    for (const url of urls.current.keys()) {
      if (!active.has(url)) {
        URL.revokeObjectURL(url);
        urls.current.delete(url);
      }
    }
  }, [assets]);

  const list = assets[slot] ?? [];
  const media: Media = list[variant] ?? { role: slot === 'banner' ? layoutById(layout).artwork : roleForSlot[slot] ?? 'overlay', kind: 'image' };
  const slots = Object.fromEntries(Object.entries(assets).map(([key, variants]) => {
    const selected = key === slot ? variants[variant] : undefined;
    const preview = selected ? [selected, ...variants.filter(item => item.role !== selected.role)] : variants;
    return [key, { name: cosmeticSlots.find(([value]) => value === key)?.[1] ?? key, asset: null,
      manifest: { version: 1, variants: preview } }];
  })) as ProfileSlots;
  function replace(next: Media) {
    const updated = [...list];
    updated[variant] = next;
    setAssets({ ...assets, [slot]: updated });
    setMessage('');
  }

  function importFile(file: File | undefined, field: 'src' | 'fallback' | 'alternate') {
    if (!file) return;
    const bytes = [...urls.current.values()].reduce((total, item) => total + item.size, 0);
    if (!extension.test(file.name) || file.size > maxFileBytes || bytes + file.size > 48 * 1024 * 1024) {
      setMessage('Choose a supported image or video under 20 MiB. The studio allows 48 MiB of temporary files.');
      return;
    }
    if (field === 'fallback' && /\.(mp4|webm|gif|apng)$/i.test(file.name)) {
      setMessage('Use a still image for the fallback.');
      return;
    }
    const url = URL.createObjectURL(file);
    urls.current.set(url, { name: file.name, size: file.size });
    const kind = /\.(mp4|webm)$/i.test(file.name) ? 'video' : /\.(gif|apng)$/i.test(file.name) ? 'animated-image' : media.kind === 'sprite' ? 'sprite' : 'image';
    replace({ ...media, [field]: url, kind: field === 'src' ? kind : media.kind,
      ...(field === 'src' && kind !== 'image' && !media.fallback ? { fallback: studioArt } : {}) });
  }

  const metadata = JSON.stringify({ version: 1, variants: list.map(item => {
    const source = (key?: string) => key && urls.current.has(key)
      ? '/assets/profile/' + urls.current.get(key)!.name.replace(/[^a-zA-Z0-9_.-]/g, '-') : key;
    return { ...item, src: source(item.src), alternate: source(item.alternate), fallback: source(item.fallback) };
  }) }, null, 2);

  return <section className="profile-workspace">
    <header className="profile-workspace-heading"><h1>Profile Creator Studio</h1><p>Temporary artwork stays in this browser tab.</p></header>
    <div className="profile-toolbar">
      {(['desktop', 'mobile', 'small'] as const).map(view => <button className="experience-button" type="button" key={view}
        aria-pressed={size === view} onClick={() => setSize(view)}>{view === 'small' ? 'Small avatar' : view === 'mobile' ? 'Mobile' : 'Desktop'}</button>)}
      <label><input type="checkbox" checked={guides} onChange={event => setGuides(event.target.checked)} /> Safe zones</label>
      <label><input type="checkbox" checked={still} onChange={event => setStill(event.target.checked)} /> Reduced motion</label>
      <button type="button" className="experience-button" onClick={() => setReplay(replay + 1)}>Replay animation</button>
    </div>
    <div className="profile-studio-panels">
      <div className="profile-preview-stack" data-small-preview={size === 'small' || undefined}>
        <ProfilePresentation profile={{ display_name: 'Profile artwork study', username: 'creator-preview', avatar_url: null }}
          slots={slots} layoutId={layout} mobile={size === 'mobile'} reduced={still} diagnostic={guides}
          replay={replay} showcases={[]}/>
        <p>Checkerboard behind transparent artwork. The dashed lines mark the selected safe area.</p>
      </div>
      <div className="profile-studio-controls">
        <div className="profile-fields">
          <label>Layout<select value={layout} onChange={event => setLayout(event.target.value as LayoutId)}>
            {layouts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Asset category<select value={slot} onChange={event => { setSlot(event.target.value as Slot); setVariant(0); }}>
            {mediaSlots.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label>Variant<select value={variant} onChange={event => setVariant(Number(event.target.value))}>
            {list.map((item, index) => <option key={index} value={index}>{index + 1} · {item.role}</option>)}
            {list.length < 12 && <option value={list.length}>New variant</option>}</select></label>
          <label>Artwork role<select value={media.role} onChange={event => replace({ ...media, role: event.target.value as Media['role'] })}>
            {artRoles.map(role => <option key={role}>{role}</option>)}</select></label>
          <label>Media type<select value={media.kind} onChange={event => replace({ ...media, kind: event.target.value as Media['kind'] })}>
            <option value="image">Still image</option><option value="animated-image">Animated image</option>
            <option value="video">Video</option><option value="sprite">Sprite strip</option><option value="effect">Procedural effect</option>
          </select></label>
          <label>Crop<select value={media.fit ?? 'contain'} onChange={event => replace({ ...media, fit: event.target.value as Media['fit'] })}>
            <option value="contain">Contain</option><option value="cover">Cover</option></select></label>
          <label>Compatible shape<select value={media.shape ?? ''} onChange={event => replace({ ...media, shape: (event.target.value || undefined) as Media['shape'] })}>
            <option value="">Any</option><option value="circle">Circle</option><option value="square">Soft square</option></select></label>
          <label><input type="checkbox" checked={!!media.layouts?.includes(layout)} onChange={event =>
            replace({ ...media, layouts: event.target.checked ? [layout] : undefined })} /> Use only on this layout</label>
          {[0, 1].map(axis => <label key={axis}>Focal point {axis ? 'Y' : 'X'} · {media.focus?.[axis] ?? 50}%
            <input type="range" min="0" max="100" value={media.focus?.[axis] ?? 50} onChange={event => {
              const focus: [number, number] = [...(media.focus ?? [50, 50])];
              focus[axis] = Number(event.target.value);
              replace({ ...media, focus });
            }} /></label>)}
          {[0,1].map(axis => <label key={'dimension-' + axis}>Source {axis ? 'height' : 'width'} in pixels
            <input type="number" min="1" max="4096" value={media.dimensions?.[axis] ?? ''}
              onChange={event => {
                const dimensions: [number, number] = [...(media.dimensions ?? [960, 540])];
                dimensions[axis] = Math.max(1, Math.min(4096, Number(event.target.value)));
                replace({ ...media, dimensions });
              }} /></label>)}
          <label>Variant priority<input type="number" min="0" max="99" value={media.priority ?? 0}
            onChange={event => replace({ ...media, priority: Math.max(0, Math.min(99, Number(event.target.value))) })} /></label>
          <label>Safe zone inset · {media.safe?.[0] ?? 10}%<input type="range" min="0" max="45" value={media.safe?.[0] ?? 10}
            onChange={event => { const n = Number(event.target.value); replace({ ...media, safe: [n,n,n,n] }); }} /></label>
          {media.kind === 'effect' && <label>Effect<select value={media.effect ?? 'haze'} onChange={event => replace({ ...media, effect: event.target.value as Media['effect'] })}>
            <option value="haze">Haze</option><option value="embers">Embers</option><option value="illumination">Illumination</option></select></label>}
          {media.kind === 'sprite' && <>
            <label>Frames<input type="number" min="2" max="60" value={media.frames ?? 12} onChange={event => replace({ ...media, frames: Math.max(2, Math.min(60, Number(event.target.value))) })} /></label>
            <label>Frames per second<input type="number" min="1" max="24" value={media.fps ?? 12} onChange={event => replace({ ...media, fps: Math.max(1, Math.min(24, Number(event.target.value))) })} /></label>
          </>}
          {media.kind !== 'effect' && <label>Import artwork<input type="file" accept="image/*,video/mp4,video/webm" onChange={event => importFile(event.target.files?.[0], 'src')} /></label>}
          <label>Import still fallback<input type="file" accept="image/*" onChange={event => importFile(event.target.files?.[0], 'fallback')} /></label>
          {media.kind === 'video' && <label>Import alternate video<input type="file" accept="video/mp4,video/webm" onChange={event => importFile(event.target.files?.[0], 'alternate')} /></label>}
        </div>
        <button type="button" className="experience-button" disabled={!list[variant]} onClick={() => {
          setAssets({ ...assets, [slot]: list.filter((_, index) => index !== variant) }); setVariant(0);
        }}>Remove variant</button>
        <label className="profile-metadata">Asset manifest<textarea readOnly value={metadata} rows={8} /></label>
        <div className="profile-toolbar">
          <button type="button" className="experience-button" onClick={() => void navigator.clipboard.writeText(metadata)
            .then(() => setMessage('Manifest copied.')).catch(() => setMessage('Select the manifest to copy it.'))}>Copy manifest</button>
          <a className="experience-button" download="profile-asset.json" href={'data:application/json,' + encodeURIComponent(metadata)}>Download JSON</a>
        </div>
        {message && <p role="status">{message}</p>}
      </div>
    </div>
  </section>;
}
