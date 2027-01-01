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

if (import.meta.env.VITE_DEOEN_LAUNCH_REVIEW === 'true' && /^\/exchange(?:\/degen)?\/?$/.test(path)) {
  void import('./degen/launch/LaunchExchange').then(({ default: LaunchExchange }) =>
    render(<main><LaunchExchange inventory={[]} stash={[]} inspect={() => {}} coin="CØIN" /></main>));
} else if (path === '/oauth/consent') {
  render(<DestinationCatalogProvider><OAuthConsent /></DestinationCatalogProvider>);
} else {
  void import('./asset08/Asset08').then(({ default: Asset08 }) => render(<Asset08 />));
}
