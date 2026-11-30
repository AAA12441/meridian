// 購入済みの宝くじ・当選確認・受け取り
import { useState } from 'preact/hooks';
import { Gift, PlayCircle } from 'lucide-preact';
import { LOTTERY_MAP, drawDay, type Purchase } from '../../../engine/lottery';
import { NUM_BET_NAME } from '../../../engine/lottery/math';
import { tierOf, tierOrder } from '../../../engine/lottery/draw';
import { game, hrefOf, rev, toast } from '../../store';
import { cls, yen } from '../../format';
import { sfx } from '../../sfx';
import { describe } from './DrawPage';
import { Ball, CodeTicket, Note, drawWhen, jpYen, untilLabel } from './parts';

type Filter = 'all' | 'open' | 'won' | 'done';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'すべて' }, { id: 'open', label: '抽選待ち' }, { id: 'won', label: '当選・未受取' }, { id: 'done', label: '終了' },
];
const KIND_NAME: Record<string, string> = { S: 'ストレート', B: 'ボックス', SETS: 'セット（ストレート）', SETB: 'セット（ボックス）', M: 'ミニ' };

export function TicketsPage() {
  rev.value;
  const [f, setF] = useState<Filter>('all');
  const L = game.lottery;
  const all = game.s.lottery!.tickets;
  const list = all.filter((p) => f === 'all' || (f === 'open' && p.st === 'open') || (f === 'won' && p.st === 'won' && !p.claimed) || (f === 'done' && (p.st === 'lost' || p.claimed)));
  const st = L.stats();
  const claimAll = () => { const v = L.claimAll(); if (v) { sfx.play('coin'); toast(`当選金 ${yen(v)} を受け取りました`, 'gold'); } };
  return (
    <div class="stack">
      <div class="lt-mini-kpis wide">
        <div><span>購入総額</span><b class="num">{yen(st.spent)}</b></div>
        <div><span>当選総額</span><b class="num">{yen(st.won)}</b></div>
        <div><span>純損益</span><b class={cls('num', st.net >= 0 ? 'up' : 'down')}>{st.net >= 0 ? '+' : ''}{yen(st.net)}</b></div>
        <div><span>未受取</span><b class="num gold">{yen(st.unclaimed)}</b>{st.unclaimed > 0 && <button class="lt-btn red sm" onClick={claimAll}><Gift size={13} />すべて受け取る</button>}</div>
      </div>
      <div class="row wrap between">
        <div class="seg" role="tablist">{FILTERS.map((x) => <button role="tab" aria-selected={f === x.id} class={cls(f === x.id && 'on')} onClick={() => setF(x.id)}>{x.label}</button>)}</div>
        <a class="link small" href={hrefOf('/lottery/scratch')}>スクラッチのカードはスクラッチ画面で確認できます</a>
      </div>
      {list.length ? <div class="lt-plist">{list.slice(0, 80).map((p) => <PurchaseCard p={p} />)}</div>
        : <div class="panel"><div class="empty">該当する購入はありません。</div></div>}
      <Note>当選金に受取期限はありません。抽選前の券は資産に含まれず、抽選で確定した未受取の当選金だけが総資産に含まれます。古いはずれ券は番号の詳細を省略して保存します。</Note>
    </div>
  );
}

export function PurchaseCard({ p, compact }: { p: Purchase; compact?: boolean }) {
  const d = LOTTERY_MAP[p.g];
  const L = game.lottery;
  const rec = L.record(p.g, p.n);
  const day = drawDay(d, p.n);
  const [open, setOpen] = useState(p.st === 'won' && !p.claimed);
  const claim = () => { const v = L.claim(p.id); if (v) { sfx.play('coin'); toast(`当選金 ${yen(v)} を受け取りました`, 'gold'); } };
  return (
    <article class={cls('lt-pcard', p.st)} style={{ ['--a' as any]: d.accent, ['--c' as any]: d.color }}>
      <header class="lt-pcard-head" onClick={() => setOpen(!open)}>
        <div class="grow">
          <div class="lt-pcard-name">{d.name} <span>第{p.n + 1}回</span></div>
          <div class="tiny sub">抽選 {drawWhen(day)}・{d.kind === 'draw' ? describe(p) : `${p.qty}口`}・{yen(p.cost)}</div>
        </div>
        <div class="lt-pcard-st">
          {p.st === 'open' && <span class="lt-pill off">抽選待ち（{untilLabel(day * 8 + 6)}）</span>}
          {p.st === 'lost' && <span class="lt-pill gray">はずれ</span>}
          {p.st === 'won' && <><b class="num gold">{yen(p.prize)}</b>{p.claimed ? <span class="lt-pill gray">受取済み</span> : <button class="lt-btn red sm" onClick={(e) => { e.stopPropagation(); claim(); }}><Gift size={13} />受け取る</button>}</>}
        </div>
      </header>
      {open && !compact && (
        <div class="lt-pcard-body">
          {p.st !== 'open' && p.wins && p.wins.length > 0 && (
            <table class="t lt-t small">
              <thead><tr><th>当選</th><th class="num">枚数・口数</th><th class="num">金額</th></tr></thead>
              <tbody>{p.wins.map((w) => <tr><td>{w.kind ? KIND_NAME[w.kind] : d.kind === 'loto' ? d.loto!.tiers[w.tier].name : d.tiers![w.tier].name}</td><td class="num">{w.count.toLocaleString()}</td><td class="num">{yen(w.amount)}</td></tr>)}</tbody>
            </table>
          )}
          {d.kind === 'draw' && <DrawDetail p={p} />}
          {d.kind === 'loto' && p.lines && (
            <ol class="lt-lines">
              {p.lines.map((l, i) => {
                const hit = p.hits?.find((h) => h.code === i);
                return (
                  <li class={cls(hit && 'hit')}>
                    <span class="tiny sub num">{i + 1}</span>
                    <span class="lt-balls">{l.map((n) => <Ball n={n} size={28} kind={rec?.loto ? (rec.loto.main.includes(n) ? 'hit' : rec.loto.bonus.includes(n) ? 'hitb' : 'pick') : 'pick'} />)}</span>
                    {hit && <b class="small gold">{d.loto!.tiers[hit.tier].name} {jpYen(rec?.loto?.prize[hit.tier] ?? 0)}</b>}
                  </li>
                );
              })}
            </ol>
          )}
          {d.kind === 'numbers' && p.picks && (
            <ol class="lt-lines">
              {p.picks.map((pk, i) => {
                const hit = p.hits?.some((h) => h.code === i);
                return <li class={cls(hit && 'hit')}><span class="lt-numbox num">{pk.d.join('')}</span><span class="small">{NUM_BET_NAME[pk.t]}・{pk.q}口</span>{rec?.num && <span class="small sub">当選番号 {rec.num.digits.join('')}</span>}{hit && <b class="small gold">当選</b>}</li>;
              })}
            </ol>
          )}
          {p.compact && <p class="tiny sub">古い記録のため番号の詳細は省略しています。</p>}
          {p.st !== 'open' && rec && <a class="lt-btn sm" href={hrefOf(`/lottery/results/${p.g}/${p.n}`)}><PlayCircle size={14} />抽選結果・演出を見る</a>}
        </div>
      )}
    </article>
  );
}

function DrawDetail({ p }: { p: Purchase }) {
  const d = LOTTERY_MAP[p.g];
  const day = drawDay(d, p.n);
  const rec = game.lottery.record(p.g, p.n);
  // 当たった券を照合して表示（下N桁の等級も含め、最大6枚）
  let shown: { code: number; tier: number }[] = [...(p.hits ?? [])].slice(0, 6);
  if (rec?.w && shown.length < 6) {
    const LIM = 200;
    const order = tierOrder(d);
    const seen = new Set(shown.map((h) => h.code));
    const check = (code: number) => {
      if (shown.length >= LIM || seen.has(code)) return;
      const t = tierOf(d, rec.w!, Math.floor(code / 100000), code % 100000, order);
      if (t >= 0) { shown.push({ code, tier: t }); seen.add(code); }
    };
    if (p.blocks) for (let b = 0; b < p.blocks.length && shown.length < LIM; b += 3) for (let i = 0; i < p.blocks[b + 2] && shown.length < LIM; i++) check(p.blocks[b] * 100000 + p.blocks[b + 1] + i);
    if (p.bara) for (const c of p.bara) { if (shown.length >= LIM) break; check(c); }
    shown = shown.sort((a, b) => d.tiers![b.tier].prize - d.tiers![a.tier].prize).slice(0, 6);
  }
  const sample: number[] = [];
  if (!shown.length) {
    if (p.blocks) for (let b = 0; b < p.blocks.length && sample.length < 2; b += 3) sample.push(p.blocks[b] * 100000 + p.blocks[b + 1]);
    if (p.bara) for (const c of p.bara.slice(0, 2 - sample.length)) sample.push(c);
  }
  const total = (p.wins ?? []).reduce((a, w) => a + w.count, 0);
  return (
    <>
      <div class="lt-ticket-row">
        {shown.map((h) => {
          const t = d.tiers![h.tier];
          const hl = t.kind === 'suffix' ? { digits: t.digits!, group: false } : { digits: 6, group: t.kind === 'exact' || t.kind === 'adj' || t.kind === 'groupDigit' };
          return <CodeTicket id={p.g} n={p.n} day={day} code={h.code} tierName={t.name} highlight={hl} small />;
        })}
        {sample.map((c) => <CodeTicket id={p.g} n={p.n} day={day} code={c} small />)}
      </div>
      {shown.length > 0 && total > shown.length && <p class="tiny sub">当選券 {total.toLocaleString()}枚の一部を表示（黄色が当選番号と一致した桁）</p>}
      {p.st === 'open' && <p class="tiny sub">抽選前です。券の一部を表示しています。</p>}
    </>
  );
}
