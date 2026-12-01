// 国家詳細の経済分析パネル（v12）：公表された経済指標・支出面のGDP・物価の内訳・金融政策と利回り曲線・銀行・財政・人口構成
// 画面に出すのは「公表値」と市場価格・推計値。内部の正確な値（真の成長率など）はそのまま出さない。
import { useState } from 'preact/hooks';
import { Banknote, BarChart3, Gauge, Landmark, LineChart, PieChart, Users } from 'lucide-preact';
import { COUNTRY_MAP, RATINGS } from '../../../engine/wx/countries';
import { BUDGET_NAME, CB_FOCUS_NAME, COHORT_LABEL, INFL_PART_NAME, REVENUE_KEYS, SPEND_KEYS, TENOR_LABEL, laborShare, recessionRisk, type InflParts } from '../../../engine/wx/macro';
import { ANALYSTS, ANALYST_COUNTRIES, GUIDE_TEXT, PUB_NAME } from '../../../engine/wx/index';
import { taylor } from '../../../engine/wx/policy';
import type { CountryId, CountryState, PubKey } from '../../../engine/wx/types';
import { game } from '../../store';
import { cls } from '../../format';
import { Empty } from '../../components/common';
import { CountryLink, HBar, pp, relDay, sp, toneOf } from '../../components/wx/util';

/** かんたん表示／くわしく表示（ブラウザに保存） */
export function useDetail(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => { try { return localStorage.getItem('meridian.wxDetail') === '1'; } catch { return false; } });
  return [v, (x: boolean) => { setV(x); try { localStorage.setItem('meridian.wxDetail', x ? '1' : '0'); } catch { /* 保存できない環境 */ } }];
}

const STAGE_LABEL = { prelim: '速報値', revised: '改定値', final: '確定値' } as const;
const PUB_ORDER: PubKey[] = ['gdp', 'cpi', 'core', 'ppi', 'unemp', 'pmi', 'retail', 'tb'];

/** 公表された経済指標（前回値・市場予想・結果・改定） */
export function PubPanel({ c, detail }: { c: CountryState; detail: boolean }) {
  const P = game.wx.w.pub?.[c.id];
  const keys = detail ? PUB_ORDER : (['gdp', 'cpi', 'unemp', 'pmi'] as PubKey[]);
  const day = game.day;
  return (
    <section class="panel span-8">
      <div class="panel-head"><h2><BarChart3 />公表された経済指標</h2><span class="tiny sub">発表値と市場予想・速報値は後日修正されることがあります</span></div>
      {!P || !Object.keys(P.stats).length ? <Empty>最初の発表を待っています（毎月・四半期ごとに発表）。</Empty> : (
        <div class="table-wrap">
          <table class="t wx-pub">
            <thead><tr><th>指標</th><th class="num">結果</th><th class="num">予想</th><th class="num hide-sm">前回</th><th class="hide-sm">発表</th><th class="num">次回予想</th></tr></thead>
            <tbody>
              {keys.map((k) => {
                const s = P.stats[k];
                const nx = P.next[k];
                const nm = PUB_NAME[k];
                const fmt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v.toFixed(1)}${nm.unit}`);
                const sur = s && s.fc !== null ? s.v - s.fc : 0;
                const good = k === 'unemp' || k === 'cpi' || k === 'core' || k === 'ppi' ? -sur : sur;
                return (
                  <tr>
                    <td><div class="small">{nm.name}</div><div class="tiny sub">{nm.freq}{s?.stage && <> ・<span class={cls('tag sm', s.stage === 'final' ? '' : 'gold')}>{STAGE_LABEL[s.stage]}</span>{s.stage !== 'prelim' && s.prelim !== undefined && s.prelim !== s.v && <> 速報 {s.prelim.toFixed(1)}%</>}</>}</div></td>
                    <td class={cls('num', s && s.fc !== null && Math.abs(sur) >= 0.15 ? toneOf(good) : '')}><b>{fmt(s?.v)}</b></td>
                    <td class="num sub">{fmt(s?.fc)}</td>
                    <td class="num sub hide-sm">{fmt(s?.prev)}</td>
                    <td class="tiny sub hide-sm">{s ? relDay(s.d) : '—'}</td>
                    <td class="num small">{nx ? <>{fmt(nx.fc)}<div class="tiny sub">{nx.d >= day ? relDay(nx.d) : ''}</div></> : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p class="tiny mute wx-foot">市場は「予想との差」に反応します。成長率が前回より良くても、予想を下回れば株価が下がることがあります。</p>
    </section>
  );
}

/** 支出面のGDP（需給ギャップへの寄与） */
export function GdpPanel({ c, detail }: { c: CountryState; detail: boolean }) {
  const m = c.mx!;
  const sh = c.shares;
  const parts = [
    { l: '個人消費', v: sh.c * m.cD, s: sh.c, dev: m.cD },
    { l: '設備投資', v: sh.i * m.iD, s: sh.i, dev: m.iD },
    { l: '政府支出', v: sh.g * m.gD, s: sh.g, dev: m.gD },
    { l: '純輸出', v: m.xD, s: sh.x - sh.m, dev: m.xD },
  ];
  const max = Math.max(1, ...parts.map((p) => Math.abs(p.v)), Math.abs(c.gap));
  return (
    <section class="panel span-4">
      <div class="panel-head"><h2><PieChart />GDPの支出内訳</h2><span class="tiny sub">需給ギャップへの寄与（推計）</span></div>
      <div class="panel-body">
        <ul class="wx-bars wx-contrib">
          {parts.map((p) => <li><span class="small">{p.l}<span class="tiny sub"> {(p.s * 100).toFixed(0)}%</span></span><HBar v={p.v} max={max} signed /><span class={cls('num small', toneOf(p.v, 0.05))}>{sp(p.v, 2).replace('%', '')}</span></li>)}
          <li class="sum"><span class="small"><b>需給ギャップ</b></span><HBar v={c.gap} max={max} signed /><span class={cls('num small', toneOf(c.gap, 0.05))}><b>{sp(c.gap, 2)}</b></span></li>
        </ul>
        {detail && (
          <dl class="dl one" style={{ marginTop: 10 }}>
            <div><dt>設備稼働率</dt><dd class={m.util > 85 ? 'down' : m.util < 75 ? 'down' : ''}>{m.util.toFixed(0)}%</dd></div>
            <div><dt>設備の過剰感</dt><dd class={m.kO > 1.5 ? 'down' : ''}>{m.kO > 1.5 ? '過剰' : m.kO < -1.5 ? '不足' : '平常'}（{m.kO.toFixed(1)}）</dd></div>
            <div><dt>家計：生活必需品</dt><dd class={toneOf(m.ess, 0.2)}>{sp(m.ess)}</dd></div>
            <div><dt>家計：娯楽・高額品</dt><dd class={toneOf(m.disc, 0.2)}>{sp(m.disc)}</dd></div>
          </dl>
        )}
        <p class="tiny mute wx-foot">GDP＝個人消費＋設備投資＋政府支出＋輸出−輸入。各項目の潜在水準からの乖離を、GDPに占める割合で重みづけた値です（単位：%ポイント）。</p>
      </div>
    </section>
  );
}

const IP_KEYS: (keyof InflParts)[] = ['exp', 'dem', 'wage', 'energy', 'food', 'imp', 'prod', 'ev'];
/** 物価の内訳・物価指数・インフレ期待 */
export function PricePanel({ c, detail }: { c: CountryState; detail: boolean }) {
  const m = c.mx!;
  const d = COUNTRY_MAP[c.id];
  const P = game.wx.w.pub?.[c.id]?.stats;
  const max = Math.max(0.5, ...IP_KEYS.map((k) => Math.abs(m.ip[k])));
  return (
    <section class="panel span-4">
      <div class="panel-head"><h2><Gauge />物価の内訳</h2><span class="tiny sub">目標 {d.target}% からの押し上げ・押し下げ</span></div>
      <div class="panel-body">
        <ul class="wx-bars wx-contrib">
          {IP_KEYS.filter((k) => detail || Math.abs(m.ip[k]) >= 0.05).map((k) => <li><span class="small">{INFL_PART_NAME[k]}</span><HBar v={m.ip[k]} max={max} signed /><span class={cls('num small', toneOf(-m.ip[k], 0.05))}>{sp(m.ip[k], 2).replace('%', '')}</span></li>)}
        </ul>
        <dl class="dl one" style={{ marginTop: 10 }}>
          <div><dt>消費者物価（公表）</dt><dd>{P?.cpi ? pp(P.cpi.v) : '—'}</dd></div>
          <div><dt>コア（公表）</dt><dd>{P?.core ? pp(P.core.v) : '—'}</dd></div>
          {detail && <div><dt>生産者物価（公表）</dt><dd>{P?.ppi ? pp(P.ppi.v) : '—'}</dd></div>}
          {detail && <div><dt>エネルギー価格指数</dt><dd>{m.energyI.toFixed(1)}</dd></div>}
          {detail && <div><dt>食料価格指数</dt><dd>{m.foodI.toFixed(1)}</dd></div>}
          {detail && <div><dt>賃金指数</dt><dd>{c.wage.toFixed(1)}</dd></div>}
          {detail && <div><dt>物価水準（CPI）</dt><dd>{c.cpi.toFixed(1)}</dd></div>}
          <div><dt>インフレ期待（家計・企業・市場）</dt><dd>{pp(m.eH)}・{pp(m.eF)}・{pp(m.eM)}</dd></div>
          <div><dt>中央銀行の信頼性</dt><dd class={m.cred < 0.4 ? 'down' : ''}>{(m.cred * 100).toFixed(0)}／100</dd></div>
        </dl>
        <p class="tiny mute wx-foot">原油などの値上がりは、物流費・卸売価格を経て数か月かけて消費者物価に届きます。インフレ率が下がっても、物価の水準が下がるとは限りません。</p>
      </div>
    </section>
  );
}

/** 金融政策（会合の織り込み・今後の方針・金利の時間差）と利回り曲線 */
export function PolicyPanel({ c, detail }: { c: CountryState; detail: boolean }) {
  const m = c.mx!;
  const d = COUNTRY_MAP[c.id];
  const yc = m.yc;
  const slope = (yc[4] ?? 0) - (yc[0] ?? 0);
  const shape = slope < -0.1 ? '逆イールド' : slope < 0.4 ? 'フラット' : slope > 2 ? 'スティープ' : '順イールド';
  const pr = m.prob;
  const chans = [
    { l: '政策金利', v: c.rate, s: '即時' },
    { l: '新規貸出金利', v: m.rL, s: '数日〜数週間' },
    { l: '住宅ローン金利', v: m.rH, s: '数週間〜数か月' },
    { l: '設備投資の借入', v: m.rI, s: '数か月' },
    { l: '消費者ローン（体感）', v: m.rC + 1.5, s: '数か月〜1年' },
  ];
  void taylor;
  return (
    <section class="panel span-8">
      <div class="panel-head"><h2><Landmark />金融政策と債券市場</h2><span class="tiny sub">{d.cb.short}・{CB_FOCUS_NAME[m.focus]}</span></div>
      <div class="panel-body wx-policy">
        <div>
          <div class="row between"><span class="small sub">次回会合</span><b class="small">{relDay(c.nextMeeting)}</b></div>
          {pr ? (
            <>
              <div class="wx-prob" role="img" aria-label={`利下げ${(pr.cut * 100).toFixed(0)}%・据え置き${(pr.hold * 100).toFixed(0)}%・利上げ${(pr.hike * 100).toFixed(0)}%`}>
                <i class="cut" style={{ width: `${pr.cut * 100}%` }} /><i class="hold" style={{ width: `${pr.hold * 100}%` }} /><i class="hike" style={{ width: `${pr.hike * 100}%` }} />
              </div>
              <div class="row between tiny"><span class="up">利下げ {(pr.cut * 100).toFixed(0)}%</span><span class="sub">据え置き {(pr.hold * 100).toFixed(0)}%</span><span class="down">利上げ {(pr.hike * 100).toFixed(0)}%</span></div>
              <p class="tiny sub" style={{ marginTop: 4 }}>市場の織り込み：{pr.exp >= 0 ? '+' : ''}{pr.exp.toFixed(2)}%。織り込み済みの変更には市場はあまり反応しません。</p>
            </>
          ) : <p class="tiny sub" style={{ margin: '6px 0' }}>市場の予想は会合の5日前に出ます。</p>}
          <p class="small" style={{ marginTop: 8 }}><span class="sub">前回会合後の方針：</span>{GUIDE_TEXT[m.guide]}</p>
          {detail && (
            <ul class="wx-bars wx-chan" style={{ marginTop: 10 }}>
              {chans.map((x) => <li><span class="small">{x.l}<span class="tiny sub"> {x.s}</span></span><HBar v={Math.max(0, x.v)} max={Math.max(1, ...chans.map((y) => y.v))} color="var(--blue)" /><span class="num small">{pp(x.v, 2)}</span></li>)}
            </ul>
          )}
          {detail && <p class="tiny mute wx-foot">利上げ・利下げは、効く先によって数日〜1年以上の時間差で浸透します。融資基準が厳しいときは浸透が遅れます。</p>}
        </div>
        <div>
          <div class="row between"><span class="small sub">国債の利回り曲線</span><span class={cls('tag sm', slope < -0.1 ? 'neg' : '')}>{shape}</span></div>
          <YieldCurve yc={yc} />
          <div class="row between tiny sub"><span>10年−3か月 <b class={cls('num', toneOf(slope))}>{sp(slope, 2)}</b></span><span>信用スプレッド <b class="num">{pp(m.spread, 2)}</b></span></div>
          <p class="tiny mute wx-foot">逆イールドは景気後退の前に現れやすい形ですが、必ず景気後退になるわけではありません。</p>
        </div>
      </div>
    </section>
  );
}

function YieldCurve({ yc }: { yc: number[] }) {
  const W = 300, H = 120, pl = 30, pr = 6, pt = 8, pb = 18;
  const lo = Math.min(...yc) - 0.4, hi = Math.max(...yc) + 0.4;
  const x = (i: number) => pl + (i / (yc.length - 1)) * (W - pl - pr);
  const y = (v: number) => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb);
  const ticks = [lo, (lo + hi) / 2, hi].map((v) => Math.round(v * 10) / 10);
  return (
    <svg class="wx-yc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`利回り：${yc.map((v, i) => `${TENOR_LABEL[i]} ${v.toFixed(2)}%`).join('、')}`}>
      {ticks.map((t) => <g><line x1={pl} x2={W - pr} y1={y(t)} y2={y(t)} class="grid" /><text x={pl - 4} y={y(t) + 3} class="ax" text-anchor="end">{t.toFixed(1)}</text></g>)}
      <polyline points={yc.map((v, i) => `${x(i)},${y(v)}`).join(' ')} class="line" />
      {yc.map((v, i) => <g><circle cx={x(i)} cy={y(v)} r="2.5" class="dot"><title>{TENOR_LABEL[i]} {v.toFixed(2)}%</title></circle><text x={x(i)} y={H - 4} class="ax" text-anchor="middle">{TENOR_LABEL[i].replace('か月', 'M').replace('年', 'Y')}</text></g>)}
    </svg>
  );
}

/** 銀行 */
export function BankPanel({ c }: { c: CountryState }) {
  const m = c.mx!;
  const stdL = m.std > 1 ? 'かなり厳しい' : m.std > 0.35 ? '厳しい' : m.std < -0.35 ? '緩い' : '平常';
  return (
    <section class="panel span-4">
      <div class="panel-head"><h2><Banknote />銀行と信用</h2></div>
      <div class="panel-body">
        <dl class="dl one">
          <div><dt>不良債権比率</dt><dd class={m.npl > m.nplN + 1.5 ? 'down' : ''}>{pp(m.npl)}<span class="tiny sub">（平常 {pp(m.nplN)}）</span></dd></div>
          <div><dt>自己資本比率</dt><dd class={m.cap < 9.5 ? 'down' : ''}>{pp(m.cap)}</dd></div>
          <div><dt>融資基準</dt><dd class={m.std > 0.35 ? 'down' : m.std < -0.35 ? 'up' : ''}>{stdL}</dd></div>
          <div><dt>信用スプレッド</dt><dd>{pp(m.spread, 2)}</dd></div>
          <div><dt>新規貸出金利</dt><dd>{pp(m.rL, 2)}</dd></div>
          <div><dt>貸出残高（指数）</dt><dd>{m.loans.toFixed(1)}</dd></div>
        </dl>
        <p class="tiny mute wx-foot">景気が悪化すると延滞が増え、銀行は融資を絞ります。融資の縮小は設備投資・住宅購入・消費を弱めます（信用収縮）。</p>
      </div>
    </section>
  );
}

/** 財政（歳入・歳出の内訳）と格付け */
export function BudgetPanel({ c, detail }: { c: CountryState; detail: boolean }) {
  const m = c.mx!;
  const b = m.bud;
  const rev = REVENUE_KEYS.reduce((a, k) => a + b[k], 0), exp = SPEND_KEYS.reduce((a, k) => a + b[k], 0);
  const max = Math.max(rev, exp);
  const RC = ['#5b8def', '#7fd0ff', '#1ec98f', '#9bd96b', '#d1a954'];
  const SC = ['#e07a5f', '#f0a35a', '#a77bff', '#c9925a', '#8892a6', '#d1a954', '#f04a5d'];
  const out = m.outlook > 0 ? 'ネガティブ' : m.outlook < 0 ? 'ポジティブ' : '安定的';
  return (
    <section class="panel span-4">
      <div class="panel-head"><h2><Landmark />財政と格付け</h2><span class="tiny sub">GDP比%</span></div>
      <div class="panel-body">
        <div class="wx-budget">
          <div><span class="tiny sub">歳入 {rev.toFixed(1)}</span><div class="bar-stack" style={{ width: `${rev / max * 100}%` }}>{REVENUE_KEYS.map((k, i) => <i style={{ width: `${b[k] / rev * 100}%`, background: RC[i] }} title={`${BUDGET_NAME[k]} ${b[k].toFixed(1)}`} />)}</div></div>
          <div><span class="tiny sub">歳出 {exp.toFixed(1)}</span><div class="bar-stack" style={{ width: `${exp / max * 100}%` }}>{SPEND_KEYS.map((k, i) => <i style={{ width: `${b[k] / exp * 100}%`, background: SC[i] }} title={`${BUDGET_NAME[k]} ${b[k].toFixed(1)}`} />)}</div></div>
        </div>
        {detail && (
          <div class="lg wx-lg">
            {REVENUE_KEYS.map((k, i) => <span><i style={{ background: RC[i] }} />{BUDGET_NAME[k]} <b class="num">{b[k].toFixed(1)}</b></span>)}
            {SPEND_KEYS.map((k, i) => <span><i style={{ background: SC[i] }} />{BUDGET_NAME[k]} <b class="num">{b[k].toFixed(1)}</b></span>)}
          </div>
        )}
        <dl class="dl one" style={{ marginTop: 8 }}>
          <div><dt>財政収支</dt><dd class={toneOf(c.deficit + 3)}>{sp(c.deficit)}</dd></div>
          <div><dt>政府債務</dt><dd class={c.debt > 150 ? 'down' : ''}>{c.debt.toFixed(0)}%</dd></div>
          <div><dt>利払い（平均利率）</dt><dd>{b.interest.toFixed(1)}%（{pp(m.ir, 2)}）</dd></div>
          <div><dt>国債の格付け</dt><dd><b class="mono">{RATINGS[m.rPub]}</b>・見通し {out}</dd></div>
          <div><dt>次回の格付け審査</dt><dd>{relDay(m.nextReview)}</dd></div>
        </dl>
      </div>
    </section>
  );
}

/** 人口構成（年齢層） */
export function PopPanel({ c }: { c: CountryState }) {
  const m = c.mx!;
  const tot = m.coh.reduce((a, b) => a + b, 0);
  const max = Math.max(...m.coh);
  const old = m.coh[4] / tot;
  return (
    <section class="panel span-4">
      <div class="panel-head"><h2><Users />人口構成</h2><span class="tiny sub">年1回更新</span></div>
      <div class="panel-body">
        <ul class="wx-pyr">
          {[...m.coh].map((v, i) => ({ v, i })).reverse().map(({ v, i }) => (
            <li><span class="small">{COHORT_LABEL[i]}</span><span class="wx-pyr-bar"><i style={{ width: `${v / max * 100}%` }} /></span><span class="num small">{(v / tot * 100).toFixed(1)}%</span></li>
          ))}
        </ul>
        <dl class="dl one" style={{ marginTop: 8 }}>
          <div><dt>労働力人口の割合</dt><dd>{(laborShare(m) * 100).toFixed(1)}%</dd></div>
          <div><dt>労働力人口の伸び</dt><dd class={toneOf(m.lfG, 0.05)}>{sp(m.lfG, 2)}/年</dd></div>
          <div><dt>高齢化率（65歳以上）</dt><dd class={old > 0.25 ? 'down' : ''}>{(old * 100).toFixed(1)}%</dd></div>
        </dl>
        <p class="tiny mute wx-foot">高齢化が進むと社会保障・医療費が増え、労働力の伸びが鈍って潜在成長率が下がります。</p>
      </div>
    </section>
  );
}

/** 景気後退の確率（公開情報から） */
export function riskOf(c: CountryState) {
  const P = game.wx.w.pub?.[c.id];
  const pmi = P?.stats.pmi?.v ?? c.pmi;
  const u = P?.log.filter((x) => x.k === 'unemp').map((x) => x.v) ?? [];
  return recessionRisk(c, c.mx!, pmi, u.length >= 4 ? u[0] - u[3] : 0);
}

export function DetailToggle({ detail, set }: { detail: boolean; set: (v: boolean) => void }) {
  return (
    <div class="seg" role="group" aria-label="表示の詳しさ">
      <button class={cls(!detail && 'on')} aria-pressed={!detail} onClick={() => set(false)}>かんたん</button>
      <button class={cls(detail && 'on')} aria-pressed={detail} onClick={() => set(true)}>くわしく</button>
    </div>
  );
}

export { LineChart };

/** 経済見通し：架空の金融機関・研究所のアナリストの予想（公表情報だけを使う。外れることがある） */
export function OutlookPanel() {
  const w = game.wx.w;
  const [cid, setCid] = useState<CountryId>('armelia');
  const as = w.analysts ?? [];
  const rows = as.map((a) => ({ a, def: ANALYSTS.find((x) => x.id === a.id)!, fc: a.fc[cid] })).filter((x) => x.fc);
  const med = (k: 'g' | 'i' | 'r' | 'risk') => { const v = rows.map((x) => x.fc![k]).sort((p, q) => p - q); return v.length ? v[Math.floor(v.length / 2)] : null; };
  return (
    <section class="panel span-8">
      <div class="panel-head"><h2><LineChart />経済見通し（1年後）</h2><span class="tiny sub">アナリストの予想・公表情報のみに基づく</span></div>
      <div class="panel-body" style={{ paddingBottom: 0 }}>
        <div class="chips">{ANALYST_COUNTRIES.map((id) => <button class={cls('chip', cid === id && 'on')} aria-pressed={cid === id} onClick={() => setCid(id)}>{COUNTRY_MAP[id].short}</button>)}</div>
      </div>
      {!rows.length ? <Empty>最初の見通しは、GDPと物価が発表された翌月に出ます。</Empty> : (
        <div class="table-wrap">
          <table class="t">
            <thead><tr><th>機関</th><th class="num">成長率</th><th class="num">物価</th><th class="num">政策金利</th><th class="num">景気後退</th><th class="num hide-sm">過去の誤差</th></tr></thead>
            <tbody>
              {rows.map(({ a, def, fc }) => (
                <tr>
                  <td><div class="small">{def.name}</div><div class="tiny sub">{def.style}</div></td>
                  <td class={cls('num', toneOf(fc!.g - 1))}>{sp(fc!.g)}</td>
                  <td class="num">{pp(fc!.i)}</td>
                  <td class="num">{pp(fc!.r, 2)}</td>
                  <td class={cls('num', fc!.risk > 0.4 ? 'down' : '')}>{(fc!.risk * 100).toFixed(0)}%</td>
                  <td class="num sub hide-sm">{a.err.n ? `±${(a.err.g / a.err.n).toFixed(1)}` : '—'}</td>
                </tr>
              ))}
              <tr class="sum"><td><b class="small">中央値</b></td><td class="num"><b>{sp(med('g') ?? 0)}</b></td><td class="num"><b>{pp(med('i') ?? 0)}</b></td><td class="num"><b>{pp(med('r') ?? 0, 2)}</b></td><td class="num"><b>{((med('risk') ?? 0) * 100).toFixed(0)}%</b></td><td class="hide-sm" /></tr>
            </tbody>
          </table>
        </div>
      )}
      <p class="tiny mute wx-foot">予想は発表済みの統計と市場の価格から作られ、外れることがあります。「過去の誤差」は1年前の成長率の予想と、その後の発表値との差の平均です。</p>
    </section>
  );
}

/** 主要国の景気後退リスク（利回り曲線・景況指数・信用スプレッド・失業率から） */
export function RiskPanel({ ids }: { ids: CountryId[] }) {
  const list = ids.map((id) => game.wx.country(id)).filter((c) => c.mx).map((c) => ({ c, r: riskOf(c), slope: (c.mx!.yc[4] ?? 0) - (c.mx!.yc[0] ?? 0) })).sort((a, b) => b.r - a.r);
  return (
    <section class="panel span-4">
      <div class="panel-head"><h2><Gauge />景気後退リスク</h2><span class="tiny sub">今後1年の目安</span></div>
      <ul class="wx-bars wx-risk" style={{ padding: '8px 14px' }}>
        {list.map(({ c, r, slope }) => (
          <li><CountryLink id={c.id} /><HBar v={r} max={1} color={r > 0.4 ? 'var(--down)' : 'var(--gold)'} /><span class="num small">{(r * 100).toFixed(0)}%{slope < -0.1 && <span class="tag sm neg" style={{ marginLeft: 4 }}>逆イールド</span>}</span></li>
        ))}
      </ul>
      <p class="tiny mute wx-foot">確率は公開情報から機械的に計算した目安です。景気後退の時期は誰にも正確には分かりません。</p>
    </section>
  );
}
