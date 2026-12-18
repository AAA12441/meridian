// 国家運営：内政（v37 で簡略化）。最初の画面は 4つの数字と、対応が必要な問題（最大3件）だけ。
// 税・予算・政策・国民・研究・建設の細かい操作は「詳細設定」から従来の画面へ。
// 自動運営は予算・税・民生研究・建設だけを動かす。宣戦・参戦・動員・講和・領土の割譲・軍の方針は決めない
import { useState } from 'preact/hooks';
import { BUDGETS, TAXES } from '../../../engine/nation/content';
import { N } from '../../../engine/nation/core';
import { avgDmg, reconRate } from '../../../engine/nation/economy';
import { PLAN_NAME, PLAN_NOTE, issues, planPreview, type Issue } from '../../../engine/nation/auto';
import { budgetOf } from '../../../engine/nation/arms/prod';
import type { AutoPlan, NationState } from '../../../engine/nation/types';
import { cls } from '../../format';
import { act, nrev, sim } from '../nstore';
import { href } from '../Shell';
import { Bar, NModal, Stat, money, smoney, ymText } from '../parts';

export const PLANS: AutoPlan[] = ['bal', 'mil', 'eco'];
const LOCK_NAME = (k: string) => (k === 'res' ? '研究の枠' : k === 'build' ? '建設' : k.startsWith('tax:') ? TAXES.find((t) => t.k === k.slice(4))?.name ?? k : k.startsWith('bud:') ? `${BUDGETS.find((b) => b.k === k.slice(4))?.name ?? k}予算` : k);
const DETAIL: [string, string, string][] = [['finance', '税・予算・国債', '税率と予算の配分、決算、産業の構成'], ['domestic', '政策・閣僚・選挙', '政策の導入と廃止、閣僚への委任'], ['people', '国民', '国民の暮らしと声'], ['build', '技術・建設', '民生の研究と施設の建設']];

/** 方針の3択。選ぶ前に、月の収支・軍備に使える額・支持率への影響の見通しを出す */
export function PlanCards({ cur, onPick, on, s = sim!.s }: { cur: AutoPlan | null; onPick: (p: AutoPlan) => void; on: boolean; s?: NationState }) {
  nrev.value;
  return (
    <div class="nplans" role="radiogroup" aria-label="内政の方針">
      {PLANS.map((p) => { const v = planPreview(s, p); return (
        <button role="radio" aria-checked={cur === p} class={cls('nplan', cur === p && 'on')} data-plan={p} onClick={() => onPick(p)}>
          <b>{PLAN_NAME[p]}{cur === p && on && <span class="ntag tiny">実行中</span>}</b>
          <small>{PLAN_NOTE[p]}</small>
          <dl>
            <div><dt>月の収支の見通し</dt><dd class={cls('num', v.balM < 0 ? 'down' : 'up')}>{smoney(v.balM)}</dd></div>
            <div><dt>軍備に使える額</dt><dd class="num">月 {money(v.armsM)}</dd></div>
            <div><dt>支持率への影響</dt><dd class={cls('num', v.dAppr < -0.5 ? 'down' : v.dAppr > 0.5 ? 'up' : '')}>{v.dAppr > 0 ? '+' : v.dAppr < 0 ? '−' : '±'}{Math.abs(v.dAppr).toFixed(1)}</dd></div>
          </dl>
        </button>); })}
    </div>
  );
}

export function InteriorPage() {
  nrev.value;
  const s = sim!.s, n = N(s, s.player), a = s.auto;
  const on = !!a?.on;
  const [plan, setPlan] = useState<AutoPlan>(a?.plan ?? 'bal');
  const [fix, setFix] = useState<Issue | null>(null);
  const [change, setChange] = useState(false);
  const list = issues(s), b = budgetOf(s, n), bal = n.fin.rev - n.fin.exp;
  const locks = Object.keys(a?.lock ?? {});
  const rep = [...(a?.rep ?? [])].reverse().slice(0, 3);
  const dmg = avgDmg(s, n.id);
  return (
    <div class="ngrid ninterior">
      <section class="panel ncol-12">
        <div class="panel-head"><h2>内政</h2><span class={cls('ntag', on && 'pos')} data-testid="auto-state">{on ? `おまかせ中：${PLAN_NAME[a!.plan]}` : '手動'}</span></div>
        <div class="panel-body">
          <div class="nstats nkpi">
            <Stat k="国庫" v={money(n.treasury)} />
            <Stat k="月の収支" v={smoney(bal)} tone={bal < 0 ? 'down' : 'up'} sub={`債務はGDPの${((n.debt / n.gdp) * 100).toFixed(0)}%`} />
            <Stat k="国民の支持率" v={`${n.approval.toFixed(0)}%`} tone={n.approval < 40 ? 'down' : ''} sub={n.nextElect ? `次の選挙まで${Math.max(0, n.nextElect - s.m)}か月` : undefined} />
            <Stat k="軍備に使える額" v={`月 ${money(b.env)}`} sub={`維持 ${money(Math.min(b.need, b.env))}・調達 ${money(b.add)}`} />
          </div>
          {on ? <>
            <p class="small">予算・税・民生の研究・建設を「{PLAN_NAME[a!.plan]}」の方針で毎月すこしずつ調整しています。{PLAN_NOTE[a!.plan]}</p>
            <div class="row wrap" style={{ gap: 8 }}><button class="btn sm" onClick={() => setChange(!change)} aria-expanded={change}>方針を変える</button><button class="btn sm" data-testid="auto-off" onClick={() => act(() => sim!.setAutoPlan(false))}>手動に戻す</button></div>
            {change && <PlanCards cur={a!.plan} on onPick={(p) => { act(() => sim!.setAutoPlan(true, p)); setPlan(p); setChange(false); }} />}
          </> : <>
            <p class="small">内政をおまかせにすると、予算・税・民生の研究・建設を方針に沿って自動で調整します。方針を選んでください（あとで変えられます）。</p>
            <PlanCards cur={plan} on={false} onPick={setPlan} />
            <button class="btn gold" data-testid="auto-on" onClick={() => act(() => sim!.setAutoPlan(true, plan))}>「{PLAN_NAME[plan]}」でおまかせにする</button>
          </>}
          <p class="tiny sub">おまかせにしても、宣戦・参戦・動員の拡大・講和・領土の割譲・軍の方針は自動では決めません。自分で変えた税・予算は「固定」になり、自動運営は触りません。</p>
        </div>
      </section>
      <section class="panel ncol-7">
        <div class="panel-head"><h2>対応が必要な問題</h2><span class="tiny sub">重要なものから最大3件</span></div>
        <div class="panel-body">
          {list.length ? list.map((it) => <div class={`nissue lv${it.lv}`} data-issue={it.id}>
            <b><span aria-hidden="true">{it.lv === 3 ? '‼ 緊急' : '！ 重要'}</span>　{it.t}</b>
            <span class="small">推奨：{it.fix}</span>
            <small class="sub">費用 {it.cost > 0 ? money(it.cost) : 'なし'}・{it.effect}</small>
            <div class="row wrap" style={{ gap: 8 }}><button class="btn sm gold" onClick={() => setFix(it)}>推奨策を適用</button><a class="btn sm" href={href(it.go)}>詳細</a></div>
          </div>) : <p class="small sub">いま対応が必要な問題はありません。</p>}
          {(dmg > 0.5 || n.recon) && <div class="nrecon">
            <div class="nmeters"><div><span>復興率</span><Bar v={reconRate(s, n) * 100} tone="pos" /><b class="num">{(reconRate(s, n) * 100).toFixed(0)}%</b></div></div>
            <label class="ncheck"><input type="checkbox" checked={!!a?.recon} onChange={() => act(() => sim!.setRecon(!a?.recon))} /> 復興を任せる（公共事業の予算と住宅の建設。被害が直ったら自動で終わります）</label>
          </div>}
        </div>
      </section>
      <section class="panel ncol-5">
        <div class="panel-head"><h2>詳細設定</h2></div>
        <div class="panel-body nlinks">
          {DETAIL.map(([k, name, note]) => <a class="nlink" href={href(k)}><b>{name}</b><small>{note}</small></a>)}
          {locks.length > 0 && <><h3 class="nh3">固定した項目（自動運営は変えません）</h3><div class="nchips">{locks.map((k) => <button class="chip" onClick={() => act(() => sim!.setLock(k, false))} title="固定を外す">{LOCK_NAME(k)} ✕</button>)}</div></>}
          <h3 class="nh3">固定する</h3>
          <div class="nchips">{(['res', 'build'] as const).filter((k) => !a?.lock[k]).map((k) => <button class="chip" onClick={() => act(() => sim!.setLock(k, true))}>{LOCK_NAME(k)}を自分で決める</button>)}</div>
        </div>
      </section>
      <section class="panel ncol-12">
        <div class="panel-head"><h2>月報</h2><span class="tiny sub">自動で行ったことと理由</span></div>
        <div class="panel-body">
          {rep.length ? rep.map((r) => <div class="nrep"><h3 class="nh3">{ymText(r.m)}</h3><ul class="nlog">{r.items.map((x) => <li><span>{x.t}<small>{x.why}</small></span></li>)}</ul></div>) : <p class="small sub">{on ? '月を進めると、自動で行ったことがここに出ます。' : '自動運営をしていないので、月報はありません。'}</p>}
        </div>
      </section>
      {fix && <NModal title="推奨策の確認" onClose={() => setFix(null)} foot={<><button class="btn" data-safe onClick={() => setFix(null)}>やめる</button><button class="btn gold" onClick={() => { const it = fix; setFix(null); act(() => sim!.fixIssue(it.id)); }}>適用する</button></>}>
        <p><b>{fix.t}</b></p>
        <dl class="nkv"><div><dt>行うこと</dt><dd>{fix.fix}</dd></div><div><dt>費用</dt><dd class="num">{fix.cost > 0 ? money(fix.cost) : 'なし'}</dd></div><div><dt>見込まれる影響</dt><dd>{fix.effect}</dd></div></dl>
      </NModal>}
    </div>
  );
}
