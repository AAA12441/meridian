// 国家運営：外交（世界地図・国の一覧・二国間の詳細・緊張度の内訳と履歴・外交の操作・宣戦布告）
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { NDEF, REGIONS, GOV_NAME, NEEDS_VOTE, provName, govName } from '../../../engine/nation/data';
import { TENSION_EV, TUNE, stageOf } from '../../../engine/nation/content';
import { N, activeWars, alive, cdLeft, isNeighbor, sideOf, TREATY_NAME, leaderOf } from '../../../engine/nation/core';
import { biFloor, previewTension } from '../../../engine/nation/tension';
import { ACT_NAME, GOAL_NAME, declareBlocks, declarePreview, declareWar, justification, requestVote, voteSupport } from '../../../engine/nation/war';
import { DEMAND_NAME, breakTreaty, conference, envoy, joinAlly, liftSanction, mediate, proposeTreaty, sanction, sendAid, summit, territoryTalk, treatyWill, ultimatum, ultimatumWill, type Demand } from '../../../engine/nation/diplomacy';
import { relation } from '../../../engine/nation/view';
import type { TreatyKind, WarGoal } from '../../../engine/nation/types';
import { act, bump, nrev, sim } from '../nstore';
import { go, href } from '../Shell';
import { Flag, Mark, NModal, Stat, Tens, money, pc1, people, ymText } from '../parts';
import { MAP_MODES, MapLegend, WorldMapView, type MapMode } from '../Map';

type SortK = 'tension' | 'op' | 'gdp' | 'power' | 'name';
const SORTS: [SortK, string][] = [['tension', '緊張度の高い順'], ['op', '評価の低い順'], ['gdp', 'GDPの大きい順'], ['power', '戦力の大きい順'], ['name', '名前の順']];
const FILTERS = [['all', 'すべて'], ['near', '隣国・近海'], ['ally', '同盟・条約'], ['war', '交戦中'], ['sanc', '制裁'], ['fav', 'お気に入り']] as const;

export function DiplomacyPage({ id, sub }: { id?: string; sub?: string }) {
  nrev.value;
  const s = sim!.s;
  if (id && NDEF[id] && id !== s.player) return sub === 'declare' ? <DeclareFlow id={id} /> : <Detail id={id} />;
  return <Overview />;
}

function Overview() {
  nrev.value;
  const s = sim!.s, me = s.player, n = N(s, me);
  const [mode, setMode] = useState<MapMode>('tension');
  const [sel, setSel] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [f, setF] = useState<(typeof FILTERS)[number][0]>('all');
  const [sort, setSort] = useState<SortK>('tension');
  const [reg, setReg] = useState(-1);
  const [lim, setLim] = useState(40);
  const rels = useMemo(() => alive(s).filter((x) => x.id !== me).map((x) => relation(s, me, x.id)), [s.m, sim!.s.fav.length, s.treaties.length, s.sanctions.length, s.wars.length, s.pending.length, s.tlog.length]);
  let rows = rels.filter((r) => (!q || r.name.includes(q.trim())) && (reg < 0 || NDEF[r.id].region === reg));
  rows = rows.filter((r) => (f === 'near' ? r.reach : f === 'ally' ? r.treaties.length > 0 : f === 'war' ? !!r.war : f === 'sanc' ? r.sancBy || r.sancTo : f === 'fav' ? s.fav.includes(r.id) : true));
  rows.sort((a, b) => (sort === 'tension' ? b.tension - a.tension : sort === 'op' ? a.opTo - b.opTo : sort === 'gdp' ? b.gdp - a.gdp : sort === 'power' ? b.power[0] - a.power[0] : a.name.localeCompare(b.name, 'ja')));
  const selR = sel && sel !== me ? rels.find((r) => r.id === sel) : null;
  const others = activeWars(s).filter((w) => !sideOf(w, me));
  return (
    <div class="ngrid">
      <section class="panel ncol-7">
        <div class="panel-head"><h2>世界地図</h2><div class="seg sm nmodes" role="group" aria-label="地図の表示">{MAP_MODES.map((m) => <button class={mode === m.k ? 'on' : ''} aria-pressed={mode === m.k} onClick={() => setMode(m.k)}>{m.name}</button>)}</div></div>
        <div class="panel-body">
          <WorldMapView s={s} me={me} mode={mode} sel={sel} onPick={(x) => setSel(x === sel ? null : x)} />
          <MapLegend mode={mode} />
          {selR ? <div class="nsel">
            <div class="nsel-h"><Flag n={N(s, selR.id)} size={20} /><b>{selR.name}</b><span class="tiny sub">{REGIONS[NDEF[selR.id].region]}・{govName(N(s, selR.id))}</span></div>
            <div class="row wrap" style={{ gap: 10 }}><Tens v={selR.tension} label="二国間緊張度" /><span class="small">相手からの評価 <b class="num">{selR.opTo.toFixed(0)}</b></span><span class="small">{selR.treaties.map((t) => t.name).join('・') || '条約なし'}</span></div>
            <div class="row" style={{ gap: 8 }}><button class="btn gold sm" onClick={() => go(`dip/${selR.id}`)}>この国との外交を開く</button><button class="btn sm" onClick={() => setSel(null)}>選択をやめる</button></div>
          </div> : sel === me ? <p class="small sub">自国です。ほかの国を選ぶと、関係と外交の入口が出ます。</p> : <p class="small sub">地図の国を選ぶと、関係の要約と外交の入口が出ます。</p>}
        </div>
      </section>
      <section class="panel ncol-5">
        <div class="panel-head"><h2>緊張度</h2></div>
        <div class="panel-body">
          <div class="row wrap" style={{ gap: 12 }}><Tens v={s.wd} label="世界" />{REGIONS.map((r, i) => <Tens v={s.rg[i]} label={`${r}${i === NDEF[me].region ? '（自国）' : ''}`} />)}</div>
          <p class="tiny sub">0〜19 平穏／20〜39 警戒／40〜59 緊迫／60〜79 危機／80〜100 重大危機。緊張度が100になっても、戦争は自動では始まりません。</p>
          <button class="btn sm" onClick={() => act(() => conference(s, me))} disabled={cdLeft(s, `conf:${me}`) > 0}>国際会議を開く{cdLeft(s, `conf:${me}`) > 0 ? `（あと${cdLeft(s, `conf:${me}`)}か月）` : '（世界 −4・地域 −3）'}</button>
          <h3 class="nh3">ほかの国どうしの戦争</h3>
          {others.length ? others.map((w) => { const a = leaderOf(w, 'atk'), d = leaderOf(w, 'def'); return <div class="nwarrow"><a href={href(`war/${w.id}`)}><b>{w.name}</b></a><span class="tiny sub">{ymText(w.start)}〜・{w.truce !== null ? '停戦中' : '戦闘中'}・{N(s, a).name} 対 {N(s, d).name}</span>
            <div class="row" style={{ gap: 6 }}><button class="btn sm" onClick={() => act(() => mediate(s, me, w.id))}>仲裁する</button><button class="btn sm" onClick={() => act(() => joinAlly(s, me, w.id))}>条約に基づいて参戦</button></div></div>; }) : <p class="small sub">いま、ほかの国どうしの戦争はありません。</p>}
        </div>
      </section>
      <section class="panel ncol-12">
        <div class="panel-head"><h2>国の一覧</h2><span class="tiny sub">{rows.length}か国</span></div>
        <div class="panel-body">
          <div class="nfilter">
            <input type="search" placeholder="国名でさがす" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="国名でさがす" />
            <div class="chips" role="group" aria-label="しぼりこみ">{FILTERS.map(([k, name]) => <button class={`chip ${f === k ? 'on' : ''}`} aria-pressed={f === k} onClick={() => setF(k)}>{name}</button>)}</div>
            <select value={reg} onChange={(e) => setReg(Number((e.target as HTMLSelectElement).value))} aria-label="地域"><option value={-1}>すべての地域</option>{REGIONS.map((r, i) => <option value={i}>{r}</option>)}</select>
            <select value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as SortK)} aria-label="並べ替え">{SORTS.map(([k, name]) => <option value={k}>{name}</option>)}</select>
          </div>
          <div class="nscroll"><table class="ntable click"><thead><tr><th aria-label="お気に入り">☆</th><th>国</th><th>二国間緊張度</th><th class="r">相手の評価</th><th class="r">信頼</th><th>条約・状態</th><th class="r">戦力（自国＝1・推定）</th><th class="r">GDP</th></tr></thead><tbody>
            {rows.slice(0, lim).map((r) => <tr tabIndex={0} role="link" onClick={() => go(`dip/${r.id}`)} onKeyDown={(e) => { if (e.key === 'Enter') go(`dip/${r.id}`); }}>
              <td><button class="nfav" aria-pressed={s.fav.includes(r.id)} aria-label={`${r.name}をお気に入りに${s.fav.includes(r.id) ? 'から外す' : '入れる'}`} onClick={(e) => { e.stopPropagation(); sim!.toggleFav(r.id); bump(); }}>{s.fav.includes(r.id) ? '★' : '☆'}</button></td>
              <td><Flag n={N(s, r.id)} size={16} /> <b>{r.name}</b><small class="sub">　{REGIONS[NDEF[r.id].region]}</small></td>
              <td><Tens v={r.tension} /></td><td class="r num">{r.opTo.toFixed(0)}</td><td class="r num">{r.trustTo.toFixed(0)}</td>
              <td class="small">{r.war ? <span class="nng">✕ 交戦中{r.war.truce !== null ? '（停戦）' : ''}</span> : null}{r.sancTo && <span class="nng"> 制裁中</span>}{r.sancBy && <span class="nng"> 被制裁</span>}{r.claimBy !== null && <span class="nwait"> 領土を主張される</span>}{r.claimMine !== null && <span class="nwait"> 領土を主張中</span>} {r.treaties.map((t) => t.name).join('・')}</td>
              <td class="r num">{r.power[0].toFixed(1)}〜{r.power[1].toFixed(1)}</td><td class="r num">{money(r.gdp)}</td>
            </tr>)}
            {!rows.length && <tr><td colSpan={8} class="sub">該当する国がありません。</td></tr>}
          </tbody></table></div>
          {rows.length > lim && <button class="btn sm" style={{ marginTop: 8 }} onClick={() => setLim(lim + 60)}>さらに表示（残り{rows.length - lim}か国）</button>}
          <p class="tiny sub">自国：{n.name}。他国の戦力は推定で、幅があります。</p>
        </div>
      </section>
    </div>
  );
}

const TK: TreatyKind[] = ['trade', 'fta', 'research', 'nap', 'defense', 'alliance'];

function Detail({ id }: { id: string }) {
  nrev.value;
  const s = sim!.s, me = s.player, o = N(s, id), d = NDEF[id];
  const [ask, setAsk] = useState<null | { title: string; body: string[]; run: () => void; danger?: boolean; label: string }>(null);
  if (!o.alive) return <div class="ngrid"><section class="panel ncol-12"><div class="panel-body"><p>{o.name}はすでに存在しません。</p><button class="btn" onClick={() => go('dip')}>外交へ戻る</button></div></section></div>;
  const r = relation(s, me, id);
  const logs = s.tlog.filter((t) => (t.a === me && t.b === id) || (t.a === id && t.b === me)).slice(-30).reverse();
  const floor = Math.max(biFloor(s, me, id), r.floor);
  const reasons: string[] = [];
  if (r.war) reasons.push(r.war.truce !== null ? `停戦中の戦争（下限 ${TUNE.floorTruce}）` : `交戦中（下限 ${TUNE.floorWar}）`);
  if (r.sancBy || r.sancTo) reasons.push(`経済制裁（下限 ${TUNE.floorSanction}）`);
  if (r.claimBy !== null) reasons.push(`${o.name}が${provName(r.claimBy)}の領有を主張`);
  if (r.claimMine !== null) reasons.push(`自国が${provName(r.claimMine)}の領有を主張`);
  if (r.opTo < -20) reasons.push(`相手の評価が低い（${r.opTo.toFixed(0)}）`);
  if (r.threatTo > 40) reasons.push(`相手が自国を脅威と見ている（${r.threatTo.toFixed(0)}）`);
  if (r.threatFrom > 40) reasons.push(`自国が相手を脅威と見ている（${r.threatFrom.toFixed(0)}）`);
  const cd = (k: string) => cdLeft(s, `${k}:${me}:${id}`);
  const cdT = (k: string) => (cd(k) > 0 ? `（あと${cd(k)}か月）` : '');
  const blocks = declareBlocks(s, me, id);
  const confirm = (title: string, body: string[], label: string, run: () => void, danger = false) => setAsk({ title, body, label, run, danger });
  const dem: Demand[] = ['cede', 'pay', 'lift'];
  return (
    <div class="ngrid">
      <section class="panel ncol-12">
        <div class="panel-head"><h2><Flag n={o} size={20} /> {o.name}</h2><div class="row" style={{ gap: 8 }}><button class="nfav" aria-pressed={s.fav.includes(id)} aria-label="お気に入り" onClick={() => { sim!.toggleFav(id); bump(); }}>{s.fav.includes(id) ? '★' : '☆'}</button><button class="btn sm" onClick={() => go('dip')}>外交の一覧へ</button></div></div>
        <div class="panel-body">
          <p class="small sub">{REGIONS[d.region]}・{d.arch}・{govName(o)}・首都 {o.capital}・指導者 {o.leader.name}（{o.leader.party}・ゲーム内の架空の人物）。{d.hist}</p>
          <div class="nstats">
            <Stat k="二国間緊張度" v={<Tens v={r.tension} />} sub={`いまの下限 ${floor.toFixed(0)}`} />
            <Stat k="相手からの評価" v={r.opTo.toFixed(0)} sub={`自国からの評価 ${r.opFrom.toFixed(0)}`} tone={r.opTo < -20 ? 'down' : r.opTo > 20 ? 'up' : ''} />
            <Stat k="相手からの信頼" v={r.trustTo.toFixed(0)} />
            <Stat k="相手が感じる脅威" v={r.threatTo.toFixed(0)} sub={`自国が感じる脅威 ${r.threatFrom.toFixed(0)}`} />
            <Stat k="戦力（自国＝1・推定）" v={`${r.power[0].toFixed(1)}〜${r.power[1].toFixed(1)}`} sub="公開情報からの推定" />
            <Stat k="貿易の依存" v={pc1(r.dep)} sub={`相手の依存 ${pc1(r.depThem)}`} />
            <Stat k="GDP・人口" v={money(r.gdp)} sub={people(r.pop)} />
          </div>
          <div class="row wrap small" style={{ gap: 10 }}>
            <span>条約：{r.treaties.length ? r.treaties.map((t) => `${t.name}${t.left > 0 ? `（あと${t.left}か月）` : ''}`).join('・') : 'なし'}</span>
            {r.sancTo && <span class="nng">✕ 自国が制裁中</span>}{r.sancBy && <span class="nng">✕ 相手から制裁</span>}
            {r.war && <a class="nng" href={href(`war/${r.war.id}`)}>✕ {r.war.name}（{r.war.truce !== null ? '停戦中' : '戦闘中'}）を開く</a>}
            <span>{r.reach ? (isNeighbor(me, id) ? '隣国' : '近い海をはさむ') : '遠方（軍を送れない）'}</span>
          </div>
        </div>
      </section>
      <section class="panel ncol-6">
        <div class="panel-head"><h2>緊張の原因と内訳</h2></div>
        <div class="panel-body">
          <p class="small">段階：<b>{stageOf(r.tension).name}</b>（{r.tension.toFixed(0)}）。{reasons.length ? '' : '目立った原因はありません。'}</p>
          {reasons.length > 0 && <ul class="nbul">{reasons.map((x) => <li>{x}</li>)}</ul>}
          <p class="tiny sub">平穏な月は少しずつ下がりますが、原因（係争地・制裁・低い評価・脅威）が残っているあいだは、下限 {floor.toFixed(0)} より下がりません。</p>
          <h3 class="nh3">変化の履歴</h3>
          {logs.length ? <div class="nscroll"><table class="ntable"><thead><tr><th>時期</th><th>出来事</th><th class="r">二国間</th><th class="r">地域</th><th class="r">世界</th></tr></thead><tbody>
            {logs.map((t) => <tr><td class="tiny">{ymText(t.m)}</td><td class="small">{t.note}</td>
              <td class="r num">{t.bi[1].toFixed(0)}→{t.bi[2].toFixed(0)}{Math.abs(t.bi[2] - t.bi[1] - t.bi[0]) > 0.5 && <small class="sub">（本来 {t.bi[0] > 0 ? '+' : ''}{t.bi[0]}）</small>}</td>
              <td class="r num">{t.rg[1].toFixed(0)}→{t.rg[2].toFixed(0)}</td><td class="r num">{t.wd[1].toFixed(0)}→{t.wd[2].toFixed(0)}</td></tr>)}
          </tbody></table></div> : <p class="small sub">この国との間で、緊張度を動かした出来事はまだありません。</p>}
        </div>
      </section>
      <section class="panel ncol-6">
        <div class="panel-head"><h2>外交の操作</h2></div>
        <div class="panel-body nacts">
          <h3 class="nh3">関係を良くする</h3>
          <div class="nact"><button class="btn sm" disabled={cd('summit') > 0 || !!r.war} onClick={() => act(() => summit(s, me, id))}>首脳会談{cdT('summit')}</button><small>成功すると 二国間 −8・地域 −2。6か月に1回。相手の評価が低いと失敗しやすい</small></div>
          <div class="nact"><button class="btn sm" disabled={cd('envoy') > 0} onClick={() => act(() => envoy(s, me, id))}>使節を送る{cdT('envoy')}</button><small>評価 +3・信頼 +2・二国間 −3。3か月に1回</small></div>
          <div class="nact"><button class="btn sm" disabled={cd('aid') > 0} onClick={() => act(() => sendAid(s, me, id))}>支援を送る（{money(N(s, me).gdp * 0.001)}）{cdT('aid')}</button><small>評価と信頼が上がる。二国間 −4</small></div>
          {(r.claimBy !== null || r.claimMine !== null) && <div class="nact"><button class="btn sm" disabled={cd('terr') > 0} onClick={() => confirm('領土問題の交渉', r.claimMine !== null ? [`自国が${provName(r.claimMine)}への主張を取り下げます。`, '支持率 −4・相手の評価 +18・二国間緊張度 −12。'] : [`${o.name}が主張する${provName(r.claimBy!)}について、補償金（${money(N(s, me).gdp * 0.01)}）での解決を持ちかけます。`, '相手が断ることがあります（断られたら支払いません）。'], '交渉する', () => act(() => territoryTalk(s, me, id)))}>領土問題を交渉する{cdT('terr')}</button><small>{r.claimMine !== null ? '主張を取り下げる' : '補償金で解決を持ちかける'}</small></div>}
          <h3 class="nh3">条約</h3>
          {TK.map((k) => { const has = r.treaties.some((t) => t.kind === k), w = has ? null : treatyWill(s, me, id, k); return (
            <div class="nact">{has
              ? <button class="btn sm danger" onClick={() => confirm(`${TREATY_NAME[k]}を破棄`, [`${o.name}との${TREATY_NAME[k]}を破棄します。`, '相手とほかの国からの信頼が下がります。', k === 'nap' ? `破棄から${TUNE.napWait}か月は宣戦できません。二国間緊張度 +10。` : ''].filter(Boolean), '破棄する', () => act(() => breakTreaty(s, me, id, k)), true)}>{TREATY_NAME[k]}を破棄</button>
              : <button class="btn sm" disabled={!!w!.block || cd(`prop:${k}`) > 0} onClick={() => act(() => proposeTreaty(s, me, id, k))}>{TREATY_NAME[k]}を提案</button>}
              <small>{has ? <span class="nok">✓ 締結中</span> : w!.block ? `🔒 ${w!.block}` : <>見込み：{w!.v >= w!.need ? <span class="nok">✓ 応じそう</span> : <span class="nng">✕ 応じにくい</span>}（{w!.v.toFixed(0)}／必要 {w!.need}）{w!.why[0] && `・${w!.why.join('・')}`}</>}</small></div>); })}
          <h3 class="nh3">圧力をかける</h3>
          <div class="nact">{r.sancTo
            ? <button class="btn sm" onClick={() => act(() => liftSanction(s, me, id))}>制裁を解除する</button>
            : <button class="btn sm danger" onClick={() => { const p = previewTension(s, 'sanction', me, id); confirm('経済制裁', [`${o.name}への経済制裁を始めます。`, `二国間緊張度 ${p.bi[0].toFixed(0)}→${p.bi[1].toFixed(0)}・世界 ${p.wd[0].toFixed(0)}→${p.wd[1].toFixed(0)}。制裁のあいだ、二国間の下限は ${TUNE.floorSanction} になります。`, `自国の貿易も減ります（この国への依存 ${pc1(r.dep)}）。`], '制裁する', () => act(() => sanction(s, me, id)), true); }}>経済制裁</button>}
            <small>二国間 +{TENSION_EV.sanction[0]}・地域 +{TENSION_EV.sanction[1]}・世界 +{TENSION_EV.sanction[2]}</small></div>
          {dem.map((k) => { const u = ultimatumWill(s, me, id, k), okk = k === 'cede' ? r.claimMine !== null : k === 'lift' ? r.sancBy : true; return okk && (
            <div class="nact"><button class="btn sm danger" disabled={cd('ult') > 0 || !!r.war} onClick={() => { const p = previewTension(s, 'ultimatum', me, id); confirm(`最後通告：${DEMAND_NAME[k]}`, [`${o.name}に「${DEMAND_NAME[k]}」を求める最後通告を送ります。`, `二国間緊張度 ${p.bi[0].toFixed(0)}→${p.bi[1].toFixed(0)}（受け入れても拒否しても上がります）。`, `見込み：${u.v >= 0 ? '受け入れそう' : '拒否しそう'}（${u.why.join('・')}）`, '拒否された場合、宣戦の理由として少し認められます。'], '最後通告を送る', () => act(() => ultimatum(s, me, id, k)), true); }}>最後通告：{DEMAND_NAME[k]}{cdT('ult')}</button><small>二国間 +{TENSION_EV.ultimatum[0]}。{u.v >= 0 ? '受け入れそう' : '拒否しそう'}</small></div>); })}
          <h3 class="nh3">戦争</h3>
          {r.war ? <div class="nact"><a class="btn sm" href={href(`war/${r.war.id}`)}>戦争の画面を開く</a><small>停戦・講和はここから</small></div> :
            <div class="nact"><button class="btn sm danger" data-testid="to-declare" onClick={() => go(`dip/${id}/declare`)}>宣戦布告を検討する</button><small>{blocks.length ? `いまは宣戦できません：${blocks[0].why}` : '目的と条件を確認してから決めます（ここではまだ確定しません）'}</small></div>}
        </div>
      </section>
      {ask && <NModal title={ask.title} onClose={() => setAsk(null)} foot={<><button class="btn" onClick={() => setAsk(null)}>やめる</button><button class={`btn ${ask.danger ? 'danger' : 'gold'}`} onClick={() => { const run = ask.run; setAsk(null); run(); }}>{ask.label}</button></>}>
        {ask.body.map((b) => <p>{b}</p>)}
      </NModal>}
    </div>
  );
}

const GOALS: WarGoal[] = ['territory', 'demand', 'independence', 'none'];

/** 宣戦布告：目的の選択 → 条件の確認 → 最終確認。確定は最後のボタンの1回だけ */
function DeclareFlow({ id }: { id: string }) {
  nrev.value;
  const s = sim!.s, me = s.player, A = N(s, me), B = N(s, id);
  const [step, setStep] = useState(1);
  const [goal, setGoal] = useState<WarGoal>(s.disputes.some((x) => x.by === me && s.owner[x.prov] === id) ? 'territory' : 'demand');
  const [final, setFinal] = useState(false);
  const busy = useRef(false);
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (final) backRef.current?.focus(); }, [final]);
  const blocks = declareBlocks(s, me, id);
  const voteOnly = blocks.length === 1 && blocks[0].why.includes('開戦決議');
  const pv = declarePreview(s, me, id, goal);
  const tp = previewTension(s, 'declare', me, id);
  const r = relation(s, me, id);
  const sup = voteSupport(s, me, id, goal);
  const voteCd = cdLeft(s, `vote:${me}:${id}`);
  const confirmWar = () => {
    if (busy.current) return;
    busy.current = true;
    sim!.backup(`開戦直前（${B.name}）`);
    const res = act(() => declareWar(s, me, id, goal));
    setFinal(false);
    if (res.ok) { const w = activeWars(s).find((x) => leaderOf(x, 'atk') === me && leaderOf(x, 'def') === id); go(w ? `war/${w.id}` : 'security'); }
    busy.current = false;
  };
  if (!B.alive) return <div class="ngrid"><section class="panel ncol-12"><div class="panel-body"><p>{B.name}はすでに存在しません。</p><button class="btn" onClick={() => go('dip')}>外交へ戻る</button></div></section></div>;
  return (
    <div class="ngrid">
      <section class="panel ncol-12 ndecl">
        <div class="panel-head"><h2><Flag n={B} size={18} /> {B.name}への宣戦布告を検討</h2><button class="btn sm" onClick={() => go(`dip/${id}`)}>外交に戻る</button></div>
        <div class="panel-body">
          <ol class="nsteps" aria-label="手順"><li class={step === 1 ? 'on' : 'done'}>1 目的を選ぶ</li><li class={step === 2 ? 'on' : ''}>2 条件と影響を確認</li><li class={final ? 'on' : ''}>3 最終確認</li></ol>
          {step === 1 && <>
            <p class="small">まだ何も確定していません。目的によって、開戦理由の正当性（国内と他国の受け止め）が変わります。</p>
            <div class="ngoals" role="radiogroup" aria-label="戦争の目的">
              {GOALS.map((g) => { const j = justification(s, me, id, g); return <label class={`ngoal ${goal === g ? 'on' : ''}`}><input type="radio" name="goal" checked={goal === g} onChange={() => setGoal(g)} /><span><b>{GOAL_NAME[g]}</b><small>正当性 {(j.v * 100).toFixed(0)}%：{j.why.join('・')}</small></span></label>; })}
            </div>
            <h3 class="nh3">宣戦できる条件</h3>
            {blocks.length ? <ul class="nblocks">{blocks.map((b) => <li><Mark ok={false}>{b.why}{b.left ? `（あと${b.left}か月）` : ''}</Mark><small>{b.fix}</small></li>)}</ul> : <p><Mark ok>条件を満たしています</Mark></p>}
            {NEEDS_VOTE[A.gov] && <div class="nvote">
              <b>議会の開戦決議</b>
              {pv.vote.ok ? <p class="small"><Mark ok>可決済み</Mark>（{ymText(pv.vote.until)}まで有効）</p> : <>
                <p class="small">{GOV_NAME[A.gov]}では、宣戦の前に議会の決議が必要です。賛成の見込み <b class="num">{sup.toFixed(0)}%</b>（50%以上で可決。±5%ほどぶれます）。否決されると支持率が下がり、{TUNE.cd.vote}か月は再提出できません。可決は相手国に知られ、警戒されます。</p>
                <button class="btn sm" disabled={voteCd > 0} onClick={() => act(() => requestVote(s, me, id, goal))}>議会に開戦決議を提出{voteCd > 0 ? `（あと${voteCd}か月）` : ''}</button></>}
            </div>}
            <div class="nfoot"><button class="btn" onClick={() => go(`dip/${id}`)}>戻る</button><button class="btn" onClick={() => go(`dip/${id}`)}>交渉へ</button><button class="btn gold" disabled={blocks.length > 0} onClick={() => setStep(2)}>条件と影響の確認へ</button></div>
            {blocks.length > 0 && <p class="tiny sub">{voteOnly ? '議会の決議が可決されると、次へ進めます。' : '上の条件を解消すると、次へ進めます。'}</p>}
          </>}
          {step === 2 && <>
            <div class="ngrid2">
              <div>
                <h3 class="nh3">確定している事項</h3>
                <dl class="nkv">
                  <div><dt>目的</dt><dd>{GOAL_NAME[goal]}</dd></div>
                  <div><dt>開戦の初期費用</dt><dd class="num">{money(pv.initCost)}（国庫 {money(A.treasury)}）</dd></div>
                  <div><dt>二国間緊張度</dt><dd class="num">{tp.bi[0].toFixed(0)} → {tp.bi[1].toFixed(0)}</dd></div>
                  <div><dt>地域の緊張度</dt><dd class="num">{tp.rg[0].toFixed(0)} → {tp.rg[1].toFixed(0)}{tp.rg2 && `／相手の地域 ${tp.rg2[0].toFixed(0)} → ${tp.rg2[1].toFixed(0)}`}</dd></div>
                  <div><dt>世界緊張度</dt><dd class="num">{tp.wd[0].toFixed(0)} → {tp.wd[1].toFixed(0)}{tp.mult !== 1 && <small class="sub">（影響の広がり ×{tp.mult}）</small>}</dd></div>
                  <div><dt>貿易</dt><dd>{B.name}との貿易が止まります（依存 {pc1(pv.tradeLoss)}）</dd></div>
                  <div><dt>条約</dt><dd>{r.treaties.length ? `${r.treaties.map((t) => t.name).join('・')}は失効します` : '失効する条約はありません'}</dd></div>
                  <div><dt>開戦直前の記録</dt><dd>自動でバックアップを作ります（セーブ管理から戻せます）</dd></div>
                </dl>
              </div>
              <div>
                <h3 class="nh3">推定（実際とずれることがあります）</h3>
                <dl class="nkv">
                  <div><dt>開戦理由の正当性</dt><dd>{(pv.just.v * 100).toFixed(0)}%（{pv.just.why.join('・')}）</dd></div>
                  <div><dt>毎月の戦費</dt><dd class="num">{money(pv.monthly[0])} 〜 {money(pv.monthly[1])}</dd></div>
                  <div><dt>支持率</dt><dd class="num">{pv.apprDelta.toFixed(1)}（開戦の直後）</dd></div>
                  <div><dt>戦力（自国＝1）</dt><dd class="num">{r.power[0].toFixed(1)} 〜 {r.power[1].toFixed(1)}</dd></div>
                  <div><dt>備蓄</dt><dd>燃料 {A.stock.fuel.toFixed(1)}・弾薬 {A.stock.arms.toFixed(1)}か月分（攻勢を続けると約{pv.stockMonths.toFixed(0)}か月でなくなる）</dd></div>
                  <div><dt>参戦しそうな国</dt><dd>{pv.joiners.length ? pv.joiners.map((j) => `${N(s, j.id).name}（${j.side === 'def' ? '相手側' : '自国側'}：${ACT_NAME[j.act]}の見込み）`).join('、') : 'ありません'}</dd></div>
                  <div><dt>制裁に動きそうな国</dt><dd>{pv.sancRisk.length ? pv.sancRisk.map((x) => N(s, x).name).join('・') : '少ない見込み'}</dd></div>
                </dl>
              </div>
            </div>
            <p class="small nwarn">戦争は、戦費・死傷者・避難民・貿易の停止・支持率の低下を毎月もたらします。講和や停戦は相手が応じるときだけ成立します。</p>
            <div class="nfoot"><button class="btn" onClick={() => setStep(1)}>戻る</button><button class="btn" onClick={() => go(`dip/${id}`)}>交渉へ</button><button class="btn danger" data-testid="declare-next" disabled={blocks.length > 0} onClick={() => setFinal(true)}>最終確認へ</button></div>
          </>}
        </div>
      </section>
      {final && <NModal title="最終確認" onClose={() => setFinal(false)} foot={<>
        <button class="btn" ref={backRef} onClick={() => setFinal(false)}>戻る</button>
        <button class="btn" onClick={() => { setFinal(false); go(`dip/${id}`); }}>交渉へ</button>
        <button class="btn danger" data-testid="declare-confirm" onClick={confirmWar}>{B.name}に宣戦布告する</button>
      </>}>
        <p><b>{B.name}</b>に宣戦布告します。目的は「{GOAL_NAME[goal]}」です。</p>
        <ul class="nbul"><li>初期費用 {money(pv.initCost)}・毎月の戦費 {money(pv.monthly[0])}〜{money(pv.monthly[1])}（推定）</li><li>二国間緊張度 {tp.bi[0].toFixed(0)} → {tp.bi[1].toFixed(0)}・世界 {tp.wd[0].toFixed(0)} → {tp.wd[1].toFixed(0)}</li><li>確定すると取り消せません。開戦直前の状態はバックアップに残ります。</li></ul>
      </NModal>}
    </div>
  );
}
