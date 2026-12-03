import React from 'react';
import ReactDOM from 'react-dom/client';
import OAuthConsent from './OAuthConsent';
import './style.css';
import './network.css';
import './hangout.css';

const root = ReactDOM.createRoot(document.getElementById('root')!);
const path = window.location.pathname;

function render(Page: React.ComponentType) {
  root.render(<React.StrictMode><Page /></React.StrictMode>);
}

if (path === '/oauth/consent') {
  render(OAuthConsent);
} else {
  void import('./asset08/Asset08').then(({ default: Asset08 }) => render(Asset08));
}
