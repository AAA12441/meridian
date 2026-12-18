// 国家運営：戦争の画面（v37）。地図が主役。戦線を選ぶと、同じ画面の中で担当部隊・補給・増援・指揮の方針を扱う。
// 戦況の値は攻撃側基準で保存されている。この画面では warview.ts が自国の側に直した値だけを使う（防衛側は符号を反転）
import { useEffect, useState } from 'preact/hooks';
import { AlertTriangle, X } from 'lucide-preact';
import { provName } from '../../../engine/nation/data';
import { TUNE } from '../../../engine/nation/content';
import { N, activeWars, cdLeft, leaderOf, sideOf } from '../../../engine/nation/core';
import { GOAL_NAME, STANCE_NAME, emptyTerms, peaceWill, proposePeace, separatePeace, validateTerms } from '../../../engine/nation/war';
import { joinAlly, mediate } from '../../../engine/nation/diplomacy';
import { warView } from '../../../engine/nation/view';
import { STAND_NAME, STAND_MARK, currentWar, endSummary, frontViews, nextMonth, viewSign, warReport, type FrontView } from '../../../engine/nation/warview';
import { THEATER_NAME, armOf, coastal, theaterW } from '../../../engine/nation/arms/force';
import { ROLES } from '../../../engine/nation/arms/catalog';
import { reserveOf } from '../../../engine/nation/arms/prod';
import type { PeaceTerms, War, WarStance } from '../../../engine/nation/types';
import { cls } from '../../format';
import { act, nrev, sim } from '../nstore';
import { go, href } from '../Shell';
import { Bar, Flag, Lines, Mark, NModal, Stat, money, people, ymText } from '../parts';
import { WAR_MAP_MODES, WarMap, type WarMapMode } from '../WarMap';

const MOB = ['平時', '部分動員', '総動員'];
const STANCES: WarStance[] = ['defend', 'hold', 'push', 'ceasefire'];
const STANCE_NOTE: Record<WarStance, string> = { defend: '損失と戦費を抑える。前線は進みにくい', hold: '標準', push: '前線を進めやすいが、損失・戦費・燃料と弾薬の消費が増える', ceasefire: '戦闘を最小にして交渉を優先する（相手が応じやすくなるわけではありません）' };
const TABS: [string, string][] = [['ov', '概要'], ['front', '戦線・部隊'], ['supply', '補給・生産'], ['log', '戦闘報告'], ['peace', '停戦・講和']];
/** 画面を閉じても残す：選んだ戦線・地域・地図の表示（戦争ごと） */
const KEEP = new Map<number, { front: string | null; prov: number | null; mode: WarMapMode }>();
export const qty = (v: number) => (v <= 0 ? '0' : v < 1 ? '1未満' : v >= 100 ? Math.round(v).toLocaleString('ja-JP') : v >= 10 ? v.toFixed(0) : (Math.round(v * 10) / 10).toString());
const sgn = (v: number, d = 0) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(d)}`;

export function WarPage({ id, tab }: { id?: string; tab?: string }) {
  nrev.value;
  const s = sim!.s, me = s.player;
  const mineActive = activeWars(s).filter((w) => sideOf(w, me));
  const wid = id !== undefined && /^\d+$/.test(id) ? Number(id) : null;
  const picked = wid !== null ? s.wars.find((x) => x.id === wid) ?? null : null;
  const w = picked ?? currentWar(s);
  // 選んだ戦争を覚える（自国が参加していて続いているものだけ）
  useEffect(() => { if (w && w.end === null && sideOf(w, me) && s.ui?.war !== w.id) sim!.pickWar(w.id); }, [w?.id]);
  const bad = id !== undefined && !picked;
  if (!w) return <NoWar bad={bad} />;
  return (
    <div class="nwarpage">
      {bad && <p class="nnote" role="status">指定された戦争は見つかりませんでした（古いリンクの可能性があります）。いま参加している戦争を表示しています。</p>}
      {mineActive.length > 1 && <div class="nwar-switch" role="group" aria-label="戦争の切り替え">{mineActive.map((x) => <a class={cls('chip', x.id === w.id && 'on')} aria-current={x.id === w.id ? 'true' : undefined} href={href(`war/${x.id}`)}>{x.name}{x.truce !== null ? '（停戦中）' : ''}</a>)}</div>}
      {w.end !== null ? <Result w={w} /> : sideOf(w, me) ? <MyWar w={w} tab={TABS.some((t) => t[0] === tab) ? tab! : 'ov'} /> : <Outside w={w} />}
    </div>
  );
}

function NoWar({ bad }: { bad: boolean }) {
  nrev.value;
  const s = sim!.s, me = s.player;
  const past = s.wars.filter((w) => w.end !== null && w.sides.some((x) => x.id === me));
  const others = activeWars(s);
  return (
    <div class="ngrid">
      <section class="panel ncol-12"><div class="panel-head"><h2>戦争</h2></div><div class="panel-body">
        {bad && <p class="nnote" role="status">指定された戦争は見つかりませんでした（古いリンクの可能性があります）。</p>}
        <p>いま参加している戦争はありません。</p>
        <div class="row wrap" style={{ gap: 8 }}><a class="btn sm" href={href('home')}>司令部へ</a><a class="btn sm" href={href('arms')}>軍備を整える</a><a class="btn sm" href={href('dip')}>外交を開く</a></div>
      </div></section>
      {past.length > 0 && <section class="panel ncol-6"><div class="panel-head"><h2>自国が参加した戦争</h2></div><div class="panel-body">{past.slice(-8).reverse().map((w) => <a class="nwarcard" href={href(`war/${w.id}`)}><b>{w.name}</b><span>{ymText(w.start)} 〜 {ymText(w.end!)}</span><span>{w.endKind}</span><span class="btn sm">結果を見る</span></a>)}</div></section>}
      {others.length > 0 && <section class="panel ncol-6"><div class="panel-head"><h2>世界で続いている戦争</h2></div><div class="panel-body">{others.map((w) => <a class="nwarcard" href={href(`war/${w.id}`)}><b>{w.name}</b><span>{s.m - w.start}か月目{w.truce !== null ? '・停戦中' : ''}</span><span class="btn sm">見る</span></a>)}</div></section>}
    </div>
  );
}

/** 優劣の7段階の帯（自国から見た側。色だけでなく名前と記号を出す） */
function StandBar({ lv, left, right }: { lv: number; left: string; right: string }) {
  nrev.value;
  return (
    <div class="nstand" role="img" aria-label={`優劣：${STAND_NAME[lv + 3]}`}>
      <span class="nstand-e">{left}</span>
      <div class="nstand-b">{STAND_NAME.map((nm, i) => <i class={cls(`s${i}`, i === lv + 3 && 'on')} title={nm} />)}</div>
      <span class="nstand-e">{right}</span>
      <b class="nstand-l" data-testid="war-stand">{STAND_MARK[lv + 3]} {STAND_NAME[lv + 3]}</b>
    </div>
  );
}

function Header({ w }: { w: War }) {
  nrev.value;
  const s = sim!.s, me = s.player, r = warReport(s, w, me);
  const mine = r.mine, st = sideOf(w, me);
  return (
    <section class="panel nwar-head">
      <div class="panel-head">
        <h2>{w.name}</h2>
        <div class="row wrap" style={{ gap: 6 }}>
          <span class={`ntag ${w.end !== null ? '' : w.truce !== null ? 'wait' : 'neg'}`}>{w.end !== null ? `終結：${w.endKind}` : w.truce !== null ? `停戦中（あと${r.truceLeft}か月）` : '戦闘中'}</span>
          {st && <span class="ntag">{st.side === 'atk' ? '攻撃側' : '防衛側'}として参加</span>}
          <span class="tiny sub">{r.months}か月目・目的：{GOAL_NAME[w.goal]}{w.target !== null && `（${provName(w.target)}）`}</span>
        </div>
      </div>
      <div class="panel-body">
        <StandBar lv={r.stand.lv} left={mine ? '劣勢' : '防衛側が優勢'} right={mine ? '優勢' : '攻撃側が優勢'} />
        <div class="nwar-score">
          <div><span class="nstat-k">戦況スコア（{mine ? '自国から見た値' : '攻撃側から見た値'}）</span><b class="num nwar-big" data-testid="war-score">{sgn(r.score)}</b></div>
          <div><span class="nstat-k">前月との差</span><b class={cls('num nwar-big', r.delta !== null && r.delta > 0.5 && 'up', r.delta !== null && r.delta < -0.5 && 'down')} data-testid="war-delta">{r.delta === null ? '比較なし' : `${r.delta > 0.5 ? '▲ ' : r.delta < -0.5 ? '▼ ' : ''}${sgn(r.delta)}`}</b></div>
          <p class="tiny sub">−100〜+100。相手より有利なほど大きくなります。<b>勝つ確率ではありません。</b>±25 ごとに地域の占領が進み、±80 で首都が危うくなります。</p>
        </div>
        {r.causes.length > 0 && <div class="nwar-causes"><h3 class="nh3">{r.delta === null ? '今月の状況' : '前月から変わった主な理由'}</h3><ul>{r.causes.map((c) => <li class={c.tone}><span aria-hidden="true">{c.tone === 'pos' ? '＋' : c.tone === 'neg' ? '−' : '・'}</span>{c.t}</li>)}</ul></div>}
        {r.warns.length > 0 && <div class="nwar-warns" role="status">{r.warns.slice(0, 3).map((x) => <div class={`nwarn lv${x.lv}`}><AlertTriangle aria-hidden="true" /><span>{x.t}</span><a class="btn sm" href={href(x.go === 'front' ? `war/${w.id}/front` : x.go === 'supply' ? `war/${w.id}/supply` : x.go === 'peace' ? `war/${w.id}/peace` : x.go)}>{x.act}</a></div>)}</div>}
      </div>
    </section>
  );
}

function MyWar({ w, tab }: { w: War; tab: string }) {
  nrev.value;
  const s = sim!.s, me = s.player;
  const fronts = frontViews(s, w, me);
  const keep = KEEP.get(w.id) ?? { front: null, prov: null, mode: 'war' as WarMapMode };
  const [sel, setSelRaw] = useState(keep);
  const [sheet, setSheet] = useState(false);
  useEffect(() => { setSelRaw(KEEP.get(w.id) ?? { front: null, prov: null, mode: 'war' }); }, [w.id]);
  const setSel = (p: Partial<typeof keep>) => { const v = { ...sel, ...p }; KEEP.set(w.id, v); setSelRaw(v); };
  const front = fronts.find((f) => f.e === sel.front) ?? null;
  const pickFront = (e: string) => { setSel({ front: e, prov: fronts.find((f) => f.e === e)?.prov ?? null }); setSheet(true); };
  const pickProv = (p: number | null) => { if (p === null) { setSel({ prov: null }); return; } const f = fronts.find((x) => x.prov === p); setSel({ prov: p, front: f ? f.e : sel.front }); setSheet(true); };
  const showMap = tab === 'ov' || tab === 'front';
  return (
    <>
      <Header w={w} />
      <nav class="ntabs" aria-label="戦争の画面の切り替え">{TABS.map(([k, t]) => <a class={cls(tab === k && 'on')} aria-current={tab === k ? 'page' : undefined} href={href(`war/${w.id}/${k}`)}>{t}</a>)}</nav>
      {showMap && <div class="nwar-main">
        <section class="panel nwar-map">
          <div class="panel-head"><h2>戦況の地図</h2><div class="seg sm" role="group" aria-label="地図の表示">{WAR_MAP_MODES.map((m) => <button class={sel.mode === m.k ? 'on' : ''} aria-pressed={sel.mode === m.k} onClick={() => setSel({ mode: m.k })}>{m.name}</button>)}</div></div>
          <div class="panel-body">
            <WarMap s={s} w={w} me={me} mode={sel.mode} fronts={fronts} selFront={sel.front} selProv={sel.prov} onFront={pickFront} onProv={pickProv} />
            <div class="nfront-chips" role="group" aria-label="戦線を選ぶ">{fronts.map((f) => <button class={cls('chip', sel.front === f.e && 'on')} aria-pressed={sel.front === f.e} onClick={() => pickFront(f.e)}><Flag n={N(s, f.e)} size={13} /> 対{N(s, f.e).name}・配分 {(f.sh * 100).toFixed(0)}%・{STANCE_NAME[f.st]}</button>)}</div>
          </div>
        </section>
        <aside class={cls('nwar-side', sheet && (front || sel.prov !== null) && 'open')} aria-label="選んだ戦線と地域">
          <button class="icon-btn nwar-side-x" onClick={() => setSheet(false)} aria-label="パネルを閉じる（地図の位置と選択は残ります）"><X /></button>
          {front ? <FrontPanel w={w} f={front} total={fronts.reduce((a, x) => a + x.sh, 0)} /> : tab === 'front' ? <section class="panel"><div class="panel-body"><p class="small sub">地図の ◆ か、下の一覧から戦線を選ぶと、担当する部隊・補給・増援・指揮の方針がここに出ます。</p></div></section> : null}
          {sel.prov !== null && <ProvInfo p={sel.prov} />}
          {tab === 'ov' && <Outlook w={w} />}
        </aside>
      </div>}
      {tab === 'front' && <WholeStance w={w} />}
      {tab === 'ov' && <Sides w={w} />}
      {tab === 'supply' && <Supply w={w} />}
      {tab === 'log' && <Log w={w} />}
      {tab === 'peace' && <Peace w={w} />}
    </>
  );
}

function ProvInfo({ p }: { p: number }) {
  nrev.value;
  const s = sim!.s;
  const occ = s.ctrl[p] !== s.owner[p], disp = s.disputes.filter((d) => d.prov === p);
  return (
    <section class="panel nprov"><div class="panel-head"><h2>{provName(p)}</h2></div><div class="panel-body">
      <dl class="nkv">
        <div><dt>領有（法的な持ち主）</dt><dd><Flag n={N(s, s.owner[p])} size={13} /> {N(s, s.owner[p]).name}</dd></div>
        <div><dt>実効支配</dt><dd>{occ ? <span class="nng">▨ {N(s, s.ctrl[p]).name}が占領</span> : <span>{N(s, s.ctrl[p]).name}</span>}</dd></div>
        <div><dt>被害</dt><dd class="num">{s.dmg[p].toFixed(0)}<small class="sub">（0〜100）</small></dd></div>
        {disp.length > 0 && <div><dt>係争</dt><dd>{disp.map((d) => `${N(s, d.by).name}が領有を主張`).join('、')}</dd></div>}
      </dl>
    </div></section>
  );
}

/** 選んだ戦線：担当部隊（機種ごとの配備・稼働・損失）・補給・増援・指揮の方針 */
function FrontPanel({ w, f, total }: { w: War; f: FrontView; total: number }) {
  nrev.value;
  const s = sim!.s, me = s.player, n = N(s, me), foe = N(s, f.e);
  const tw = theaterW(f.th, coastal(me));
  const idle = Math.max(0, 1 - total);
  const [all, setAll] = useState(false);
  const units = all ? f.units : f.units.slice(0, 6);
  return (
    <section class="panel nfront" data-testid="front-panel">
      <div class="panel-head"><h2><Flag n={foe} size={16} /> 対{foe.name}の戦線</h2><span class="tiny sub">{f.provName}付近・{THEATER_NAME[f.th]}</span></div>
      <div class="panel-body">
        <div class="nstats nstats-2">
          <Stat k="向けている兵力" v={people(f.men)} sub={`全体の${(f.sh * 100).toFixed(0)}%`} />
          <Stat k="装備の指数（この戦線）" v={f.eq.toFixed(0)} sub="稼働している装備だけ" />
          <Stat k="相手の戦力（推定）" v={`${Math.round(f.foeLo).toLocaleString('ja-JP')}〜${Math.round(f.foeHi).toLocaleString('ja-JP')}`} sub="軍事力の指数。情報の精度で幅が出ます" />
          <Stat k="補給" v={`燃料 ${n.stock.fuel.toFixed(1)}・弾薬 ${n.stock.arms.toFixed(1)}`} sub="か月分（国全体）" tone={Math.min(n.stock.fuel, n.stock.arms) < 1.5 ? 'down' : ''} />
        </div>
        {tw.sea <= 0 && <p class="tiny sub">この戦線では艦艇を戦力に数えません（{coastal(me) ? '陸続きの戦線' : '自国は海に面していません'}）。</p>}
        <h3 class="nh3">指揮の方針</h3>
        <label class="ncheck"><input type="checkbox" checked={f.ai} onChange={() => act(() => sim!.setFront(w.id, f.e, { ai: !f.ai }), true)} /> この戦線の指揮を任せる（戦争全体の方針に従う）</label>
        <div class="seg sm nseg-wrap" role="radiogroup" aria-label="この戦線の方針">{STANCES.map((st) => <button role="radio" aria-checked={f.st === st} class={f.st === st ? 'on' : ''} title={STANCE_NOTE[st]} onClick={() => act(() => sim!.setFront(w.id, f.e, { st }), true)}>{STANCE_NAME[st]}</button>)}</div>
        <p class="tiny sub">{STANCE_NOTE[f.st]}</p>
        <label class="nslider"><span>兵力と装備の配分</span><input type="range" min={0} max={100} step={5} value={Math.round(f.sh * 100)} onChange={(e) => act(() => sim!.setFront(w.id, f.e, { sh: Number((e.target as HTMLInputElement).value) / 100 }), true)} aria-label={`対${foe.name}の戦線への配分`} /><span class="nslider-n num">{(f.sh * 100).toFixed(0)}%</span></label>
        <p class="tiny sub">すべての戦線の合計は100%まで（超える分はほかの戦線から減らします）。どの戦線にも向けていない分：{(idle * 100).toFixed(0)}%（予備。損失も消費も少ない）</p>
        <h3 class="nh3">担当する部隊<span class="tiny sub">　配備した数×この戦線への配分</span></h3>
        {f.units.length ? <div class="ntable-wrap"><table class="ntable nunits"><thead><tr><th>機種</th><th class="r">配備</th><th class="r">稼働</th><th class="r">損失</th><th class="r">予備</th><th /></tr></thead><tbody>
          {units.map((u) => { const h = n.arm?.inv[u.id]; return <tr>
            <td><a href={href(`arms/own/${u.id}`)}>{u.name}</a><small class="sub">{u.role}{u.why.length > 0 && `・${u.why[0]}`}</small></td>
            <td class="r num">{qty(u.dep)}<small class="sub">{u.unit}</small></td>
            <td class="r num"><span class={u.rate < 0.5 ? 'nng' : ''}>{qty(u.oper)}</span><small class="sub">{(u.rate * 100).toFixed(0)}%</small></td>
            <td class="r num">{u.lost > 0 ? qty(u.lost) : '—'}{u.rep > 0 && <small class="sub">修理中 {qty(u.rep)}</small>}</td>
            <td class="r num">{qty(u.reserve)}</td>
            <td class="r">{h && u.reserve >= 1 ? <button class="btn sm" onClick={() => act(() => sim!.armDeploy(u.id, h.dep + reserveOf(h)))}>増援</button> : null}</td>
          </tr>; })}
        </tbody></table></div> : <p class="small sub">この戦線で戦力になる装備を配備していません。</p>}
        {f.units.length > 6 && <button class="btn sm ghost" onClick={() => setAll(!all)}>{all ? '主な機種だけにする' : `すべての機種を見る（${f.units.length}）`}</button>}
        <p class="tiny sub">「増援」は予備の装備をすべて配備します（動かす人員が必要）。損失は、この戦争での累計です。</p>
        <div class="row wrap" style={{ gap: 8, marginTop: 8 }}><a class="btn sm" href={href('arms/buy')}>補充を発注する</a><a class="btn sm" href={href('arms/own')}>配備を細かく変える</a></div>
      </div>
    </section>
  );
}

/** 来月の見通し（いまの指示のまま月を進めたとき） */
function Outlook({ w }: { w: War }) {
  nrev.value;
  const s = sim!.s, me = s.player, n = N(s, me), nx = nextMonth(s, me), v = warView(s, w, me);
  return (
    <section class="panel"><div class="panel-head"><h2>来月の見通し</h2><span class="tiny sub">いまの指示のまま進めたとき</span></div><div class="panel-body">
      <dl class="nkv">
        <div><dt>戦費（すべての戦争）</dt><dd class="num down">月 {money(nx.cost)}</dd></div>
        <div><dt>国庫</dt><dd class="num">{money(n.treasury)} → 約{money(nx.treAfter)}</dd></div>
        <div><dt>燃料</dt><dd class={cls('num', nx.fuelShort && 'nng')}>{n.stock.fuel.toFixed(1)} → {nx.fuelAfter.toFixed(1)}か月分</dd></div>
        <div><dt>弾薬</dt><dd class={cls('num', nx.armsShort && 'nng')}>{n.stock.arms.toFixed(1)} → {nx.armsAfter.toFixed(1)}か月分</dd></div>
        <div><dt>この戦争の戦費</dt><dd class="num">月 {money(v.cost)}・累計 {money(v.total)}</dd></div>
      </dl>
      {nx.notes.length > 0 ? <ul class="nbul small">{nx.notes.map((t) => <li class="nng">{t}</li>)}</ul> : <p class="tiny sub">来月に不足する見込みのものはありません。</p>}
      <a class="btn sm" href={href(`war/${w.id}/supply`)}>補給・生産を見る</a>
    </div></section>
  );
}

function Sides({ w }: { w: War }) {
  nrev.value;
  const s = sim!.s, me = s.player, v = warView(s, w, me);
  return (
    <section class="panel"><div class="panel-head"><h2>参加国と被害</h2></div><div class="panel-body">
      <p class="small sub">{ymText(w.start)}に開戦。開戦理由：{w.reason}（正当性 {(w.just * 100).toFixed(0)}%）</p>
      <div class="nsides">
        {(['atk', 'def'] as const).map((sd) => <div class="nside"><h3>{sd === 'atk' ? '攻撃側' : '防衛側'}</h3>{w.sides.filter((x) => x.side === sd).map((x) => <div class={`nside-n ${x.id === me ? 'me' : ''}`}><Flag n={N(s, x.id)} size={16} /> <b>{N(s, x.id).name}</b>{x.id === me && '（自国）'}<small>死亡 兵士{people(x.dead)}・民間{people(x.civ)}／負傷 {people(x.wounded)}／避難 {people(x.displaced)}{x.id === me && `／戦費の累計 ${money(x.cost)}`}</small></div>)}</div>)}
      </div>
      {v.occ.length > 0 && <p class="small">占領されている地域：{v.occ.map((x) => `${provName(x.p)}（${N(s, x.o).name}領を${N(s, x.c).name}が占領）`).join('、')}</p>}
    </div></section>
  );
}

function WholeStance({ w }: { w: War }) {
  nrev.value;
  const s = sim!.s, mine = sideOf(w, s.player)!;
  return (
    <section class="panel"><div class="panel-head"><h2>戦争全体の方針</h2><span class="tiny sub">指揮を任せた戦線はこの方針に従います</span></div><div class="panel-body">
      <div class="nstances" role="radiogroup" aria-label="戦争全体の方針">{STANCES.map((st) => <label class={`ngoal ${mine.stance === st ? 'on' : ''}`}><input type="radio" name="stance" checked={mine.stance === st} onChange={() => act(() => sim!.setStance(w.id, st), true)} /><span><b>{STANCE_NAME[st]}</b><small>{STANCE_NOTE[st]}</small></span></label>)}</div>
    </div></section>
  );
}

const STOCK: ['food' | 'fuel' | 'med' | 'arms', string][] = [['fuel', '燃料'], ['arms', '弾薬'], ['food', '食料'], ['med', '医薬品']];
function Supply({ w }: { w: War }) {
  nrev.value;
  const s = sim!.s, me = s.player, n = N(s, me), nx = nextMonth(s, me), a = n.arm;
  const orders = a?.orders ?? [];
  const rep = Object.entries(a?.inv ?? {}).filter(([, h]) => h.rep > 0);
  return (
    <div class="ngrid">
      <section class="panel ncol-6"><div class="panel-head"><h2>備蓄と消費</h2><span class="tiny sub">平時の消費で何か月分か</span></div><div class="panel-body">
        {STOCK.map(([k, name]) => <div class="nstock"><span>{name}</span><Bar v={n.stock[k]} max={6 + (n.built.depot ?? 0) * 3} tone={n.stock[k] < 1.5 ? 'neg' : 'pos'} label={name} /><b class="num">{n.stock[k].toFixed(1)}か月</b><button class="btn sm" onClick={() => act(() => sim!.buyStock(k, 1))}>+1か月（{money(n.gdp * 0.0015)}）</button></div>)}
        <dl class="nkv">
          <div><dt>来月の燃料</dt><dd class={cls('num', nx.fuelShort && 'nng')}>−{nx.fuelUse.toFixed(2)}（戦闘）＋{nx.fuelIn.toFixed(2)}（輸入）→ {nx.fuelAfter.toFixed(1)}か月分</dd></div>
          <div><dt>来月の弾薬</dt><dd class={cls('num', nx.armsShort && 'nng')}>→ {nx.armsAfter.toFixed(1)}か月分</dd></div>
          <div><dt>戦費</dt><dd class="num">月 {money(nx.cost)}</dd></div>
        </dl>
        {nx.notes.map((t) => <p class="small nng">{t}</p>)}
        <p class="tiny sub">「弾薬」は消耗品の備蓄で、機種ごとの保有数とは別です。燃料が1.2か月分を切ると航空・車両・艦艇の稼働が下がり、弾薬が3か月分を切ると戦力が下がります。3か国以上から制裁を受けると買い増せません。</p>
      </div></section>
      <section class="panel ncol-6"><div class="panel-head"><h2>生産と修理</h2><a class="small" href={href('arms/buy')}>調達・生産へ</a></div><div class="panel-body">
        {a ? <>
          <dl class="nkv">
            <div><dt>整備の水準</dt><dd class={cls('num', a.rdy < 0.75 && 'nng')}>{(a.rdy * 100).toFixed(0)}%</dd></div>
            <div><dt>調達に使える繰越</dt><dd class="num">{money(a.fund)}</dd></div>
            {a.last && <div><dt>先月の維持費</dt><dd class="num">{money(a.last.up)}／必要 {money(a.last.need)}</dd></div>}
          </dl>
          <h3 class="nh3">生産中（{orders.length}件）</h3>
          {orders.length ? <ul class="nlog">{orders.slice(0, 8).map((o) => { const m = armOf(s, o.m); return <li><time>{o.kind === 'up' ? '改修' : o.imp ? '輸入' : '生産'}</time><span><b>{m?.name ?? o.m}</b> {o.done}／{o.qty}{m ? ROLES[m.role].unit : ''}{o.pause ? '（停止中）' : ''}{o.why && <small class="nng">{o.why}</small>}</span></li>; })}</ul> : <p class="small sub">生産中の装備はありません。</p>}
          <h3 class="nh3">修理中</h3>
          {rep.length ? <ul class="nlog">{rep.slice(0, 8).map(([id, h]) => <li><time>修理</time><span>{armOf(s, id)?.name ?? id} {qty(h.rep)}</span></li>)}</ul> : <p class="small sub">修理中の装備はありません。</p>}
        </> : <p class="small sub">軍備のデータがありません。</p>}
        <p class="small">動員：<b>{MOB[n.mob]}</b>　<a href={href('arms/stock')}>動員・国民保護を変える</a></p>
      </div></section>
      <Loss w={w} />
    </div>
  );
}
function Loss({ w }: { w: War }) {
  nrev.value;
  const s = sim!.s, st = sideOf(w, s.player), eq = Object.entries(st?.eq ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <section class="panel ncol-12"><div class="panel-head"><h2>この戦争での装備の損耗</h2></div><div class="panel-body">
      {eq.length ? <div class="nchips">{eq.map(([id, k]) => { const m = armOf(s, id); return <span class="ntag">{m?.name ?? id} {qty(k)}{m ? ROLES[m.role].unit : ''}</span>; })}</div> : <p class="small sub">まだ損耗はありません。</p>}
    </div></section>
  );
}

function Log({ w }: { w: War }) {
  nrev.value;
  const s = sim!.s, me = s.player, sg = viewSign(w, me), r = warReport(s, w, me), mine = !!sideOf(w, me);
  return (
    <div class="ngrid ncol-12">
      <section class="panel ncol-12"><div class="panel-head"><h2>戦況の推移</h2><span class="tiny sub">{mine ? '自国から見た値' : '攻撃側から見た値'}</span></div><div class="panel-body">
        <Lines series={[{ name: '戦況スコア', color: 'var(--accent)', data: r.series }]} fmt={(v) => sgn(v)} xs={w.months.length ? [ymText(w.months[0].m), ymText(w.months[w.months.length - 1].m)] : undefined} />
      </div></section>
      <section class="panel ncol-7"><div class="panel-head"><h2>毎月の戦闘報告</h2></div><div class="panel-body">
        {w.months.length ? <ul class="nlog">{[...w.months].reverse().slice(0, 36).map((m, i, arr) => { const prv = arr[i + 1]; const d = prv ? sg * (m.score - prv.score) : m.d !== undefined ? sg * m.d : null; return <li><time>{ymText(m.m)}</time><span>戦況 <b class="num">{sgn(sg * m.score)}</b>　前月との差 <b class={cls('num', d !== null && d > 0.5 && 'up', d !== null && d < -0.5 && 'down')}>{d === null ? '比較なし' : sgn(d)}</b>
          {mine && m.k && <small>戦力比 {m.k.f.toFixed(2)}・装備の指数 {m.k.eq.toFixed(0)}・稼働 {(m.k.av * 100).toFixed(0)}%・弾薬 {m.k.am.toFixed(1)}・燃料 {m.k.fu.toFixed(1)}{m.k.ls > 0 ? `・装備の損失 ${m.k.ls}` : ''}</small>}
          {m.why.length > 0 && <small>{m.why.join('・')}</small>}</span></li>; })}</ul> : <p class="small sub">月を進めると、戦況の変化と理由が出ます。</p>}
      </div></section>
      <section class="panel ncol-5"><div class="panel-head"><h2>各国の反応と交渉</h2></div><div class="panel-body">
        {w.reactions.length > 0 && <ul class="nlog">{w.reactions.map((x) => <li><time>{N(s, x.id).name}</time><span><b>{x.act}</b><small>{x.why}</small></span></li>)}</ul>}
        {w.talks.length > 0 && <><h3 class="nh3">交渉の記録</h3><ul class="nlog">{[...w.talks].reverse().map((k) => <li><time>{ymText(k.m)}</time><span>{k.text}：<Mark ok={k.ok}>{k.ok ? '成立' : '不成立'}</Mark>{k.why.length > 0 && <small>{k.why.join('／')}</small>}</span></li>)}</ul></>}
        {!w.reactions.length && !w.talks.length && <p class="small sub">まだ記録はありません。</p>}
      </div></section>
    </div>
  );
}

function Peace({ w }: { w: War }) {
  nrev.value;
  const s = sim!.s, me = s.player, n = N(s, me);
  const mine = sideOf(w, me)!;
  const atk = leaderOf(w, 'atk'), def = leaderOf(w, 'def');
  const foe = mine.side === 'atk' ? def : atk, lead = leaderOf(w, mine.side), isLead = lead === me;
  const [dlg, setDlg] = useState<null | 'terms' | 'surrender' | 'sep' | 'break'>(null);
  const [t, setT] = useState<PeaceTerms>(() => emptyTerms('terms'));
  const [rp, setRp] = useState({ dir: 0, pct: 1, years: 5 });
  const peaceCd = cdLeft(s, `peace:${w.id}:${me}`);
  const cand = isLead ? s.owner.map((o, p) => ({ p, o })).filter(({ p, o }) => (o === foe && (s.ctrl[p] === me || s.disputes.some((d) => d.prov === p && d.by === me))) || (o === me && (s.ctrl[p] === foe || s.disputes.some((d) => d.prov === p && d.by === foe)))) : [];
  const terms: PeaceTerms = { ...t, kind: 'terms', repar: rp.dir === 0 ? null : (() => { const from = rp.dir === 1 ? foe : me, to = rp.dir === 1 ? me : foe; return { from, to, perM: (N(s, from).gdp * rp.pct) / 100 / 12, months: rp.years * 12 }; })() };
  const errs = isLead ? validateTerms(s, w, terms) : [];
  const will = isLead ? peaceWill(s, w, foe, terms) : null;
  const willWhite = peaceWill(s, w, foe, emptyTerms());
  return (
    <div class="ngrid">
      <section class="panel ncol-6"><div class="panel-head"><h2>相手の姿勢</h2></div><div class="panel-body">
        <p class="small">相手（{N(s, foe).name}）が白紙の講和に応じる気持ち：<b class="num">{willWhite.v.toFixed(0)}</b>（停戦は {TUNE.truceAt} 以上、講和は {TUNE.peaceAt} 以上で受け入れ）</p>
        <ul class="nbul small">{willWhite.why.map((x) => <li>{x}</li>)}</ul>
        <div class="nstats nstats-2"><Stat k="戦争疲弊" v={n.exh.toFixed(0)} tone={n.exh > 50 ? 'down' : ''} sub="高いほど支持率と安定度が下がる" /><Stat k="士気" v={n.mil.morale.toFixed(0)} /></div>
      </div></section>
      <section class="panel ncol-6"><div class="panel-head"><h2>停戦・講和</h2>{peaceCd > 0 && <span class="tiny sub">次の提案まであと{peaceCd}か月</span>}</div><div class="panel-body nacts">
        {w.truce === null
          ? <div class="nact"><button class="btn sm" disabled={peaceCd > 0} onClick={() => act(() => proposePeace(s, w, me, 'truce'))}>一時停戦を提案</button><small>{TUNE.ceasefire}か月のあいだ戦闘の損失が止まる（軍の維持費は続く）。二国間 −15</small></div>
          : <div class="nact"><button class="btn sm danger" onClick={() => setDlg('break')}>停戦を破って戦闘を再開</button><small>停戦違反：二国間 +20。すべての国からの信頼が下がる</small></div>}
        <div class="nact"><button class="btn sm" disabled={peaceCd > 0} onClick={() => act(() => proposePeace(s, w, me, 'white'))}>白紙の講和を提案</button><small>領土も賠償も動かさずに終える。占領地は元の国に戻る</small></div>
        {isLead && <div class="nact"><button class="btn sm" disabled={peaceCd > 0} onClick={() => setDlg('terms')}>条件付きの講和を提案</button><small>領土の割譲・賠償・不可侵の年数を決めて提案する</small></div>}
        {!isLead && <div class="nact"><button class="btn sm" onClick={() => setDlg('sep')}>単独講和で離脱する</button><small>自国だけが戦争から抜ける。{N(s, lead).name}からの信頼 −22</small></div>}
        <div class="nact"><button class="btn sm danger" onClick={() => setDlg('surrender')}>降伏する</button><small>相手の求める条件をすべて受け入れて終える</small></div>
      </div></section>
      {dlg === 'terms' && isLead && <NModal wide title="条件付きの講和" onClose={() => setDlg(null)} foot={<><button class="btn" onClick={() => setDlg(null)}>やめる</button><button class="btn gold" disabled={errs.length > 0} onClick={() => { const r = act(() => proposePeace(s, w, me, 'terms', terms)); if (r.ok) setDlg(null); }}>この条件で提案する</button></>}>
        <h3 class="nh3">領土</h3>
        {cand.length ? cand.map(({ p, o }) => { const to = o === foe ? me : foe, on = terms.cede[p] === to; return <label class="ncheck"><input type="checkbox" checked={on} onChange={() => { const c = { ...t.cede }; if (on) delete c[p]; else c[p] = to; setT({ ...t, cede: c }); }} /> {provName(p)}（{N(s, o).name}領）を {N(s, to).name} に割譲{s.ctrl[p] === to ? '・占領中' : '・係争地'}</label>; }) : <p class="small sub">割譲の対象にできる地域（占領している地域・係争地）がありません。</p>}
        <h3 class="nh3">賠償</h3>
        <div class="seg sm" role="group" aria-label="賠償">{['なし', `${N(s, foe).name}が払う`, '自国が払う'].map((x, i) => <button class={rp.dir === i ? 'on' : ''} aria-pressed={rp.dir === i} onClick={() => setRp({ ...rp, dir: i })}>{x}</button>)}</div>
        {rp.dir > 0 && <>
          <label class="nslider"><span>年額（払う国のGDPの%）</span><input type="range" min={0.5} max={10} step={0.5} value={rp.pct} onInput={(e) => setRp({ ...rp, pct: Number((e.target as HTMLInputElement).value) })} aria-label="賠償の年額" /><span class="nslider-n num">{rp.pct}%＝月{money(terms.repar!.perM)}</span></label>
          <label class="nslider"><span>期間</span><input type="range" min={1} max={20} step={1} value={rp.years} onInput={(e) => setRp({ ...rp, years: Number((e.target as HTMLInputElement).value) })} aria-label="賠償の期間" /><span class="nslider-n num">{rp.years}年・合計 {money(terms.repar!.perM * terms.repar!.months)}</span></label></>}
        <h3 class="nh3">そのほか</h3>
        <label class="nslider"><span>不可侵の約束</span><input type="range" min={0} max={20} step={1} value={t.napYears} onInput={(e) => setT({ ...t, napYears: Number((e.target as HTMLInputElement).value) })} aria-label="不可侵の年数" /><span class="nslider-n num">{t.napYears}年</span></label>
        <label class="ncheck"><input type="checkbox" checked={t.liftSanctions} onChange={() => setT({ ...t, liftSanctions: !t.liftSanctions })} /> たがいの制裁を解除する</label>
        <div class="nimpact">
          {errs.length > 0 ? errs.map((e) => <p class="nng">✕ {e}</p>) : <><b>{N(s, foe).name}の見込み：{will!.v >= TUNE.peaceAt ? <span class="nok">✓ 受け入れそう</span> : <span class="nng">✕ 拒否しそう</span>}（{will!.v.toFixed(0)}／必要 {TUNE.peaceAt}）</b><ul class="nbul small">{will!.why.map((x) => <li>{x}</li>)}</ul></>}
          <p class="tiny sub">拒否されると、{TUNE.cd.peace}か月は次の提案ができません。</p>
        </div>
      </NModal>}
      {dlg === 'surrender' && <NModal title="降伏の確認" onClose={() => setDlg(null)} foot={<><button class="btn" onClick={() => setDlg(null)}>やめる</button><button class="btn danger" onClick={() => { setDlg(null); act(() => proposePeace(s, w, me, 'surrender')); }}>降伏する</button></>}>
        <p>{N(s, foe).name}の求める条件をすべて受け入れて、戦争を終えます。</p><p class="small">戦況に応じて、領土の割譲と賠償を求められます。取り消せません。</p>
      </NModal>}
      {dlg === 'sep' && <NModal title="単独講和の確認" onClose={() => setDlg(null)} foot={<><button class="btn" onClick={() => setDlg(null)}>やめる</button><button class="btn danger" onClick={() => { setDlg(null); act(() => separatePeace(s, w, me)); }}>単独講和で離脱する</button></>}>
        <p>自国だけが{w.name}から離脱します。</p><p class="small">{N(s, lead).name}からの信頼 −22・評価 −15。相手側の国とは{TUNE.truceTreaty}か月の休戦条約が結ばれます。</p>
      </NModal>}
      {dlg === 'break' && <NModal title="停戦を破る確認" onClose={() => setDlg(null)} foot={<><button class="btn" onClick={() => setDlg(null)}>やめる</button><button class="btn danger" onClick={() => { setDlg(null); act(() => sim!.truceBreak(w.id)); }}>戦闘を再開する</button></>}>
        <p>停戦を破って戦闘を再開します。</p><p class="small">停戦違反として、二国間緊張度 +20・すべての国からの信頼が下がります。</p>
      </NModal>}
    </div>
  );
}

/** 自国が当事国でない戦争：見るだけ（方針・戦線の指示は出せない）。仲裁と、条約に基づく参戦だけ */
function Outside({ w }: { w: War }) {
  nrev.value;
  const s = sim!.s, me = s.player;
  const [mode, setMode] = useState<WarMapMode>('war');
  const [prov, setProv] = useState<number | null>(null);
  return (
    <>
      <Header w={w} />
      <div class="nwar-main">
        <section class="panel nwar-map"><div class="panel-head"><h2>戦況の地図</h2><div class="seg sm" role="group" aria-label="地図の表示">{WAR_MAP_MODES.filter((m) => m.k !== 'supply').map((m) => <button class={mode === m.k ? 'on' : ''} aria-pressed={mode === m.k} onClick={() => setMode(m.k)}>{m.name}</button>)}</div></div>
          <div class="panel-body"><WarMap s={s} w={w} me={me} mode={mode} fronts={[]} selFront={null} selProv={prov} onFront={() => undefined} onProv={setProv} /></div></section>
        <aside class={cls('nwar-side', prov !== null && 'open')}>
          {prov !== null && <><button class="icon-btn nwar-side-x" onClick={() => setProv(null)} aria-label="閉じる"><X /></button><ProvInfo p={prov} /></>}
          <section class="panel"><div class="panel-head"><h2>第三国としてできること</h2></div><div class="panel-body nacts">
            <p class="tiny sub">自国はこの戦争の当事国ではありません。方針や戦線の指示は出せません。</p>
            <div class="nact"><button class="btn sm" onClick={() => act(() => mediate(s, me, w.id))}>仲裁する</button><small>双方からの評価が −30 以上のとき。成功すれば停戦か講和</small></div>
            <div class="nact"><button class="btn sm danger" onClick={() => act(() => joinAlly(s, me, w.id))}>条約に基づいて参戦する</button><small>防衛条約・同盟のある側にだけ参戦できます</small></div>
          </div></section>
        </aside>
      </div>
      <Sides w={w} />
      <Log w={w} />
    </>
  );
}

/** 終戦後の結果：得た・失った地域、総戦費、機種別の損耗、復興の見込み。復興はワンタップで任せられる */
function Result({ w }: { w: War }) {
  nrev.value;
  const s = sim!.s, me = s.player, n = N(s, me);
  const was = !!sideOf(w, me), e = endSummary(s, w, me);
  const recon = !!s.auto?.recon;
  return (
    <div class="ngrid">
      <section class="panel ncol-12"><div class="panel-head"><h2>{w.name}：結果</h2><span class="ntag">終結：{w.endKind}</span></div><div class="panel-body">
        <p class="small sub">{ymText(w.start)} 〜 {ymText(w.end!)}（{e.months}か月）。{N(s, e.atk).name}（攻撃側）と {N(s, e.def).name}（防衛側）。目的：{GOAL_NAME[w.goal]}</p>
        {was ? <>
          <div class="nstats">
            <Stat k="最終の戦況（自国から見た値）" v={sgn(e.score)} />
            <Stat k="得た地域" v={e.gained.length ? `${e.gained.length}` : 'なし'} sub={e.gained.join('、') || undefined} tone={e.gained.length ? 'up' : ''} />
            <Stat k="失った地域" v={e.lost.length ? `${e.lost.length}` : 'なし'} sub={e.lost.join('、') || undefined} tone={e.lost.length ? 'down' : ''} />
            <Stat k="戦費の合計" v={money(e.cost)} />
            <Stat k="死亡" v={people(e.dead + e.civ)} sub={`兵士 ${people(e.dead)}・民間 ${people(e.civ)}`} />
            <Stat k="負傷" v={people(e.wounded)} />
          </div>
          <h3 class="nh3">機種ごとの損耗</h3>
          {e.eq.length ? <div class="nchips">{e.eq.map((x) => <span class="ntag">{x.name} {qty(x.k)}{x.unit}</span>)}</div> : <p class="small sub">装備の損耗はありませんでした。</p>}
          <h3 class="nh3">復興</h3>
          <div class="nmeters"><div><span>復興率</span><Bar v={e.rate * 100} tone="pos" /><b class="num">{(e.rate * 100).toFixed(0)}%</b></div></div>
          <p class="small">地域の被害（平均）{e.dmg.toFixed(1)}・避難している人 {people(n.displaced)}。{e.reconMonths > 0 ? `いまの予算のままなら、被害が直るまで約${e.reconMonths}か月の見込みです。` : '直す被害は残っていません。'}</p>
          {e.reconMonths > 0 && <div class="row wrap" style={{ gap: 8 }}>
            <button class={cls('btn sm', !recon && 'gold')} aria-pressed={recon} onClick={() => act(() => sim!.setRecon(!recon))}>{recon ? '✓ 復興を任せています（やめる）' : '復興を任せる'}</button>
            <a class="btn sm" href={href('interior')}>内政で確認する</a><a class="btn sm" href={href('arms/buy')}>失った装備を補充する</a>
          </div>}
          <p class="tiny sub">「復興を任せる」は、公共事業・防災の予算を少し上げ、被害の大きい地域に住宅団地を建てます。宣戦・講和・動員は決めません。被害が直ると自動で終わります。</p>
        </> : <p class="small">自国はこの戦争の当事国ではありませんでした。</p>}
      </div></section>
      {w.terms && <section class="panel ncol-12"><div class="panel-head"><h2>講和の内容</h2></div><div class="panel-body">
        <dl class="nkv">
          <div><dt>領土</dt><dd>{Object.keys(w.terms.cede).length ? Object.entries(w.terms.cede).map(([p, to]) => `${provName(Number(p))} → ${N(s, to).name}`).join('、') : '変更なし'}</dd></div>
          <div><dt>賠償</dt><dd>{w.terms.repar ? `${N(s, w.terms.repar.from).name} → ${N(s, w.terms.repar.to).name}　月${money(w.terms.repar.perM)}×${w.terms.repar.months}か月` : 'なし'}</dd></div>
          <div><dt>休戦条約</dt><dd>{TUNE.truceTreaty}か月{w.terms.napYears > 0 ? `・不可侵 ${w.terms.napYears}年` : ''}</dd></div>
          <div><dt>死者の合計（すべての国）</dt><dd class="num">{people(w.sides.reduce((a, x) => a + x.dead + x.civ, 0))}</dd></div>
        </dl>
      </div></section>}
      <Log w={w} />
      <section class="panel ncol-12"><div class="panel-body row wrap" style={{ gap: 8 }}><button class="btn sm" onClick={() => go('home')}>司令部へ</button><a class="btn sm" href={href('stats/wars')}>戦争の記録へ</a></div></section>
    </div>
  );
}
