import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export const brand = {
  tagline: 'THE CALM BEFORE THE Ø.',
  enter: '• ENTER THE Ø •',
  initiation: 'YØU’RE ONE OF US NOW.',
  editorial: 'BEAUTIFULLY DYSFUNCTIONAL.',
} as const;

const expressions = {
  community: ['WE’RE ALL A LITTLE FUCKED UP HERE.', 'GOOD TO HAVE YOU HERE.'],
  welcome: ['MAKE YOURSELF AT FUCKING HOME.', 'MAKE YOURSELF AT HOME.'],
  tourWelcome: ['WELCØME, FUCKER.', 'WELCØME TO THE NETWØRK.'],
  tourInvite: [
    'Well, {name}, you found us. Congratulations on your questionable taste. We’re all a little fucked up here.',
    'Well, {name}, you found us. Congratulations on your questionable taste. You’ll fit right in.',
  ],
  tourAccept: ['FUCK YEAH. LET’S GO.', 'YEAH. LET’S GO.'],
  tourFinish: ['LET ME LOOSE.', 'Finish tour'],
  login: ['Back for more?', 'Welcome back.'],
  purchase: ['Questionable financial decisions look good on you.', 'Nice addition to your collection.'],
  objective: ['You actually did something.', 'Nice work.'],
  emptyVault: ['A blank canvas for bad decisions.', 'Your collection starts here.'],
  emptyNotifications: ['Suspiciously quiet around here.', 'New updates will appear here.'],
} as const;

const preference = 'crashout.brand.clean.v1';
const Language = createContext({ clean: false, setClean: (_value: boolean) => {} });

export function BrandLanguageProvider({ children }: { children: ReactNode }) {
  const [clean, setClean] = useState(() => {
    try { return localStorage.getItem(preference) === 'true'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(preference, String(clean)); } catch { /* The preference still applies in this tab. */ }
  }, [clean]);
  return <Language.Provider value={{ clean, setClean }}>{children}</Language.Provider>;
}

export function useBrandCopy(key: keyof typeof expressions) {
  return expressions[key][useContext(Language).clean ? 1 : 0];
}

export function BrandLanguagePreference() {
  const { clean, setClean } = useContext(Language);
  return <label className="life-language">
    <input type="checkbox" checked={clean} onChange={event => setClean(event.target.checked)} />
    <span><strong>Clean language</strong><small>Use milder wording for NetwØrk welcomes and messages.</small></span>
  </label>;
}
