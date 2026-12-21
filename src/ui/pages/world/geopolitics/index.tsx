// 世界情勢（v32）：トップ・社会不安・デモ／ストライキ・外交関係・経済制裁・紛争・和平と復興・市場への影響・年表・国・出来事の詳細・設定。
// 表示はゲーム内の状態から作る（内部の乱数・予定の終わりの日は出さない）。出来事はすべて架空。
import { useState } from 'preact/hooks';
import { AlertTriangle, ArrowRight, Globe, Map as MapIcon, Settings as Cog, ScrollText, Handshake, Ban, Flame, Users, LineChart, Megaphone, HeartPulse, Shield, Flag } from 'lucide-preact';
import { game, hrefOf, rev, navigate } from '../../../store';
import { cls, dayLabel, shortYen } from '../../../format';
import { sp, pp, toneOf } from '../../../components/wx/util';
import { Toggle, Empty } from '../../../components/common';
import { WORLD_MAP } from '../../../../engine/wx/world/registry';
import type { CountryView } from '../../../../engine/wx/world/lite';
import {
  CAUSE_NAME, DIS_PART, DOM_NAME, FREQ_OPTIONS, INTL_NAME, OUT_NAME, PHASE_NAME, REC_NAME, RESP_FX, RESP_NAME, SANC_NAME, disLabel, relLabel,
} from '../../../../engine/wx/geopolitics/data';
import { settingsOf } from '../../../../engine/wx/geopolitics/sim';
import { activeEvents, countryGeo, isActive, summary, tagOf, TAG_INFO, relBetween } from '../../../../engine/wx/geopolitics/view';
import { relList } from '../../../../engine/wx/geopolitics/diplomacy';
import { playerExposure } from '../../../../engine/wx/geopolitics/exposure';
import { worldStability } from '../../../../engine/wx/geopolitics/society';
import type { DomEv, GeoEv, GeoSettings, GeoState, IntlEv } from '../../../../engine/wx/geopolitics/types';
import { govLabel } from '../../../../engine/politics/init';
import { Flg, KTile, nationHref, presetMapMode } from '../Nations';
import { ArmBrief, ArmDetail, MilCountry, MilRank, WarReport } from './military';
import { CountryTerr, TerrPage, TreatyPanel, WarSummary } from './war';
import { treatyOf } from '../../../../engine/wx/geopolitics/war/view';

const G = (): GeoState | undefined => game.wx.w.geo;
const P = () => game.wx.w.pol;
const views = (): CountryView[] => game.wx.viewsCached();
const nm = (iso: string) => WORLD_MAP[iso]?.name ?? iso;
const evTitle = (e: GeoEv) => (e.t === 'd' ? `${nm(e.iso)}の${DOM_NAME[e.lv]}` : e.nm);
const lvName = (e: GeoEv) => (e.t === 'd' ? DOM_NAME[e.lv] : INTL_NAME[e.lv]);
const evIsos = (e: GeoEv) => (e.t === 'd' ? [e.iso] : [...e.a, ...e.b]);
const ago = (d: number) => `${Math.max(0, game.day - d)}日`;
const FICTION = 'ゲーム内の出来事はすべて架空です。現実のニュース・国家間の関係・将来の予測を示すものではありません。';

export const GEO_TABS = [
  { path: '/world/geo', label: 'トップ', icon: Globe },
  { path: '/world/map', label: '世界地図', icon: MapIcon },
  { path: '/world/geo/unrest', label: '社会不安', icon: HeartPulse },
  { path: '/world/geo/demo', label: 'デモ・スト', icon: Megaphone },
  { path: '/world/geo/diplo', label: '外交関係', icon: Users },
  { path: '/world/geo/sanc', label: '経済制裁', icon: Ban },
  { path: '/world/geo/conflict', label: '紛争・戦争', icon: Flame },
  { path: '/world/geo/mil', label: '軍事力', icon: Shield },
  { path: '/world/geo/peace', label: '和平・復興', icon: Handshake },
  { path: '/world/geo/terr', label: '領土と講和', icon: Flag },
  { path: '/world/geo/market', label: '市場への影響', icon: LineChart },
  { path: '/world/geo/history', label: '歴史年表', icon: ScrollText },
  { path: '/world/geo/settings', label: '設定', icon: Cog },
];

export function GeoApp({ path }: { path: string }) {
  rev.value;
  const parts = path.split('/').filter(Boolean); // world geo x y
  const sub = parts[2];
  const g = G();
  if (!g) return <Empty>世界情勢は、ゲームを少し進めると表示されます。</Empty>;
  let page;
  if (!sub) page = <Top g={g} />;
  else if (sub === 'unrest') page = <Unrest g={g} />;
  else if (sub === 'demo') page = <Demos g={g} />;
  else if (sub === 'diplo') page = <Diplo g={g} />;
  else if (sub === 'sanc') page = <Sanctions g={g} />;
  else if (sub === 'conflict') page = <Conflicts g={g} />;
  else if (sub === 'peace') page = <Peace g={g} />;
  else if (sub === 'market') page = <Market g={g} />;
  else if (sub === 'history') page = <Timeline g={g} />;
  else if (sub === 'terr') page = <TerrPage g={g} />;
  else if (sub === 'settings') page = <GeoSettingsPage g={g} />;
  else if (sub === 'mil' && parts[3]) page = <MilCountry g={g} iso={parts[3].toUpperCase()} />;
  else if (sub === 'mil') page = <MilRank g={g} />;
  else if (sub === 'e' && parts[3]) page = <EventDetail g={g} id={Number(parts[3])} />;
  else if (sub === 'c' && parts[3]) page = <CountryGeo g={g} iso={parts[3].toUpperCase()} />;
  else page = <Empty>ページが見つかりません。</Empty>;
  const cur = sub === 'e' ? '/world/geo/conflict' : sub === 'c' ? '/world/geo/unrest' : sub === 'mil' ? '/world/geo/mil' : path;
  return (
    <div class="stack geo">
      <nav class="chips-row geo-tabs" aria-label="世界情勢のメニュー">
        {GEO_TABS.map((t) => <a href={hrefOf(t.path)} class={cls('chip', cur === t.path && 'on')} aria-current={cur === t.path ? 'page' : undefined} onClick={t.path === '/world/map' ? () => presetMapMode('geoAll') : undefined}><t.icon />{t.label}</a>)}
      </nav>
      {page}
      <p class="tiny sub">{FICTION}</p>
    </div>
  );
}


function Tag({ iso }: { iso: string }) {
  const t = TAG_INFO[tagOf(G(), iso)];
  return <span class="geo-tag" style={{ '--c': t.color } as never}><i aria-hidden="true">{t.icon}</i>{t.label}</span>;
}
function LvBadge({ e }: { e: GeoEv }) {
  const lv = e.lv, max = e.t === 'd' ? 6 : 7;
  return <span class={cls('geo-lv', lv >= max - 2 && 'hi', lv >= 3 && lv < max - 2 && 'mid')}>Lv{lv} {lvName(e)}</span>;
}
function EvRow({ e }: { e: GeoEv }) {
  const act = isActive(e);
  return (
    <li class={cls('geo-ev', !act && 'done')}>
      <a href={hrefOf(`/world/geo/e/${e.id}`)}>
        <span class="geo-flags">{evIsos(e).slice(0, 4).map((i) => <Flg iso={i} size={16} />)}</span>
        <span class="geo-ev-t"><b>{evTitle(e)}</b><span class="tiny sub">{act ? `${PHASE_NAME[e.ph] ?? e.ph}・${ago(e.d0)}経過` : `終了：${e.out ? OUT_NAME[e.out] : ''}`}</span>{G()?.arm?.[e.id] && <ArmBrief g={G()!} e={e} />}</span>
        <LvBadge e={e} />
      </a>
    </li>
  );
}

// ============================================================ トップ ============================================================
function involvedIsos(g: GeoState): Record<string, number> {
  const w: Record<string, number> = {};
  for (const e of g.ev) {
    if (!isActive(e)) continue;
    if (e.t === 'd') { if (e.lv >= 3) w[e.iso] = Math.max(w[e.iso] ?? 0, 0.5); continue; }
    if (e.lv < 2 && e.sc === 0) continue;
    for (const [iso, x] of Object.entries(e.ex)) w[iso] = Math.max(w[iso] ?? 0, x >= 1 ? 1 : 0);
  }
  return w;
}
function chg(hist: { d: number; p?: number; stk?: number }[], key: 'p' | 'stk', now: number, back: number): number | null {
  const d0 = game.day - back;
  let best: (typeof hist)[number] | undefined;
  for (const h of hist) if (h.d <= d0) best = h;
  const v = best?.[key];
  return v && now ? (now / v - 1) * 100 : null;
}
function Top({ g }: { g: GeoState }) {
  const sm = summary(g, g.tn);
  const vs = views();
  const gdp = new Map(vs.map((v) => [v.iso, v.gdpUsd]));
  const wsta = worldStability(g, (i) => gdp.get(i) ?? 0);
  const wg = vs.reduce((a, v) => a + v.growth * v.gdpUsd, 0) / Math.max(1, vs.reduce((a, v) => a + v.gdpUsd, 0));
  const w = game.wx.w;
  const idx = chg(w.world.hist, 'stk', w.world.stk, 30);
  const com = (id: string) => { const c = w.comms.find((x) => x.id === id); return c ? chg(c.hist, 'p', c.price, 30) : null; };
  const cut = game.wx.geoFx ? geoCuts(g) : {};
  const inv = involvedIsos(g);
  const ex = playerExposure(game.geoExpoHost(), Object.keys(inv), inv);
  const recent = [...g.ev].filter((e) => e.t === 'i' ? e.lv >= 2 : e.lv >= 2).sort((a, b) => (b.log[b.log.length - 1]?.[0] ?? b.d0) - (a.log[a.log.length - 1]?.[0] ?? a.d0)).slice(0, 8);
  const T = ({ l, v, to }: { l: string; v: number; to: string }) => <a class={cls('tile geo-cnt', v > 0 && 'on')} href={hrefOf(to)}><span class="tile-lbl">{l}</span><span class="tile-val num">{v}件</span></a>;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>世界情勢</h1><p>{dayLabel(game.day)}　社会不安・外交・経済制裁・紛争・政権の動きと、市場への影響</p></div></div>
      <div class="ktiles">
        <KTile l="世界緊張度" v={`${sm.tension} / 100`} sub={sm.tensionLabel} tone={sm.tension >= 60 ? 'down' : undefined} />
        <KTile l="世界安定度" v={`${wsta} / 100`} sub="経済規模で重みをつけた社会安定度" />
        <KTile l="世界経済成長率" v={sp(wg)} tone={toneOf(wg)} sub="GDPで加重した年率" />
      </div>
      <section class="panel"><div class="panel-head"><h2>発生中</h2></div>
        <div class="panel-body tiles geo-cnts">
          <T l="デモ" v={sm.demo} to="/world/geo/demo" /><T l="全国ストライキ" v={sm.strike} to="/world/geo/demo" /><T l="社会不安・政治危機" v={sm.unrest} to="/world/geo/demo" /><T l="内戦" v={sm.civil} to="/world/geo/conflict" />
          <T l="外交問題" v={sm.diplo} to="/world/geo/conflict" /><T l="経済制裁" v={sm.sanc} to="/world/geo/sanc" /><T l="小規模紛争" v={sm.small} to="/world/geo/conflict" /><T l="地域紛争" v={sm.regional} to="/world/geo/conflict" />
          <T l="国家間戦争" v={sm.war} to="/world/geo/conflict" /><T l="多国間戦争" v={sm.multi} to="/world/geo/conflict" /><T l="世界規模の戦争" v={sm.world} to="/world/geo/conflict" /><a class={cls('tile geo-cnt', sm.rec > 0 && 'on')} href={hrefOf('/world/geo/peace')}><span class="tile-lbl">復興中</span><span class="tile-val num">{sm.rec}か国</span></a>
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2>世界市場の動き</h2><span class="tiny sub">30日前との比較（全体の値動き）</span></div>
        <div class="panel-body">
          <div class="ktiles">
            <KTile l="世界株価指数" v={idx === null ? '—' : sp(idx)} tone={idx === null ? undefined : toneOf(idx)} />
            <KTile l="原油" v={com('crude') === null ? '—' : sp(com('crude')!)} sub={cut.crude ? `供給への影響（推定）−${cut.crude.toFixed(1)}%` : undefined} />
            <KTile l="天然ガス" v={com('natgas') === null ? '—' : sp(com('natgas')!)} sub={cut.natgas ? `供給への影響（推定）−${cut.natgas.toFixed(1)}%` : undefined} />
            <KTile l="金" v={com('gold') === null ? '—' : sp(com('gold')!)} />
          </div>
          <p class="tiny sub">値動きには景気・金利など出来事以外の要因も含まれます。出来事に由来する推定の影響は「市場への影響」で確認できます。<a href={hrefOf('/world/geo/market')}>市場への影響</a></p>
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2>あなたの関連資産</h2><span class="tiny sub">発生中の出来事の当事国・関係国</span></div>
        <div class="panel-body">
          <div class="ktiles"><KTile l="関連する資産" v={shortYen(ex.amount)} /><KTile l="総資産に占める割合" v={pp(ex.share * 100)} tone={ex.share > 0.2 ? 'down' : undefined} /><KTile l="関連する保有銘柄" v={`${ex.stocks}社`} sub={ex.funds ? `投資信託${ex.funds}本` : undefined} /><KTile l="関連する事業" v={`${ex.biz}社`} /></div>
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2>最近の主な出来事</h2></div>
        {recent.length ? <ul class="geo-list">{recent.map((e) => <EvRow e={e} />)}</ul> : <p class="panel-body small sub">大きな出来事は起きていません。</p>}
      </section>
      <a class="btn block" href={hrefOf('/world/geo/settings')}><Cog />世界情勢の設定（発生頻度・影響度・通知）</a>
    </div>
  );
}
/** 発生中の出来事による資源の供給への影響（推定。%） */
function geoCuts(g: GeoState): Record<string, number> {
  const out: Record<string, number> = {};
  const vs = views();
  const prod = new Map<string, number>();
  for (const v of vs) for (const r of v.def.res) prod.set(r, (prod.get(r) ?? 0) + Math.sqrt(v.gdpUsd));
  const add = (iso: string, f: number) => { const v = vs.find((x) => x.iso === iso); if (!v) return; for (const r of v.def.res) out[r] = Math.min(20, (out[r] ?? 0) + f * Math.sqrt(v.gdpUsd) / (prod.get(r) || 1) * 100); };
  const DC = [0, 0, 0, 0.12, 0.15, 0.2, 0.5], IC = [0, 0, 0.2, 0.12, 0.25, 0.45, 0.55, 0.65];
  for (const e of g.ev) {
    if (e.d1 !== null) continue;
    if (e.t === 'd') add(e.iso, DC[e.lv]);
    else if (e.lv >= 3) for (const i of [...e.a, ...e.b]) add(i, IC[e.lv] * (e.ph === 'ceasefire' ? 0.35 : 1));
  }
  return out;
}

// ============================================================ 社会不安 ============================================================
function Unrest({ g }: { g: GeoState }) {
  const [sort, setSort] = useState<'dis' | 'st' | 'appr'>('dis');
  const pol = P();
  const vs = views().filter((v) => g.c[v.iso]);
  const rows = [...vs].sort((a, b) => sort === 'dis' ? g.c[b.iso].dis - g.c[a.iso].dis : sort === 'st' ? g.c[a.iso].st - g.c[b.iso].st : (pol?.c[a.iso]?.appr ?? 50) - (pol?.c[b.iso]?.appr ?? 50)).slice(0, 40);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>社会不安</h1><p>国民不満度（0〜100）は生活費・雇用・実質所得・政府への信頼・景気・政策・格差・外交の8つから計算します</p></div></div>
      <div class="seg" role="group" aria-label="並べ替え">{([['dis', '不満度が高い'], ['st', '安定度が低い'], ['appr', '支持率が低い']] as const).map(([k, l]) => <button class={sort === k ? 'on' : ''} aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}</div>
      <section class="panel">
        <table class="tbl geo-tbl"><thead><tr><th>国</th><th>不満度</th><th>安定度</th><th>支持率</th><th>状態</th></tr></thead>
          <tbody>{rows.map((v) => { const c = g.c[v.iso]; return (
            <tr onClick={() => navigate(`/world/geo/c/${v.iso}`)} class="clickable"><td><Flg iso={v.iso} size={16} /> {v.def.name}</td><td class="num">{Math.round(c.dis)}<span class="tiny sub"> {disLabel(c.dis)}</span></td><td class="num">{Math.round(c.st)}</td><td class="num">{pol?.c[v.iso] ? `${Math.round(pol.c[v.iso].appr)}%` : '—'}</td><td><Tag iso={v.iso} /></td></tr>); })}</tbody>
        </table>
      </section>
      <p class="tiny sub">支持率はゲーム内の推定値（政治・選挙の画面と同じ値）です。</p>
    </div>
  );
}

function Demos({ g }: { g: GeoState }) {
  const act = g.ev.filter((e): e is DomEv => e.t === 'd' && e.d1 === null).sort((a, b) => b.lv - a.lv || b.d0 - a.d0);
  const done = g.ev.filter((e): e is DomEv => e.t === 'd' && e.d1 !== null).sort((a, b) => (b.d1 ?? 0) - (a.d1 ?? 0)).slice(0, 15);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>デモ・ストライキ</h1><p>大多数の抗議活動は平和的に終わります。政府の対応・不満度によって拡大や沈静化が変わります</p></div></div>
      <section class="panel"><div class="panel-head"><h2>発生中 {act.length}件</h2></div>{act.length ? <ul class="geo-list">{act.map((e) => <EvRow e={e} />)}</ul> : <p class="panel-body small sub">発生中の抗議活動はありません。</p>}</section>
      <section class="panel"><div class="panel-head"><h2>最近終わったもの</h2></div>{done.length ? <ul class="geo-list">{done.map((e) => <EvRow e={e} />)}</ul> : <p class="panel-body small sub">まだありません。</p>}</section>
    </div>
  );
}

// ============================================================ 外交 ============================================================
function Diplo({ g }: { g: GeoState }) {
  const [iso, setIso] = useState('JP');
  const pol = P();
  const comp = (i: string) => pol?.c[i]?.comp ?? 1;
  const rows = relList(g, iso, comp, 16);
  const moved = Object.entries(g.rel).sort((a, b) => Math.abs(b[1].d) - Math.abs(a[1].d)).slice(0, 10);
  const opts = views().filter((v) => v.def.kind === 's').sort((a, b) => b.gdpUsd - a.gdpUsd).slice(0, 60);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>外交関係</h1><p>関係（−100〜100）・信頼度・緊張度。地域・国際組織・政治制度・経済の結びつきと、ゲーム内の出来事で変わります</p></div></div>
      <label class="field"><span class="tiny sub">国を選ぶ</span><select class="input" value={iso} onChange={(e) => setIso((e.target as HTMLSelectElement).value)}>{opts.map((v) => <option value={v.iso}>{v.def.name}</option>)}</select></label>
      <section class="panel"><div class="panel-head"><h2><Flg iso={iso} /> {nm(iso)}の主な外交関係</h2></div>
        <table class="tbl geo-tbl"><thead><tr><th>相手</th><th>関係</th><th>信頼</th><th>緊張</th></tr></thead>
          <tbody>{rows.map((r) => <tr><td><Flg iso={r.iso} size={16} /> {nm(r.iso)}</td><td class={cls('num', r.v >= 20 ? 'up' : r.v <= -20 ? 'down' : '')}>{r.v}<span class="tiny sub"> {relLabel(r.v)}</span></td><td class="num">{r.tr}</td><td class="num">{r.tn}</td></tr>)}</tbody>
        </table>
      </section>
      <section class="panel"><div class="panel-head"><h2>最近大きく動いた関係</h2></div>
        {moved.length ? <ul class="geo-list">{moved.map(([k, r]) => { const [a, b] = k.split('|'); const now = relBetween(g, pol, a, b); return <li class="geo-ev"><span class="geo-flags"><Flg iso={a} size={16} /><Flg iso={b} size={16} /></span><span class="geo-ev-t"><b>{nm(a)}・{nm(b)}</b><span class="tiny sub">{relLabel(now.v)}（{now.v}）・基準から{r.d > 0 ? '+' : ''}{Math.round(r.d)}{r.pc ? `・和平合意${r.pc}回` : ''}</span></span></li>; })}</ul> : <p class="panel-body small sub">大きな変化はありません。</p>}
      </section>
    </div>
  );
}

function Sanctions({ g }: { g: GeoState }) {
  const list = g.ev.filter((e): e is IntlEv => e.t === 'i' && e.sc > 0 && isActive(e));
  return (
    <div class="stack">
      <div class="page-head"><div><h1>経済制裁</h1><p>5段階：{SANC_NAME.slice(1).join('・')}。制裁を行う側にも経済的な負担があり、交渉・政権交代・合意で緩和されます</p></div></div>
      <section class="panel"><div class="panel-head"><h2>実施中 {list.length}件</h2></div>
        {list.length ? <ul class="geo-list">{list.map((e) => { const tgt = e.sT === 'a' ? e.a : e.b, imp = e.sT === 'a' ? e.b : e.a; return (
          <li class="geo-ev"><a href={hrefOf(`/world/geo/e/${e.id}`)}><span class="geo-flags">{tgt.slice(0, 2).map((i) => <Flg iso={i} size={16} />)}</span><span class="geo-ev-t"><b>{tgt.map(nm).join('・')}への制裁</b><span class="tiny sub">実施：{imp.slice(0, 4).map(nm).join('・')}{imp.length > 4 ? 'など' : ''}／{e.ph === 'easing' ? '緩和中' : PHASE_NAME[e.ph]}</span></span><span class="geo-lv mid">段階{e.sc} {SANC_NAME[e.sc]}</span></a></li>); })}</ul> : <p class="panel-body small sub">実施中の経済制裁はありません。</p>}
      </section>
    </div>
  );
}

function Conflicts({ g }: { g: GeoState }) {
  const act = g.ev.filter((e) => (e.t === 'i' || e.lv === 6) && e.d1 === null).sort((a, b) => b.lv - a.lv || b.d0 - a.d0);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>紛争・戦争</h1><p>国際情勢は政治・外交・経済の抽象的な状態として扱います（戦闘の操作・兵器・戦術は扱いません）</p></div></div>
      <section class="panel"><div class="panel-head"><h2>発生中 {act.length}件</h2></div>{act.length ? <ul class="geo-list">{act.map((e) => <EvRow e={e} />)}</ul> : <p class="panel-body small sub">発生中の国際危機はありません。</p>}</section>
    </div>
  );
}

function Peace({ g }: { g: GeoState }) {
  const talks = g.ev.filter((e): e is IntlEv => e.t === 'i' && e.d1 === null && (e.ph === 'talks' || e.ph === 'ceasefire'));
  return (
    <div class="stack">
      <div class="page-head"><div><h1>和平・復興</h1><p>停戦→和平合意→経済活動の再開→復興投資→経済の正常化→長期的な成長または停滞。財政余力・政権の安定・制裁の解除で速さが変わります</p></div></div>
      <section class="panel"><div class="panel-head"><h2>交渉・停戦中</h2></div>{talks.length ? <ul class="geo-list">{talks.map((e) => <EvRow e={e} />)}</ul> : <p class="panel-body small sub">ありません。</p>}</section>
      <section class="panel"><div class="panel-head"><h2>復興中 {g.rec.length}か国</h2></div>
        {g.rec.length ? <ul class="geo-list">{g.rec.map((r) => (
          <li class="geo-ev"><a href={hrefOf(`/world/geo/c/${r.iso}`)}><span class="geo-flags"><Flg iso={r.iso} size={18} /></span><span class="geo-ev-t"><b>{nm(r.iso)}</b><span class="tiny sub">第{r.ph}段階 {REC_NAME[r.ph]}{r.res ? `（${r.res === 'grow' ? '成長' : '停滞'}）` : ''}・{ago(r.d0)}経過</span><span class="geo-bar"><i style={{ width: `${Math.round(r.pg)}%` }} /></span></span><span class="num small">{Math.round(r.pg)}%</span></a></li>))}</ul> : <p class="panel-body small sub">復興中の国はありません。</p>}
      </section>
    </div>
  );
}

function Market({ g }: { g: GeoState }) {
  const act = g.ev.filter((e) => e.d1 === null && (e.t === 'i' ? e.lv >= 2 : e.lv >= 3));
  const cut = geoCuts(g);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>市場への影響</h1><p>出来事ごとの推定の影響（発生・悪化のショックと、継続中の業績悪化の累計）と、当事国の株価指数の開始日からの最大下落率</p></div></div>
      <section class="panel"><div class="panel-head"><h2>資源の供給への影響（推定）</h2></div>
        <div class="panel-body">{Object.keys(cut).length ? <div class="ktiles">{Object.entries(cut).filter(([, v]) => v >= 0.1).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => <KTile l={COMM_JA[k] ?? k} v={`−${v.toFixed(1)}%`} sub="世界の供給" />)}</div> : <p class="small sub">資源の供給への影響はありません。生産・輸出との関わりが薄い国の出来事では資源価格は動きません。</p>}</div>
      </section>
      <section class="panel"><div class="panel-head"><h2>出来事ごとの影響</h2></div>
        {act.length ? <table class="tbl geo-tbl"><thead><tr><th>出来事</th><th>推定の影響</th><th>最大下落率</th></tr></thead><tbody>
          {act.map((e) => { const est = -(e.ps + e.paid) * 100; const dd = e.t === 'i' ? Math.min(0, ...Object.values(e.dd)) : null; return <tr class="clickable" onClick={() => navigate(`/world/geo/e/${e.id}`)}><td>{evTitle(e)}</td><td class="num down">{sp(est)}</td><td class="num">{dd === null ? '—' : sp(dd)}</td></tr>; })}
        </tbody></table> : <p class="panel-body small sub">市場に影響している出来事はありません。</p>}
      </section>
      <p class="tiny sub">推定の影響は当事国の株価への寄与の目安です（関係国にはその一部が及びます）。投資信託・ETFは組入企業の株価を通して影響を受けます（二重には計上しません）。</p>
    </div>
  );
}
const COMM_JA: Record<string, string> = { crude: '原油', natgas: '天然ガス', coal: '石炭', ironore: '鉄鉱石', copper: '銅', gold: '金', silver: '銀', lithium: 'リチウム', nickel: 'ニッケル', cobalt: 'コバルト', rareearth: 'レアアース', wheat: '小麦', rice: '米', corn: 'トウモロコシ', soy: '大豆', coffee: 'コーヒー', uranium: 'ウラン' };

function Timeline({ g }: { g: GeoState }) {
  const [f, setF] = useState<'all' | 'i' | 'd'>('all');
  const list = [...g.hist].filter((h) => f === 'all' || h.t === f).reverse();
  return (
    <div class="stack">
      <div class="page-head"><div><h1>歴史年表</h1><p>大きな出来事は永続的に記録されます（小さなものは直近のみ）</p></div></div>
      <div class="seg" role="group">{([['all', 'すべて'], ['i', '国際情勢'], ['d', '国内の社会不安']] as const).map(([k, l]) => <button class={f === k ? 'on' : ''} aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}</div>
      <section class="panel">{list.length ? <ul class="geo-hist">{list.map((h) => (
        <li><span class="tiny sub">{dayLabel(h.d0)} 〜 {dayLabel(h.d1)}</span><b>{h.nm}</b>
          <span class="small">最大の規模：{h.t === 'd' ? DOM_NAME[h.lv as 1] : INTL_NAME[h.lv as 1]}／原因：{h.cause}／結果：{h.out}</span>
          <span class="tiny sub">株価の最大下落率 {sp(h.dd)}・経済的負担（旧指標）GDP比{h.loss.toFixed(1)}%{h.gov.length ? `・政権交代：${h.gov.map(nm).join('・')}` : ''}{h.rec !== null ? `・復興完了 ${dayLabel(h.rec)}` : ''}</span>
          {h.sum && <a class="tiny" href={hrefOf(`/world/geo/e/${h.id}`)}>終戦報告：武力紛争{h.sum.days}日・停戦{h.sum.cfd}日・再燃{h.sum.re}回・推定死者{h.sum.rows.reduce((a, r) => a + (r[1] as number), 0).toLocaleString('ja-JP')}人（推計）</a>}</li>))}</ul> : <p class="panel-body small sub">まだ記録はありません。</p>}</section>
    </div>
  );
}

// ============================================================ 出来事の詳細 ============================================================
function EventDetail({ g, id }: { g: GeoState; id: number }) {
  const e = g.ev.find((x) => x.id === id);
  if (!e) { const h = g.hist.find((x) => x.id === id); const tr = treatyOf(g.war, id); if (h?.sum || tr) return <div class="stack">{tr && <TreatyPanel t={tr} />}{h?.sum && <WarReport s={h.sum} title={h.nm} />}</div>; return h ? <section class="panel"><div class="panel-head"><h2>{h.nm}</h2></div><p class="panel-body small">{dayLabel(h.d0)}〜{dayLabel(h.d1)}・{h.out}。詳しい記録は年表に要約されています（v35 より前の出来事は旧指標のままです）。</p></section> : <Empty>この出来事の記録はありません。</Empty>; }
  const vs = new Map(views().map((v) => [v.iso, v]));
  const pol = P();
  const sides = e.t === 'd' ? [e.iso] : [...e.a.slice(0, 2), ...e.b.slice(0, 2)];
  const stk = (iso: string) => { if (e.t !== 'i') return null; const k0 = e.k0[iso], v = vs.get(iso); return k0 && v?.stk ? (v.stk / k0 - 1) * 100 : null; };
  return (
    <div class="stack">
      <div class="page-head"><div><h1>{evTitle(e)}</h1><p>{e.t === 'd' ? CAUSE_NAME[e.cause] : e.cause}・{dayLabel(e.d0)}から</p></div></div>
      {e.t === 'i' && <WarSummary g={g} e={e} />}
      <div class="ktiles">
        <KTile l="状態" v={e.d1 === null ? PHASE_NAME[e.ph] ?? e.ph : e.ph === 'easing' ? '制裁の緩和中' : '終結'} />
        <KTile l="規模" v={`レベル${e.lv}`} sub={`${lvName(e)}（最大 ${e.t === 'd' ? DOM_NAME[e.mx] : INTL_NAME[e.mx]}）`} />
        <KTile l="経過日数" v={`${(e.d1 ?? game.day) - e.d0}日`} />
        {e.t === 'i' ? <KTile l="和平交渉" v={e.ph === 'ceasefire' ? '停戦中' : e.tk > 40 ? '進行中' : e.tk > 15 ? '模索' : '停滞'} sub={e.med ? `国際的な仲介（${e.med.toUpperCase()}）` : undefined} /> : <KTile l="参加者（推定）" v={e.pp >= 1000 ? `${(e.pp / 1000).toFixed(1)}百万人` : `${Math.round(e.pp * 10) / 10}千人`} />}
      </div>
      {e.t === 'd' ? (
        <section class="panel"><div class="panel-head"><h2>影響と政府の対応</h2></div><div class="panel-body stack" style={{ gap: 8 }}>
          <div class="ktiles"><KTile l="社会的影響度" v={`${e.si}`} /><KTile l="経済的影響度" v={`${e.ei}`} /><KTile l="政治的影響度" v={`${e.pi}`} /></div>
          {e.resp ? <p class="small"><b>政府の対応：{RESP_NAME[e.resp]}</b>　メリット：{RESP_FX[e.resp].merit}／デメリット：{RESP_FX[e.resp].demerit}。国民の反応：{e.rx === 'support' ? 'おおむね評価' : e.rx === 'mixed' ? '評価が分かれる' : '不満が残る'}</p> : <p class="small sub">政府はまだ対応を示していません。</p>}
          {e.d1 === null && (e.up > 0 || e.dn > 0) && <p class="tiny sub">見通しの目安（不満度・政府の対応から計算した参考値。将来の結果ではありません）：拡大しやすさ {e.up}／沈静化しやすさ {e.dn}</p>}
        </div></section>
      ) : (
        <section class="panel"><div class="panel-head"><h2>当事国の比較</h2><span class="tiny sub">株価指数は開始日との比較</span></div>
          <table class="tbl geo-tbl"><thead><tr><th></th>{sides.map((i) => <th><Flg iso={i} size={16} /> {nm(i)}</th>)}</tr></thead><tbody>
            <tr><td>政府支持率</td>{sides.map((i) => <td class="num">{pol?.c[i] ? `${Math.round(pol.c[i].appr)}%` : '—'}</td>)}</tr>
            <tr><td>国民不満度</td>{sides.map((i) => <td class="num">{Math.round(g.c[i]?.dis ?? 0)}</td>)}</tr>
            <tr><td>GDP成長率</td>{sides.map((i) => <td class="num">{vs.get(i) ? sp(vs.get(i)!.growth) : '—'}</td>)}</tr>
            <tr><td>インフレ率</td>{sides.map((i) => <td class="num">{vs.get(i) ? pp(vs.get(i)!.infl) : '—'}</td>)}</tr>
            <tr><td>株価指数</td>{sides.map((i) => { const x = stk(i); return <td class={cls('num', x !== null && toneOf(x))}>{x === null ? '—' : sp(x)}</td>; })}</tr>
            <tr><td>経済的負担（旧指標・概算）</td>{sides.map((i) => <td class="num">GDP比{(e.bd[i] ?? 0).toFixed(1)}%</td>)}</tr>
          </tbody></table>
          {e.sc > 0 && <p class="panel-body small">経済制裁：段階{e.sc}（{SANC_NAME[e.sc]}）。対象：{(e.sT === 'a' ? e.a : e.b).map(nm).join('・')}</p>}
          {e.rel.length > 0 && <p class="panel-body tiny sub">影響が及ぶ主な国：{e.rel.map(nm).join('・')}</p>}
        </section>
      )}
      {g.arm?.[e.id] && <ArmDetail g={g} e={e} />}
      {(() => { const tr = treatyOf(g.war, e.id); return tr ? <TreatyPanel t={tr} /> : null; })()}
      {e.d1 !== null && (() => { const h = g.hist.find((x) => x.id === e.id); return h?.sum ? <WarReport s={h.sum} title={h.nm} /> : null; })()}
      <section class="panel"><div class="panel-head"><h2>主な出来事</h2></div>
        <ul class="geo-hist">{e.log.map(([d, t]) => <li><span class="tiny sub">{d - e.d0 + 1}日目</span><span class="small">{t}</span></li>)}</ul>
      </section>
      <div class="chips-row">{evIsos(e).slice(0, 6).map((i) => <a class="chip" href={hrefOf(`/world/geo/c/${i}`)}><Flg iso={i} size={14} />{nm(i)}</a>)}</div>
    </div>
  );
}

// ============================================================ 国 ============================================================
function CountryGeo({ g, iso }: { g: GeoState; iso: string }) {
  const pol = P();
  const x = countryGeo(g, pol, iso);
  const v = views().find((y) => y.iso === iso);
  if (!x || !v) return <Empty>この国の情報はありません。</Empty>;
  const c = x.c, pc = pol?.c[iso];
  const ex = playerExposure(game.geoExpoHost(), [iso]);
  const past = g.hist.filter((h) => h.isos.includes(iso)).slice(-8).reverse();
  const govs = pc ? pc.govs.slice(-5).reverse() : [];
  const N = (l: string, val: number, bad = true) => <div class="geo-meter"><span class="tiny">{l}</span><span class="geo-bar"><i class={cls(bad && val >= 55 && 'bad', !bad && val < 40 && 'bad')} style={{ width: `${Math.round(val)}%` }} /></span><b class="num small">{Math.round(val)}</b></div>;
  return (
    <div class="stack">
      <div class="page-head"><div><h1><Flg iso={iso} size={24} /> {v.def.name}の情勢</h1><p>{pc && pol ? govLabel(pc, pol.p) : ''}</p></div><Tag iso={iso} /></div>
      <div class="ktiles">
        <KTile l="政府支持率" v={x.appr === null ? '—' : `${Math.round(x.appr)}%`} sub="ゲーム内の推定" />
        <KTile l="国民満足度" v={x.mood === null ? '—' : `${Math.round(x.mood)}`} />
        <KTile l="社会安定度" v={`${Math.round(c.st)}`} />
        <KTile l="国民不満度" v={`${Math.round(c.dis)}`} sub={x.disLabel} />
        <KTile l="インフレ率" v={pp(v.infl)} /><KTile l="失業率" v={pp(v.unemp)} />
        <KTile l="制裁" v={x.sanc ? `段階${x.sanc}` : 'なし'} /><KTile l="復興" v={x.rec ? `${REC_NAME[x.rec.ph]}（${Math.round(x.rec.pg)}%）` : '—'} />
      </div>
      <section class="panel"><div class="panel-head"><h2>不満の内訳</h2></div><div class="panel-body stack" style={{ gap: 4 }}>{c.pt.map((p, i) => N(DIS_PART[i], p))}</div></section>
      <section class="panel"><div class="panel-head"><h2>社会・政治・外交の指標</h2><span class="tiny sub">0〜100</span></div><div class="panel-body stack" style={{ gap: 4 }}>
        {N('政府への信頼度', c.tr, false)}{N('政治的不確実性', x.unc ?? 0)}{N('社会的分断', c.dv)}{N('汚職への不満', c.co)}{N('外交的孤立度', c.is)}{N('国際的信用度', c.cr, false)}
        {N('財政余力', c.fs, false)}{N('貿易依存度', c.td)}{N('輸入依存度', c.im)}{N('資源依存度', c.rd)}{N('エネルギー供給不安', c.en)}{N('生活費負担', c.lc)}{N('雇用不安', c.jb)}{N('経済的不満', c.ec)}{N('所得格差への不満', c.iq)}
        {N('社会不安の蓄積', c.ac)}{N('戦争への疲弊度', c.ft)}{N('和平希望度', c.pw, false)}{c.rc >= 0 ? N('復興進捗率', c.rc, false) : null}
      </div></section>
      <section class="panel"><div class="panel-head"><h2>発生中・最近の出来事</h2></div>{x.evs.length ? <ul class="geo-list">{x.evs.map((e) => <EvRow e={e} />)}</ul> : <p class="panel-body small sub">ありません。</p>}</section>
      <section class="panel"><div class="panel-head"><h2>関連する保有資産</h2></div><div class="panel-body"><div class="ktiles"><KTile l="関連する資産" v={shortYen(ex.amount)} /><KTile l="総資産に占める割合" v={pp(ex.share * 100)} /><KTile l="保有銘柄" v={`${ex.stocks}社`} /><KTile l="事業" v={`${ex.biz}社`} /></div></div></section>
      {govs.length > 0 && <section class="panel"><div class="panel-head"><h2>過去の政権</h2><a class="tiny" href={hrefOf(`/politics/c/${iso}`)}>政治の画面へ</a></div><ul class="geo-hist">{govs.map((gv) => <li><span class="tiny sub">{dayLabel(gv.d0)}{gv.d1 !== null ? ` 〜 ${dayLabel(gv.d1)}` : ' 〜 現在'}</span><span class="small">{gv.label}{gv.end ? `（${gv.end}）` : ''}</span></li>)}</ul></section>}
      <CountryTerr g={g} iso={iso} />
      {past.length > 0 && <section class="panel"><div class="panel-head"><h2>過去の紛争・社会不安</h2></div><ul class="geo-hist">{past.map((h) => <li><span class="tiny sub">{dayLabel(h.d0)}</span><span class="small">{h.nm}：{h.out}</span></li>)}</ul></section>}
      <div class="chips-row"><a class="chip" href={hrefOf(nationHref(iso))}>経済の詳細<ArrowRight /></a><a class="chip" href={hrefOf(`/politics/c/${iso}`)}>政治・選挙<ArrowRight /></a></div>
    </div>
  );
}

// ============================================================ 設定 ============================================================
function GeoSettingsPage({ g }: { g: GeoState }) {
  const s = settingsOf(g);
  const set = (p: Partial<GeoSettings>) => { g.set = { ...g.set, ...p }; rev.value++; };
  const T = (k: keyof GeoSettings, l: string) => <Toggle checked={!!s[k]} onChange={(v) => set({ [k]: v } as Partial<GeoSettings>)} label={l} />;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>世界情勢の設定</h1><p>このセーブだけに保存されます。OFF にすると新しい発生が止まり、発生中の出来事は自然に収束します（突然消えません）</p></div></div>
      <section class="panel"><div class="panel-head"><h2>発生頻度</h2></div><div class="panel-body"><div class="seg" role="group" aria-label="発生頻度">{FREQ_OPTIONS.map((o) => <button class={s.freq === o.v ? 'on' : ''} aria-pressed={s.freq === o.v} onClick={() => set({ freq: o.v })}>{o.label}<span class="tiny sub"> {o.v}倍</span></button>)}</div></div></section>
      <section class="panel"><div class="panel-head"><h2>個別の設定</h2></div><div class="panel-body stack" style={{ gap: 6 }}>
        {T('demo', 'デモの発生')}{T('strike', 'ストライキの発生')}{T('polcrisis', '政治危機')}{T('sanction', '経済制裁')}{T('conflict', '国際紛争')}{T('war', '国家間戦争')}{T('worldwar', '世界規模の戦争')}{T('recovery', '復興システム')}
      </div></section>
      <section class="panel"><div class="panel-head"><h2>影響度</h2></div><div class="panel-body stack" style={{ gap: 8 }}>
        {([['mkt', '市場への影響度'], ['pol', '政治への影響度']] as const).map(([k, l]) => <label class="field"><span class="small">{l}：{s[k].toFixed(1)}倍</span><input type="range" min={0} max={2} step={0.1} value={s[k]} onInput={(e) => set({ [k]: Number((e.target as HTMLInputElement).value) } as Partial<GeoSettings>)} /></label>)}
      </div></section>
      <section class="panel"><div class="panel-head"><h2>通知</h2></div><div class="panel-body stack" style={{ gap: 6 }}>
        {T('notify', '重要ニュースの通知')}{T('pause', '重大な出来事で一時停止（保有資産に大きく影響するとき）')}
      </div></section>
      <p class="tiny sub"><AlertTriangle size={12} /> 頻度を上げても、戦争などの重大な出来事は既存の危機が深刻化したときにだけ起きます。</p>
    </div>
  );
}

export { activeEvents };
