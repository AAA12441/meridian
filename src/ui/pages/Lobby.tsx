// v22：カジノロビー（iPhone の縦画面を優先：2列のゲームカード・種類の切り替え・今日のカジノの様子）
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { BarChart3, Users } from 'lucide-preact';
import { THEMES, computeRtp } from '../../casino/slots';
import { CLASSICS, computeClassic, type CSym } from '../../casino/classic';
import { ROULETTE_RTP } from '../../casino/roulette';
import { HILO_EDGE, VP_RTP } from '../../casino/poker';
import { GAME_LIMITS, TABLE_MAP } from '../../casino/tables';
import { game, navigate, rev } from '../store';
import { SlotSymbol, RollingYen } from '../components/casino';
import { ClassicSymbol } from '../components/ClassicSymbols';
import { cls, dayLabel, tone, yen } from '../format';
import { JackpotBoard } from '../components/Jackpot';
import { JP_MAP, jpRtp } from '../../engine/jackpot';
import { cwNowTotal, ensureCw, type CwGame } from '../../engine/casinoWorld';
import { art, artRev, markArtFailed } from '../casinoArt';
import { CAB_WINDOWS, type Box } from '../casinoCabinets';
import { isSimple } from '../display';
import { SimpleFold } from '../components/SimpleFold';

function RouletteArt() {
  const n = 37;
  return (
    <svg viewBox="-60 -60 120 120" width="96" height="96" aria-hidden="true">
      <defs><radialGradient id="lb-wood" cx=".5" cy=".5" r=".5"><stop offset=".7" stop-color="#5a3517" /><stop offset="1" stop-color="#2a170a" /></radialGradient></defs>
      <circle r="58" fill="url(#lb-wood)" stroke="#c9a24f" stroke-width="1.5" />
      {Array.from({ length: n }, (_, i) => {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        return <path d={`M${Math.cos(a0) * 50} ${Math.sin(a0) * 50} A50 50 0 0 1 ${Math.cos(a1) * 50} ${Math.sin(a1) * 50} L${Math.cos(a1) * 34} ${Math.sin(a1) * 34} A34 34 0 0 0 ${Math.cos(a0) * 34} ${Math.sin(a0) * 34} Z`} fill={i === 0 ? '#0d6b45' : i % 2 ? '#a8242f' : '#14191f'} stroke="rgba(201,162,79,.55)" stroke-width=".4" />;
      })}
      <circle r="30" fill="#2a1a0a" stroke="#c9a24f" stroke-width=".8" />
      <path d="M0 -26 L4 0 L0 26 L-4 0Z M-26 0 L0 4 L26 0 L0 -4Z" fill="#c9a24f" />
      <circle cx="0" cy="-42" r="3.4" fill="#f4f1ea" />
    </svg>
  );
}

function Card({ v, s, x, y, r }: { v: string; s: string; x: number; y: number; r: number }) {
  const red = s === '♥' || s === '♦';
  return (
    <g transform={`rotate(${r} ${x + 24} ${y + 34})`}>
      <rect x={x} y={y} width="48" height="68" rx="5" fill="#f7f3ea" stroke="#d8cfb8" />
      <text x={x + 6} y={y + 15} font-size="12" font-weight="700" fill={red ? '#b3202c' : '#14181f'}>{v}</text>
      <text x={x + 24} y={y + 46} text-anchor="middle" font-size="24" fill={red ? '#b3202c' : '#14181f'}>{s}</text>
    </g>
  );
}
const CardsArt = ({ a, b }: { a: [string, string]; b: [string, string] }) => (
  <svg viewBox="0 0 130 96" width="120" height="88" aria-hidden="true"><Card v={a[0]} s={a[1]} x={22} y={14} r={-10} /><Card v={b[0]} s={b[1]} x={58} y={12} r={8} /></svg>
);
const DiceArt = () => (
  <svg viewBox="0 0 120 96" width="110" height="88" aria-hidden="true">
    <g transform="rotate(-12 42 50)"><rect x="18" y="26" width="48" height="48" rx="9" fill="#f7f3ea" stroke="#d8cfb8" />{[[30, 38], [54, 38], [42, 50], [30, 62], [54, 62]].map(([x, y]) => <circle cx={x} cy={y} r="4.2" fill="#14181f" />)}</g>
    <g transform="rotate(14 82 46)"><rect x="60" y="20" width="44" height="44" rx="8" fill="#b3202c" />{[[72, 32], [92, 52]].map(([x, y]) => <circle cx={x} cy={y} r="4" fill="#f7f3ea" />)}</g>
  </svg>
);

/** v26.6：テーブルゲームのカードの背景の絵・スロットの筐体の絵（無ければ従来の図） */
// v43.1：読み込みに失敗した絵は空白のまま残さず、従来の図に戻す（artRev が進むと描き直される）
const photo = (k: string, ico?: string) => {
  const u = art(`lb_${k}`);
  if (!u) return undefined;
  const iu = ico ? art(`lb_ico_${ico}`) : undefined;
  return (
    <>
      <img class="lb-art-img" src={u} alt="" loading="lazy" onError={() => markArtFailed(`lb_${k}`)} />
      {/* 同じ写真を使うゲームを見分ける印（ユーザー提供の絵柄シートの6行目） */}
      {iu && <img class="lb-ico" src={iu} alt="" loading="lazy" onError={() => markArtFailed(`lb_ico_${ico}`)} />}
    </>
  );
};
const pct = (b: Box) => ({ left: `${b[0]}%`, top: `${b[1]}%`, width: `${b[2]}%`, height: `${b[3]}%` });
/** 筐体の絵。透明に抜いた窓の後ろに、その機種の絵柄と機種名を置く（窓が空白に見えないように） */
const cabinet = (k: string, name: string, syms: ComponentChildren[]) => {
  const u = art(`cab_${k}`);
  const win = CAB_WINDOWS[k];
  if (!u || !win) return undefined;
  const classic = win.reels.length === 3;
  return (
    <div class="lb-cab" data-cab={k}>
      <div class={cls('lb-cab-box', classic ? 'classic' : 'video')} style={{ aspectRatio: `${win.w} / ${win.h}`, '--cab-r': (win.w / win.h).toFixed(4) } as never}>
        {classic
          ? win.reels.map((b, i) => <div class="lb-cab-win" style={pct(b)}>{syms[i]}</div>)
          : <div class="lb-cab-win" style={pct(win.reels[0])}>{syms}</div>}
        {win.marquee && <div class="lb-cab-marq" style={pct(win.marquee)}><span>{name}</span></div>}
        <img class="lb-cab-img" src={u} alt="" loading="lazy" onError={() => markArtFailed(`cab_${k}`)} />
      </div>
    </div>
  );
};

interface GameCard {
  path: string; name: string; kind: 'table' | 'slot'; art: ComponentChildren; bg: string;
  min: number; max: number; rtp: number; vol: string; rule: string; npc: number; jackpot?: boolean; badge?: string;
}

const short = (v: number) => (v >= 1e8 ? `${(Math.round(v / 1e6) / 100).toLocaleString('ja-JP')}億` : v >= 1e4 ? `${Math.round(v / 1e4).toLocaleString('ja-JP')}万` : Math.round(v).toLocaleString('ja-JP')) + '円';

export function Lobby() {
  rev.value;
  artRev.value;
  const simple = isSimple();
  const s = game.s;
  const st = s.stats;
  const cw = ensureCw(s);
  const [tab, setTab] = useState<'all' | 'table' | 'slot'>(() => { try { return (localStorage.getItem('casino.lobby.tab') as 'all') || 'all'; } catch { return 'all'; } });
  const pickTab = (t: typeof tab) => { setTab(t); try { localStorage.setItem('casino.lobby.tab', t); } catch { /* noop */ } };
  const now = (g: CwGame, share = 1) => Math.max(0, Math.round(cw.now[g] * share));
  const vip = TABLE_MAP.vip;
  const games: GameCard[] = [
    { path: '/casino/roulette', name: 'ルーレット', kind: 'table', art: photo('roulette', 'roulette') ?? <RouletteArt />, bg: 'felt', min: 100, max: vip.max, rtp: ROULETTE_RTP, vol: '賭け方しだい', rule: 'シングルゼロ。37個のポケットのどこに入るかを当てる。1点賭けは36倍', npc: now('roulette') },
    { path: '/casino/blackjack', name: 'ブラックジャック', kind: 'table', art: photo('blackjack', 'blackjack') ?? <CardsArt a={['A', '♠']} b={['K', '♥']} />, bg: 'felt', min: 100, max: vip.max, rtp: 0.995, vol: '低', rule: '21を超えずにディーラーより21に近づける。基本戦略のヒントあり', npc: now('blackjack') },
    { path: '/casino/baccarat', name: 'バカラ', kind: 'table', art: photo('blackjack', 'baccarat') ?? <CardsArt a={['9', '♣']} b={['8', '♦']} />, bg: 'wine', min: 100, max: vip.max, rtp: 0.9894, vol: '低', rule: 'プレイヤーとバンカーのどちらが9に近いかを当てる', npc: now('baccarat') },
    { path: '/casino/dice', name: 'ダイス', kind: 'table', art: photo('poker', 'dice') ?? <DiceArt />, bg: 'navy', min: 100, max: GAME_LIMITS.dice.max, rtp: 0.99, vol: '自分で決める', rule: '当選確率を2〜98%から選び、出目が範囲に入れば当たり', npc: now('dice') },
    { path: '/casino/poker', name: 'ビデオポーカー', kind: 'table', art: photo('poker', 'poker') ?? <CardsArt a={['A', '♥']} b={['K', '♥']} />, bg: 'navy', min: 100, max: GAME_LIMITS.poker.max, rtp: VP_RTP, vol: '中', rule: 'ジャックス・オア・ベター。残すカードを選んで役を作る', npc: now('poker') },
    { path: '/casino/hilo', name: 'ハイ＆ロー', kind: 'table', art: photo('poker', 'hilo') ?? <CardsArt a={['7', '♣']} b={['Q', '♦']} />, bg: 'wood', min: 100, max: GAME_LIMITS.hilo.max, rtp: 1 - HILO_EDGE, vol: '自分で決める', rule: '次のカードが大きいか小さいか。当てるほど倍率が伸びる', npc: now('hilo') },
    ...CLASSICS.map((m, i): GameCard => {
      const c = computeClassic(m);
      return {
        path: `/casino/classic/${m.id}`, name: m.name, kind: 'slot', badge: m.kind === 'クラシック' ? '3リール' : `3リール・${m.kind}`, bg: 'classic',
        art: (() => {
          const xs = (m.id === 'fruit' ? ['CH', 'S7', 'ML'] : m.id === 'goldrush' ? ['GB', 'W', 'DI'] : ['B3', 'S7', 'B2']) as CSym[];
          return cabinet(m.id, m.name, xs.map((x) => <ClassicSymbol s={x} />)) ?? <div class="lb-syms">{xs.map((x) => <div class="lb-sym"><ClassicSymbol s={x} /></div>)}</div>;
        })(),
        min: 50, max: GAME_LIMITS.classic.max, rtp: c.rtp, vol: m.volatility, rule: `3リール・5ライン。${m.tagline}`, npc: now('classic', [0.45, 0.35, 0.2][i]),
      };
    }),
    ...THEMES.map((t, i): GameCard => {
      const r = computeRtp(t);
      return {
        path: `/casino/slots/${t.id}`, name: t.name, kind: 'slot', badge: 'プログレッシブ', jackpot: true, bg: `theme:${t.id}`,
        art: cabinet(t.id, t.name, (['H1', 'W', 'H2'] as const).map((x) => <SlotSymbol t={t} s={x} />)) ?? <div class="lb-syms">{(['H1', 'W', 'H2'] as const).map((x) => <div class="lb-sym"><SlotSymbol t={t} s={x} /></div>)}</div>,
        min: 100, max: GAME_LIMITS.slot.max, rtp: r.total - r.jackpot + jpRtp(), vol: t.volatility, rule: `5リール・20ライン・フリースピン×${t.freeMult}。${t.tagline}`, npc: now('slot', [0.28, 0.22, 0.17, 0.18, 0.15][i]),
      };
    }),
  ];
  const shown = games.filter((g) => tab === 'all' || g.kind === tab);
  const latest = cw.recent[0];
  const lastJp = s.jp?.wins[0];
  const todayProfit = cw.today.sales - cw.today.payout;
  const yday = cw.days[cw.days.length - 1];
  const themeBg = (bg: string) => {
    if (bg.startsWith('theme:')) { const t = THEMES.find((x) => x.id === bg.slice(6))!; return `radial-gradient(circle at 50% 130%, ${t.palette.accent}55, ${t.palette.bg})`; }
    return undefined;
  };

  return (
    <div class="stack lobby-v22">
      <div class="casino-head lobby-head" style={art('lb_hall') ? { backgroundImage: `linear-gradient(90deg, rgba(8,6,4,.92), rgba(8,6,4,.55)), url(${art('lb_hall')})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}>
        <div>
          <h1>MERIDIAN CASINO</h1>
          <p>株式市場と同じ財布で遊べます（ゲーム内の仮想のお金だけ）。カジノにいる間も市場は動き続けます</p>
        </div>
        <div class="lb-wallet">
          <div><div class="tiny sub">使える現金</div><div class="num lb-big"><RollingYen value={s.cash} /></div></div>
          <div><div class="tiny sub">カジノの累計損益</div><div class={cls('num lb-big', tone(st.casinoNet))}><RollingYen value={st.casinoNet} signed /></div></div>
          <button class="btn sm" onClick={() => navigate('/casino/stats')}><BarChart3 />統計・履歴・上限</button>
        </div>
      </div>

      {simple ? <>
      <JackpotBoard compact />
      <SimpleFold id="casino-today" title="今日のカジノの様子" sub="利用者・売上・最近の大当たり（ゲーム内の架空の利用者）">
      <div class="lb-today" aria-label="今日のカジノ（ゲーム内の架空の利用者）">
        <div><span class="tiny sub">いまの利用者</span><b class="num"><Users size={13} /> {cwNowTotal(cw).toLocaleString('ja-JP')}人</b></div>
        <div><span class="tiny sub">今日の売上（賭け金）</span><b class="num">{short(cw.today.sales)}</b></div>
        <div><span class="tiny sub">今日の営業利益</span><b class={cls('num', tone(todayProfit))}>{short(Math.abs(todayProfit)).replace(/^/, todayProfit < 0 ? '−' : '')}</b></div>
        <div><span class="tiny sub">昨日の来場者</span><b class="num">{yday ? `${yday.visitors.toLocaleString('ja-JP')}人` : '—'}</b></div>
      </div>

      <div class="lb-news">
        {lastJp && <p>🏆 <b>{JP_MAP[lastJp.tier].name}</b> {yen(lastJp.amount)}　{lastJp.who === 'player' ? 'あなた' : lastJp.name.replace(/（.*）$/, '')}・{dayLabel(lastJp.day)}</p>}
        {latest && <p>✨ {latest.npc.flag} {latest.npc.name}（{latest.npc.wealth}）が{latest.label}で <b>{yen(latest.amount)}</b>・{dayLabel(latest.day)}</p>}
        <p class="tiny mute">ほかの利用者はゲーム内の架空の人物です。利用者数は景気・失業率・賃金・観光客・時間帯で変わりますが、当たる確率は変わりません。</p>
      </div>

      </SimpleFold>
      </> : <>
      <div class="lb-today" aria-label="今日のカジノ（ゲーム内の架空の利用者）">
        <div><span class="tiny sub">いまの利用者</span><b class="num"><Users size={13} /> {cwNowTotal(cw).toLocaleString('ja-JP')}人</b></div>
        <div><span class="tiny sub">今日の売上（賭け金）</span><b class="num">{short(cw.today.sales)}</b></div>
        <div><span class="tiny sub">今日の営業利益</span><b class={cls('num', tone(todayProfit))}>{short(Math.abs(todayProfit)).replace(/^/, todayProfit < 0 ? '−' : '')}</b></div>
        <div><span class="tiny sub">昨日の来場者</span><b class="num">{yday ? `${yday.visitors.toLocaleString('ja-JP')}人` : '—'}</b></div>
      </div>

      <JackpotBoard compact />
      <div class="lb-news">
        {lastJp && <p>🏆 <b>{JP_MAP[lastJp.tier].name}</b> {yen(lastJp.amount)}　{lastJp.who === 'player' ? 'あなた' : lastJp.name.replace(/（.*）$/, '')}・{dayLabel(lastJp.day)}</p>}
        {latest && <p>✨ {latest.npc.flag} {latest.npc.name}（{latest.npc.wealth}）が{latest.label}で <b>{yen(latest.amount)}</b>・{dayLabel(latest.day)}</p>}
        <p class="tiny mute">ほかの利用者はゲーム内の架空の人物です。利用者数は景気・失業率・賃金・観光客・時間帯で変わりますが、当たる確率は変わりません。</p>
      </div>

      </>}
      <div class="seg lb-tabs" role="tablist" aria-label="ゲームの種類">
        {([['all', 'すべて'], ['table', 'テーブル'], ['slot', 'スロット']] as const).map(([k, l]) => <button role="tab" aria-selected={tab === k} class={cls(tab === k && 'on')} onClick={() => pickTab(k)}>{l}</button>)}
      </div>

      <div class="lb-grid">
        {shown.map((g) => (
          <div class={cls('lb-card', g.kind)} role="link" tabIndex={0} onClick={() => navigate(g.path)} onKeyDown={(e) => e.key === 'Enter' && navigate(g.path)}>
            <div class={cls('lb-art', !g.bg.startsWith('theme:') && g.bg)} style={{ background: themeBg(g.bg) }}>
              {g.art}
              {g.badge && <span class="lb-badge">{g.badge}</span>}
              <span class="lb-npc" title="いま遊んでいるほかの利用者（架空）"><Users size={11} />{g.npc}人</span>
            </div>
            <div class="lb-info">
              <h3>{g.name}</h3>
              <p class="lb-rule">{g.rule}</p>
              {simple && <span class="btn sm gold lb-play" aria-hidden="true">遊ぶ</span>}
              <div class="lb-meta">
                <span>賭け金 <b>{short(g.min)}〜{short(g.max)}</b></span>
                <span>RTP <b>{(g.rtp * 100).toFixed(1)}%</b></span>
                <span>変動 <b>{g.vol}</b></span>
                {g.jackpot && s.jp && <span class="lb-jp">GRAND <b>{short(Math.floor(s.jp.pool.grand))}</b></span>}
              </div>
            </div>
          </div>
        ))}
      </div>

      {simple && (
        <SimpleFold id="casino-rtp" title="賭け金の範囲・還元率（RTP）の一覧" sub="ゲームごとの賭け金・理論還元率・変動の大きさ">
          <div class="table-wrap"><table class="t"><thead><tr><th>ゲーム</th><th class="num">賭け金</th><th class="num">RTP</th><th>変動</th></tr></thead><tbody>
            {games.map((g) => <tr><td>{g.name}</td><td class="num">{short(g.min)}〜{short(g.max)}</td><td class="num">{(g.rtp * 100).toFixed(1)}%</td><td>{g.vol}</td></tr>)}
          </tbody></table></div>
        </SimpleFold>
      )}

      <div class="lobby-ext">
        <button class="ext-card lottery" onClick={() => navigate('/lottery')}>
          {art('lb_lottery') ? <img class="ext-img" src={art('lb_lottery')} alt="" loading="lazy" /> : <svg viewBox="0 0 120 70" width="100" height="58" aria-hidden="true">
            <rect x="6" y="10" width="92" height="50" rx="4" fill="#fff7dc" stroke="#d1a954" />
            <rect x="6" y="10" width="20" height="50" rx="4" fill="#d6342c" />
            <text x="62" y="32" text-anchor="middle" font-size="9" fill="#7a5a10" font-weight="700">JUMBO</text>
            <text x="62" y="48" text-anchor="middle" font-size="12" fill="#14181f" font-family="monospace">123456</text>
          </svg>}
          <span><b>宝くじ売り場</b><span class="small sub">ジャンボ・ロト・ナンバーズ・スクラッチ</span></span>
        </button>
        <button class="ext-card racing" onClick={() => navigate('/racing')}>
          {art('lb_racing') ? <img class="ext-img" src={art('lb_racing')} alt="" loading="lazy" /> : <svg viewBox="0 0 120 70" width="100" height="58" aria-hidden="true">
            <rect x="0" y="44" width="120" height="26" fill="#2f6b3a" /><rect x="0" y="44" width="120" height="3" fill="#f4efe0" />
            <path d="M30 40 q8 -16 26 -12 q10 -10 18 -2 l-4 4 q-4 -2 -8 2 l6 16 h-5 l-6 -12 l-12 2 l-4 12 h-5 l2 -14 q-6 2 -8 4z" fill="#3a2414" />
          </svg>}
          <span><b>競馬場</b><span class="small sub">出馬表・馬券・レース観戦</span></span>
        </button>
      </div>
      <p class="tiny mute">すべてのゲームは暗号論的乱数で抽選し、所持金・連勝・連敗・プレイ時間・景気によって結果を操作することはありません。RTP（理論還元率）は長く遊んだときの平均で、100%未満なので、平均すると賭け金は少しずつ減っていきます。ゲーム内の仮想のお金だけを使い、現実のお金には換えられません。VIPルームの最高賭け金（{short(vip.max)}）は純資産1億円以上で使えます。</p>
    </div>
  );
}
