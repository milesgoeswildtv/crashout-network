import React from 'react';
import ReactDOM from 'react-dom/client';
import OAuthConsent from './OAuthConsent';
import { DestinationCatalogProvider } from './useListedGames';
import './style.css';
import './network.css';
import './hangout.css';

const root = ReactDOM.createRoot(document.getElementById('root')!);
const path = window.location.pathname;

function render(page: React.ReactNode) {
  root.render(<React.StrictMode>{page}</React.StrictMode>);
}

if (import.meta.env.DEV && import.meta.env.VITE_DEOEN_ORIGINALS_REVIEW === 'true' && path === '/degen/originals-preview') {
  void import('./degen/originals/StarterOriginals').then(({ default: StarterOriginals }) =>
    render(<main><StarterOriginals review /></main>));
} else if (import.meta.env.VITE_DEOEN_LAUNCH_REVIEW === 'true' && /^\/exchange(?:\/degen)?\/?$/.test(path)) {
  void import('./degen/launch/LaunchExchange').then(({ default: LaunchExchange }) =>
    render(<main><LaunchExchange inventory={[]} stash={[]} inspect={() => {}} coin="CØIN" /></main>));
} else if (path === '/oauth/consent') {
  void Promise.all([import('./motion/Motion'), import('./motion/NetworkLayout')])
    .then(([{ MotionProvider }, { default: NetworkLayout }]) =>
      render(<MotionProvider><NetworkLayout scene="signin">
        <DestinationCatalogProvider><OAuthConsent /></DestinationCatalogProvider>
      </NetworkLayout></MotionProvider>));
} else {
  void import('./asset08/Asset08').then(({ default: Asset08 }) => render(<Asset08 />));
}
