// 世界情勢 → 戦争の要約（v42）：何が変わったか・戦況バー・目的・参加国・保有資産への影響・差分図・講和の戦前→戦後・領土台帳。
// 表示はゲーム内の状態から作る（内部の乱数・確率は出さない）。出来事・地域はすべて架空（仮想区画）。初期の統計とは区別して表示する。
import { game, hrefOf } from '../../../store';
import { cls, dayLabel, shortYen } from '../../../format';
import { MiniLine } from '../../../components/wx/util';
import { WORLD_MAP } from '../../../../engine/wx/world/registry';
import { GEO, GEO_LAT0, GEO_W } from '../../../../engine/wx/world/geo';
import type { GeoState, IntlEv } from '../../../../engine/wx/geopolitics/types';
import { geoViews } from '../../../../engine/wx/geopolitics/view';
import { playerExposure } from '../../../../engine/wx/geopolitics/exposure';
import { forceOf, TERM_NAME } from '../../../../engine/wx/geopolitics/war/sim';
import { GEO_KIND_NAME, geoKind, regionLabel } from '../../../../engine/wx/geopolitics/war/geo';
import { aimsOf, partsOf, regionMarks, terrLedger, treatyOf, warChanges, TREATY_COLS } from '../../../../engine/wx/geopolitics/war/view';
import type { Treaty } from '../../../../engine/wx/geopolitics/war/types';
import { lossTable, fmtPeople } from '../../../../engine/wx/geopolitics/military/view';
import { Flg, KTile } from '../Nations';
import { bUsd } from './military';

const nm = (iso: string) => WORLD_MAP[iso]?.name ?? iso;
const KEY_NAME: Record<string, string> = { act: '現役兵員', mbt: '主力戦車', ftr: '戦闘機' };
export const WAR_NOTE = '地域は国の中を方角で分けたゲーム用の仮想区画で、実在の行政区分・係争地の帰属を表すものではありません。占領・割譲・賠償はこのセーブ内の架空の出来事です。';

// ============================================================ 戦況の要約（出来事の詳細の先頭） ============================================================
export function WarSummary({ g, e }: { g: GeoState; e: IntlEv }) {
  const ws = g.war;
  const w = ws?.w[e.id];
  if (!ws || !w) return null;
  const day = game.day;
  const V = new Map(geoViews(game.wx.viewsCached()).map((v) => [v.iso, v]));
  const f = e.d1 === null ? forceOf({ ws, day, mil: g.mil, g, V }, e) : null;
  const share = f ? f.share : w.sh.length ? w.sh[w.sh.length - 1][1] : 0.5;
  const ch = warChanges(ws, w, day, 30).slice(0, 6);
  const parts = partsOf(ws, w, day);
  const direct = parts.filter((p) => p.direct), support = parts.filter((p) => !p.direct && p.d1 === null), left = parts.filter((p) => !p.main && p.d1 !== null);
  const aims = aimsOf(w);
  const ar = g.arm?.[e.id];
  const lo = ar ? lossTable(ar, [...e.a, ...e.b]) : null;
  const ex = playerExposure(game.geoExpoHost(), [...e.a, ...e.b]);
  const A = nm(w.la), B = nm(w.lb);
  const kind = geoKind(w.la, w.lb);
  return (
    <section class="panel war-sum">
      <div class="panel-head"><h2>何が変わったか</h2><span class="tiny sub">直近30日</span></div>
      <div class="panel-body stack" style={{ gap: 10 }}>
        {ch.length ? <ul class="war-ch">{ch.map((c) => <li class={cls('small', `k-${c.k}`)}><span class="tiny sub">{dayLabel(c.d)}</span> {c.t}</li>)}</ul> : <p class="small sub">直近30日に参加国・支配地域の変化はありません。</p>}
        <div class="war-bar-wrap" aria-label={`戦況：${A}側 ${Math.round(share * 100)}%・${B}側 ${Math.round((1 - share) * 100)}%`}>
          <div class="war-bar-l"><span class="small"><Flg iso={w.la} size={14} /> {A}側</span><span class="small">{B}側 <Flg iso={w.lb} size={14} /></span></div>
          <div class="war-bar"><i style={{ width: `${Math.round(share * 100)}%` }} /><b style={{ left: '50%' }} /></div>
          <div class="war-bar-l"><span class="num small">{Math.round(share * 100)}%</span><span class="tiny sub">{e.d1 !== null ? '終結時の実効戦力の比' : f?.abs ? '比較できる軍事の項目が乏しく、GDPなどの抽象的な判定' : `実効戦力の比（${f?.keys.map((k) => KEY_NAME[k] ?? k).join('・')}・信頼度 ${Math.round((f?.conf ?? 0) * 100)}%）`}</span><span class="num small">{Math.round((1 - share) * 100)}%</span></div>
          {w.sh.length > 2 && <MiniLine data={w.sh.map((x) => x[1] * 100)} w={320} h={36} />}
        </div>
        <div class="ktiles">
          <KTile l="経過日数" v={`${(e.d1 ?? day) - e.d0}日`} sub={dayLabel(e.d0)} />
          <KTile l="直接参戦" v={`${direct.length}か国`} sub={`支援 ${support.length}か国・離脱 ${left.length}`} />
          {lo && <KTile l="直接死者（推計）" v={fmtPeople(lo.dead)} sub={`累計生産損失 ${bUsd(lo.out)}`} />}
          <KTile l="あなたの資産への影響" v={ex.amount > 0 ? shortYen(ex.amount) : 'なし'} sub={ex.amount > 0 ? `総資産の${(ex.share * 100).toFixed(1)}%が当事国に関係` : '当事国の銘柄・事業を持っていません'} />
        </div>
        <div class="arm-why">
          <b class="small">目的</b>
          <ul>
            <li class="small">動機：{aims.mot}（{aims.why}）{aims.late ? '・旧セーブから引き継いだ戦争のため目的は推定' : ''}</li>
            <li class="small">{A}：{aims.a}／{B}：{aims.b}</li>
            {aims.tg.length > 0 && <li class="small">対象地域：{aims.tg.join('、')}</li>}
            <li class="small">終結条件：{aims.end}</li>
            <li class="small">地理：{GEO_KIND_NAME[kind]}</li>
          </ul>
        </div>
        <WarDiff g={g} isos={[...new Set([w.la, w.lb, ...e.a, ...e.b])]} sides={{ a: e.a, b: e.b }} />
        <ul class="war-plist">
          {parts.filter((p) => p.d1 === null || !p.main).map((p) => <li class={cls(p.d1 !== null && 'off', p.direct && 'dir')}>
            <div class="war-p1"><span><Flg iso={p.iso} size={14} /> <b class="small">{nm(p.iso)}</b> <span class="tiny sub">{p.side === '-' ? '中立' : p.side === 'a' ? `${A}側` : `${B}側`}・{dayLabel(p.d0)}〜</span></span><span class={cls('geo-lv', p.direct && 'hi')}>{p.roles}</span></div>
            <div class="tiny sub">{p.direct ? `${p.arr >= 1 ? '到着済み' : `到着 ${Math.round(p.arr * 100)}%（約${p.arrDays}日）`}・配分 ${Math.round(p.al * 100)}%${!p.main && p.km ? `・約${Math.round(p.km / 100) * 100}km` : ''}` : ''}{p.aid ? '兵器の供与済み・' : ''}{p.ec > 0 ? `支援 ${bUsd(p.ec)}・` : ''}{p.main ? '' : `理由：${p.why}`}</div>
          </li>)}
        </ul>
        <p class="tiny sub">実効戦力＝配分率×到着×即応性×継戦能力（ゲームの仮定）。遠方からの参戦は到着まで戦力に数えません。{WAR_NOTE}</p>
      </div>
    </section>
  );
}

// ============================================================ 差分図（小さな地図） ============================================================
const MK = GEO_W / 360;
const gx = (lon: number) => (lon + 180) * MK, gy = (lat: number) => (GEO_LAT0 - lat) * MK;
export function WarDiff({ g, isos, sides }: { g: GeoState; isos: string[]; sides: { a: string[]; b: string[] } }) {
  const ds = isos.map((i) => WORLD_MAP[i]).filter(Boolean);
  if (!ds.length) return null;
  // 主な当事国の範囲（遠い参戦国は地図の端に寄せず、凡例に出す）
  const core = ds.slice(0, 2);
  const xs = core.map((d) => gx(d.lon)), ys = core.map((d) => gy(d.lat));
  const span = Math.max(36, Math.max(...xs) - Math.min(...xs) + 30, (Math.max(...ys) - Math.min(...ys) + 30) * 2);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const vb = `${(cx - span / 2).toFixed(1)} ${(cy - span / 4).toFixed(1)} ${span.toFixed(1)} ${(span / 2).toFixed(1)}`;
  const sideOf = (iso: string) => (sides.a.includes(iso) ? 'a' : sides.b.includes(iso) ? 'b' : '');
  const marks = regionMarks(g.war, isos.slice(0, 2)).filter((m) => !m.cap || m.kind !== 'none');
  const R = span / 28;
  const far = isos.filter((i) => { const d = WORLD_MAP[i]; if (!d) return false; const x = gx(d.lon), y = gy(d.lat); return Math.abs(x - cx) > span / 2 || Math.abs(y - cy) > span / 4; });
  return (
    <figure class="war-map">
      <svg viewBox={vb} role="img" aria-label="当事国と支配地域の差分図">
        <defs><pattern id="war-hatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="3" fill="var(--panel)" /><line x1="0" y1="0" x2="0" y2="3" stroke="var(--down)" stroke-width="1.6" /></pattern></defs>
        {Object.entries(GEO).map(([iso, d]) => <path d={d} class={cls('wm-c', sideOf(iso) && `s-${sideOf(iso)}`)} />)}
        {marks.map((m) => {
          const d = WORLD_MAP[m.iso];
          const a = (m.ang < 0 ? 0 : m.ang) * Math.PI / 180, r = m.cap ? 0 : R * 1.4;
          const x = gx(d.lon) + Math.sin(a) * r, y = gy(d.lat) - Math.cos(a) * r;
          return <g><circle cx={x} cy={y} r={R * 0.55} class={cls('wm-r', `k-${m.kind}`)} fill={m.kind === 'occ' ? 'url(#war-hatch)' : undefined} /><title>{regionLabel(m.id)}：{m.kind === 'occ' ? `${nm(m.c)}が占領中` : m.kind === 'ceded' ? `${nm(m.o)}へ割譲` : m.kind === 'frozen' ? '凍結（帰属未確定）' : '変化なし'}</title></g>;
        })}
      </svg>
      <figcaption class="geo-legend">
        <span><i class="wm-sw s-a" />{nm(isos[0])}側</span><span><i class="wm-sw s-b" />{nm(isos[1])}側</span>
        <span><i class="wm-sw k-occ" />占領中</span><span><i class="wm-sw k-ceded" />割譲済み</span><span><i class="wm-sw k-frozen" />凍結</span>
        {far.length > 0 && <span class="tiny sub">地図の外：{far.map(nm).join('・')}</span>}
      </figcaption>
    </figure>
  );
}

// ============================================================ 講和：戦前→戦後 ============================================================
export function TreatyPanel({ t }: { t: Treaty }) {
  const isos = Object.keys(t.pre);
  const f = (k: number, x: number | undefined) => (x === undefined ? '—' : k === 0 ? `${x.toFixed(x >= 10 ? 1 : 2)}百万人` : k === 3 ? `${x}` : bUsd(x));
  return (
    <section class="panel">
      <div class="panel-head"><h2>講和条約</h2><span class="tiny sub">{dayLabel(t.d)}・{t.id}</span></div>
      <div class="panel-body stack" style={{ gap: 8 }}>
        <div class="chips-row">{t.terms.map((x) => <span class={cls('geo-lv', (x === 'cede' || x === 'swap') && 'hi', x === 'freeze' && 'mid')}>{TERM_NAME[x]}</span>)}</div>
        {t.why.length > 0 && <ul class="small">{t.why.map((x) => <li>{x}</li>)}</ul>}
        {t.ced.length > 0 && <p class="small"><b>帰属の変更：</b>{t.ced.map(([id, a, b]) => `${regionLabel(id)}（${nm(a)}→${nm(b)}）`).join('、')}</p>}
        {t.ret.length > 0 && <p class="small"><b>返還・撤兵：</b>{t.ret.map(([id, , b]) => `${regionLabel(id)}（${nm(b)}へ）`).join('、')}</p>}
        {t.frz.length > 0 && <p class="small"><b>支配線で凍結：</b>{t.frz.map(([id, c]) => `${regionLabel(id)}（実効支配 ${nm(c)}・帰属は未確定）`).join('、')}</p>}
        {t.adm.length > 0 && <p class="small"><b>期限付き管理：</b>{t.adm.map(([id, c, d]) => `${regionLabel(id)}（${nm(c)}が${dayLabel(d)}まで）`).join('、')}</p>}
        {isos.length > 0 && <table class="tbl geo-tbl mil-tbl war-tr"><thead><tr><th>国</th>{TREATY_COLS.map((c) => <th>{c}</th>)}</tr></thead><tbody>
          {isos.map((iso) => <tr><td><Flg iso={iso} size={14} /> {nm(iso)}</td>{TREATY_COLS.map((_, k) => { const a = t.pre[iso]?.[k], b = t.post[iso]?.[k]; const chg = a !== undefined && b !== undefined && Math.abs(b - a) > 1e-3; return <td class={cls('num', chg && (b! < a! ? 'down' : 'up'))}>{f(k, a)}{chg ? <><br />→ {f(k, b)}</> : null}</td>; })}</tr>)}
        </tbody></table>}
        <p class="tiny sub">戦前→戦後。人口・生産能力・税源は基準年の統計を仮想区画に配分した値（被害・占領を差し引いた後）で、現実の統計ではありません。{WAR_NOTE}</p>
      </div>
    </section>
  );
}

// ============================================================ 領土台帳 ============================================================
export function TerrPage({ g }: { g: GeoState }) {
  const rows = terrLedger(g.war);
  const tr = [...(g.war?.tr ?? [])].reverse();
  return (
    <div class="stack">
      <div class="page-head"><div><h1>領土と講和</h1><p>占領・割譲・凍結された仮想区画と、締結された講和条約</p></div></div>
      <section class="panel"><div class="panel-head"><h2>領土台帳</h2><span class="tiny sub">変化のあった地域だけ</span></div>
        {rows.length ? <TerrTable rows={rows} /> : <p class="panel-body small sub">まだ支配・帰属が変わった地域はありません。</p>}
      </section>
      <section class="panel"><div class="panel-head"><h2>講和条約</h2></div>
        {tr.length ? <ul class="geo-hist">{tr.map((t) => <li><span class="tiny sub">{dayLabel(t.d)}</span><a class="small" href={hrefOf(`/world/geo/e/${t.ev}`)}>{t.nm}：{t.terms.map((x) => TERM_NAME[x]).join('・')}</a></li>)}</ul> : <p class="panel-body small sub">まだ講和条約はありません。</p>}
      </section>
      <p class="tiny sub">{WAR_NOTE}</p>
    </div>
  );
}
export function TerrTable({ rows }: { rows: ReturnType<typeof terrLedger> }) {
  return (
    <table class="tbl geo-tbl mil-tbl"><thead><tr><th>地域</th><th>帰属</th><th>実効支配</th><th>状態</th><th>設備の被害</th><th>最後の変化</th></tr></thead><tbody>
      {rows.map((r) => <tr><td class="small">{r.label}</td><td><Flg iso={r.o} size={14} /> {nm(r.o)}</td><td><Flg iso={r.c} size={14} /> {nm(r.c)}</td><td class="small">{r.st}</td><td class="num">{Math.round(r.dm * 100)}%</td><td class="tiny">{dayLabel(r.since)}<br />{r.last}</td></tr>)}
    </tbody></table>
  );
}
/** 国の画面の欄 */
export function CountryTerr({ g, iso }: { g: GeoState; iso: string }) {
  const rows = terrLedger(g.war, iso);
  if (!rows.length) return null;
  return <section class="panel"><div class="panel-head"><h2>領土の変化</h2><a class="tiny" href={hrefOf('/world/geo/terr')}>領土台帳</a></div><TerrTable rows={rows} /><p class="panel-body tiny sub">{WAR_NOTE}</p></section>;
}
