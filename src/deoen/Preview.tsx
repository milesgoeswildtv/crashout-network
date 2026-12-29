import { useEffect, useMemo, useState } from 'react';
import DeoenHome, { Portrait } from './DeoenHome';
import { starterLook, type Highlight, type HomeService, type Look } from './services';

const clipId = '10000000-0000-4000-8000-000000000001';
const storageKey = 'crashout.deoen.preview.v1';
const accounts = ['samael', 'squeaky'] as const;
type Account = typeof accounts[number];
type Post = { id: string; author: Account; body: string; date: string; thread?: string };
type Fixture = { looks: Partial<Record<Account, Look>>; posts: Post[]; blocks: Record<Account, string[]>; reports: string[] };
const sample: Fixture = {
  looks: { samael: { ...starterLook, status: 'Here for the commentary.' }, squeaky: { ...starterLook, finish: 'sepia' } },
  posts: [{ id: 'example', author: 'squeaky', thread: clipId, body: 'Somebody take the all-in button away from Kass.', date: new Date().toISOString() }],
  blocks: { samael: [], squeaky: [] },
  reports: [],
};

function readFixture(): Fixture {
  const value = localStorage.getItem(storageKey);
  return value ? JSON.parse(value) as Fixture : sample;
}

function writeFixture(fixture: Fixture) {
  localStorage.setItem(storageKey, JSON.stringify(fixture));
}

const playerCode = (account: Account) => account === 'samael' ? 'SAMAEL' : 'SQUEAK';

function previewService(account: Account): HomeService {
  function author(username: Account, fixture: Fixture) {
    return { name: username, username, avatar: null, finish: fixture.looks[username]?.finish, player_id: playerCode(username) };
  }
  function highlight(fixture: Fixture): Highlight {
    return { id: clipId, body: 'Kass shoved seven-deuce.', audience: 'network', created_at: sample.posts[0].date,
      edited_at: null, mine: account === 'squeaky', author: author('squeaky', fixture), game_slug: 'poker',
      table_code: null, reaction_count: 0, reply_count: fixture.posts.filter(post => post.thread === clipId).length, reacted: false };
  }
  return {
    async readLook() { return readFixture().looks[account] ?? starterLook; },
    async saveLook(finish, status) {
      const fixture = readFixture();
      const look = { ...starterLook, finish, status: status.trim() };
      writeFixture({ ...fixture, looks: { ...fixture.looks, [account]: look } });
      return look;
    },
    async readHighlight(id) {
      const fixture = readFixture();
      if (id && id !== clipId || fixture.blocks[account].includes('SQUEAK') ||
        fixture.blocks.squeaky.includes(playerCode(account))) return null;
      return highlight(fixture);
    },
    async readThread(id) {
      const fixture = readFixture();
      const items = fixture.posts.filter(post => post.thread === id &&
        !fixture.blocks[account].includes(playerCode(post.author)) &&
        !fixture.blocks[post.author].includes(playerCode(account))).map(post => ({
        id: post.id, body: post.body, audience: post.thread ? null : 'network' as const,
        created_at: post.date, edited_at: null, author: author(post.author, fixture), mine: post.author === account,
        reaction_count: 0, reply_count: 0, reacted: false,
      }));
      return { items, post: id ? { ...highlight(fixture), reply_count: items.length } : null, has_more: false };
    },
    async send(body, id) {
      const fixture = readFixture();
      const post = { id: crypto.randomUUID(), author: account, body, date: new Date().toISOString(), thread: id };
      writeFixture({ ...fixture, posts: [post, ...fixture.posts] });
    },
    async block(id) {
      const fixture = readFixture();
      writeFixture({ ...fixture, blocks: { ...fixture.blocks, [account]: [...fixture.blocks[account], id] } });
    },
    async report(id) {
      const fixture = readFixture();
      writeFixture({ ...fixture, reports: [...fixture.reports, account + ':' + id] });
    },
  };
}

function Replay() {
  const [second, setSecond] = useState(0);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    if (!playing || second >= 8) return;
    const timer = window.setTimeout(() => setSecond(value => value + 1), 1000);
    return () => window.clearTimeout(timer);
  }, [playing, second]);
  return <>
    <div className="board" aria-label="Board: king of diamonds, jack of clubs, eight of spades, five of hearts, three of clubs">
      <span className="red">K♦</span><span>J♣</span><span>8♠</span><span className="red">5♥</span><span>3♣</span>
    </div>
    <p className="hand-line" aria-live="polite">{second < 3 ? 'Kass shoves on the river.' : second < 5 ? 'Noah folds.' : second < 7 ? 'Kass shows 7♣ 2♥.' : 'Kass takes the pot.'}</p>
    <div className="transport">
      <button type="button" onClick={() => {
        if (second >= 8) { setSecond(0); setPlaying(true); }
        else setPlaying(!playing);
      }}>{second >= 8 ? 'Replay' : playing ? 'Pause' : 'Resume'}</button>
      <div className="meter" aria-hidden="true"><b style={{ width: (second / 8 * 100) + '%' }} /></div>
      <span className="smallnote">0:0{second} / 0:08</span>
    </div>
  </>;
}

export default function Preview() {
  const [account, setAccount] = useState<Account | null>('samael');
  const [tableState, setTableState] = useState('open');
  const [seated, setSeated] = useState<Account | null>(null);
  const [revision, setRevision] = useState(0);
  const service = useMemo(() => previewService(account ?? 'samael'), [account]);
  useEffect(() => {
    const update = (event: StorageEvent) => { if (event.key === storageKey) setRevision(value => value + 1); };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);
  const seatMessage = tableState === 'closed' ? 'Table closed' : tableState === 'full' || seated && seated !== account
    ? 'Table full' : seated === account && account ? 'You’re seated' : '1 open seat';

  return <main className="deoen-preview">
    <header className="deoen-preview-tools">
      <strong>Preview · sample accounts, hand and table</strong>
      <label>Preview account <select value={account ?? ''} onChange={event => setAccount(event.target.value as Account || null)}>
        <option value="">Signed out</option>{accounts.map(name => <option key={name} value={name}>@{name}</option>)}
      </select></label>
      <label>Sample table state <select value={tableState} onChange={event => setTableState(event.target.value)}>
        <option value="open">Open</option><option value="full">Full</option><option value="closed">Closed</option>
      </select></label>
    </header>
    {account ? <DeoenHome key={account} profile={{ username: account, avatar_url: null }} service={service} revision={revision}
      mediaGame={() => ({ name: 'FØLDED PØKER' })} preview={{ capacity: seatMessage, replay: <Replay />, room: (look, back) =>
        <div className="room">
          <p className="mono">FØLDED PØKER · Free play fixture</p><h3>Preview table</h3>
          <p role="status">{seatMessage}</p>
          <ol className="seat-grid" aria-label="Sample seats">
            <li className="seat"><small>SEAT 1</small><b>Kass</b></li>
            <li className={'seat ' + (seated === account ? 'mine' : 'open')}><small>SEAT 2</small>
              {seated === account && <Portrait finish={look.finish} portrait={look.portrait} />}
              <b>{seated === account ? '@' + account + ' · You' : tableState === 'open' && !seated ? 'Open' : 'Unavailable'}</b>
            </li>
          </ol>
          <div className="room-actions">
            {tableState === 'open' && (!seated || seated === account) &&
              <button className="solid" onClick={() => setSeated(seated === account ? null : account)}>
                {seated === account ? 'Leave seat' : 'Take an open seat'}
              </button>}
            <button className="textlink" onClick={back}>Back to highlight</button>
          </div>
        </div>,
      }} /> : <p>Choose a preview account to enter the Hangout.</p>}
  </main>;
}
