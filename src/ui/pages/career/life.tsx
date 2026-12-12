// 副業案件・時間と生活・経済的自立・スキル活用（事業への効果と分析パネル）
import { CONV_ENABLED } from '../../../engine/features';
import { useState } from 'preact/hooks';
import { BarChart3, Briefcase, Check, Coffee, Lock, Moon, Rocket, Sunset } from 'lucide-preact';
import { game, rev, toast, hrefOf } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty, Toggle } from '../../components/common';
import { PhaseTag, CountryLink } from '../../components/wx/util';
import { sfx } from '../../sfx';
import { GIG_MAP } from '../../../engine/career/gigs';
import { SKILL_DEFS, SKILL_MAP, type SkillId } from '../../../engine/career/skills';
import { JOB_DEFS, FIELD_NAME } from '../../../engine/career/jobs';
import { TEMPLATES } from '../../../engine/career/sim';
import type { DayPlan } from '../../../engine/career/types';
import type { CountryId } from '../../../engine/wx/types';
import { wxOf } from '../../../engine/wx/registry';
import { Meter, NeedChip, Rate, Section, yenFull, yenM } from './parts';

const C = () => game.career;
const r = (x: { ok: boolean; error?: string }, okMsg?: string) => { if (!x.ok) { toast(x.error ?? '実行できません', 'neg'); sfx.play('error'); } else if (okMsg) toast(okMsg, 'pos'); return x.ok; };

// ===================== 副業 =====================
export function GigsPage() {
  rev.value;
  const c = C(), st = c.st;
  const sideWd = st.sched.wd.side, sideWe = st.sched.we.side;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>副業・フリーランス案件</h1><p>スキルを活かして本業以外の収入を得る。作業は「時間・生活」で設定した副業の時間で進み、納品すると報酬が共通ウォレットに入ります。</p></div>
        <div class="cr-market"><span class="l">実績（評判）</span><span class="num gold">{Math.round(st.rep)}</span><span class="tiny sub">単価 ×{c.gigRate().toFixed(2)}</span></div></div>
      {sideWd + sideWe === 0 && <p class="cr-note">副業に使う時間が0時間です。<a class="cr-link" href={hrefOf('/career/life')}>時間・生活</a>で平日・休日の副業時間を設定してください。</p>}
      <Section title={`作業中の案件（${st.active.length}／3件）`}>
        {st.active.length ? <div class="cr-gigs">{st.active.map((g) => (
          <div class="cr-gig active">
            <div class="row between"><b>{g.title}</b><span class="num gold">{yenFull(g.pay)}</span></div>
            <div class="tiny sub">{GIG_MAP[g.type].name}・{g.client}・納期 {dayLabel(g.due)}（あと{g.due - c.day}日）</div>
            <div class="row"><Meter v={g.done / g.hours} tone="teal" label="作業の進み具合" /><span class="num small">{g.done.toFixed(1)}/{g.hours}h</span></div>
            <button class="btn sm ghost danger" onClick={() => r(c.abandonGig(g.id))}>途中で辞退（評判が下がる）</button>
          </div>
        ))}</div> : <Empty>作業中の案件はありません。</Empty>}
      </Section>
      <Section title="募集中の案件" right={<span class="tiny sub">毎週入れ替わります</span>}>
        <div class="cr-gigs">{st.gigs.map((g) => {
          const lack = c.gigCheck(g);
          return (
            <div class={cls('cr-gig', lack.length > 0 && 'locked')}>
              <div class="row between"><b>{g.title}</b><span class="num gold">{yenFull(g.pay)}</span></div>
              <div class="tiny sub">{GIG_MAP[g.type].name}・{g.client}・作業{g.hours}時間・納期{g.days}日・難易度{g.diff}・時給換算{yenFull(g.pay / g.hours)}</div>
              <div class="cr-job-needs">{(Object.entries(g.skills) as [SkillId, number][]).map(([k, v]) => <NeedChip id={k} need={v} />)}</div>
              <div class="row between"><span class="tiny sub">募集 {dayLabel(g.until)}まで</span><button class="btn sm gold" disabled={!!lack.length || st.active.length >= 3} onClick={() => r(c.acceptGig(g.id), '案件を受注しました')}>受注する</button></div>
            </div>
          );
        })}</div>
      </Section>
      <Section title="納品・失注の履歴">
        {st.gigLog.length ? <ul class="cr-log">{st.gigLog.slice(0, 20).map((x) => <li class={x.ok ? 'pos' : 'neg'}><span class="d num">{dayLabel(x.d)}</span><span>{x.title}</span><span class="num">{x.ok ? yenFull(x.pay) : '失注'}</span></li>)}</ul> : <p class="small sub">まだありません。</p>}
      </Section>
    </div>
  );
}

// ===================== 時間・生活 =====================
const SEG = [
  { k: 'sleep', name: '睡眠', col: '#2c3d5a' }, { k: 'work', name: '本業', col: '#3d7f9c' }, { k: 'commute', name: '通勤', col: '#53627a' },
  { k: 'study', name: '学習', col: '#8c74e0' }, { k: 'side', name: '副業', col: '#5b9def' }, { k: 'rest', name: '休息・自由', col: '#2e6f5b' },
] as const;
function DayBar({ p }: { p: Record<string, number> }) {
  rev.value;
  return (
    <div class="cr-daybar" role="img" aria-label={SEG.map((s) => `${s.name}${(p[s.k] ?? 0).toFixed(1)}時間`).join('、')}>
      {SEG.map((s) => (p[s.k] ?? 0) > 0 && <i style={{ flex: p[s.k], background: s.col }} title={`${s.name} ${(p[s.k]).toFixed(1)}時間`}><span>{p[s.k] >= 2 ? s.name : ''}</span></i>)}
    </div>
  );
}
function HourInput({ label, v, onChange, max = 14, step = 0.5 }: { label: string; v: number; onChange: (v: number) => void; max?: number; step?: number }) {
  rev.value;
  const opts = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  return (
    <div class="field"><label>{label}</label>
      <select class="input" value={v} onChange={(e) => onChange(Number(e.currentTarget.value))} aria-label={label}>{opts.map((h) => <option value={h}>{h === 0 ? 'なし' : h < 1 ? '30分' : `${h}時間`}</option>)}</select>
    </div>
  );
}
export function LifePage() {
  rev.value;
  const c = C(), st = c.st, s = st.sched;
  const wd = c.dayPlan(c.day - (c.day % 7)); // 月曜
  const we = c.dayPlan(c.day - (c.day % 7) + 5);
  const plan = (p: ReturnType<typeof c.dayPlan>) => ({ sleep: p.sleep, work: p.work + p.ot, commute: p.commute, study: p.study, side: p.side, rest: p.rest });
  const set = (k: 'wd' | 'we', patch: Partial<DayPlan>) => c.setSchedule({ [k]: { ...s[k], ...patch } } as any);
  return (
    <div class="stack">
      <div class="page-head"><div><h1>時間・生活</h1><p>1日24時間を本業・学習・副業・睡眠・休息に配分。本業の時間は勤務先で決まり、学習と副業は重ならないように自動で調整されます。</p></div></div>
      <Section title="テンプレート">
        <div class="cr-templates">{Object.entries(TEMPLATES).map(([k, t]) => (
          <button class={cls('cr-tpl', s.template === k && 'on')} aria-pressed={s.template === k} onClick={() => r(c.applyTemplate(k), `「${t.name}」を適用しました`)}><b>{t.name}</b><span class="tiny sub">{t.desc}</span></button>
        ))}</div>
      </Section>
      <div class="grid g-12">
        <Section class="span-6" title={<><Briefcase />平日（月〜金）</>}>
          <DayBar p={plan(wd)} />
          <div class="fd-grid2 cr-hours">
            <HourInput label="学習" v={s.wd.study} onChange={(v) => set('wd', { study: v })} />
            <HourInput label="副業" v={s.wd.side} onChange={(v) => set('wd', { side: v })} />
            <HourInput label="睡眠" v={s.wd.sleep} onChange={(v) => set('wd', { sleep: v })} max={10} />
          </div>
          <p class="tiny sub">本業 {wd.work}時間＋残業{wd.ot}時間・通勤{wd.commute}時間{wd.trimmed && <b class="down">・時間が足りないため学習／副業を短縮しています</b>}</p>
        </Section>
        <Section class="span-6" title={<><Coffee />休日（土・日）</>}>
          <DayBar p={plan(we)} />
          <div class="fd-grid2 cr-hours">
            <HourInput label="学習" v={s.we.study} onChange={(v) => set('we', { study: v })} />
            <HourInput label="副業" v={s.we.side} onChange={(v) => set('we', { side: v })} />
            <HourInput label="睡眠" v={s.we.sleep} onChange={(v) => set('we', { sleep: v })} max={10} />
          </div>
          {we.trimmed && <p class="tiny down">時間が足りないため学習／副業を短縮しています</p>}
        </Section>
        <Section class="span-6" title="自動学習と学習の配分">
          <div class="cr-setting"><div><b>自動学習</b><p class="tiny sub">オンにすると、ゲーム内の時間に合わせて学習・副業が自動で進みます（オフにすると学習と副業は止まります）。</p></div><Toggle checked={s.auto} onChange={(v) => c.setSchedule({ auto: v })} label="自動学習" /></div>
          <div class="cr-setting"><div><b>講座の配分</b><p class="tiny sub">複数の講座を受講しているときの学習時間の割り振り</p></div><div class="seg">{([['even', '均等'], ['first', '上から順に']] as const).map(([k, l]) => <button class={cls(s.focus === k && 'on')} aria-pressed={s.focus === k} onClick={() => c.setSchedule({ focus: k })}>{l}</button>)}</div></div>
          <div class="cr-setting"><div><b>自習するスキル</b><p class="tiny sub">講座も学校もないとき、このスキルを独学（効率6割・Lv30まで）</p></div><select class="input" style={{ width: 170 }} value={s.self ?? ''} onChange={(e) => c.setSchedule({ self: (e.currentTarget.value || null) as SkillId | null })} aria-label="自習するスキル"><option value="">自習しない</option>{SKILL_DEFS.map((d) => <option value={d.id}>{d.name}</option>)}</select></div>
        </Section>
        <Section class="span-6" title="生活管理のモード">
          <div class="cr-setting"><div><b>カジュアルモード</b><p class="tiny sub">疲労・ストレスを無視して常に効率100%。投資や経営に集中したい人向け。</p></div><Toggle checked={st.casual} onChange={(v) => c.setCasual(v)} label="カジュアルモード" /></div>
          {!st.casual && <div class="cr-lifegrid">
            <div><span class="l">疲労</span><Meter v={st.life.fatigue / 100} tone={st.life.fatigue > 60 ? 'neg' : 'gold'} /><span class="num small">{Math.round(st.life.fatigue)}</span></div>
            <div><span class="l">ストレス</span><Meter v={st.life.stress / 100} tone={st.life.stress > 60 ? 'neg' : 'gold'} /><span class="num small">{Math.round(st.life.stress)}</span></div>
            <div><span class="l">やる気</span><Meter v={st.life.motivation / 100} tone="teal" /><span class="num small">{Math.round(st.life.motivation)}</span></div>
            <div><span class="l">効率</span><Meter v={c.efficiency() / 1.1} tone="pos" /><span class="num small">{Math.round(c.efficiency() * 100)}%</span></div>
          </div>}
          <p class="tiny sub">長時間の勤務・学習で疲労がたまると学習と勤務の効率が下がり、評価や試験の点数にも響きます。睡眠と休日でしっかり回復しましょう。</p>
        </Section>
        <Section class="span-12" title="最近の過ごし方">
          {st.days.length ? <div class="cr-days">{[...st.days].reverse().slice(0, 14).map((d) => <div class="cr-dayrow"><span class="num tiny sub">{dayLabel(d.d)}{d.holiday ? '（休）' : ''}</span><DayBar p={{ sleep: d.sleep, work: d.work, commute: d.commute, study: d.study, side: d.side, rest: d.rest }} /><span class="num tiny">{Math.round(d.eff * 100)}%</span></div>)}</div> : <p class="small sub">時間が進むと記録されます。</p>}
          <div class="cr-legend">{SEG.map((x) => <span><i style={{ background: x.col }} />{x.name}</span>)}</div>
        </Section>
      </div>
    </div>
  );
}

// ===================== 経済的自立 =====================
export function FiPage() {
  rev.value;
  const c = C(), st = c.st;
  const fi = c.fiRatio();
  const a = c.monthlyAvg(6);
  const [living, setLiving] = useState(String(st.living / 10_000));
  return (
    <div class="stack">
      <div class="page-head"><div><h1>経済的自立</h1><p>配当・不動産の純家賃・コンビニ経営の利益など、働かなくても入る収入が生活費を上回れば達成。仕事を続けるか、独立・退職するかは自由に選べます。</p></div></div>
      <section class={cls('panel cr-fi', fi.ratio >= 1 && 'done')}>
        <div class="panel-body">
          <div class="cr-fi-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="50" fill="none" stroke="var(--panel-3)" stroke-width="10" /><circle cx="60" cy="60" r="50" fill="none" stroke={fi.ratio >= 1 ? 'var(--gold)' : 'var(--teal)'} stroke-width="10" stroke-dasharray={`${Math.min(1, fi.ratio) * 314} 314`} transform="rotate(-90 60 60)" stroke-linecap="round" /></svg><span class="num">{Math.round(fi.ratio * 100)}%</span></div>
          <div class="grow">
            <h2>{fi.ratio >= 1 ? '経済的自立を達成しています' : `達成まであと月${yenM(Math.max(0, fi.living - fi.passive))}`}</h2>
            <p class="small sub">継続的な投資・事業収入（月平均）<b class="num">{yenFull(fi.passive)}</b> ／ 生活費 <b class="num">{yenFull(fi.living)}</b>（物価連動）{st.fiHit ? `・初達成 ${dayLabel(st.fiHit)}` : ''}</p>
            <p class="tiny sub">投資収入は「配当・分配金の月平均」と「金融資産の年4%を取り崩す額（月{yenFull(fi.withdraw)}）」の大きいほう＋不動産の純家賃＋コンビニの利益。</p>
            <div class="row wrap" style={{ marginTop: 10 }}>
              <label class="small sub" for="fi-living">1か月の生活費（基準物価・万円）</label>
              <input id="fi-living" class="input num" style={{ width: 90 }} inputMode="numeric" value={living} onInput={(e) => setLiving(e.currentTarget.value)} />
              <button class="btn sm" onClick={() => r(c.setLiving(Number(living) * 10_000), '生活費を更新しました')}>更新</button>
            </div>
            <div class="cr-setting" style={{ marginTop: 6 }}><div><b>給料日に生活費を差し引く</b><p class="tiny sub">給与・失業手当の手取りを上限に、毎月の生活費を共通ウォレットから支払います（給与がない月は差し引きません）。累計 {yenM(st.totals.living ?? 0)}</p></div><Toggle checked={st.livingOn !== false} onChange={(v) => c.setLivingOn(v)} label="生活費を差し引く" /></div>
          </div>
        </div>
      </section>
      <div class="grid g-12">
        <Section class="span-7" title="収入の内訳（直近6か月の月平均）">
          <div class="cr-bars">
            {([['給与', a.salary, 'var(--teal)', false], ['賞与', a.bonus, 'var(--teal)', false], ['副業', a.side, '#7fb2ff', false], ['株式配当・ファンド分配金', a.dividend, 'var(--up)', true], ['不動産の純家賃収入', a.rent, '#e0a45f', true], ['コンビニ経営の利益', a.conv, 'var(--gold)', true]] as [string, number, string, boolean][]).map(([l, v, col, passive]) => {
              const max = Math.max(1, a.salary, a.bonus, a.side, Math.abs(a.dividend), Math.abs(a.rent), Math.abs(a.conv));
              return <div class="cr-bar-row"><span class="l">{l}{passive && <span class="tag gold" style={{ marginLeft: 4 }}>継続収入</span>}</span><span class="b"><i style={{ width: `${Math.abs(v) / max * 100}%`, background: v < 0 ? 'var(--down)' : col }} /></span><span class={cls('num small', v < 0 && 'down')}>{v < 0 ? '−' : ''}{yenM(Math.abs(v))}</span></div>;
            })}
          </div>
        </Section>
        <Section class="span-5" title="これからの選択">
          <div class="stack">
            <a class="cr-choice" href={hrefOf('/career/work')}><Briefcase /><span><b>仕事を続ける</b><span class="tiny sub">給与を投資に回して資産を加速させる</span></span></a>
            <button class="cr-choice" onClick={() => r(c.goFreelance(), 'フリーランスになりました')}><Rocket /><span><b>独立する</b><span class="tiny sub">副業案件に日中の時間を使う（報酬+15%）</span></span></button>
            <a class="cr-choice" href={hrefOf('/firm/new')}><BarChart3 /><span><b>事業経営に専念する</b><span class="tiny sub">会社を起業して経営に集中</span></span></a>
            <button class="cr-choice" onClick={() => r(c.retire(), '退職しました')}><Sunset /><span><b>退職して資産運用に専念</b><span class="tiny sub">いつでも求人に応募して戻れます</span></span></button>
            {st.mode !== 'normal' && <button class="btn sm" onClick={() => r(c.backToNormal())}><Moon />通常の状態に戻す</button>}
          </div>
          <p class="tiny sub" style={{ marginTop: 8 }}>退職を強制することはありません。</p>
        </Section>
      </div>
    </div>
  );
}

// ===================== スキル活用 =====================
export function PerksPage() {
  rev.value;
  const c = C();
  const perks = c.perks();
  const on = (id: string) => perks.find((p) => p.id === id)?.on;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>スキル活用</h1><p>習得したスキルは事業や分析にも役立ちます。効果には上限があり、株価やギャンブルの結果を有利にすることはありません（分析できる情報と選択肢が増えます）。</p></div></div>
      <div class="cr-perks">{perks.map((p) => (
        <div class={cls('cr-perk', p.on && 'on')}>
          <span class="ic">{p.on ? <Check /> : <Lock />}</span>
          <div class="grow"><b>{p.name}</b><div class="tiny sub">{p.skill}（Lv{p.need}〜）</div><div class="small">{p.effect}</div></div>
        </div>
      ))}</div>
      <div class="grid g-12">
        <Section class="span-6" title="詳細な経済指標の分析（経済分析）">{on('econ') ? <EconPanel /> : <LockedNote skill="経済分析" lv={40} />}</Section>
        <Section class="span-6" title="高度な資産分析（金融知識）">{on('risk') ? <RiskPanel /> : <LockedNote skill="金融知識" lv={40} />}</Section>
        {CONV_ENABLED && <Section class="span-6" title="コンビニの経営分析（会計）">{on('acct') ? <AcctPanel /> : <LockedNote skill="会計" lv={40} />}</Section>}
        <Section class="span-6" title="物件の収益分析（不動産）">{on('estate') ? <EstatePanel /> : <LockedNote skill="不動産" lv={40} />}</Section>
        <Section class="span-12" title="求人市場の分析（データ分析）">{on('labor') ? <LaborPanel /> : <LockedNote skill="データ分析" lv={35} />}</Section>
      </div>
    </div>
  );
}
function LockedNote({ skill, lv }: { skill: string; lv: number }) {
  rev.value;
  return <div class="cr-locked"><Lock /><p class="small sub">{skill}をLv{lv}まで上げると解放されます。<a class="cr-link" href={hrefOf('/learn/courses')}>講座を探す</a></p></div>;
}
function EconPanel() {
  rev.value;
  const wx = wxOf(game.s);
  if (!wx?.ready) return <p class="small sub">データがありません。</p>;
  const ids: CountryId[] = ['mizuho', 'armelia', 'huaron', 'eisen', 'albion', 'indra'];
  return (
    <div class="table-wrap"><table class="t">
      <thead><tr><th>国</th><th>局面</th><th class="right">成長率</th><th class="right">物価</th><th class="right">失業率</th><th class="right">金利</th><th class="right hide-sm">PMI</th><th class="right hide-sm">消費者心理</th></tr></thead>
      <tbody>{ids.map((id) => { const k = wx.country(id); return <tr><td><CountryLink id={id} /></td><td><PhaseTag p={k.phase} small /></td><td class="num right">{k.growth.toFixed(1)}%</td><td class="num right">{k.infl.toFixed(1)}%</td><td class="num right">{k.unemp.toFixed(1)}%</td><td class="num right">{k.rate.toFixed(2)}%</td><td class={cls('num right hide-sm', k.pmi >= 50 ? 'up' : 'down')}>{k.pmi.toFixed(1)}</td><td class="num right hide-sm">{Math.round(k.conf)}</td></tr>; })}</tbody>
    </table><p class="tiny sub">PMIは50を上回ると景気拡大の兆し。失業率が自然失業率を下回ると求人が増えます。</p></div>
  );
}
function RiskPanel() {
  rev.value;
  const g = game;
  const items: [string, number][] = [['現金', g.s.cash], ['株式', g.stockValue()], ['投資信託', g.funds.assets()], ['国債・金', g.bondValue() + g.goldValue()], ['不動産', g.estate.assets()], ['コンビニ事業', g.bizValue()]];
  const tot = items.reduce((a, [, v]) => a + Math.max(0, v), 0) || 1;
  const hhi = items.reduce((a, [, v]) => a + (Math.max(0, v) / tot) ** 2, 0);
  const debt = g.liabilities();
  return (
    <div>
      <div class="cr-bars">{items.map(([l, v]) => <div class="cr-bar-row"><span class="l">{l}</span><span class="b"><i style={{ width: `${Math.max(0, v) / tot * 100}%`, background: 'var(--teal)' }} /></span><span class="num small">{(Math.max(0, v) / tot * 100).toFixed(1)}%</span></div>)}</div>
      <dl class="cr-dl" style={{ marginTop: 10 }}>
        <dt>集中度（HHI）</dt><dd class="num">{hhi.toFixed(2)}（{hhi > 0.5 ? '集中' : hhi > 0.3 ? 'やや集中' : '分散'}）</dd>
        <dt>負債比率</dt><dd class="num">{(debt / tot * 100).toFixed(1)}%</dd>
        <dt>現金比率</dt><dd class="num">{(g.s.cash / tot * 100).toFixed(1)}%</dd>
      </dl>
    </div>
  );
}
function AcctPanel() {
  rev.value;
  const h = game.s.conv.chainHistory.slice(-20);
  if (!h.length) return <p class="small sub">コンビニの営業記録がありません。</p>;
  const s = (k: keyof typeof h[0]) => h.reduce((a, x) => a + (x[k] as number), 0);
  const sales = s('rev') || 1;
  const op = sales - s('cogs') - s('waste') - s('wages') - s('rent') - s('util') - s('logi') - s('maint');
  const rows: [string, number][] = [['原価率', s('cogs') / sales], ['廃棄率', s('waste') / sales], ['人件費率', s('wages') / sales], ['家賃比率', s('rent') / sales], ['物流費率', s('logi') / sales], ['営業利益率', op / sales]];
  return <dl class="cr-dl">{rows.map(([l, v]) => <><dt>{l}</dt><dd class={cls('num', l === '営業利益率' && (v >= 0 ? 'up' : 'down'))}>{(v * 100).toFixed(1)}%</dd></>)}<dt>直近20日の売上</dt><dd class="num">{yenM(sales)}</dd></dl>;
}
function EstatePanel() {
  rev.value;
  const props = game.estate.st.owned ?? [];
  if (!props.length) return <p class="small sub">保有している物件はありません。</p>;
  return (
    <div class="table-wrap"><table class="t">
      <thead><tr><th>物件</th><th class="right">評価額</th><th class="right">累計家賃</th><th class="right">累計経費</th><th class="right">表面利回り</th></tr></thead>
      <tbody>{props.map((p) => { const o = p.owned!; const yrs = Math.max(1 / 12, (game.day - o.buyDay) / 240); return <tr><td>{p.name}</td><td class="num right">{yenM(p.value)}</td><td class="num right">{yenM(o.cum.rent)}</td><td class="num right">{yenM(o.cum.exp)}</td><td class="num right">{(o.cum.rent / yrs / Math.max(1, o.buyPrice) * 100).toFixed(1)}%</td></tr>; })}</tbody>
    </table></div>
  );
}
function LaborPanel() {
  rev.value;
  const c = C();
  const list = JOB_DEFS.filter((j) => c.emerged(j)).map((j) => {
    const ls = c.st.listings.filter((l) => l.job === j.id);
    return { j, n: ls.length, avg: ls.length ? ls.reduce((a, l) => a + l.base, 0) / ls.length : 0, d: c.jobDemand(j) };
  }).sort((a, b) => b.d - a.d);
  return (
    <div class="table-wrap"><table class="t">
      <thead><tr><th>職業</th><th class="hide-sm">分野</th><th class="right">需要</th><th>将来性</th><th class="right">掲載</th><th class="right">平均月給</th></tr></thead>
      <tbody>{list.slice(0, 25).map((x) => <tr><td><a class="cr-link" href={hrefOf(`/career/jobs/${x.j.id}`)}>{x.j.name}</a></td><td class="hide-sm small sub">{FIELD_NAME[x.j.field]}</td><td class={cls('num right', x.d >= 1.1 ? 'up' : x.d < 0.85 ? 'down' : '')}>×{x.d.toFixed(2)}</td><td><Rate n={c.outlook(x.j)} /></td><td class="num right">{x.n}</td><td class="num right">{x.avg ? yenM(x.avg) : '—'}</td></tr>)}</tbody>
    </table><p class="tiny sub">需要は産業の成長率・政府の産業政策・人口構成・AIやロボットによる自動化から計算（上位25職種）。</p></div>
  );
}
export { SKILL_MAP };
