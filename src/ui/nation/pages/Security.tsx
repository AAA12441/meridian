// 国家運営：安全保障（軍・動員・備蓄・国民保護）と戦争の専用画面（方針・戦費・被害・停戦・講和・単独講和）
import { useState } from 'preact/hooks';
import { provName } from '../../../engine/nation/data';
import { TUNE } from '../../../engine/nation/content';
import { N, activeWars, cdLeft, deployable, leaderOf, power, sideOf, warsOf } from '../../../engine/nation/core';
import { warCostMonth, reconRate, avgDmg } from '../../../engine/nation/economy';
import { GOAL_NAME, STANCE_NAME, emptyTerms, peaceWill, proposePeace, separatePeace, validateTerms } from '../../../engine/nation/war';
import { joinAlly, mediate } from '../../../engine/nation/diplomacy';
import { warView } from '../../../engine/nation/view';
import type { PeaceTerms, War, WarStance } from '../../../engine/nation/types';
import { act, nrev, sim } from '../nstore';
import { go, href } from '../Shell';
import { Bar, Flag, Mark, NModal, Stat, money, people, ymText } from '../parts';

const MOB = ['平時', '部分動員', '総動員'];
const STOCK: ['food' | 'fuel' | 'med' | 'arms', string][] = [['food', '食料'], ['fuel', '燃料'], ['med', '医薬品'], ['arms', '弾薬・装備']];
const PROT: ['evac' | 'medical' | 'goods' | 'comp', string, string][] = [['evac', '住民の避難を支援', '戦争疲弊 −4'], ['medical', '医療体制を拡充', '戦争疲弊 −4・負傷者の回復'], ['goods', '生活必需品を確保', '戦争疲弊 −4・食料の備蓄 +1か月'], ['comp', '遺族と負傷者への補償', '戦争疲弊 −4・支持率 +2']];
const STANCES: WarStance[] = ['defend', 'hold', 'push', 'ceasefire'];
const STANCE_NOTE: Record<WarStance, string> = { defend: '損失と戦費を抑える。前線は進みにくい', hold: '標準', push: '前線を進めやすいが、損失・戦費・備蓄の消費が増える', ceasefire: '戦闘を最小にして交渉を優先する。相手が停戦に応じやすくなるわけではありません' };

export function SecurityPage({ warId }: { warId?: number }) {
  nrev.value;
  const s = sim!.s;
  const w = warId !== undefined ? s.wars.find((x) => x.id === warId) : null;
  if (w) return <WarScreen w={w} />;
  return <Overview />;
}

function Overview() {
  nrev.value;
  const s = sim!.s, n = N(s, s.player);
  const [ask, setAsk] = useState<null | 1 | 2>(null);
  const wars = warsOf(s, n.id), cost = warCostMonth(s, n);
  const past = s.wars.filter((w) => w.end !== null && w.sides.some((x) => x.id === n.id));
  const dmg = avgDmg(s, n.id);
  return (
    <div class="ngrid">
      {wars.length > 0 && <section class="panel ncol-12 nwarpanel">
        <div class="panel-head"><h2>参加している戦争</h2><span class="tiny sub">合計の負担：戦費 月{money(cost.total)}・戦争疲弊 {n.exh.toFixed(0)}</span></div>
        <div class="panel-body">{wars.map((w) => { const v = warView(s, w, n.id); return <a class="nwarcard" href={href(`war/${w.id}`)}><b>{w.name}</b><span>{w.truce !== null ? '停戦中' : '戦闘中'}・{v.months}か月目</span><span>戦況 <b class={`num ${v.score < 0 ? 'nng' : 'nok'}`}>{v.score > 0 ? '+' : ''}{v.score.toFixed(0)}</b></span><span>戦費 月{money(v.cost)}</span><span class="btn sm">開く</span></a>; })}</div>
      </section>}
      <section class="panel ncol-6">
        <div class="panel-head"><h2>軍</h2></div>
        <div class="panel-body">
          <div class="nstats">
            <Stat k="現役" v={people(n.mil.active)} /><Stat k="予備役" v={people(n.mil.reserve)} /><Stat k="いま動かせる兵力" v={people(deployable(n))} /><Stat k="軍事力（指数）" v={power(s, n).toFixed(0)} />
          </div>
          <div class="nmeters">
            <div><span>訓練</span><Bar v={n.mil.train} /><b class="num">{n.mil.train.toFixed(0)}</b></div>
            <div><span>装備</span><Bar v={n.mil.equip} /><b class="num">{n.mil.equip.toFixed(0)}</b></div>
            <div><span>士気</span><Bar v={n.mil.morale} tone={n.mil.morale < 35 ? 'neg' : ''} /><b class="num">{n.mil.morale.toFixed(0)}</b></div>
          </div>
          <p class="tiny sub">訓練と装備は、防衛の予算（財政・産業）で少しずつ変わります。</p>
          <h3 class="nh3">動員</h3>
          <p class="small">いま：<b>{MOB[n.mob]}</b>{n.mobTo !== n.mob && <span class="nwait">　… {MOB[n.mobTo]}へ準備中（あと{n.mobT}か月）</span>}</p>
          <div class="row wrap" style={{ gap: 8 }}>
            {([0, 1, 2] as const).map((lv) => <button class={`btn sm ${lv > 0 ? 'danger' : ''}`} disabled={n.mobTo === lv} onClick={() => (lv > n.mob ? setAsk(lv as 1 | 2) : act(() => sim!.mobilize(lv)))}>{MOB[lv]}{lv === 0 ? 'に戻す' : 'にする'}</button>)}
          </div>
          <p class="tiny sub">部分動員：予備役の40%・準備{TUNE.mobPrep[1]}か月・成長率 年−{(TUNE.mobDrag[1] * 100).toFixed(1)}%。総動員：予備役の90%・準備{TUNE.mobPrep[2]}か月・成長率 年−{(TUNE.mobDrag[2] * 100).toFixed(0)}%。動員は周辺国の緊張を上げます（二国間 +12）。</p>
        </div>
      </section>
      <section class="panel ncol-6">
        <div class="panel-head"><h2>備蓄</h2><span class="tiny sub">平時の消費で何か月分か</span></div>
        <div class="panel-body">
          {STOCK.map(([k, name]) => <div class="nstock"><span>{name}</span><Bar v={n.stock[k]} max={6 + (n.built.depot ?? 0) * 3} tone={n.stock[k] < 1.5 ? 'neg' : 'pos'} label={name} /><b class="num">{n.stock[k].toFixed(1)}か月</b><button class="btn sm" onClick={() => act(() => sim!.buyStock(k, 1))}>+1か月（{money(n.gdp * 0.0015)}）</button></div>)}
          <p class="tiny sub">戦争のあいだ、燃料と弾薬は減ります。なくなると戦況と士気が大きく下がります。3か国以上から制裁を受けると、燃料と弾薬は買い増せません。</p>
          <h3 class="nh3">国民保護</h3>
          {wars.length || n.exh > 5 ? PROT.map(([k, name, note]) => { const left = cdLeft(s, `prot:${k}`); return <div class="nact"><button class="btn sm" disabled={left > 0} onClick={() => act(() => sim!.protect(k))}>{name}（{money(n.gdp * 0.0015)}）{left > 0 ? `（あと${left}か月）` : ''}</button><small>{note}</small></div>; }) : <p class="small sub">戦争中や戦争疲弊が残っているときに行えます。</p>}
        </div>
      </section>
      {(n.recon || dmg > 0.5) && <section class="panel ncol-12">
        <div class="panel-head"><h2>戦後復興</h2></div>
        <div class="panel-body">
          <div class="nmeters"><div><span>復興率</span><Bar v={reconRate(s, n) * 100} tone="pos" /><b class="num">{(reconRate(s, n) * 100).toFixed(0)}%</b></div></div>
          <dl class="nkv">
            <div><dt>地域の被害（平均）</dt><dd class="num">{dmg.toFixed(1)}</dd></div>
            <div><dt>復員を待つ兵士</dt><dd class="num">{people(n.recon?.demob ?? 0)}</dd></div>
            <div><dt>避難している人</dt><dd class="num">{people(n.displaced)}</dd></div>
            <div><dt>賠償</dt><dd>{s.repar.filter((r) => r.from === n.id || r.to === n.id).map((r) => `${r.from === n.id ? `${N(s, r.to).name}へ支払い` : `${N(s, r.from).name}から受け取り`} 月${money(r.perM)}・あと${r.left}か月`).join('／') || 'なし'}</dd></div>
          </dl>
          <p class="tiny sub">復興の速さは、公共事業・防災の予算とインフラの水準で決まります。復興の費用は毎月の決算の「復興」に出ます。避難した人は被害が直ると戻り、復員した兵士は少しずつ仕事に戻ります（そのあいだ失業率が上がります）。</p>
        </div>
      </section>}
      <section class="panel ncol-12">
        <div class="panel-head"><h2>過去の戦争</h2><a class="small" href={href('stats/wars')}>世界の戦争の記録</a></div>
        <div class="panel-body">{past.length ? past.slice(-8).reverse().map((w) => <a class="nwarcard" href={href(`war/${w.id}`)}><b>{w.name}</b><span>{ymText(w.start)} 〜 {ymText(w.end!)}</span><span>{w.endKind}</span><span class="btn sm">開く</span></a>) : <p class="small sub">自国が参加して終わった戦争はありません。</p>}</div>
      </section>
      {ask && <NModal title={`${MOB[ask]}の確認`} onClose={() => setAsk(null)} foot={<><button class="btn" onClick={() => setAsk(null)}>やめる</button><button class="btn danger" onClick={() => { const lv = ask; setAsk(null); act(() => sim!.mobilize(lv)); }}>{MOB[ask]}を命じる</button></>}>
        <p>{MOB[ask]}を命じます。</p>
        <ul class="nbul"><li>一時費用 {money(n.gdp * TUNE.mobFee[ask])}・準備に{TUNE.mobPrep[ask]}か月</li><li>成長率 年−{(TUNE.mobDrag[ask] * 100).toFixed(1)}%（働き手が減るため）</li><li>隣国との二国間緊張度 +12（相手に脅威と受け取られます）</li><li>平時に戻すと、兵士は少しずつ復員します</li></ul>
      </NModal>}
    </div>
  );
}

function WarScreen({ w }: { w: War }) {
  nrev.value;
  const s = sim!.s, me = s.player, n = N(s, me);
  const mine = sideOf(w, me);
  const over = w.end !== null;
  const atk = leaderOf(w, 'atk'), def = leaderOf(w, 'def');
  const v = warView(s, w, me);
  const foe = mine ? (mine.side === 'atk' ? def : atk) : '';
  const lead = mine ? leaderOf(w, mine.side) : '';
  const isLead = !!mine && lead === me;
  const [dlg, setDlg] = useState<null | 'terms' | 'surrender' | 'sep' | 'break'>(null);
  const [t, setT] = useState<PeaceTerms>(() => emptyTerms('terms'));
  const [rp, setRp] = useState({ dir: 0, pct: 1, years: 5 });
  const peaceCd = mine ? cdLeft(s, `peace:${w.id}:${me}`) : 0;
  const sc = mine ? v.score : w.score;
  // 条件の候補：相手の領土のうち自国が支配する地域・係争地（→自国）、自国の領土のうち相手が支配する地域（→相手）
  const cand = isLead && !over ? s.owner.map((o, p) => ({ p, o })).filter(({ p, o }) => (o === foe && (s.ctrl[p] === me || s.disputes.some((d) => d.prov === p && d.by === me))) || (o === me && (s.ctrl[p] === foe || s.disputes.some((d) => d.prov === p && d.by === foe)))) : [];
  const terms: PeaceTerms = { ...t, kind: 'terms', repar: rp.dir === 0 ? null : (() => { const from = rp.dir === 1 ? foe : me, to = rp.dir === 1 ? me : foe; return { from, to, perM: (N(s, from).gdp * rp.pct) / 100 / 12, months: rp.years * 12 }; })() };
  const errs = isLead && !over ? validateTerms(s, w, terms) : [];
  const will = isLead && !over ? peaceWill(s, w, foe, terms) : null;
  const willWhite = mine && !over ? peaceWill(s, w, foe, emptyTerms()) : null;
  return (
    <div class="ngrid nwar">
      <section class="panel ncol-12">
        <div class="panel-head"><h2>{w.name}</h2><div class="row" style={{ gap: 8 }}><span class={`ntag ${over ? '' : w.truce !== null ? 'wait' : 'neg'}`}>{over ? `終結：${w.endKind}` : w.truce !== null ? `停戦中（${ymText(w.truce)}まで）` : '戦闘中'}</span><button class="btn sm" onClick={() => go('security')}>安全保障へ</button></div></div>
        <div class="panel-body">
          <p class="small sub">{ymText(w.start)}に開戦{over ? `・${ymText(w.end!)}に終結` : `・${v.months}か月目`}。目的：{GOAL_NAME[w.goal]}{w.target !== null && `（${provName(w.target)}）`}。開戦理由：{w.reason}（正当性 {(w.just * 100).toFixed(0)}%）</p>
          <div class="nsides">
            {(['atk', 'def'] as const).map((sd) => <div class="nside"><h3>{sd === 'atk' ? '攻撃側' : '防衛側'}</h3>{w.sides.filter((x) => x.side === sd).map((x) => <div class={`nside-n ${x.id === me ? 'me' : ''}`}><Flag n={N(s, x.id)} size={16} /> <b>{N(s, x.id).name}</b>{x.id === me && '（自国）'}<small>死亡 兵士{people(x.dead)}・民間{people(x.civ)}／負傷 {people(x.wounded)}／避難 {people(x.displaced)}{x.id === me && `／戦費の累計 ${money(x.cost)}`}</small></div>)}</div>)}
          </div>
          <div class="nscore" role="img" aria-label={`戦況 ${sc.toFixed(0)}`}><span>{mine ? '不利' : '防衛側が優勢'}</span><div class="nscore-bar"><i style={{ left: `${50 + sc / 2}%` }} /></div><span>{mine ? '有利' : '攻撃側が優勢'}</span></div>
          <p class="small">戦況 <b class="num">{sc > 0 ? '+' : ''}{sc.toFixed(0)}</b>（−100〜+100。{mine ? '自国の側から見た値' : '攻撃側から見た値'}）。±25 で地域の占領が始まり、±80 で首都が危うくなります。</p>
          {v.occ.length > 0 && <p class="small">占領されている地域：{v.occ.map((x) => `${provName(x.p)}（${N(s, x.o).name}領を${N(s, x.c).name}が占領）`).join('、')}</p>}
        </div>
      </section>
      {mine && !over && <>
        <section class="panel ncol-6">
          <div class="panel-head"><h2>方針と負担</h2></div>
          <div class="panel-body">
            <div class="nstances" role="radiogroup" aria-label="戦争の方針">{STANCES.map((st) => <label class={`ngoal ${mine.stance === st ? 'on' : ''}`}><input type="radio" name="stance" checked={mine.stance === st} onChange={() => act(() => sim!.setStance(w.id, st), true)} /><span><b>{STANCE_NAME[st]}</b><small>{STANCE_NOTE[st]}</small></span></label>)}</div>
            <div class="nstats">
              <Stat k="この戦争の戦費（月）" v={money(v.cost)} sub={`全戦争の合計 ${money(v.costAll)}`} tone="down" />
              <Stat k="国庫" v={money(n.treasury)} sub={v.costAll > 0 ? `戦費だけなら約${Math.max(0, n.treasury / v.costAll).toFixed(0)}か月分` : undefined} />
              <Stat k="戦争疲弊" v={n.exh.toFixed(0)} tone={n.exh > 50 ? 'down' : ''} sub="高いほど支持率と安定度が下がる" />
              <Stat k="備蓄がもつ見込み" v={`約${v.stockLeft.toFixed(0)}か月`} tone={v.stockLeft < 3 ? 'down' : ''} sub={`燃料 ${n.stock.fuel.toFixed(1)}・弾薬 ${n.stock.arms.toFixed(1)}`} />
              <Stat k="動員" v={MOB[n.mob]} sub={<a href={href('security')}>変更する</a>} />
              <Stat k="士気" v={n.mil.morale.toFixed(0)} />
            </div>
          </div>
        </section>
        <section class="panel ncol-6">
          <div class="panel-head"><h2>停戦・講和</h2>{peaceCd > 0 && <span class="tiny sub">次の提案まであと{peaceCd}か月</span>}</div>
          <div class="panel-body nacts">
            <p class="small">相手（{N(s, foe).name}）が白紙の講和に応じる気持ち：<b class="num">{willWhite!.v.toFixed(0)}</b>（停戦は {TUNE.truceAt} 以上、講和は {TUNE.peaceAt} 以上で受け入れ）</p>
            <ul class="nbul small">{willWhite!.why.map((x) => <li>{x}</li>)}</ul>
            {w.truce === null
              ? <div class="nact"><button class="btn sm" disabled={peaceCd > 0} onClick={() => act(() => proposePeace(s, w, me, 'truce'))}>一時停戦を提案</button><small>{TUNE.ceasefire}か月のあいだ戦闘の損失が止まる（軍の維持費は続く）。二国間 −15</small></div>
              : <div class="nact"><button class="btn sm danger" onClick={() => setDlg('break')}>停戦を破って戦闘を再開</button><small>停戦違反：二国間 +20。すべての国からの信頼が下がる</small></div>}
            <div class="nact"><button class="btn sm" disabled={peaceCd > 0} onClick={() => act(() => proposePeace(s, w, me, 'white'))}>白紙の講和を提案</button><small>領土も賠償も動かさずに終える。占領地は元の国に戻る</small></div>
            {isLead && <div class="nact"><button class="btn sm" disabled={peaceCd > 0} onClick={() => setDlg('terms')}>条件付きの講和を提案</button><small>領土の割譲・賠償・不可侵の年数を決めて提案する</small></div>}
            {!isLead && <div class="nact"><button class="btn sm" onClick={() => setDlg('sep')}>単独講和で離脱する</button><small>自国だけが戦争から抜ける。{N(s, lead).name}からの信頼 −22</small></div>}
            <div class="nact"><button class="btn sm danger" onClick={() => setDlg('surrender')}>降伏する</button><small>相手の求める条件をすべて受け入れて終える</small></div>
          </div>
        </section>
      </>}
      {!mine && !over && <section class="panel ncol-12"><div class="panel-head"><h2>第三国としてできること</h2></div><div class="panel-body nacts">
        <div class="nact"><button class="btn sm" onClick={() => act(() => mediate(s, me, w.id))}>仲裁する</button><small>双方からの評価が −30 以上のとき。成功すれば停戦か講和</small></div>
        <div class="nact"><button class="btn sm danger" onClick={() => act(() => joinAlly(s, me, w.id))}>条約に基づいて参戦する</button><small>防衛条約・同盟のある側にだけ参戦できます</small></div>
      </div></section>}
      {over && w.terms && <section class="panel ncol-12"><div class="panel-head"><h2>講和の内容</h2></div><div class="panel-body">
        <dl class="nkv">
          <div><dt>結果</dt><dd>{w.endKind}</dd></div>
          <div><dt>領土</dt><dd>{Object.keys(w.terms.cede).length ? Object.entries(w.terms.cede).map(([p, to]) => `${provName(Number(p))} → ${N(s, to).name}`).join('、') : '変更なし'}</dd></div>
          <div><dt>賠償</dt><dd>{w.terms.repar ? `${N(s, w.terms.repar.from).name} → ${N(s, w.terms.repar.to).name}　月${money(w.terms.repar.perM)}×${w.terms.repar.months}か月` : 'なし'}</dd></div>
          <div><dt>休戦条約</dt><dd>{TUNE.truceTreaty}か月{w.terms.napYears > 0 ? `・不可侵 ${w.terms.napYears}年` : ''}</dd></div>
          <div><dt>死者の合計</dt><dd class="num">{people(w.sides.reduce((a, x) => a + x.dead + x.civ, 0))}</dd></div>
        </dl>
        <p class="tiny sub">復興の進み具合は「安全保障」の戦後復興に出ます。</p>
      </div></section>}
      <section class="panel ncol-6">
        <div class="panel-head"><h2>毎月の戦況</h2></div>
        <div class="panel-body">{w.months.length ? <ul class="nlog">{[...w.months].reverse().slice(0, 24).map((m) => <li><time>{ymText(m.m)}</time><span>戦況 <b class="num">{(mine?.side === 'def' ? -m.score : m.score).toFixed(0)}</b>{m.why.length > 0 && <small>{m.why.join('・')}</small>}</span></li>)}</ul> : <p class="small sub">月を進めると、戦況の変化と理由が出ます。</p>}</div>
      </section>
      <section class="panel ncol-6">
        <div class="panel-head"><h2>各国の反応と交渉</h2></div>
        <div class="panel-body">
          {w.reactions.length > 0 && <ul class="nlog">{w.reactions.map((r) => <li><time>{N(s, r.id).name}</time><span><b>{r.act}</b><small>{r.why}</small></span></li>)}</ul>}
          {w.talks.length > 0 && <><h3 class="nh3">交渉の記録</h3><ul class="nlog">{[...w.talks].reverse().map((k) => <li><time>{ymText(k.m)}</time><span>{k.text}：<Mark ok={k.ok}>{k.ok ? '成立' : '不成立'}</Mark>{k.why.length > 0 && <small>{k.why.join('／')}</small>}</span></li>)}</ul></>}
          {!w.reactions.length && !w.talks.length && <p class="small sub">まだ記録はありません。</p>}
        </div>
      </section>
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
