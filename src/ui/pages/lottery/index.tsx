// 宝くじ売り場（トップ・サブ画面の振り分け）
import { Gift, Ticket } from 'lucide-preact';
import { CLOSE_TICK, LOTTERIES, LOTTERY_MAP, drawDay, type LotteryDef } from '../../../engine/lottery';
import { theoreticalReturn } from '../../../engine/lottery/math';
import { SCRATCH_TIERS } from '../../../engine/lottery/scratch';
import { game, hrefOf, navigate, rev, toast } from '../../store';
import { cls, signedYen, tone, yen } from '../../format';
import { sfx } from '../../sfx';
import { drawWhen, jpYen, pct1, untilLabel, shortWhen, Note } from './parts';
import { DrawPage } from './DrawPage';
import { ScratchPage } from './ScratchPage';
import { LotoPage } from './LotoPage';
import { NumbersPage } from './NumbersPage';
import { TicketsPage } from './TicketsPage';
import { ResultsPage } from './ResultsPage';
import '../../../styles/lottery.css';
import { art } from '../../casinoArt';

export const LOTTERY_NAV: { path: string; label: string }[] = [
  { path: '/lottery', label: '売り場トップ' },
  { path: '/lottery/draw', label: '通常・ジャンボ' },
  { path: '/lottery/scratch', label: 'スクラッチ' },
  { path: '/lottery/loto', label: 'ロト' },
  { path: '/lottery/numbers', label: 'ナンバーズ' },
  { path: '/lottery/tickets', label: '購入済み・当選確認' },
  { path: '/lottery/results', label: '当選番号・結果' },
];

/** v26.6：くじの種類ごとの券の絵（ナンバーズは無し） */
const tkArt = (id: string) => art(`tk_${id.startsWith('loto') ? 'loto' : id}`);

export function LotteryApp({ path }: { path: string }) {
  rev.value;
  const parts = path.split('/').filter(Boolean); // ['lottery', sub, ...]
  const sub = parts[1] ?? '';
  const cur = sub ? `/lottery/${sub}` : '/lottery';
  let body;
  switch (sub) {
    case 'draw': body = <DrawPage id={parts[2]} />; break;
    case 'scratch': body = <ScratchPage />; break;
    case 'loto': body = <LotoPage id={parts[2]} />; break;
    case 'numbers': body = <NumbersPage id={parts[2]} />; break;
    case 'tickets': body = <TicketsPage />; break;
    case 'results': body = <ResultsPage key={`${parts[2]}/${parts[3]}`} id={parts[2]} n={parts[3]} />; break;
    default: body = <Top />;
  }
  return (
    <div class="stack lt-app">
      <Booth />
      <nav class="lt-tabs" aria-label="宝くじメニュー">
        {LOTTERY_NAV.map((t) => <a class={cls('lt-tab', cur === t.path && 'on')} href={hrefOf(t.path)} aria-current={cur === t.path ? 'page' : undefined}>{t.label}</a>)}
      </nav>
      {body}
    </div>
  );
}

/** 売り場の看板と所持金・未受取賞金 */
function Booth() {
  const st = game.lottery.stats();
  const claimAll = () => {
    const v = game.lottery.claimAll();
    if (v > 0) { sfx.play('coin'); toast(`当選金 ${yen(v)} を受け取りました`, 'gold'); }
  };
  return (
    <header class="lt-booth">
      <svg class="lt-awning" viewBox="0 0 400 24" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: 20 }, (_, i) => <path d={`M${i * 20} 0 H${i * 20 + 20} V14 Q${i * 20 + 10} 26 ${i * 20} 14 Z`} fill={i % 2 ? '#fff6e0' : '#e23a3a'} />)}
      </svg>
      <div class="lt-booth-body">
        <div class="lt-sign">
          <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
            <circle cx="22" cy="22" r="20" fill="#ffcf3f" stroke="#c0392b" stroke-width="3" />
            <path d="M22 8 L26 18 L37 18 L28 25 L31 36 L22 29 L13 36 L16 25 L7 18 L18 18 Z" fill="#e23a3a" />
          </svg>
          <div>
            <div class="lt-sign-t">MERIDIAN 宝くじ売り場</div>
            <div class="lt-sign-s">ゲーム内通貨専用・換金不可。賞金はすべて共通ウォレットに入ります</div>
          </div>
        </div>
        <div class="lt-booth-stats">
          <div><span>使える現金</span><b class="num">{yen(game.s.cash)}</b></div>
          <div><span>宝くじ損益</span><b class={cls('num', tone(st.net))}>{signedYen(st.net)}</b></div>
          <div class="lt-unclaimed"><span>未受取の当選金</span><b class="num">{yen(st.unclaimed)}</b>
            {st.unclaimed > 0 && <button class="lt-btn red sm" onClick={claimAll}><Gift size={14} />すべて受け取る</button>}
          </div>
        </div>
      </div>
    </header>
  );
}

function maxPrize(d: LotteryDef): number {
  if (d.kind === 'draw') return d.tiers![0].prize + 2 * d.tiers![1].prize;
  if (d.kind === 'scratch') return SCRATCH_TIERS[0].prize;
  if (d.kind === 'loto') return d.loto!.capCarry;
  return 0;
}

function maxLabel(d: LotteryDef): string {
  if (d.kind === 'draw') return `1等・前後賞あわせて ${jpYen(maxPrize(d))}`;
  if (d.kind === 'scratch') return `1等 ${jpYen(maxPrize(d))}`;
  if (d.kind === 'loto') return `1等 最高${jpYen(d.loto!.cap)}（キャリーオーバー時 ${jpYen(d.loto!.capCarry)}）`;
  return '売上に応じた払戻（パリミュチュエル方式）';
}

const routeOf = (d: LotteryDef) => d.kind === 'draw' ? `/lottery/draw/${d.id}` : d.kind === 'scratch' ? '/lottery/scratch' : d.kind === 'loto' ? `/lottery/loto/${d.id}` : `/lottery/numbers/${d.id}`;

function Top() {
  const L = game.lottery;
  const upcoming = LOTTERIES.filter((d) => d.sched).map((d) => ({ d, s: L.sale(d.id) })).sort((a, b) => a.s.draw - b.s.draw);
  const won = game.s.lottery!.tickets.filter((p) => p.st === 'won' && !p.claimed);
  const sc = game.s.lottery!.scratch.filter((c) => c.revealed && !c.claimed && c.prize > 0);
  const unopened = game.s.lottery!.scratch.filter((c) => !c.revealed).length;
  const open = L.openTickets();
  return (
    <div class="stack">
      <div class="lt-grid-cards">
        {LOTTERIES.map((d) => {
          const s = d.sched ? L.sale(d.id) : null;
          const carry = d.id === 'loto6' || d.id === 'loto7' ? game.s.lottery!.carry[d.id] : 0;
          return (
            <a class="lt-card" href={hrefOf(routeOf(d))} style={{ ['--c' as any]: d.color, ['--a' as any]: d.accent }}>
              {tkArt(d.id) && <img class="lt-card-art" src={tkArt(d.id)} alt="" loading="lazy" />}
              <div class="lt-card-top">
                <span class="lt-card-type">{d.type}</span>
                {s ? <span class={cls('lt-pill', s.onSale ? 'on' : 'off')}>{s.onSale ? '販売中' : '販売期間外'}</span> : <span class="lt-pill on">いつでも</span>}
              </div>
              <div class="lt-card-name">{d.name}</div>
              <div class="lt-card-max">{maxLabel(d)}</div>
              <dl class="lt-card-dl">
                <div><dt>価格</dt><dd>{d.price}円</dd></div>
                <div><dt>理論還元率</dt><dd>{pct1(theoreticalReturn(d.id))}</dd></div>
                {s && <div><dt>{s.onSale ? '次回抽選' : '次回発売'}</dt><dd>{s.onSale ? `${shortWhen(drawDay(d, s.n))}・${untilLabel(s.draw)}` : shortWhen(Math.floor(s.open / 8), s.open % 8)}</dd></div>}
                {s?.onSale && <div><dt>締め切り</dt><dd>{shortWhen(drawDay(d, s.n), CLOSE_TICK)}</dd></div>}
                {s && !s.onSale && <div><dt>抽選</dt><dd>{shortWhen(drawDay(d, s.n))}</dd></div>}
                {!s && <div><dt>結果</dt><dd>購入後すぐ削って確認</dd></div>}
              </dl>
              {carry > 0 && <div class="lt-carry">キャリーオーバー {jpYen(carry)}</div>}
              <div class="lt-card-tag">{d.tagline}</div>
            </a>
          );
        })}
      </div>
      <div class="grid g-12">
        <section class="panel span-7">
          <div class="panel-head"><h2><Ticket />次回の抽選</h2><a class="link small" href={hrefOf('/lottery/results')}>当選番号・結果へ</a></div>
          <div class="table-wrap">
            <table class="t lt-t">
              <thead><tr><th>くじ</th><th>回</th><th>抽選日時</th><th class="num">購入済み</th></tr></thead>
              <tbody>
                {upcoming.map(({ d, s }) => (
                  <tr class="click" onClick={() => navigate(routeOf(d))}>
                    <td><span class="lt-dot" style={{ background: d.accent }} />{d.name}</td>
                    <td class="num">第{s.n + 1}回</td>
                    <td class="small">{drawWhen(drawDay(d, s.n))}<span class="sub">（{untilLabel(s.draw)}）</span></td>
                    <td class="num">{L.qtyFor(d.id, s.n) ? `${L.qtyFor(d.id, s.n).toLocaleString()}${d.kind === 'draw' ? '枚' : '口'}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section class="panel span-5">
          <div class="panel-head"><h2><Gift />当選・購入の状況</h2><a class="link small" href={hrefOf('/lottery/tickets')}>購入済み・当選確認へ</a></div>
          <div class="panel-body stack">
            <div class="lt-mini-kpis">
              <div><span>抽選待ちの購入</span><b>{open.length}件</b></div>
              <div><span>未開封スクラッチ</span><b>{unopened}枚</b></div>
              <div><span>未受取の当選</span><b>{won.length + sc.length}件</b></div>
            </div>
            {won.slice(0, 4).map((p) => (
              <div class="row between lt-win-row">
                <span class="small">{LOTTERY_MAP[p.g].name} 第{p.n + 1}回</span>
                <span class="row" style={{ gap: 8 }}><b class="num gold">{yen(p.prize)}</b><button class="lt-btn red sm" onClick={() => { const v = L.claim(p.id); if (v) { sfx.play('coin'); toast(`当選金 ${yen(v)} を受け取りました`, 'gold'); } }}>受け取る</button></span>
              </div>
            ))}
            <Stats />
          </div>
        </section>
      </div>
      <Note>
        宝くじは娯楽です。どのくじも長い目で見ると<b>購入額の約半分しか戻りません</b>（理論還元率 45〜50%）。抽選結果は暗号論的乱数で決まり、所持金や過去の結果で確率が変わることはありません。
        各数字の出現は毎回独立で、過去の当選番号から次回を予測することはできません。当選金の受取期限はありません（受け取るまで未受取として保管されます）。
      </Note>
    </div>
  );
}

function Stats() {
  const s = game.s.lottery!.stats;
  const rows = LOTTERIES.map((d) => ({ d, v: s.byGame[d.id] })).filter((x) => x.v && x.v.spent > 0);
  if (!rows.length) return <p class="small sub">まだ宝くじを購入していません。</p>;
  return (
    <table class="t lt-t small">
      <thead><tr><th>くじ</th><th class="num">購入</th><th class="num">当選</th><th class="num">損益</th></tr></thead>
      <tbody>
        {rows.map(({ d, v }) => <tr><td>{d.name}</td><td class="num">{yen(v!.spent)}</td><td class="num">{yen(v!.won)}</td><td class={cls('num', tone(v!.won - v!.spent))}>{signedYen(v!.won - v!.spent)}</td></tr>)}
        <tr><td><b>合計</b></td><td class="num">{yen(s.spent)}</td><td class="num">{yen(s.won)}</td><td class={cls('num', tone(s.won - s.spent))}><b>{signedYen(s.won - s.spent)}</b></td></tr>
      </tbody>
    </table>
  );
}

