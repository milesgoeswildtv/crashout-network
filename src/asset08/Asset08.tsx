import { LifeAtmosphere, SignatureO } from '../motion/Life';
import { BrandLanguageProvider } from '../brandLanguage';
import type { CSSProperties } from 'react';
import App from '../App';
import type { AppAppearance } from '../AppPreview';
import './wordmark.css';
import './asset08.css';
import { MotionProvider, useMotion, useVfxTarget } from '../motion/Motion';
import { ElectricalDetails, Environment } from '../motion/Environment';

import baseHousing from './art/dead-housing.webp';
import cUpperLeft from './art/c-upper-left.webp';
import aCrossbar from './art/a-crossbar.webp';
import tLowerSpike from './art/t-lower-spike.webp';
import eBottom from './art/e-bottom.webp';
import primaryO from './art/primary-o.webp';
import contamination from './art/contamination-wo.webp';
import spill from './art/green-spill.webp';
import droplet from './art/droplet.webp';
import toxicArc from './art/a1-arc-toxic.webp';

const wordmarkLayers = [
  ['base', baseHousing], ['c', cUpperLeft], ['a', aCrossbar], ['t', tLowerSpike], ['e', eBottom],
  ['o', primaryO], ['ooze', contamination], ['spill', spill],
] as const;
const droplets = [['61.4%', '62%', '0s'], ['68%', '72%', '-3s'], ['53.7%', '86%', '-6s']] as const;

function Wordmark({ effects, arrival = false }: { effects: boolean; arrival?: boolean }) {
  const target = useVfxTarget<HTMLDivElement>('wordmark');
  return <div ref={target} className="cn-wordmark" aria-hidden="true" data-state={arrival ? 'live' : 'residual'} data-motion={effects ? 'on' : 'off'}>
    {wordmarkLayers.map(([layer, image]) => <img key={layer} data-vfx-part={layer === 'ooze' || layer === 'spill' ? 'reflection-' + layer : 'word-' + layer} className={'cn-layer cn-' + layer} src={image} alt="" draggable={false} />)}
    {droplets.map(([x, y, delay]) => <img key={x} data-vfx-part="drop" className="cn-drop" src={droplet} alt=""
      style={{ '--x': x, '--y': y, '--delay': delay } as CSSProperties} />)}
    {arrival && <span className="arrival-ooze">
      <i data-vfx-part="arrival-neck" />
      <img data-vfx-part="arrival-drop" src={droplet} alt="" />
    </span>}
    <i data-vfx-part="led" /><ElectricalDetails />
  </div>;
}

function Brand() {
  return <Wordmark effects={useMotion()?.settings.profile !== 'dead'} />;
}

function ArrivalBrand() {
  return <Wordmark effects={useMotion()?.settings.profile !== 'dead'} arrival />;
}

function ArenaIntro() {
  const arena = useVfxTarget<HTMLElement>('arena');
  return <header ref={arena} className="a08-arena-banner the-o-intro">
    <img className="a08-arc" src={toxicArc} alt="" />
    <span className="vfx-arena-energy" data-vfx-part="arena-energy" aria-hidden="true" /><ElectricalDetails />
    <LifeAtmosphere feature />
    <div>
      <p className="the-o-kicker">Game Library</p>
      <h1 id="directory-heading">THE <SignatureO /><span>.</span></h1>
    </div>
  </header>;
}

const appearance: AppAppearance = { Brand, ArrivalBrand, Backdrop: Environment, ArenaIntro };

export default function Asset08() {
  return <MotionProvider><BrandLanguageProvider><App appearance={appearance} /></BrandLanguageProvider></MotionProvider>;
}
