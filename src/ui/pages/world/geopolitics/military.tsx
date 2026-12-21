// 世界情勢 → 軍事力（v35）：ランキング・国別の年次台帳、武力紛争の詳細（概況・人的被害・経済・軍事力・経過）と終戦報告。
// 数字が主役の一覧。画像は使わない。初期値は公開資料（推計を含む）、開始後の年次値と被害・損失はゲーム内の推計（架空）。
import { useState } from 'preact/hooks';
import { game, hrefOf, navigate } from '../../../store';
import { cls, dayLabel } from '../../../format';
import { sp } from '../../../components/wx/util';
import { MiniLine } from '../../../components/wx/util';
import { Empty } from '../../../components/common';
import { WORLD_MAP } from '../../../../engine/wx/world/registry';
import type { ArmSum, DomEv, GeoState, IntlEv } from '../../../../engine/wx/geopolitics/types';
import { CAS_KEYS } from '../../../../engine/wx/geopolitics/armed';
import { METRIC_DEF, NUC_POLICY_NAME, REF_IDX_KEYS, IDX_W } from '../../../../engine/wx/geopolitics/military/data';
import {
  SORT_NAME, armLabels, armMonthText, armWhyText, casTable, fmtPeople, lossTable, milCountry, milRanking, worldArmTotals, type SortKey,
} from '../../../../engine/wx/geopolitics/military/view';
import { Flg, KTile } from '../Nations';

const nm = (iso: string) => WORLD_MAP[iso]?.name ?? iso;
const N = (x: number | null | undefined) => (x === null || x === undefined ? '—' : Math.round(x).toLocaleString('ja-JP'));
/** 十億米ドル → 表示 */
export const bUsd = (b: number) => (b >= 1000 ? `${(b / 1000).toFixed(2)}兆ドル` : b >= 0.1 ? `${(b * 10).toFixed(b >= 10 ? 0 : 1)}億ドル` : `${Math.round(b * 1000)}百万ドル`);
const SIM_NOTE = '初期値は公開資料の比較値（推計を含む）。開始後の年次の値・被害・損失はゲーム内の架空のシミュレーションです。現実の統計・予測ではありません。';

function Tag({ t }: { t: string }) {
  if (!t) return null;
  return <span class={cls('mil-tag', t === 'シミュレーション' && 'sim', t === '約' && 'est', t === '—' && 'na')}>{t}</span>;
}

// ============================================================ ランキング ============================================================
export function MilRank({ g }: { g: GeoState }) {
  const [key, setKey] = useState<SortKey>('total');
  const ms = g.mil;
  if (!ms) return <Empty>軍事力の台帳は、ゲームを1日進めると作られます。</Empty>;
  const rows = milRanking(ms, key, nm);
  const ranked = rows.filter((r) => r.rank !== null);
  const rest = rows.filter((r) => r.rank === null);
  const unit = key === 'total' ? '' : key === 'spend' ? '' : key === 'act' || key === 'res' ? '人' : key === 'mbt' ? '両' : key === 'ftr' ? '機' : key === 'nav' ? '隻' : '発';
  const val = (v: number | null) => (v === null ? '—' : key === 'total' ? v.toFixed(1) : key === 'spend' ? bUsd(v) : `${N(v)}${unit}`);
  const Row = ({ r }: { r: (typeof rows)[number] }) => (
    <tr class="clickable" onClick={() => navigate(`/world/geo/mil/${r.iso}`)}>
      <td class="num">{r.rank ?? '—'}</td>
      <td><Flg iso={r.iso} size={16} /> {r.name}{r.sub && <span class="tiny sub"><br />{r.sub}</span>}</td>
      <td class="num">{val(r.v)} <Tag t={r.tag} /></td>
      <td class={cls('num', r.diff !== null && r.diff > 0 && 'up', r.diff !== null && r.diff < 0 && 'down')}>{r.diff === null ? '—' : key === 'spend' ? sp((r.prev ? r.diff / r.prev : 0) * 100) : `${r.diff > 0 ? '+' : r.diff < 0 ? '−' : '±'}${N(Math.abs(r.diff))}`}</td>
      <td>{r.hist.length > 1 ? <MiniLine data={r.hist} w={72} h={22} /> : <span class="tiny sub">—</span>}</td>
    </tr>
  );
  const wt = worldArmTotals(g);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>軍事力</h1><p>軍事費・兵員・装備・核弾頭の年次の台帳。毎年の予算・政策・紛争で変わります（{dayLabel(game.day)}）</p></div></div>
      <div class="ktiles">
        <KTile l="武力紛争（進行中）" v={`${wt.active}件`} />
        <KTile l="武力紛争の直接死者（推計・累計）" v={fmtPeople(wt.dead)} sub="ゲーム内の推計" />
        <KTile l="累計生産損失（推計）" v={bUsd(wt.out)} sub="物的損害は別" />
      </div>
      <div class="seg mil-seg" role="group" aria-label="並べ替え">{(Object.keys(SORT_NAME) as SortKey[]).map((k) => <button class={key === k ? 'on' : ''} aria-pressed={key === k} onClick={() => setKey(k)}>{SORT_NAME[k]}</button>)}</div>
      {key === 'total' && <p class="tiny sub">「総合」はゲーム独自の参考指数（現役{IDX_W.act}・予備役{IDX_W.res}・主力戦車{IDX_W.mbt}・戦闘機{IDX_W.ftr}・実質軍事支出の5年平均{IDX_W.spend}・財政持続性{IDX_W.fisc}。全ての国で同じ項目と重み）。正式な指数に入れる就役戦闘艦艇は艦種別の内訳がそろわないため、現在は全ての国で算出していません。共通の項目が欠ける国は順位を保留します。実効値は社会的疲弊を反映した値です。</p>}
      {key === 'spend' && <p class="tiny sub">軍事費はGDP比×ゲーム内のGDP（米ドル）。照合用の40か国はSIPRI 2025（暦年・当年価格）のGDP比、ほかの国はゲーム推計（資料のある40か国の中央値と兵員の規模から）。角括弧の推計値は資料側の推計です。支出の順位は軍事力の順位ではありません。</p>}
      <section class="panel">
        <table class="tbl geo-tbl mil-tbl"><thead><tr><th>順位</th><th>国</th><th>{key === 'total' ? '実効値' : '当年末'}</th><th>前年差</th><th>推移</th></tr></thead>
          <tbody>{ranked.map((r) => <Row r={r} />)}</tbody>
        </table>
        {rest.length > 0 && <details class="panel-body"><summary class="small">順位を保留・参考表示（{rest.length}か国・地域）</summary>
          <table class="tbl geo-tbl mil-tbl"><tbody>{rest.map((r) => <Row r={r} />)}</tbody></table>
          <p class="tiny sub">「—」は不明・欠測（0ではありません）。「0」は資料の公表値または組織なしによる0。主力戦車で資料間に差がある国（GFPの戦車数を上回る等）は参考表示です。香港・マカオは中国と二重に数えないため一覧に含めません。</p>
        </details>}
      </section>
      <p class="tiny sub">{SIM_NOTE}</p>
    </div>
  );
}

// ============================================================ 国別 ============================================================
export function MilCountry({ g, iso }: { g: GeoState; iso: string }) {
  const ms = g.mil;
  const x = ms ? milCountry(ms, iso) : null;
  if (!ms || !x) return <Empty>この国・地域の軍事統計はありません。</Empty>;
  const { c, ref, rows } = x;
  const nuc = rows.find((r) => r.m === 'nucM')!;
  const nucR = rows.find((r) => r.m === 'nucR')!;
  return (
    <div class="stack">
      <div class="page-head"><div><h1><Flg iso={iso} size={24} /> {nm(iso)}の軍事力</h1><p>資料の版 {ms.ver}・ゲームの開始 {dayLabel(ms.d0)}（資料の年とゲーム内の年は別です）</p></div></div>
      {ref.note && <p class="small sub">資料の注記：{ref.note}</p>}
      <div class="ktiles">
        <KTile l="参考指数（実効）" v={c.ix ? c.ix[1].toFixed(1) : '算出不能'} sub={c.ix ? `基礎 ${c.ix[0].toFixed(1)}` : '共通の項目が欠けるため'} />
        <KTile l="軍事費（当年）" v={c.sp.s === 'u' || c.sp.s === 'n' ? '—' : bUsd(c.hs[c.hs.length - 1] ?? 0)} sub={c.sp.s === 'u' ? '未集計' : `GDP比 ${(c.sp.r + c.sp.w).toFixed(2)}%${c.sp.w ? `（うち戦時の臨時 ${c.sp.w.toFixed(1)}%）` : ''}`} />
        <KTile l="基準年の比率" v={c.sp.s === 'u' || c.sp.s === 'n' ? '—' : `${c.sp.r0.toFixed(1)}%`} sub={['US', 'CN', 'RU', 'DE', 'IN', 'JP'].includes(iso) ? 'SIPRI 2025（照合用）' : 'ゲーム推計'} />
        <KTile l="財政持続性" v={`${c.fs}`} sub="0〜100（ゲーム独自）" />
      </div>
      <section class="panel"><div class="panel-head"><h2>兵員・装備</h2><span class="tiny sub">初期値／前年／現在</span></div>
        <table class="tbl geo-tbl mil-tbl"><thead><tr><th>項目</th><th>初期値</th><th>前年</th><th>現在</th><th>純増減</th><th>過去10年</th></tr></thead><tbody>
          {rows.filter((r) => r.m !== 'nucM' && r.m !== 'nucR').map((r) => (
            <tr>
              <td>{r.name}<span class="tiny sub"><br />{METRIC_DEF[r.m][0]}</span></td>
              <td class="num">{N(r.i0)}<Tag t={r.i0 === null ? '—' : r.st0 === 'e' ? '約' : ''} /></td>
              <td class="num">{N(r.prev)}</td>
              <td class="num">{N(r.v)} <Tag t={r.tag} /></td>
              <td class={cls('num', r.v !== null && r.prev !== null && r.v > r.prev && 'up', r.v !== null && r.prev !== null && r.v < r.prev && 'down')}>{r.v !== null && r.prev !== null ? `${r.v - r.prev > 0 ? '+' : ''}${N(r.v - r.prev)}` : '—'}</td>
              <td>{r.hist.length > 1 ? <MiniLine data={r.hist} w={80} h={22} /> : <span class="tiny sub">—</span>}</td>
            </tr>))}
        </tbody></table>
        {c.v[5] !== null && <p class="panel-body tiny sub">艦艇は資料の広義の総数（補助艦・哨戒艇等を含む）で、戦闘艦数として指数に入れていません。{ref.navRef ? `艦艇の参考（一部艦種）：${ref.navRef}（総数と足しません）。` : ''}</p>}
        {c.v[5] === null && ref.navRef && <p class="panel-body tiny sub">艦艇の総数は不明です。参考（一部艦種・巡視艇等）：{ref.navRef}（総数として扱いません）。</p>}
      </section>
      <section class="panel"><div class="panel-head"><h2>前年の増減の内訳と理由</h2></div>
        <div class="panel-body stack" style={{ gap: 4 }}>{x.why.map((t) => <p class="small">{t}</p>)}</div>
        <table class="tbl geo-tbl mil-tbl"><thead><tr><th>項目</th><th>期首</th><th>増加</th><th>復帰・動員</th><th>退役・退職</th><th>保管・予備役へ</th><th>除籍損失</th><th>期末</th></tr></thead><tbody>
          {rows.filter((r) => r.yb && r.m !== 'nucR').map((r) => <tr><td>{r.name}</td>{r.yb!.map((y) => <td class="num">{N(y)}</td>)}</tr>)}
        </tbody></table>
        <p class="panel-body tiny sub">期首＋増加＋復帰・動員−退役・退職−保管・予備役へ−除籍損失＝期末。戦時の除籍損失は国単位の架空の集計値です。保管中（ゲーム内で移した分）：{rows.filter((r) => r.sto > 0).map((r) => `${r.name} ${N(r.sto)}`).join('・') || 'なし'}。</p>
      </section>
      <section class="panel"><div class="panel-head"><h2>核弾頭（独立の統計）</h2><span class="tiny sub">通常戦力の指数・被害には入れません</span></div>
        <div class="panel-body"><div class="ktiles">
          <KTile l="軍用備蓄" v={nuc.v === null ? '—' : `${N(nuc.v)}発`} sub={nuc.tag || undefined} />
          <KTile l="退役済み（解体待ち）" v={nucR.v === null ? '—' : `${N(nucR.v)}発`} />
          <KTile l="総在庫" v={x.nucTot === null ? '—' : `${N(x.nucTot)}発`} sub="両方が分かるときだけ" />
          <KTile l="政策" v={c.np ? NUC_POLICY_NAME[c.np] : '—'} sub={c.np ? 'ゲーム内の設定' : '独自保有の推計対象外'} />
        </div>
        <p class="tiny sub">初期値は SIPRI Yearbook 2026 の2026年1月の推計（確定した実数ではありません）。9か国以外の0はモデル初期値で、全ての政府が非保有を公表したという意味ではありません。他国の核弾頭の受け入れ国には数えません。</p></div>
      </section>
      <section class="panel"><div class="panel-head"><h2>参考指数の内訳</h2><span class="tiny sub">0〜100（初期データの最大値を基準にした対数）</span></div>
        <div class="panel-body"><div class="ktiles">{[...REF_IDX_KEYS, 'cship'].map((k) => <KTile l={{ act: '現役', res: '予備役', mbt: '主力戦車', ftr: '戦闘機', spend: '実質軍事支出（5年平均）', fisc: '財政持続性', cship: '就役戦闘艦艇' }[k] ?? k} v={x.parts[k] === null || x.parts[k] === undefined ? '算出不能' : (x.parts[k] as number).toFixed(1)} sub={`重み ${IDX_W[k]}`} />)}</div></div>
      </section>
      <section class="panel"><div class="panel-head"><h2>出典と状態</h2></div>
        <table class="tbl geo-tbl mil-tbl"><thead><tr><th>項目</th><th>資料</th><th>資料の年</th><th>初期の状態</th></tr></thead><tbody>
          {rows.map((r) => <tr><td>{r.name}</td><td class="small">{r.src.length ? r.src.map((s) => s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a> : s.title).reduce((a: any[], b, i) => (i ? [...a, '・', b] : [b]), []) : '—'}</td><td class="num">{r.yr ?? '不詳'}</td><td class="small">{r.st0Name}</td></tr>)}
        </tbody></table>
        <p class="panel-body tiny sub">{SIM_NOTE} 機密情報・部隊の所在・基地別の内訳・稼働率は扱いません。</p>
      </section>
      <div class="chips-row"><a class="chip" href={hrefOf('/world/geo/mil')}>軍事力の一覧へ</a><a class="chip" href={hrefOf(`/world/geo/c/${iso}`)}>この国の情勢</a></div>
    </div>
  );
}

// ============================================================ 武力紛争の詳細 ============================================================
type Tab = 'ov' | 'hum' | 'eco' | 'mil' | 'log';
const TABS: [Tab, string][] = [['ov', '概況'], ['hum', '人的被害'], ['eco', '経済'], ['mil', '軍事力'], ['log', '経過']];
const CAS_NAME = ['戦死者（軍人等）', '民間人の直接死亡', '軍人の負傷（延べ）', '民間人の負傷（延べ）', '行方不明（未解決）', '国内避難中', '国外避難中', '帰還者（累計）', '死者（区分不明）'];

export function ArmDetail({ g, e }: { g: GeoState; e: IntlEv | DomEv }) {
  const [tab, setTab] = useState<Tab>('ov');
  const ar = g.arm?.[e.id];
  const sides: [string, string[]][] = e.t === 'd' ? [[nm(e.iso), [e.iso]]] : [[`${nm(e.a[0])}側`, e.a], [`${nm(e.b[0])}側`, e.b]];
  const all = e.t === 'd' ? [e.iso] : [...e.a, ...e.b];
  const [scope, setScope] = useState<string>('all');
  if (!ar) return null;
  const isos = scope === 'all' ? all : scope.startsWith('side:') ? sides[Number(scope.slice(5))][1] : [scope];
  const tk = e.t === 'i' ? e.tk : ar.dk;
  const labels = armLabels(ar, e);
  const cas = casTable(ar, isos);
  const lo = lossTable(ar, isos);
  const dead = cas.cur[0] + cas.cur[1] + cas.cur[8];
  const Scope = () => (
    <div class="seg" role="group" aria-label="集計の範囲">
      <button class={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>全体</button>
      {sides.length > 1 && sides.map(([l], i) => <button class={scope === `side:${i}` ? 'on' : ''} onClick={() => setScope(`side:${i}`)}>{l}</button>)}
      {all.slice(0, 6).map((i) => <button class={scope === i ? 'on' : ''} onClick={() => setScope(i)}>{nm(i)}</button>)}
    </div>
  );
  return (
    <section class="panel arm">
      <div class="panel-head"><h2>武力紛争の状況</h2><span class="tiny sub">{ar.late ? `${dayLabel(ar.a0)}以降の推計（移行日から集計）` : `${dayLabel(ar.a0)}から集計`}</span></div>
      <div class="panel-body stack" style={{ gap: 8 }}>
        {labels.length > 0 && <div class="chips-row">{labels.map((l) => <span class={cls('geo-lv', (l === '泥沼化' || l.startsWith('再燃')) && 'hi', (l === '長期化' || l === '膠着') && 'mid')}>{l}</span>)}</div>}
        <nav class="seg" role="tablist">{TABS.map(([k, l]) => <button role="tab" class={tab === k ? 'on' : ''} aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</nav>
        {tab === 'ov' && <>
          {ar.a1 === null && <div class="arm-why"><b class="small">なぜ終わらないか</b><ul>{armWhyText(ar).map((t) => <li class="small">{t}</li>)}</ul></div>}
          <div class="arm-why"><b class="small">前月からの変化</b><ul>{armMonthText(ar, tk, game.day).map((t) => <li class="small">{t}</li>)}</ul></div>
          <div class="ktiles">
            <KTile l="武力紛争の期間" v={`${(ar.a1 ?? game.day) - ar.a0}日`} sub={`現在の規模で${game.day - ar.l0}日`} />
            <KTile l="停戦の日数（合計）" v={`${ar.cft}日`} sub={ar.cs ? `停戦の段階 ${ar.cs}/3` : undefined} />
            <KTile l="交渉" v={`${Math.round(tk)} / 100`} sub={`決裂${ar.fl}回・再燃${ar.re}回・違反${ar.vio}回`} />
            <KTile l="相互信頼・国内の反対" v={`${Math.round(ar.trs)}・${Math.round(ar.opp)}`} sub="0〜100（ゲーム内の推計）" />
            <KTile l="直接死者（推計）" v={fmtPeople(dead)} />
            <KTile l="累計生産損失（推計）" v={bUsd(lo.out)} sub={lo.pct !== null ? `基準年GDP比 ${lo.pct.toFixed(2)}%` : '未集計'} />
          </div>
        </>}
        {tab === 'hum' && <>
          <Scope />
          <table class="tbl geo-tbl mil-tbl"><thead><tr><th>区分</th><th>現在</th><th>前回の更新から</th><th>直近20日</th></tr></thead><tbody>
            <tr><td><b>直接死者計</b><span class="tiny sub"><br />戦死者＋民間人＋区分不明</span></td><td class="num"><b>{fmtPeople(dead)}</b></td><td class="num">{fmtPeople(cas.last[0] + cas.last[1] + cas.last[8])}</td><td class="num">{fmtPeople(cas.w20[0] + cas.w20[1] + cas.w20[8])}</td></tr>
            {CAS_KEYS.map((_, i) => <tr><td>{CAS_NAME[i]}</td><td class="num">{fmtPeople(cas.cur[i])}</td><td class={cls('num', cas.last[i] < 0 && 'up')}>{fmtPeople(cas.last[i])}</td><td class="num">{fmtPeople(cas.w20[i])}</td></tr>)}
          </tbody></table>
          <p class="tiny sub">集計開始 {cas.d0 !== null ? dayLabel(cas.d0) : '—'}・最終更新 {cas.du !== null ? dayLabel(cas.du) : '—'}。死亡・負傷・帰還は累計、行方不明・避難中は現在の人数（国内から国外への移動は二重に数えません）。負傷は重複を除けないため延べ件数。間接的な超過死亡は未推計です。すべてゲーム内の推計で、行政統計・現実の速報ではありません。</p>
        </>}
        {tab === 'eco' && <>
          <Scope />
          <div class="ktiles">
            <KTile l="累計生産損失" v={bUsd(lo.out)} sub={`戦中 ${bUsd(lo.ow)}・戦後 ${bUsd(lo.op)}`} />
            <KTile l="生産損失の基準年GDP比" v={lo.pct === null ? '未集計' : `${lo.pct.toFixed(2)}%`} sub="当事国の基準年GDPの合計で割る" />
            <KTile l="物的損害（建物・設備）" v={bUsd(lo.dm)} sub="生産損失とは別" />
            <KTile l="追加の財政支出" v={bUsd(lo.fi)} sub="戦時の臨時の軍事支出" />
            <KTile l="貿易の減少" v={bUsd(lo.tr)} />
            <KTile l="復興" v={`${bUsd(lo.rd)} / ${bUsd(lo.rn)}`} sub="復興済み／必要額" />
          </div>
          {ar.mo.length > 1 && <div class="panel-body"><span class="tiny sub">累計生産損失の推移（20日ごと）</span><MiniLine data={ar.mo.map((x) => x[3])} w={320} h={48} color="var(--down)" /></div>}
          <table class="tbl geo-tbl mil-tbl"><thead><tr><th>国</th><th>参入</th><th>基準年GDP</th><th>生産損失</th><th>GDP比</th><th>株価指数の最大下落</th></tr></thead><tbody>
            {Object.entries(ar.lo).map(([iso, l]) => <tr><td><Flg iso={iso} size={14} /> {nm(iso)}</td><td class="small">{dayLabel(l.d0)}</td><td class="num">{bUsd(l.gdp)}</td><td class="num">{bUsd(l.ow + l.op)}</td><td class="num">{l.gdp ? `${((l.ow + l.op) / l.gdp * 100).toFixed(2)}%` : '—'}</td><td class="num">{e.t === 'i' && e.dd[iso] !== undefined ? sp(e.dd[iso]) : '—'}</td></tr>)}
          </tbody></table>
          <p class="tiny sub">金額はゲーム開始時の米ドル（実質）。生産損失＝平時想定の年間実質GDP×日数÷240×生産の低下割合（ゲームの仮定）。軍事予算の全額や時価総額の減少を足した「総損失」は作りません。復興の投資は過去の損失から差し引きません。為替の変動は未集計です。</p>
          <div class="chips-row">{all.slice(0, 4).map((i) => <a class="chip" href={hrefOf(`/world/geo/c/${i}`)}>{nm(i)}の関連資産</a>)}<a class="chip" href={hrefOf('/world/geo/market')}>市場への影響</a></div>
        </>}
        {tab === 'mil' && <MilCompare g={g} isos={all} a0={ar.a0} />}
        {tab === 'log' && <>
          <ul class="geo-hist">{[...ar.ms].reverse().map(([d, t]) => <li><span class="tiny sub">{dayLabel(d)}</span><span class="small">{t}</span></li>)}<li><span class="tiny sub">{dayLabel(ar.a0)}</span><span class="small">{ar.late ? '集計の開始（この日より前の被害は集計していません）' : '武力紛争の開始'}</span></li></ul>
          {ar.mo.length > 0 && <>
            <h4 class="small">20日ごとの推移（ゲーム内の推計）</h4>
            <table class="tbl geo-tbl"><thead><tr><th>日付</th><th>直接死者計</th><th>避難中</th><th>累計生産損失</th><th>停戦</th></tr></thead><tbody>
              {[...ar.mo].reverse().slice(0, 12).map((m) => <tr><td class="tiny">{dayLabel(m[0])}</td><td class="num">{fmtPeople(m[1])}</td><td class="num">{fmtPeople(m[2])}</td><td class="num">{bUsd(m[3])}</td><td class="tiny">{['—', '暫定', '履行確認', '安定'][m[5]] ?? '—'}</td></tr>)}
            </tbody></table>
          </>}
        </>}
      </div>
    </section>
  );
}

function MilCompare({ g, isos, a0 }: { g: GeoState; isos: string[]; a0: number }) {
  const ms = g.mil;
  if (!ms) return <p class="small sub">軍事力の台帳はまだありません。</p>;
  const yrs = Math.max(0, Math.floor(game.day / 240) - Math.floor(a0 / 240));
  return (
    <>
      <table class="tbl geo-tbl mil-tbl"><thead><tr><th></th>{isos.slice(0, 4).map((i) => <th><Flg iso={i} size={14} /> {nm(i)}</th>)}</tr></thead><tbody>
        {([['act', '現役兵員'], ['mbt', '主力戦車'], ['ftr', '戦闘機']] as const).map(([k, l]) => {
          const idx = { act: 0, mbt: 2, ftr: 4 }[k];
          return <tr><td>{l}</td>{isos.slice(0, 4).map((i) => { const c = ms.c[i]; const h = c?.h[idx] ?? []; const st = h.length > yrs ? h[h.length - 1 - yrs] : null; return <td class="num">{N(c?.v[idx])}<span class="tiny sub"><br />開始時 {st === null || st < 0 ? '—' : N(st)}</span>{h.filter((x) => x >= 0).length > 1 && <MiniLine data={h.filter((x) => x >= 0)} w={60} h={18} />}</td>; })}</tr>;
        })}
        <tr><td>軍事費（GDP比）</td>{isos.slice(0, 4).map((i) => { const c = ms.c[i]; return <td class="num">{c && c.sp.s !== 'u' && c.sp.s !== 'n' ? `${(c.sp.r + c.sp.w).toFixed(1)}%` : '—'}</td>; })}</tr>
        <tr><td>戦争への疲弊度</td>{isos.slice(0, 4).map((i) => <td class="num">{Math.round(g.c[i]?.ft ?? 0)}</td>)}</tr>
        <tr><td>参考指数（実効）</td>{isos.slice(0, 4).map((i) => <td class="num">{ms.c[i]?.ix ? ms.c[i].ix![1].toFixed(1) : '算出不能'}</td>)}</tr>
      </tbody></table>
      <p class="tiny sub">軍事力の差は外交的な結末への限定的な補正だけに使います（停戦・和平・経済危機・政権交代で結果は変わります）。比較できる共通の項目が乏しい場合は、両陣営とも従来の抽象的な判定を使います。</p>
    </>
  );
}

/** 終戦報告（年表から開く。イベント本体が整理された後も） */
export function WarReport({ s, title }: { s: ArmSum; title: string }) {
  const tot = s.rows.reduce((a, r) => a + (r[1] as number), 0);
  const out = s.rows.reduce((a, r) => a + (r[10] as number), 0);
  return (
    <section class="panel"><div class="panel-head"><h2>終戦報告：{title}</h2>{s.late ? <span class="tiny sub">移行日以降の推計</span> : null}</div>
      <div class="panel-body stack" style={{ gap: 8 }}>
        <div class="ktiles">
          <KTile l="開始・終了" v={`${dayLabel(s.a0)}〜`} sub={dayLabel(s.a1)} />
          <KTile l="実際の武力紛争の期間" v={`${s.days}日`} sub={`停戦 ${s.cfd}日`} />
          <KTile l="再燃・交渉決裂" v={`${s.re}回・${s.fl}回`} />
          <KTile l="直接死者（推計）" v={fmtPeople(tot)} />
          <KTile l="累計生産損失（推計）" v={bUsd(out)} />
        </div>
        <table class="tbl geo-tbl mil-tbl"><thead><tr><th>国</th><th>直接死者</th><th>うち戦死者</th><th>民間人</th><th>行方不明</th><th>避難中</th><th>帰還者</th><th>生産損失</th><th>物的損害</th><th>復興済み</th></tr></thead><tbody>
          {s.rows.map((r) => <tr><td><Flg iso={r[0]} size={14} /> {nm(r[0])}</td><td class="num">{fmtPeople(r[1] as number)}</td><td class="num">{fmtPeople(r[2] as number)}</td><td class="num">{fmtPeople(r[3] as number)}</td><td class="num">{fmtPeople(r[6] as number)}</td><td class="num">{fmtPeople((r[7] as number) + (r[8] as number))}</td><td class="num">{fmtPeople(r[9] as number)}</td><td class="num">{bUsd(r[10] as number)}</td><td class="num">{bUsd(r[11] as number)}</td><td class="num">{bUsd(r[12] as number)}</td></tr>)}
        </tbody></table>
        {s.ms.length > 0 && <ul class="geo-hist">{s.ms.map(([d, t]) => <li><span class="tiny sub">{dayLabel(d)}</span><span class="small">{t}</span></li>)}</ul>}
        <p class="tiny sub">ゲーム内の架空の出来事と推計です。被害は記録として表示するもので、成績・報酬の対象ではありません。人的被害・物的損害の累計は和平後も消えず、避難中の人数・未復旧額だけが回復に応じて減ります。</p>
      </div>
    </section>
  );
}

/** 紛争の一覧の補足（規模・日数・ラベル・推定死者計・累計生産損失） */
export function ArmBrief({ g, e }: { g: GeoState; e: IntlEv | DomEv }) {
  const ar = g.arm?.[e.id];
  if (!ar) return null;
  const lo = lossTable(ar, e.t === 'd' ? [e.iso] : [...e.a, ...e.b]);
  const L = armLabels(ar, e);
  return <span class="tiny sub arm-brief">{L.length ? `${L.join('・')}／` : ''}武力紛争{(ar.a1 ?? game.day) - ar.a0}日・推定死者{fmtPeople(lo.dead)}・累計生産損失{bUsd(lo.out)}</span>;
}
