import { THEMES, computeRtp } from '../../casino/slots';
import { ROULETTE_RTP } from '../../casino/roulette';
import { HILO_EDGE, VP_RTP } from '../../casino/poker';
import { game, navigate, rev } from '../store';
import { SlotSymbol } from '../components/casino';
import { cls, signedYen, tone, yen, dayLabel } from '../format';
import { JackpotBoard } from '../components/Jackpot';
import { JP_MAP, jpRtp } from '../../engine/jackpot';

function RouletteArt() {
  const n = 37;
  return (
    <svg viewBox="-60 -60 120 120" width="110" height="110" aria-hidden="true">
      <circle r="58" fill="#3a2410" stroke="#d1a954" />
      {Array.from({ length: n }, (_, i) => {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        return <path d={`M${Math.cos(a0) * 52} ${Math.sin(a0) * 52} A52 52 0 0 1 ${Math.cos(a1) * 52} ${Math.sin(a1) * 52} L${Math.cos(a1) * 34} ${Math.sin(a1) * 34} A34 34 0 0 0 ${Math.cos(a0) * 34} ${Math.sin(a0) * 34} Z`} fill={i === 0 ? '#0d6b45' : i % 2 ? '#a8242f' : '#14191f'} stroke="rgba(209,169,84,.5)" stroke-width=".4" />;
      })}
      <circle r="30" fill="#2a1a0a" stroke="#d1a954" stroke-width=".6" />
      <circle cx="0" cy="-43" r="3.2" fill="#fff" />
    </svg>
  );
}

function CardsArt({ a, b }: { a: string; b: string }) {
  return (
    <svg viewBox="0 0 140 100" width="140" height="100" aria-hidden="true">
      <g transform="rotate(-10 50 60)"><rect x="28" y="14" width="52" height="74" rx="5" fill="#f6f2e8" /><text x="54" y="60" text-anchor="middle" font-size="26" fill="#14181f">{a}</text></g>
      <g transform="rotate(8 90 60)"><rect x="66" y="12" width="52" height="74" rx="5" fill="#f6f2e8" /><text x="92" y="58" text-anchor="middle" font-size="26" fill="#b3202c">{b}</text></g>
    </svg>
  );
}

export function Lobby() {
  rev.value;
  const st = game.s.stats;
  const winRate = st.casinoRounds ? st.casinoWins / st.casinoRounds : 0;
  const lastNpc = game.s.jp?.wins[0];
  const games = [
    { path: '/casino/roulette', name: 'EUROPEAN ROULETTE', art: <RouletteArt />, rtp: ROULETTE_RTP, vol: '可変', min: 100, desc: 'シングルゼロ。ストレートから赤黒まで複数箇所に賭けられます', bg: 'radial-gradient(circle at 50% 120%, #1f4a35, #0d1f17)' },
    { path: '/casino/blackjack', name: 'BLACKJACK', art: <CardsArt a="A♠" b="K♥" />, rtp: 0.995, vol: '低', min: 100, desc: '基本戦略で還元率が最も高いゲーム。ヒント表示あり', bg: 'radial-gradient(circle at 50% 120%, #1f4a35, #0d1f17)' },
    { path: '/casino/baccarat', name: 'BACCARAT', art: <CardsArt a="9♣" b="8♦" />, rtp: 0.9894, vol: '低', min: 100, desc: 'プレイヤーかバンカーか。シンプルで高還元', bg: 'radial-gradient(circle at 50% 120%, #3a1d22, #160b0d)' },
    { path: '/casino/dice', name: 'DICE', art: <svg viewBox="0 0 100 100" width="90" height="90" aria-hidden="true"><rect x="14" y="14" width="72" height="72" rx="12" fill="#f6f2e8" />{[[34, 34], [66, 34], [50, 50], [34, 66], [66, 66]].map(([x, y]) => <circle cx={x} cy={y} r="6" fill="#14181f" />)}</svg>, rtp: 0.99, vol: '自由', min: 100, desc: '当選確率を2〜98%で調整。リスクを自分で決められます', bg: 'radial-gradient(circle at 50% 120%, #22324d, #0b111c)' },
    { path: '/casino/poker', name: 'VIDEO POKER', art: <CardsArt a="A♥" b="K♥" />, rtp: VP_RTP, vol: '中', min: 100, desc: 'ジャックス・オア・ベター。残すカードを選んで役を作ります', bg: 'radial-gradient(circle at 50% 120%, #1c2f5a, #0a1022)' },
    { path: '/casino/hilo', name: 'HIGH & LOW', art: <CardsArt a="7♣" b="Q♦" />, rtp: 1 - HILO_EDGE, vol: '自由', min: 100, desc: '次のカードは大きいか小さいか。当てるほど倍率が伸び、好きな時に受け取れます', bg: 'radial-gradient(circle at 50% 120%, #4a2a12, #1a0d05)' },
  ];
  return (
    <div class="stack">
      <div class="casino-head">
        <div>
          <h1>MERIDIAN CASINO</h1>
          <p>株式市場と同じ財布で遊べます。カジノにいる間も市場は動き続けます</p>
        </div>
        <div class="row wrap" style={{ gap: 22 }}>
          <div class="right"><div class="tiny sub">使える現金</div><div class="num" style={{ fontSize: 18 }}>{yen(game.s.cash)}</div></div>
          <div class="right"><div class="tiny sub">カジノ損益</div><div class={cls('num', tone(st.casinoNet))} style={{ fontSize: 18 }}>{signedYen(st.casinoNet)}</div></div>
          <button class="btn sm" onClick={() => navigate('/casino/stats')}>統計・履歴</button>
        </div>
      </div>
      <JackpotBoard />
      {lastNpc && <p class="small sub" style={{ margin: 0 }}>最近の当選：{JP_MAP[lastNpc.tier].name} {yen(lastNpc.amount)}（{lastNpc.name}・{dayLabel(lastNpc.day)}）</p>}
      <div class="kpis">
        <div class="kpi"><div class="label">プレイ回数</div><div class="value">{st.casinoRounds.toLocaleString()}</div></div>
        <div class="kpi"><div class="label">勝率</div><div class="value">{st.casinoRounds ? `${(winRate * 100).toFixed(1)}%` : '—'}</div></div>
        <div class="kpi"><div class="label">最大の勝ち</div><div class="value up">{yen(st.biggestCasinoWin)}</div></div>
        <div class="kpi"><div class="label">最大連勝／連敗</div><div class="value">{st.maxWinStreak}／{st.maxLoseStreak}</div></div>
        <div class="kpi"><div class="label">ジャックポット獲得</div><div class="value">{st.jackpots}回</div></div>
      </div>
      <div class="lobby-ext">
        <button class="ext-card lottery" onClick={() => navigate('/lottery')}>
          <svg viewBox="0 0 120 70" width="120" height="70" aria-hidden="true">
            <rect x="6" y="10" width="92" height="50" rx="4" fill="#fff7dc" stroke="#d1a954" />
            <rect x="6" y="10" width="20" height="50" rx="4" fill="#d6342c" />
            <text x="62" y="32" text-anchor="middle" font-size="9" fill="#7a5a10" font-weight="700">JUMBO</text>
            <text x="62" y="48" text-anchor="middle" font-size="12" fill="#14181f" font-family="monospace">123456</text>
            <circle cx="104" cy="22" r="10" fill="#ffd15c" /><text x="104" y="26" text-anchor="middle" font-size="10" fill="#14181f">7</text>
            <circle cx="108" cy="48" r="8" fill="#5b8def" /><text x="108" y="51" text-anchor="middle" font-size="8" fill="#fff">23</text>
          </svg>
          <span><b>宝くじ売り場</b><span class="small sub">ジャンボ・ロト・ナンバーズ・スクラッチ</span></span>
        </button>
        <button class="ext-card racing" onClick={() => navigate('/racing')}>
          <svg viewBox="0 0 120 70" width="120" height="70" aria-hidden="true">
            <rect x="0" y="44" width="120" height="26" fill="#2f6b3a" /><rect x="0" y="44" width="120" height="3" fill="#f4efe0" />
            <path d="M30 40 q8 -16 26 -12 q10 -10 18 -2 l-4 4 q-4 -2 -8 2 l6 16 h-5 l-6 -12 l-12 2 l-4 12 h-5 l2 -14 q-6 2 -8 4z" fill="#3a2414" />
            <circle cx="56" cy="20" r="4" fill="#ffd15c" /><rect x="52" y="22" width="8" height="8" rx="2" fill="#d6342c" />
            <rect x="96" y="18" width="3" height="30" fill="#f4efe0" /><rect x="90" y="16" width="16" height="6" fill="#f4efe0" />
          </svg>
          <span><b>競馬場</b><span class="small sub">出馬表・馬券・レース観戦</span></span>
        </button>
      </div>
      <h2 class="casino-title" style={{ color: 'var(--gold-2)', fontSize: 16, marginTop: 6 }}>Table games</h2>
      <div class="lobby">
        {games.map((g) => (
          <div class="game-card" role="link" tabIndex={0} onClick={() => navigate(g.path)} onKeyDown={(e) => e.key === 'Enter' && navigate(g.path)}>
            <div class="art" style={{ background: g.bg }}>{g.art}</div>
            <div class="info">
              <h3>{g.name}</h3>
              <p class="small sub" style={{ marginTop: 4 }}>{g.desc}</p>
              <div class="meta"><span>RTP <b>{(g.rtp * 100).toFixed(2)}%</b></span><span>変動 <b>{g.vol}</b></span><span>最低 <b>{yen(g.min)}</b></span></div>
            </div>
          </div>
        ))}
      </div>
      <h2 class="casino-title" style={{ color: 'var(--gold-2)', fontSize: 16, marginTop: 6 }}>Video slots</h2>
      <div class="lobby">
        {THEMES.map((t) => {
          const r = computeRtp(t);
          return (
            <div class="game-card" role="link" tabIndex={0} onClick={() => navigate(`/casino/slots/${t.id}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/casino/slots/${t.id}`)}>
              <div class="art" style={{ background: `radial-gradient(circle at 50% 130%, ${t.palette.accent}55, ${t.palette.bg})` }}>
                <div class="row" style={{ gap: 2 }}>
                  {(['H3', 'H1', 'W', 'H2', 'S'] as const).map((s) => <div class="lobby-sym"><SlotSymbol t={t} s={s} /></div>)}
                </div>
              </div>
              <div class="info">
                <h3 style={{ color: t.palette.glow }}>{t.name}</h3>
                <p class="small sub" style={{ marginTop: 4 }}>{t.tagline}・20ライン・フリースピン×{t.freeMult}</p>
                <div class="meta"><span>RTP <b>約{((r.total - r.jackpot + jpRtp()) * 100).toFixed(2)}%</b></span><span>ボラティリティ <b>{t.volatility}</b></span><span>最低 <b>{yen(100)}</b></span></div>
              </div>
            </div>
          );
        })}
      </div>
      <p class="tiny mute">すべてのゲームは暗号論的乱数で抽選し、プレイヤーの勝敗や資産によって結果を操作することはありません。長く遊ぶほど理論RTPに近づくため、平均すると賭け金は少しずつ減っていきます。</p>
    </div>
  );
}
