// 競馬：出馬表（競馬新聞風）・展望・オッズ・結果
import { useState } from 'preact/hooks';
import { game, hrefOf, navigate } from '../../store';
import { Empty, isMobile } from '../../components/common';
import { cls, yen } from '../../format';
import { BET_NAME, CLASS_INFO, COATS, COURSES, GOING_NAME, GROWTH_NAME, SEX_NAME, STYLE_NAME, SURF_NAME, type BetType } from '../../../engine/racing/data';
import { distApt, grade, statsOf } from '../../../engine/racing/horses';
import { l3Label, timeLabel, type Entry, type Race, type Run } from '../../../engine/racing';
import { BetPanel } from './BetPanel';
import { ResultView } from './Results';
import { Frame, Grade, Mark, Radar, Section, condLine, condText, dayShort, horseHref, postClock, raceTitle, rs, statusOf, surfDist, untilLabel, wxLabel } from './parts';

type Tab = 'card' | 'bet' | 'odds' | 'preview' | 'result';
const REPORTERS = ['本紙・柏木', '研究・三浦', 'TM・岸'];

function pickDefault(): Race | undefined {
  const R = rs();
  const open = R.st.races.filter((r) => r.st === 1 && !R.closed(r)).sort((a, b) => a.day * 8 + a.post - (b.day * 8 + b.post));
  return open[0] ?? R.st.races.filter((r) => r.st === 3).sort((a, b) => b.day * 8 + b.post - (a.day * 8 + a.post))[0];
}

export function RaceCardPage({ id, tab: tab0 }: { id?: number; tab: Tab }) {
  const R = rs();
  const r = id !== undefined ? R.race(id) : pickDefault();
  const [tab, setTab] = useState<Tab | null>(null);
  if (!r) return <Empty>レースが見つかりません。保存期間（3週間）を過ぎたレースは表示できません。<br /><a class="btn" href={hrefOf('/racing')}>開催一覧へ</a></Empty>;
  const cur: Tab = tab ?? (tab0 === 'card' && r.st === 3 ? 'result' : tab0);
  const s = statusOf(r);
  const same = R.racesOn(r.day);
  const go = (t: Tab) => { setTab(t); };
  return (
    <div class="stack">
      <header class="rc-race-head">
        <div class="rc-rh-no"><span>{COURSES[r.c].short}</span><b>{r.no}</b><span>R</span></div>
        <div class="rc-rh-main">
          <div class="row wrap" style={{ gap: 8 }}><Grade c={r.cls} /><h1>{r.nm}</h1><span class={cls('rc-st', s.k)}>{s.k === 'open' ? `発売中・${untilLabel(r)}` : s.t}</span></div>
          <div class="rc-rh-meta">
            <span>{dayShort(r.day)} {postClock(r.post)}発走</span>
            <span><b>{surfDist(r)}</b>（{COURSES[r.c].dir === 'L' ? '左' : '右'}回り）</span>
            <span>{wxLabel(r)}</span>
            <span>{condLine(r)}</span>
            <span>1着賞金 {yen(r.prize)}</span>
            {r.e && <span>{r.e.length}頭</span>}
          </div>
        </div>
        <div class="rc-rh-nav">
          {same.map((x) => <a href={hrefOf(`/racing/race/${x.id}`)} class={cls(x.id === r.id && 'on', x.st === 3 && 'done')} aria-label={`${x.no}R`}>{x.no}</a>)}
        </div>
      </header>
      <div class="tabs rc-tabs" role="tablist">
        <button class={cls(cur === 'card' && 'on')} onClick={() => go('card')}>出馬表</button>
        {r.st === 1 && <button class={cls(cur === 'bet' && 'on')} onClick={() => go('bet')}>馬券購入</button>}
        {r.e && <button class={cls(cur === 'odds' && 'on')} onClick={() => go('odds')}>{r.st === 3 ? '確定オッズ' : 'オッズ'}</button>}
        {r.e && <button class={cls(cur === 'preview' && 'on')} onClick={() => go('preview')}>記者の展望</button>}
        {r.st === 3 && <button class={cls(cur === 'result' && 'on')} onClick={() => go('result')}>結果・払戻</button>}
        <button onClick={() => navigate(`/racing/watch/${r.id}`)}>観戦 ▶</button>
      </div>
      {!r.e ? <Empty>出馬表は発走の{3}日前（大レースは5日前）に確定します。<br />{COURSES[r.c].name}・{surfDist(r)}・{condLine(r)}</Empty>
        : cur === 'card' ? <CardTable r={r} />
        : cur === 'bet' ? (r.st === 1 ? <BetPanel r={r} /> : <Empty>このレースの発売は終了しました。</Empty>)
        : cur === 'odds' ? <OddsView r={r} />
        : cur === 'preview' ? <Preview r={r} />
        : <ResultView r={r} />}
    </div>
  );
}

function RunCell({ x }: { x?: Run }) {
  if (!x) return <div class="rc-run empty" />;
  if (!x.o) return <div class="rc-run scr"><div class="top">{dayShort(x.d)} {COURSES[x.c].short}</div><div class="nm">{x.nm}</div><div class="res">取消・除外</div></div>;
  return (
    <div class={cls('rc-run', x.o === 1 ? 'o1' : x.o <= 3 ? 'o3' : '')}>
      <div class="top">{dayShort(x.d)} {COURSES[x.c].short}{x.cl === 'g1' || x.cl === 'g2' || x.cl === 'g3' || x.cl === 'intl' || x.cl === 'gp' ? ` ${CLASS_INFO[x.cl].short}` : ''}</div>
      <div class="nm">{x.nm}</div>
      <div class="res"><b>{x.o}</b>着<span>/{x.f}頭 {x.p}人</span></div>
      <div class="tm mono">{SURF_NAME[x.s].slice(0, 1)}{x.ds} {timeLabel(x.t)}</div>
      <div class="tm mono">{GOING_NAME[x.g]} 上{l3Label(x.l3)} {x.m && x.o === 1 ? x.m.replace('-', '差') : x.m}</div>
    </div>
  );
}

function aptRow(r: Race, e: Entry) {
  const h = rs().horse(e.h);
  if (!h) return { d: '-', s: '-', g: '-' };
  return { d: grade(distApt(h, r.ds)), s: grade(r.s === 'T' ? h.turf : h.dirt), g: grade(h.heavy) };
}

export function CardTable({ r }: { r: Race }) {
  const R = rs();
  const e = r.e!;
  const odds = R.winOdds(r), pop = R.popularity(r);
  const mob = isMobile.value;
  if (mob) return <CardMobile r={r} odds={odds} pop={pop} />;
  return (
    <div class="panel rc-paper">
      <div class="rc-paper-head">
        <span class="t">出馬表</span>
        <span class="sub">{COURSES[r.c].name}　{surfDist(r)}　{wxLabel(r)}</span>
        <span class="note">印は記者の予想（不確実な分析です）</span>
      </div>
      <div class="table-wrap">
        <table class="rc-card">
          <thead>
            <tr>
              <th>枠</th><th>馬番</th>
              {REPORTERS.map((n) => <th class="mk" title={n}>{n.split('・')[0]}</th>)}
              <th class="nm">馬名・性齢・厩舎</th><th>騎手<br />斤量</th><th>馬体重</th><th>脚質<br />調子</th><th>適性<br />距/馬/重</th>
              <th class="runs">前走 → 5走前</th><th>単勝<br />人気</th><th>能力</th>
            </tr>
          </thead>
          <tbody>
            {e.map((x, i) => {
              const h = R.horse(x.h);
              const j = R.jockey(x.j);
              const c = condText(h?.cond ?? 0);
              const a = aptRow(r, x);
              const st = h ? statsOf(h, r.day) : [0, 0, 0, 0, 0, 0, 0];
              return (
                <tr class={cls(x.sc && 'scr')}>
                  <td class="fr" style={{ background: `var(--rc-f${x.f})` }}><Frame f={x.f} /></td>
                  <td class="no">{x.no}</td>
                  {[0, 1, 2].map((k) => <td class="mk"><Mark m={r.mk?.[k]?.[i] ?? 0} /></td>)}
                  <td class="nm">
                    <a href={horseHref(x.h)} class="hn">{x.n}</a>{h?.foreign && <span class="rc-foreign">{h.foreign}</span>}
                    <div class="s">{SEX_NAME[x.sx]}{x.a}・{h ? COATS[h.coat].name : ''}・{h ? R.stableName(h.st) : ''}・{h ? GROWTH_NAME[h.gr] : ''}</div>
                    <div class="s">{h ? `${h.n[0]}戦${h.n[1]}勝 [${h.n[1]}-${h.n[2]}-${h.n[3]}-${h.n[0] - h.n[1] - h.n[2] - h.n[3]}] ${yen(h.earn)}` : ''}</div>
                  </td>
                  <td>{j?.name.split(' ')[0]}{h && h.jk !== x.j && <span class="rc-chg">替</span>}<div class="mono">{x.w.toFixed(1)}</div></td>
                  <td class="mono">{x.bw}<div class={cls('s', x.bd > 0 ? 'plus' : x.bd < 0 ? 'minus' : '')}>{x.bd > 0 ? `+${x.bd}` : x.bd}</div></td>
                  <td><span class={cls('rc-style', `s${x.sy}`)}>{STYLE_NAME[x.sy]}</span><div class={cls('rc-cond', c.k)}>{c.a}{c.t}</div></td>
                  <td class="apt"><span class={`g ${a.d}`}>{a.d}</span><span class={`g ${a.s}`}>{a.s}</span><span class={`g ${a.g}`}>{a.g}</span></td>
                  <td class="runs"><div class="rc-runs">{[0, 1, 2, 3, 4].map((k) => <RunCell x={h?.rec.filter((q) => q.r !== r.id)[k]} />)}</div></td>
                  <td class="od">{x.sc ? <span class="rc-scr">{x.sc === 1 ? '取消' : '除外'}</span> : <><b class={cls('mono', pop[i] === 1 && 'p1', pop[i] <= 3 && 'p3')}>{odds[i].toFixed(1)}</b><div class="s">{pop[i]}人気</div></>}</td>
                  <td class="rd"><Radar v={st} size={58} label={false} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p class="rc-paper-foot">※オッズは{r.st === 3 ? '確定オッズ' : '発売中の参考オッズで、締め切りまで変動します'}。能力（速・持・加・瞬・力・精・安）は現在の推定値。適性は距離・{SURF_NAME[r.s]}・道悪をS〜Fで表示。</p>
    </div>
  );
}

function CardMobile({ r, odds, pop }: { r: Race; odds: number[]; pop: number[] }) {
  const R = rs();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div class="rc-mcards">
      <p class="tiny sub">印は記者3人の予想（不確実な分析）。タップで近走と能力を表示。</p>
      {r.e!.map((x, i) => {
        const h = R.horse(x.h);
        const j = R.jockey(x.j);
        const c = condText(h?.cond ?? 0);
        const a = aptRow(r, x);
        const isOpen = open === i;
        return (
          <div class={cls('rc-mcard', x.sc && 'scr')}>
            <button class="rc-mcard-main" onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen}>
              <span class="fr" style={{ background: `var(--rc-f${x.f})` }}><Frame f={x.f} no={x.no} /></span>
              <span class="body">
                <span class="l1"><b>{x.n}</b> <span class="sub">{SEX_NAME[x.sx]}{x.a}</span></span>
                <span class="l2">{j?.name.split(' ')[0]} {x.w.toFixed(1)}kg・{x.bw}({x.bd > 0 ? '+' : ''}{x.bd})・<span class={cls('rc-style', `s${x.sy}`)}>{STYLE_NAME[x.sy]}</span> <span class={cls('rc-cond', c.k)}>{c.a}</span></span>
                <span class="l3">{[0, 1, 2].map((k) => <Mark m={r.mk?.[k]?.[i] ?? 0} />)} 適性 距{a.d}・馬{a.s}・重{a.g}</span>
              </span>
              <span class="od">{x.sc ? <span class="rc-scr">{x.sc === 1 ? '取消' : '除外'}</span> : <><b class={cls('mono', pop[i] === 1 && 'p1')}>{odds[i].toFixed(1)}</b><span class="s">{pop[i]}人気</span></>}</span>
            </button>
            {isOpen && h && (
              <div class="rc-mcard-more">
                <div class="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                  <Radar v={statsOf(h, r.day)} size={110} />
                  <div class="grow small">
                    <div>{R.stableName(h.st)}・{COATS[h.coat].name}・{GROWTH_NAME[h.gr]}</div>
                    <div>{h.n[0]}戦{h.n[1]}勝 獲得{yen(h.earn)}</div>
                    <div>得意距離 {h.dBest}m前後</div>
                    <a class="btn sm" href={horseHref(h.id)} style={{ marginTop: 6 }}>競走馬データ</a>
                  </div>
                </div>
                <div class="rc-runs m">{[0, 1, 2].map((k) => <RunCell x={h.rec.filter((q) => q.r !== r.id)[k]} />)}</div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Preview({ r }: { r: Race }) {
  const e = r.e!;
  const R = rs();
  const pop = R.popularity(r);
  return (
    <div class="grid g-12">
      <div class="span-7">
        <Section title="記者の展望" paper>
          <div class="rc-memo">
            {(r.memo ?? []).map((m) => <p>{m}</p>)}
          </div>
          <p class="rc-disclaimer">※記者の印・コメントは公開情報からの<strong>不確実な分析</strong>です。的中を保証するものではありません。レース結果は発走時に決まり、調子の急変・展開・不利などで大きく変わります。</p>
        </Section>
      </div>
      <div class="span-5">
        <Section title="記者の印">
          <table class="t rc-mk-t">
            <thead><tr><th>馬</th>{REPORTERS.map((n) => <th class="c">{n}</th>)}<th class="num">人気</th></tr></thead>
            <tbody>
              {e.map((x, i) => (
                <tr class={cls(x.sc && 'scr')}>
                  <td><Frame f={x.f} no={x.no} size="sm" /> {x.n}</td>
                  {[0, 1, 2].map((k) => <td class="c"><Mark m={r.mk?.[k]?.[i] ?? 0} /></td>)}
                  <td class="num">{x.sc ? '—' : pop[i]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>
    </div>
  );
}

const ODDS_TYPES: BetType[] = ['qui', 'wid', 'exa', 'trio', 'tri', 'wak'];
function OddsView({ r }: { r: Race }) {
  const R = rs();
  const [t, setT] = useState<BetType>('qui');
  const odds = R.winOdds(r), pop = R.popularity(r), plc = R.placeRange(r);
  const e = r.e!;
  const exotic = r.st !== 3 ? R.topCombos(r, t, 30) : [];
  return (
    <div class="grid g-12">
      <div class="span-6">
        <Section title={r.st === 3 ? '確定オッズ（単勝・複勝）' : '単勝・複勝オッズ（参考）'}>
          <table class="t">
            <thead><tr><th>馬</th><th class="num">単勝</th><th class="num">複勝</th><th class="num">人気</th></tr></thead>
            <tbody>
              {e.map((x, i) => (
                <tr class={cls(x.sc && 'scr')}>
                  <td><Frame f={x.f} no={x.no} size="sm" /> {x.n}</td>
                  <td class="num">{x.sc ? '取消' : odds[i].toFixed(1)}</td>
                  <td class="num">{x.sc || !plc[i][0] ? '—' : `${plc[i][0].toFixed(1)}–${plc[i][1].toFixed(1)}`}</td>
                  <td class="num">{x.sc ? '—' : pop[i]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p class="tiny sub" style={{ marginTop: 6 }}>パリミュチュエル方式：売上から控除率（単勝・複勝20%）を引いた額を的中票数で分配します。プレイヤーの票も含みます。</p>
        </Section>
      </div>
      <div class="span-6">
        <Section title="組み合わせの人気順" right={<div class="seg">{ODDS_TYPES.map((k) => <button class={cls(t === k && 'on')} onClick={() => setT(k)}>{BET_NAME[k]}</button>)}</div>}>
          {r.st === 3 ? <p class="sub small">確定後は「結果・払戻」で払戻金を確認できます。</p> : (
            <ol class="rc-combos">
              {exotic.map((c, k) => <li><span class="k mono">{k + 1}</span><span class="c mono">{c.k.replace(/-/g, BET_NAME[t] === '馬単' || BET_NAME[t] === '三連単' ? '→' : '-')}</span><span class="o mono">{c.o.toFixed(1)}倍</span></li>)}
            </ol>
          )}
        </Section>
      </div>
    </div>
  );
}
void raceTitle; void game;
