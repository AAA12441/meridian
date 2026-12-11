// プレミアムのデザイン（v26.3）で、ポートフォリオ・事業の画面の上部に出す要約。値はゲームの状態を読むだけ
import { useState } from 'preact/hooks';
import { ArrowUpDown, BarChart3, Briefcase, ChevronRight, Coins, LineChart, PieChart, Users, Building2, Wallet } from 'lucide-preact';
import { metrics, unitsOf } from '../../engine/firm/model';
import { FIRM_IND } from '../../engine/firm/industries';
import { game, hrefOf, rev } from '../store';
import { Donut } from '../components/common';
import { cls, pct, pctPlain, shortYen, signedYen, tone, yen } from '../format';
import { AreaChart, LaurelSide, Skyline } from './Chrome';

const MIX: { k: 's' | 'f' | 'b' | 'k' | 'e' | 'o' | 'c'; label: string; color: string }[] = [
  { k: 's', label: '株式', color: '#2fe39c' },
  { k: 'f', label: '投資信託・ETF', color: '#45a9ff' },
  { k: 'c', label: '現金', color: '#f2c94c' },
  { k: 'k', label: '事業', color: '#a98bff' },
  { k: 'b', label: '国債・金', color: '#ff8aa0' },
  { k: 'e', label: '不動産', color: '#5fd4d4' },
  { k: 'o', label: 'その他', color: '#8d9bb5' },
];
const RANGES = [{ k: 20, l: '1か月' }, { k: 60, l: '3か月' }, { k: 120, l: '6か月' }, { k: 240, l: '1年' }] as const;

/** ポートフォリオの上部：資産の合計・本日の損益・構成比・資産推移 */
export function PmPortfolioHero() {
  rev.value;
  const g = game, s = g.s;
  const [n, setN] = useState<number>(120);
  const mix = g.assetMixNow(0);
  const parts = MIX.map((m) => ({ ...m, value: Math.max(0, mix[m.k]) })).filter((p) => p.value > 0.5);
  const gross = parts.reduce((a, p) => a + p.value, 0);
  const unreal = g.unrealized();
  const dayPl = Object.entries(s.holdings).reduce((a, [id, h]) => { const c = g.company(id); return c && h.shares > 0 ? a + h.shares * (c.price - c.prevClose) : a; }, 0);
  const stock = g.stockValue();
  const hist = s.assetHistory;
  const data = hist.slice(-n).map((x) => x.v).concat(g.totalAssets());
  const span = data.length - 1;
  return (
    <div class="pm-home">
      <div class="pm-totals">
        <section class="pm-card pm-total">
          <LaurelSide />
          <div class="pm-total-in">
            <h2 class="pm-h"><Wallet />資産の合計</h2>
            <b class="pm-big num" title={yen(gross)}>{yen(Math.round(gross))}</b>
            <span class={cls('num pm-delta', tone(unreal), unreal > 0 ? 'sign-up' : unreal < 0 ? 'sign-down' : '')}>株式の含み損益 {signedYen(Math.round(unreal))}{stock > 0 ? `（${pct(unreal / Math.max(1, stock - unreal))}）` : ''}</span>
          </div>
          <LaurelSide flip />
        </section>
        <section class={cls('pm-card pm-today', dayPl < 0 && 'neg')}>
          <h2 class="pm-h"><ArrowUpDown />本日の損益（株式）</h2>
          <b class={cls('num pm-mid', tone(dayPl))}>{signedYen(Math.round(dayPl))}</b>
          <span class={cls('num small', tone(dayPl))}>（{pct(stock - dayPl > 0 ? dayPl / (stock - dayPl) : 0)}）</span>
        </section>
      </div>
      <div class="pm-two">
        <section class="pm-card">
          <div class="pm-card-h"><h2 class="pm-h"><PieChart />ポートフォリオ構成比</h2></div>
          {parts.length === 0 ? <p class="small sub">資産がありません。</p> : (
            <div class="pm-mix">
              <Donut slices={parts.map((p) => ({ label: p.label, value: p.value, color: p.color }))} size={150} center={<div style={{ textAlign: 'center' }}><div class="tiny sub">資産の合計</div><div class="num small">{shortYen(gross)}</div></div>} />
              <ul>{parts.map((p) => <li><i style={{ background: p.color }} /><span class="ellipsis">{p.label}</span><span class="num">{pctPlain(p.value / gross)}</span></li>)}</ul>
            </div>
          )}
          {mix.d > 0 && <p class="tiny sub" style={{ marginTop: 8 }}>負債 −{shortYen(mix.d)}（純資産は {shortYen(g.totalAssets())}）</p>}
        </section>
        <section class="pm-card">
          <div class="pm-card-h">
            <h2 class="pm-h"><LineChart />資産推移<small class="tiny sub">（純資産）</small></h2>
            <div class="pm-seg" role="group" aria-label="期間">{RANGES.map((r) => <button class={cls(n === r.k && 'on')} aria-pressed={n === r.k} onClick={() => setN(r.k)}>{r.l}</button>)}</div>
          </div>
          <AreaChart data={data} h={160} labels={span >= 4 ? [`${span}日前`, `${Math.round(span / 2)}日前`, '本日'] : undefined} fmt={(v) => shortYen(v).replace('円', '')} />
        </section>
      </div>
    </div>
  );
}

/** 事業の上部：自分が経営する会社の合計と会社ごとのカード */
export function PmFirmHero() {
  rev.value;
  const sim = game.firm;
  const fs = sim ? sim.active().filter((f) => !sim.parentOf(f)) : [];
  if (!fs.length) return null;
  const rows = fs.map((f) => ({ f, m: metrics(f) })).sort((a, b) => b.f.value - a.f.value);
  const value = fs.reduce((a, f) => a + f.value, 0);
  const rv = rows.reduce((a, r) => a + r.m.rev, 0) / 12;
  const op = rows.reduce((a, r) => a + r.m.op, 0) / 12;
  const emp = fs.reduce((a, f) => a + f.emp, 0);
  const units = fs.reduce((a, f) => a + unitsOf(f), 0);
  return (
    <div class="pm-home">
      <div class="pm-page-hero">
        <section class="pm-card pm-total">
          <LaurelSide />
          <div class="pm-total-in">
            <h2 class="pm-h"><Building2 />事業総価値<small class="tiny sub">（推定・会社全体）</small></h2>
            <b class="pm-big num" title={yen(value)}>{yen(Math.round(value))}</b>
            <span class="small sub">経営中 {fs.length}社・拠点 {units.toLocaleString()}・従業員 {Math.round(emp).toLocaleString()}人</span>
          </div>
          <LaurelSide flip />
        </section>
        <section class="pm-card pm-split">
          <div><span class="label"><BarChart3 />月間売上</span><b class="num">{shortYen(Math.round(rv))}</b><small class="sub">年換算の月平均</small></div>
          <div><span class="label"><Coins />営業利益（月）</span><b class={cls('num', tone(op))}>{signedYen(Math.round(op))}</b><small class={cls('num', tone(op))}>利益率 {rv > 0 ? `${((op / rv) * 100).toFixed(1)}%` : '—'}</small></div>
        </section>
      </div>
      <section class="pm-card">
        <div class="pm-card-h"><h2 class="pm-h"><Briefcase />保有事業・会社一覧</h2><span class="pm-more">経営中：{fs.length}社</span></div>
        <div class="pm-firms">
          {rows.map(({ f, m }) => {
            const st = f.ap > 0 ? ['資金不足', 'down'] : (f.lossMonths ?? 0) >= 6 ? ['赤字続き', 'down'] : f.approvals.length + f.decisions.length > 0 ? ['判断待ち', 'gold'] : ['順調', 'up'];
            return (
              <a class="pm-card pm-firm" href={hrefOf(`/firm/${f.id}`)}>
                <span class="pm-firm-img"><Skyline /></span>
                <span class="pm-firm-n"><b>{f.name}<span class="pm-lv">{f.listing.status === 'listed' ? '上場' : '非上場'}</span></b><small>{FIRM_IND[f.segs[0]?.ind ?? f.ind]?.name ?? ''}・<span class={st[1]}>{st[0]}</span></small></span>
                <span class="pm-firm-k"><span>月間売上</span><b class="num gold">{shortYen(Math.round(m.rev / 12))}</b></span>
                <span class="pm-firm-k"><span>営業利益（月）</span><b class={cls('num', tone(m.op))}>{signedYen(Math.round(m.op / 12))}</b></span>
                <span class="pm-firm-k"><span>従業員</span><b class="num"><Users style={{ width: 12, height: 12 }} /> {Math.round(f.emp).toLocaleString()}</b></span>
                <ChevronRight class="pm-chev" />
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
}
