// 国家運営：備蓄・動員・国民保護・戦後復興（v37 から「軍備 → 備蓄・動員」のタブ。戦争の画面は pages/War.tsx）
import { useState } from 'preact/hooks';
import { TUNE } from '../../../engine/nation/content';
import { N, cdLeft, deployable, power, warsOf } from '../../../engine/nation/core';
import { warCostMonth, reconRate, avgDmg } from '../../../engine/nation/economy';
import { warView } from '../../../engine/nation/view';
import { act, nrev, sim } from '../nstore';
import { href } from '../Shell';
import { Bar, NModal, Stat, money, people, ymText } from '../parts';

const MOB = ['平時', '部分動員', '総動員'];
const STOCK: ['food' | 'fuel' | 'med' | 'arms', string][] = [['food', '食料'], ['fuel', '燃料'], ['med', '医薬品'], ['arms', '弾薬']];
const PROT: ['evac' | 'medical' | 'goods' | 'comp', string, string][] = [['evac', '住民の避難を支援', '戦争疲弊 −4'], ['medical', '医療体制を拡充', '戦争疲弊 −4・負傷者の回復'], ['goods', '生活必需品を確保', '戦争疲弊 −4・食料の備蓄 +1か月'], ['comp', '遺族と負傷者への補償', '戦争疲弊 −4・支持率 +2']];

export function Overview() {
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
          <p class="tiny sub">訓練は防衛の予算で少しずつ変わります。装備の指数は、配備して動いている装備から決まります（軍備 → 概況）。</p>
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
