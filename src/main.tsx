import React from 'react';
import ReactDOM from 'react-dom/client';
import OAuthConsent from './OAuthConsent';
import { DestinationCatalogProvider } from './useListedGames';
import './style.css';
import './network.css';
import './hangout.css';

const root = ReactDOM.createRoot(document.getElementById('root')!);
const path = window.location.pathname;

function render(Page: React.ComponentType) {
  root.render(<React.StrictMode><DestinationCatalogProvider><Page /></DestinationCatalogProvider></React.StrictMode>);
}

if (import.meta.env.DEV && import.meta.env.VITE_DEOEN_PREVIEW === 'true' && path === '/home') {
  void import('./deoen/Preview').then(({ default: Preview }) => render(Preview));
} else if (path === '/oauth/consent') {
  render(OAuthConsent);
} else {
  void import('./asset08/Asset08').then(({ default: Asset08 }) => render(Asset08));
}
