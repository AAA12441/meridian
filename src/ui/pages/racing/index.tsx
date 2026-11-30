// 競馬：画面の振り分けとサブメニュー
import { game, hrefOf, rev } from '../../store';
import { cls } from '../../format';
import { sfx } from '../../sfx';
import { RacingHome } from './Home';
import { RaceCardPage } from './Card';
import { WatchPage } from './Watch';
import { HorsePage, HorsesPage } from './Horses';
import { ResultsPage } from './Results';
import { TicketsPage } from './Tickets';
import { Win5Page } from './Win5';
import { cart } from './parts';
import '../../../styles/racing.css';

export const RACING_NAV: { path: string; label: string }[] = [
  { path: '/racing', label: '開催一覧' },
  { path: '/racing/race', label: '出馬表' },
  { path: '/racing/bet', label: '馬券購入' },
  { path: '/racing/watch', label: 'レース観戦' },
  { path: '/racing/horses', label: '競走馬データ' },
  { path: '/racing/results', label: 'レース結果' },
  { path: '/racing/tickets', label: '馬券履歴' },
  { path: '/racing/win5', label: 'WIN5' },
];

function SubNav({ path }: { path: string }) {
  const active = (p: string) => (p === '/racing' ? path === '/racing' : path === p || path.startsWith(p + '/') || (p === '/racing/results' && path.startsWith('/racing/result/')) || (p === '/racing/horses' && path.startsWith('/racing/horse/')));
  const n = cart.value.length;
  return (
    <nav class="rc-subnav" aria-label="競馬メニュー">
      {RACING_NAV.map((it) => (
        <a href={hrefOf(it.path)} class={cls(active(it.path) && 'on')} aria-current={active(it.path) ? 'page' : undefined} onClick={() => sfx.play('click')}>
          {it.label}{it.path === '/racing/bet' && n > 0 && <span class="rc-badge">{n}</span>}
        </a>
      ))}
    </nav>
  );
}

export function RacingApp({ path }: { path: string }) {
  rev.value;
  const p = path.split('/').filter(Boolean);
  const id = p[2] !== undefined ? Number(p[2]) : undefined;
  let body;
  switch (p[1]) {
    case undefined: body = <RacingHome />; break;
    case 'race': body = <RaceCardPage id={id} tab="card" />; break;
    case 'bet': body = <RaceCardPage id={id} tab="bet" />; break;
    case 'watch': body = <WatchPage id={id} />; break;
    case 'horses': body = <HorsesPage />; break;
    case 'horse': body = <HorsePage id={id ?? -1} />; break;
    case 'results': body = <ResultsPage />; break;
    case 'result': body = <RaceCardPage id={id} tab="result" />; break;
    case 'tickets': body = <TicketsPage />; break;
    case 'win5': body = <Win5Page />; break;
    default: body = <RacingHome />;
  }
  void game;
  return (
    <div class="rc-root">
      <SubNav path={path} />
      {body}
    </div>
  );
}
