// パーソナルアドバイザーの画面で共通に使う部品
import { useEffect, useRef } from 'preact/hooks';
import { ArrowLeftRight, Bell, FileText, History, LineChart, ListChecks, Lock, MessagesSquare, ShieldCheck, Target, Trophy, UserCog } from 'lucide-preact';
import type { Answer, PersonaId, TierId } from '../../../engine/advisor/types';
import { PERSONA_MAP, PERSONAS, TIER_MAP } from '../../../engine/advisor/defs';
import { game, hrefOf, navigate } from '../../store';
import { cls } from '../../format';

export const AV_TABS = [
  { path: '/advisor', label: '総合分析', icon: ShieldCheck },
  { path: '/advisor/trade', label: '売買提案', icon: ArrowLeftRight },
  { path: '/advisor/done', label: '実行済み取引', icon: ListChecks },
  { path: '/advisor/perf', label: '投資成績', icon: Trophy },
  { path: '/advisor/props', label: '提案履歴', icon: FileText },
  { path: '/advisor/chat', label: 'チャット相談', icon: MessagesSquare },
  { path: '/advisor/notices', label: '通知', icon: Bell },
  { path: '/advisor/goals', label: '目標', icon: Target },
  { path: '/advisor/plan', label: '将来の試算', icon: LineChart },
  { path: '/advisor/contract', label: '契約・担当', icon: UserCog },
  { path: '/advisor/log', label: '相談の履歴', icon: History },
];
export { FileText };

export function AvTabs({ cur }: { cur: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current, a = nav?.querySelector<HTMLElement>('a.on');
    if (nav && a) nav.scrollLeft = Math.max(0, a.offsetLeft - nav.clientWidth / 2 + a.clientWidth / 2);
  }, [cur]);
  const unread = game.advisor.unread();
  const nProp = game.advisor.proposals().length;
  const act = cur.startsWith('/advisor/prop/') ? '/advisor/props' : cur;
  return (
    <nav class="wx-tabs" ref={ref} aria-label="アドバイザーのメニュー">
      {AV_TABS.map((it) => <a href={hrefOf(it.path)} class={cls(act === it.path && 'on')} aria-current={act === it.path ? 'page' : undefined}><it.icon />{it.label}{it.path === '/advisor/notices' && unread > 0 ? `（${unread}）` : ''}{it.path === '/advisor/trade' && nProp > 0 ? `（${nProp}）` : ''}</a>)}
    </nav>
  );
}

/** 担当者の肖像（コードで描く。写真・実在の人物は使わない） */
export function Face({ id, size = 44 }: { id: PersonaId; size?: number }) {
  const p = PERSONA_MAP[id], k = PERSONAS.findIndex((x) => x.id === id);
  const skin = ['#e8c9a8', '#dab894', '#f0d6ba', '#cfa77f'][k % 4];
  const hair = ['#2a2420', '#3b2f2a', '#1d1f26', '#4a3a2c', '#5b5f68'][k % 5];
  const long = k % 3 === 1, grey = k % 5 === 4;
  return (
    <svg class="av-face" width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={`${p.name}の肖像`}>
      <defs>
        <linearGradient id={`avbg-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={`hsl(${p.hue} 32% 26%)`} /><stop offset="1" stop-color={`hsl(${p.hue} 38% 13%)`} /></linearGradient>
        <clipPath id={`avc-${id}`}><circle cx="24" cy="24" r="22.5" /></clipPath>
      </defs>
      <circle cx="24" cy="24" r="23.2" fill="none" stroke="#d1a954" stroke-width="1" />
      <g clip-path={`url(#avc-${id})`}>
        <rect width="48" height="48" fill={`url(#avbg-${id})`} />
        {long && <path d="M12.5 21c0-9 5-13.5 11.500-13.500S35.500 12 35.500 21v13h-23z" fill={hair} />}
        <path d="M5 50c0-10 8-15 19-15s19 5 19 15z" fill={`hsl(${p.hue} 22% ${k % 2 ? 20 : 78}%)`} />
        <path d="M19.500 35.500l4.500 6 4.500-6-4.500-2z" fill={k % 2 ? '#f3f0ea' : `hsl(${p.hue} 40% 30%)`} />
        <rect x="20.500" y="28" width="7" height="8" rx="2.500" fill={skin} />
        <ellipse cx="24" cy="21" rx="8.200" ry="9.600" fill={skin} />
        <path d={long ? 'M15.200 20c0-7 3.600-10.500 8.800-10.500s8.800 3.500 8.800 10.500c-2.400-3.600-5-5.200-8.800-5.200s-6.400 1.600-8.800 5.200z' : k % 3 === 2 ? 'M15.400 19.500c-.6-7 3.200-10.800 8.600-10.800s9.200 3.800 8.600 10.800c-1.400-4.200-3-5.600-8.600-6.200-3.600 1.200-6.800 2.600-8.600 6.200z' : 'M15.600 18.500c0-6.400 3.400-9.600 8.400-9.600s8.400 3.200 8.400 9.600c-1.200-3-3.400-4.400-8.400-4.400s-7.200 1.400-8.400 4.400z'} fill={grey ? '#8d929b' : hair} />
        {k % 4 === 2 && <g fill="none" stroke="#1b1e24" stroke-width="0.900"><circle cx="20.600" cy="21.400" r="2.300" /><circle cx="27.400" cy="21.400" r="2.300" /><path d="M22.900 21.400h2.200" /></g>}
      </g>
    </svg>
  );
}

export function RankTag({ tier }: { tier: TierId }) { return <span class={cls('av-rank', tier === 'free' && 'free')}>{TIER_MAP[tier].name}</span>; }

export function LockNote({ need, what }: { need: TierId; what: string }) {
  return <div class="av-lock"><Lock /><span>{what}は「{TIER_MAP[need].name}」以上で利用できます。</span><a href={hrefOf('/advisor/contract')}>契約を見る</a></div>;
}

/** 回答の表示：結論 → 各項目 → 表 → 関連画面。関連画面のボタンは移動するだけで、売買などは実行しない */
export function AnswerView({ a, onAsk }: { a: Answer; onAsk?: (q: string) => void }) {
  return (
    <div class="av-ans">
      <Face id={a.persona} size={34} />
      <div class="body">
        {a.lead && <div class="lead">{PERSONA_MAP[a.persona].name}：{a.lead}</div>}
        <div class="head">{a.head}</div>
        {a.sections.map((s) => (<><h4>{s.h}</h4><ul>{s.lines.map((l) => <li>{l}</li>)}</ul></>))}
        {a.table && (
          <div class="av-tbl" tabIndex={0} role="region" aria-label="表">
            <table>
              <thead><tr>{a.table.cols.map((c) => <th scope="col">{c}</th>)}</tr></thead>
              <tbody>{a.table.rows.map((r) => <tr class={cls(r.path && 'go')} onClick={r.path ? () => navigate(r.path!) : undefined}>{r.cells.map((c) => <td>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
        {a.locked && <LockNote need={a.locked} what="この内容の続き" />}
        {a.links.length > 0 && <div class="links">{a.links.map((l) => <button class="btn sm" onClick={() => navigate(l.path)}>{l.label}</button>)}</div>}
        {a.note && <div class="note">{a.note}</div>}
        {onAsk && a.chips.length > 0 && <div class="more">{a.chips.map((q) => <button class="chip" onClick={() => onAsk(q)}>{q}</button>)}</div>}
      </div>
    </div>
  );
}
