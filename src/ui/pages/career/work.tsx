// キャリアダッシュボード・勤務先・転職活動・給与明細・キャリア履歴
import { useState } from 'preact/hooks';
import { ArrowRight, Briefcase, CalendarClock, Check, Flag, LogOut, Plus, Rocket, Search, Sunset, Trash2, TrendingUp, X } from 'lucide-preact';
import { game, rev, toast, navigate, hrefOf } from '../../store';
import { cls, dayLabel } from '../../format';
import { Empty, Modal } from '../../components/common';
import { sfx } from '../../sfx';
import { JOB_DEFS, JOB_MAP, FIELD_NAME, ladderOf } from '../../../engine/career/jobs';
import { SKILL_DEFS, SKILL_MAP, type SkillId } from '../../../engine/career/skills';
import { CERT_DEFS, CERT_MAP } from '../../../engine/career/certs';
import { COURSE_MAP } from '../../../engine/career/courses';
import { PROGRAM_MAP, SCHOOL_MAP } from '../../../engine/career/schools';
import type { CareerGoal } from '../../../engine/career/types';
import { DAYS_YEAR, deductions } from '../../../engine/career/sim';
import { CertBadge, EmployerLogo, Meter, NeedChip, Section, SkillIcon, yenFull, yenM } from './parts';

const C = () => game.career;
const r = (fn: () => { ok: boolean; error?: string }, okMsg?: string) => { const x = fn(); if (!x.ok) { toast(x.error ?? '実行できません', 'neg'); sfx.play('error'); } else if (okMsg) toast(okMsg, 'pos'); return x.ok; };

export function statusLabel(): string {
  const c = C(), st = c.st;
  if (st.job) return st.job.intern ? 'インターン' : '在職中';
  if (st.mode === 'freelance') return 'フリーランス';
  if (st.mode === 'retired') return '資産運用・事業に専念';
  if (st.school) return '学生';
  return '求職中';
}
/** 想定年収（月給×12＋賞与の目安） */
export function annualEst(): number {
  const c = C(), e = c.st.job;
  if (!e) return 0;
  const p = c.monthlyPay();
  return Math.round(p * 12 + (e.type === 'part' || e.intern ? 0 : p * e.traits.bonusMonths * (e.type === 'contract' ? 0.5 : 1)));
}

function LifeMeters() {
  rev.value;
  const L = C().st.life;
  const eff = C().efficiency();
  if (C().st.casual) return <p class="small sub">カジュアルモード：疲労・ストレスの影響はありません（<a class="cr-link" href={hrefOf('/career/life')}>切り替え</a>）</p>;
  return (
    <div class="cr-lifegrid">
      <div><span class="l">疲労</span><Meter v={L.fatigue / 100} tone={L.fatigue > 60 ? 'neg' : 'gold'} label="疲労" /><span class="num small">{Math.round(L.fatigue)}</span></div>
      <div><span class="l">ストレス</span><Meter v={L.stress / 100} tone={L.stress > 60 ? 'neg' : 'gold'} label="ストレス" /><span class="num small">{Math.round(L.stress)}</span></div>
      <div><span class="l">やる気</span><Meter v={L.motivation / 100} tone="teal" label="やる気" /><span class="num small">{Math.round(L.motivation)}</span></div>
      <div><span class="l">学習・勤務効率</span><Meter v={eff / 1.1} tone={eff < 0.75 ? 'neg' : 'pos'} label="効率" /><span class="num small">{Math.round(eff * 100)}%</span></div>
    </div>
  );
}

function CurrentCard() {
  rev.value;
  const c = C(), st = c.st, e = st.job;
  if (!e) {
    return (
      <div class="cr-hero empty-state">
        <div class="cr-hero-main">
          <span class="cr-status">{statusLabel()}</span>
          <h2>{st.mode === 'freelance' ? 'フリーランスとして案件を受注中' : st.mode === 'retired' ? '仕事をせず、資産運用と事業に専念しています' : 'まだ勤務先がありません'}</h2>
          <p class="sub small">{st.mode === 'normal' ? '未経験から応募できる求人もあります。働きながら講座でスキルを伸ばし、より条件の良い仕事へ転職しましょう。' : '求人に応募すればいつでも働けます。'}</p>
          {st.unemp && <p class="small gold">失業手当：月{yenFull(st.unemp.amount)}{st.unemp.wait ? `（${st.unemp.wait}か月後から）` : ''}・残り{st.unemp.left}か月</p>}
          <div class="row wrap" style={{ marginTop: 12 }}>
            <a class="btn gold" href={hrefOf('/career/jobs')}><Search />求人を探す</a>
            <a class="btn" href={hrefOf('/career/gigs')}>副業案件</a>
            <a class="btn" href={hrefOf('/learn/courses')}>無料講座で学ぶ</a>
          </div>
        </div>
      </div>
    );
  }
  const j = JOB_MAP[e.job];
  const pay = c.monthlyPay();
  const nd = c.nextPayday() - c.day;
  return (
    <div class="cr-hero">
      <EmployerLogo e={e.emp} size={56} />
      <div class="cr-hero-main">
        <span class="cr-status">{statusLabel()}・{e.type === 'part' ? 'アルバイト・パート' : e.type === 'contract' ? '契約社員' : '正社員'}</span>
        <h2>{j.name}<span class="cr-rank">{c.rankName()}</span></h2>
        <p class="sub small">{e.name}・{e.city}{e.traits.remote ? '・リモート可' : ''}</p>
      </div>
      <div class="cr-hero-pay">
        <span class="l">月給（額面）</span>
        <span class="v num">{yenFull(pay)}</span>
        <span class="s num">想定年収 {yenM(annualEst())}・給料日まで{nd}日</span>
      </div>
    </div>
  );
}

/** 転職できる職業・あと少しの職業 */
function Reachable() {
  rev.value;
  const c = C();
  const rows = JOB_DEFS.filter((j) => c.emerged(j)).map((j) => ({ j, ch: c.check(j) })).filter((x) => x.j.id !== c.st.job?.job);
  const okList = rows.filter((x) => x.ch.ok).sort((a, b) => b.j.pay - a.j.pay).slice(0, 6);
  const near = rows.filter((x) => !x.ch.ok && x.ch.blocks.length <= 2 && x.ch.score >= 40 && x.j.pay > (okList[0]?.j.pay ?? 0)).sort((a, b) => a.ch.blocks.length - b.ch.blocks.length || b.ch.score - a.ch.score).slice(0, 5);
  return (
    <div class="cr-reach">
      <div>
        <h3 class="cr-h3"><Check />今すぐ応募できる職業（月給の高い順）</h3>
        {okList.length ? okList.map(({ j, ch }) => (
          <a class="cr-reach-row" href={hrefOf(`/career/jobs/${j.id}`)}>
            <span class="grow"><b>{j.name}</b><span class="tiny sub">{FIELD_NAME[j.field]}{ch.gaps.length ? `・推奨に一部不足（${ch.gaps.map((g) => SKILL_MAP[g.skill].name).slice(0, 2).join('・')}）` : '・条件を満たしている'}</span></span>
            <span class="num gold">{yenM(j.pay * c.wageIdx())}〜</span>
          </a>
        )) : <p class="small sub">応募できる職業がありません。</p>}
      </div>
      <div>
        <h3 class="cr-h3"><TrendingUp />あと少しで届く職業</h3>
        {near.length ? near.map(({ j, ch }) => (
          <a class="cr-reach-row" href={hrefOf(`/career/jobs/${j.id}`)}>
            <span class="grow"><b>{j.name}</b><span class="tiny down">{ch.blocks.join('／')}</span></span>
            <span class="num">{yenM(j.pay * c.wageIdx())}〜</span>
          </a>
        )) : <p class="small sub">候補はありません。</p>}
      </div>
    </div>
  );
}

function Goals() {
  rev.value;
  const c = C();
  const [open, setOpen] = useState(false);
  const goals = c.st.goals;
  return (
    <Section title={<><Flag />キャリア目標</>} right={<button class="btn sm" onClick={() => setOpen(true)}><Plus />目標を追加</button>}>
      {goals.length ? (
        <ul class="cr-goals">
          {goals.map((g) => {
            const p = c.goalProgress(g);
            return (
              <li class={cls(!!g.done && 'done')}>
                <span class="grow"><b>{c.goalLabel(g)}</b>{g.done ? <span class="tag pos">達成 {dayLabel(g.done)}</span> : <Meter v={p} tone="teal" label="進み具合" />}</span>
                <span class="num small">{Math.round(p * 100)}%</span>
                <button class="icon-btn" aria-label="目標を削除" onClick={() => c.removeGoal(g.id)}><Trash2 /></button>
              </li>
            );
          })}
        </ul>
      ) : <p class="small sub">就きたい職業・年収・スキル・資格・経済的自立などの目標を設定すると、達成までの進み具合を表示します。</p>}
      {open && <GoalModal onClose={() => setOpen(false)} />}
    </Section>
  );
}
function GoalModal({ onClose }: { onClose: () => void }) {
  rev.value;
  const c = C();
  const [kind, setKind] = useState<CareerGoal['kind']>('job');
  const [target, setTarget] = useState('cloud_eng');
  const [value, setValue] = useState(60);
  const KIND: Record<CareerGoal['kind'], string> = { job: '職業', salary: '年収', skill: 'スキル', cert: '資格', fi: '経済的自立' };
  const add = () => {
    const t = kind === 'job' ? target : kind === 'skill' ? (SKILL_MAP[target as SkillId] ? target : 'itbasic') : kind === 'cert' ? ((CERT_MAP as Record<string, unknown>)[target] ? target : 'itp') : '';
    const v = kind === 'salary' ? value * 10_000 : value;
    if (r(() => c.addGoal(kind, t, v), '目標を設定しました')) onClose();
  };
  return (
    <Modal title="キャリア目標を追加" onClose={onClose}>
      <div class="stack">
        <div class="seg wrap" role="group" aria-label="目標の種類">{(Object.keys(KIND) as CareerGoal['kind'][]).map((k) => <button class={cls(kind === k && 'on')} aria-pressed={kind === k} onClick={() => { setKind(k); setTarget(k === 'job' ? 'cloud_eng' : k === 'skill' ? 'prog' : k === 'cert' ? 'fe' : ''); setValue(k === 'salary' ? 600 : 60); }}>{KIND[k]}</button>)}</div>
        {kind === 'job' && <div class="field"><label for="g-job">就きたい職業</label><select id="g-job" class="input" value={target} onChange={(e) => setTarget(e.currentTarget.value)}>{[...JOB_DEFS].sort((a, b) => a.pay - b.pay).map((j) => <option value={j.id}>{j.name}（月給{yenM(j.pay)}〜）</option>)}</select></div>}
        {kind === 'skill' && <div class="fd-grid2"><div class="field"><label for="g-sk">スキル</label><select id="g-sk" class="input" value={target} onChange={(e) => setTarget(e.currentTarget.value)}>{SKILL_DEFS.map((s) => <option value={s.id}>{s.name}</option>)}</select></div><div class="field"><label for="g-lv">目標レベル</label><input id="g-lv" class="input num" inputMode="numeric" value={value} onInput={(e) => setValue(Math.max(1, Math.min(100, Number(e.currentTarget.value) || 1)))} /></div></div>}
        {kind === 'cert' && <div class="field"><label for="g-cert">資格</label><select id="g-cert" class="input" value={target} onChange={(e) => setTarget(e.currentTarget.value)}>{CERT_DEFS.map((x) => <option value={x.id}>{x.name}</option>)}</select></div>}
        {kind === 'salary' && <div class="field"><label for="g-sal">目標の年収（万円・基本給ベース）</label><input id="g-sal" class="input num" inputMode="numeric" value={value} onInput={(e) => setValue(Math.max(100, Number(e.currentTarget.value) || 100))} /></div>}
        {kind === 'fi' && <p class="small sub">配当・純家賃収入・コンビニの利益の月平均が、設定した生活費を上回ったら達成です。</p>}
        <div class="row" style={{ justifyContent: 'flex-end' }}><button class="btn" onClick={onClose}>キャンセル</button><button class="btn gold" onClick={add}><Plus />追加</button></div>
      </div>
    </Modal>
  );
}

function IncomeCompare() {
  rev.value;
  const c = C();
  const a = c.monthlyAvg(6);
  const rows: [string, number, string][] = [
    ['給与（手取り）', a.salary + a.bonus, 'var(--teal)'], ['副業', a.side, '#7fb2ff'], ['配当・分配金', a.dividend, 'var(--up)'],
    ['不動産（純家賃）', a.rent, '#e0a45f'], ['コンビニ経営', a.conv, 'var(--gold)'],
  ];
  const max = Math.max(1, ...rows.map((x) => Math.abs(x[1])));
  return (
    <div class="cr-bars">
      {rows.map(([l, v, col]) => (
        <div class="cr-bar-row"><span class="l">{l}</span><span class="b"><i style={{ width: `${Math.abs(v) / max * 100}%`, background: v < 0 ? 'var(--down)' : col }} /></span><span class={cls('num small', v < 0 && 'down')}>{v < 0 ? '−' : ''}{yenM(Math.abs(v))}</span></div>
      ))}
      <p class="tiny sub">直近6か月の月平均（共通ウォレットの入金から集計）。</p>
    </div>
  );
}

export function CareerDashboard() {
  rev.value;
  const c = C(), st = c.st, e = st.job;
  const j = e ? JOB_MAP[e.job] : null;
  const promo = c.promoNeeds();
  const certs = st.certs.filter((h) => c.hasCert(h.id));
  return (
    <div class="stack">
      <div class="page-head"><div><h1>キャリアダッシュボード</h1><p>働いて稼ぎ、学んで伸ばし、より良い仕事へ。給与は共通ウォレットに入金され、投資や事業に使えます。</p></div></div>
      <CurrentCard />
      <div class="kpis">
        <div class="kpi"><div class="label">学歴</div><div class="value" style={{ fontFamily: 'var(--sans)', fontSize: 15 }}>{c.degreeName()}</div></div>
        <div class="kpi"><div class="label">勤続年数</div><div class="value">{e ? `${c.tenureYears().toFixed(1)}年` : '—'}</div></div>
        <div class="kpi"><div class="label">実務経験（合計）</div><div class="value">{(Object.entries(st.exp).filter(([k]) => !k.startsWith('job:') && k !== 'mgmt').reduce((a, [, v]) => a + v, 0) / DAYS_YEAR).toFixed(1)}年</div></div>
        <div class="kpi"><div class="label">勤務評価</div><div class="value">{e ? e.eval : '—'}</div></div>
        <div class="kpi"><div class="label">次回給料日</div><div class="value" style={{ fontSize: 14 }}>{e || st.unemp ? dayLabel(c.nextPayday()) : '—'}</div></div>
        <div class="kpi"><div class="label">生涯給与収入（額面）</div><div class="value">{yenM(st.totals.gross)}</div></div>
      </div>
      <div class="grid g-12">
        <Section class="span-7" title={<><Briefcase />就職・転職できる職業</>} right={<a class="btn sm" href={hrefOf('/career/jobs')}>求人検索<ArrowRight /></a>}><Reachable /></Section>
        <div class="span-5 stack">
          <Section title="次回の昇進条件" right={e && <a class="btn sm ghost" href={hrefOf('/career/work')}>勤務先</a>}>
            {promo ? (
              <>
                <p class="small" style={{ marginBottom: 6 }}>次の役職：<b class="gold">{promo.rank}</b>（{j?.track === 'spec' ? '専門職コース' : '管理職コース'}・判定は4月と10月）</p>
                <ul class="cr-checks">{promo.items.map((x) => <li class={x.ok ? 'ok' : 'ng'}>{x.ok ? <Check /> : <X />}{x.label}</li>)}</ul>
              </>
            ) : <p class="small sub">{e ? 'この職種ではこれ以上の役職はありません。上位の職種への転職を目指しましょう。' : '就職すると昇進条件が表示されます。'}</p>}
          </Section>
          <Section title="生活のコンディション" right={<a class="btn sm ghost" href={hrefOf('/career/life')}>時間配分</a>}><LifeMeters /></Section>
        </div>
        <Section class="span-6" title="受講中の講座・学校" right={<a class="btn sm ghost" href={hrefOf('/learn/my')}>学習</a>}>
          {st.school && <div class="cr-mini"><b class="grow ellipsis">{schoolName()}</b><Meter v={schoolProg()} tone="teal" label="学校の進み具合" /><span class="num small">{Math.round(schoolProg() * 100)}%</span></div>}
          {st.courses.length ? st.courses.map((x) => { const cd = COURSE_MAP[x.id]; return <a class="cr-mini" href={hrefOf(`/learn/course/${x.id}`)}><span class="grow ellipsis">{cd.name}</span><Meter v={x.h / cd.hours} tone="teal" label="進捗" /><span class="num small">{Math.round(x.h / cd.hours * 100)}%</span></a>; }) : !st.school && <p class="small sub">受講中の講座はありません。<a class="cr-link" href={hrefOf('/learn/courses')}>講座を探す</a></p>}
        </Section>
        <Section class="span-6" title="保有資格" right={<a class="btn sm ghost" href={hrefOf('/learn/certs')}>資格試験</a>}>
          {certs.length ? <div class="cr-certs">{certs.map((h) => <div class="cr-cert-item" title={CERT_MAP[h.id].desc}><CertBadge id={h.id} held size={40} /><span class="small">{CERT_MAP[h.id].name}</span></div>)}</div> : <p class="small sub">まだ資格はありません。IT基礎認定・Financial Planner など入門資格から挑戦できます。</p>}
        </Section>
        <Section class="span-6" title="投資・事業収入との比較"><IncomeCompare /></Section>
        <div class="span-6"><Goals /></div>
        <Section class="span-12" title="最近の出来事" right={<a class="btn sm ghost" href={hrefOf('/career/history')}>すべて</a>}>
          <EventLog n={8} />
        </Section>
      </div>
    </div>
  );
}
function schoolName() { const s = C().st.school; return s ? progName(s.prog) : ''; }
function progName(id: string) { const p = PROGRAM_MAP[id]; return `${SCHOOL_MAP[p.school].name}「${p.name}」`; }
function schoolProg() { const s = C().st.school; if (!s) return 0; return Math.min(1, s.h / C().schoolNeed(PROGRAM_MAP[s.prog])); }

export function EventLog({ n }: { n?: number }) {
  rev.value;
  const log = C().st.log.slice(0, n ?? 150);
  if (!log.length) return <p class="small sub">まだ出来事はありません。</p>;
  return <ul class="cr-log">{log.map((x) => <li class={x.tone}><span class="d num">{dayLabel(x.d)}</span><span>{x.t}</span></li>)}</ul>;
}

// ===================== 勤務先 =====================
export function WorkPage() {
  rev.value;
  const c = C(), st = c.st, e = st.job;
  const [confirm, setConfirm] = useState<null | 'quit' | 'free' | 'retire'>(null);
  if (!e) return (
    <div class="stack">
      <div class="page-head"><div><h1>現在の勤務先</h1><p>勤務先はまだありません。</p></div></div>
      <CurrentCard />
    </div>
  );
  const j = JOB_MAP[e.job];
  const lad = ladderOf(j);
  const al = c.allowances(e);
  const w = c.workHours(false);
  const t = e.traits;
  const co = e.emp.kind === 'co' ? game.company(e.emp.id) : undefined;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>現在の勤務先</h1><p>勤務はゲーム内の時間で自動的に進みます（ほかの画面を操作していても給与が発生します）。</p></div></div>
      <CurrentCard />
      <div class="grid g-12">
        <Section class="span-7" title="雇用条件">
          <dl class="cr-dl">
            <dt>基本給（役職倍率前）</dt><dd class="num">{yenFull(e.base)}</dd>
            <dt>役職・倍率</dt><dd>{c.rankName()} ×{lad[e.rank].mult.toFixed(2)}</dd>
            <dt>役職手当／資格手当</dt><dd class="num">{yenFull(al.rank)}／{yenFull(al.cert)}</dd>
            <dt>所定労働・平均残業</dt><dd>{w.work}時間＋{w.ot}時間／日（平日）・通勤{w.commute}時間</dd>
            <dt>賞与</dt><dd>{e.type === 'part' ? 'なし' : `年${t.bonusMonths}か月分の目安（6月・12月）`}{e.type === 'contract' ? '・契約社員は半分' : ''}</dd>
            {e.contractEnd !== undefined && <><dt>契約期間</dt><dd>{dayLabel(e.contractEnd)}まで（評価・業績で更新）</dd></>}
            {t.stock > 0 && e.emp.kind === 'co' && <><dt>株式報酬</dt><dd>年収の約{Math.round(t.stock * 100)}%を12月に自社株で付与{co ? <>（<a class="cr-link" href={hrefOf(`/stock/${co.id}`)}>{co.ticker}</a>）</> : null}</dd></>}
            <dt>企業文化</dt><dd>{t.culture}</dd>
            <dt>福利厚生</dt><dd>{t.benefits.join('・')}</dd>
            <dt>勤務評価</dt><dd><Meter v={e.eval / 100} tone="teal" label="勤務評価" /> <span class="num">{e.eval}</span></dd>
            <dt>入社日</dt><dd>{dayLabel(e.start)}</dd>
          </dl>
          {co && <p class="tiny sub" style={{ marginTop: 8 }}>勤務先の株式は通常の銘柄と同じく売買できます。勤務していても将来の株価や未公開の情報は分かりません。</p>}
        </Section>
        <Section class="span-5" title={<><TrendingUp />キャリアパス</>}>
          <ol class="cr-ladder">
            {lad.map((R, i) => <li class={cls(i < e.rank && 'past', i === e.rank && 'cur')}><span class="dot" /><span class="grow">{R.name}</span><span class="num small sub">{yenM(e.base * R.mult)}</span></li>)}
          </ol>
          <p class="tiny sub">{j.track === 'spec' ? '専門職コース：管理職にならなくても、専門スキルを極めれば高い給与になります。' : j.track === 'mgmt' ? '管理職コース：リーダーシップ・経営管理のスキルが必要になります。' : 'この職種には役職の段階がありません。'}</p>
        </Section>
        <Section class="span-12" title="退職・独立">
          <div class="row wrap">
            <button class="btn danger" onClick={() => setConfirm('quit')}><LogOut />自己都合で退職</button>
            <button class="btn" onClick={() => setConfirm('free')}><Rocket />独立してフリーランスに</button>
            <a class="btn" href={hrefOf('/conv/stores')}><Briefcase />起業（コンビニ経営へ）</a>
            <button class="btn" onClick={() => setConfirm('retire')}><Sunset />退職して資産運用に専念</button>
          </div>
          <p class="tiny sub" style={{ marginTop: 6 }}>勤続3年以上の正社員には退職金があります（自己都合は半額）。在職したまま転職活動をすることもできます。</p>
        </Section>
      </div>
      {confirm && (
        <Modal title={confirm === 'quit' ? '退職しますか？' : confirm === 'free' ? '独立しますか？' : '退職して資産運用に専念しますか？'} onClose={() => setConfirm(null)}>
          <p>{confirm === 'quit' ? `${e.name}を退職します。退職金の目安：${yenFull(c.severance('quit'))}。失業手当は2か月の待期のあとに支給されます。` : confirm === 'free' ? '退職して副業案件に日中の時間を使えるようにします（報酬+15%）。' : `仕事を辞め、配当・家賃・事業の収入で暮らします。いつでも求人に応募して働けます。退職金の目安：${yenFull(c.severance(c.st.fiHit ? 'retire' : 'quit'))}${c.st.fiHit ? '' : '（経済的自立の前は自己都合退職と同じ扱い）'}。`}</p>
          <div class="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
            <button class="btn" onClick={() => setConfirm(null)}>キャンセル</button>
            <button class="btn gold" onClick={() => { r(() => (confirm === 'quit' ? c.quit() : confirm === 'free' ? c.goFreelance() : c.retire())); setConfirm(null); }}>決定</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ===================== 転職活動 =====================
const STAGE: Record<string, [string, string]> = {
  doc: ['書類選考中', ''], interview: ['面接待ち', 'gold'], offer: ['内定', 'pos'], rejected: ['不合格', 'neg'], accepted: ['入社', 'pos'],
  declined: ['辞退', ''], withdrawn: ['取り下げ', ''], expired: ['期限切れ', 'neg'],
};
export function AppsPage() {
  rev.value;
  const c = C(), st = c.st;
  const active = st.apps.filter((a) => ['doc', 'interview', 'offer'].includes(a.stage));
  const past = st.apps.filter((a) => !['doc', 'interview', 'offer'].includes(a.stage));
  return (
    <div class="stack">
      <div class="page-head"><div><h1>転職活動</h1><p>応募 → 書類選考（2日）→ 面接（3日後）→ 結果 → 内定承諾。内定の回答期限は7日です。</p></div><a class="btn gold" href={hrefOf('/career/jobs')}><Search />求人を探す</a></div>
      <ol class="cr-flow" aria-label="選考の流れ">{['求人を検索', '条件を確認', '応募', '書類選考', '面接', '結果の通知', '内定承諾', '入社'].map((x, i) => <li><span class="num">{i + 1}</span>{x}</li>)}</ol>
      <Section title={`選考中（${active.length}件）`}>
        {active.length ? <div class="cr-apps">{active.map((a) => <AppRow a={a} />)}</div> : <Empty>選考中の応募はありません。</Empty>}
      </Section>
      <Section title="これまでの応募">
        {past.length ? <div class="cr-apps">{past.slice(0, 30).map((a) => <AppRow a={a} />)}</div> : <p class="small sub">まだありません。</p>}
      </Section>
    </div>
  );
}
function AppRow({ a }: { a: import('../../../engine/career/types').Application }) {
  rev.value;
  const c = C();
  const j = JOB_MAP[a.listing.job];
  const [s, tone] = STAGE[a.stage];
  const [neg, setNeg] = useState(false);
  return (
    <div class={cls('cr-app-row', a.stage)}>
      <EmployerLogo e={a.listing.emp} size={36} />
      <div class="grow">
        <div class="row wrap"><b>{j.name}</b><span class={cls('tag', tone)}>{s}</span></div>
        <div class="tiny sub">{a.listing.name}・応募 {dayLabel(a.applied)}{a.docScore !== undefined ? `・書類${a.docScore}点` : ''}{a.intScore !== undefined ? `・面接${a.intScore}点` : ''}</div>
        {a.note && <div class="tiny sub">{a.note}</div>}
        {a.stage === 'offer' && a.offer && <div class="small">提示：月給 <b class="num gold">{yenFull(a.offer.pay)}</b>（{ladderOf(j)[a.offer.rank].name}）・回答期限 {dayLabel(a.offer.until)}</div>}
        {(a.stage === 'doc' || a.stage === 'interview') && <div class="tiny sub">次の結果：{dayLabel(a.next)}</div>}
      </div>
      <div class="cr-app-act">
        {a.stage === 'offer' && <>
          <label class="tiny row" style={{ gap: 6 }}><input type="checkbox" checked={neg} onChange={(e) => setNeg(e.currentTarget.checked)} />給与交渉する（交渉Lv{c.level('negotiation')}）</label>
          <div class="row"><button class="btn sm" onClick={() => r(() => c.decline(a.id))}>辞退</button><button class="btn sm gold" onClick={() => r(() => c.accept(a.id, neg))}>内定を承諾</button></div>
        </>}
        {(a.stage === 'doc' || a.stage === 'interview') && <button class="btn sm ghost" onClick={() => r(() => c.withdraw(a.id))}>取り下げ</button>}
      </div>
    </div>
  );
}

// ===================== 給与明細 =====================
export function PayPage() {
  rev.value;
  const c = C(), st = c.st;
  const [sel, setSel] = useState(0);
  const p = st.pay[sel];
  const e = st.job;
  const preview = e ? (() => { const g = c.monthlyPay() + c.allowances(e).cert + c.allowances(e).rank; const d = deductions(g); return { g, ...d, net: g - d.social - d.tax }; })() : null;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>給与明細</h1><p>給料日（毎月20日＝月末）に手取りを共通ウォレットへ入金。賞与は6月・12月。税金と社会保険料は簡略化しています。</p></div>
        <a class="btn" href={hrefOf('/funds/plans')}><CalendarClock />給与連動の積立を設定</a></div>
      <div class="kpis">
        <div class="kpi"><div class="label">累計の額面</div><div class="value">{yenM(st.totals.gross)}</div></div>
        <div class="kpi"><div class="label">累計の手取り</div><div class="value">{yenM(st.totals.net)}</div></div>
        <div class="kpi"><div class="label">うち賞与（手取り）</div><div class="value">{yenM(st.totals.bonus)}</div></div>
        <div class="kpi"><div class="label">所得税・住民税</div><div class="value down">{yenM(st.totals.tax)}</div></div>
        <div class="kpi"><div class="label">社会保険料</div><div class="value down">{yenM(st.totals.social)}</div></div>
        <div class="kpi"><div class="label">副業収入</div><div class="value">{yenM(st.totals.side)}</div></div>
        <div class="kpi"><div class="label">生活費（差引累計）</div><div class="value">{yenM(st.totals.living ?? 0)}</div></div>
      </div>
      {preview && <p class="small sub">生活費 {yenFull(c.livingCost())}／月は給料日に手取りから支払います（<a class="cr-link" href={hrefOf('/career/fi')}>設定</a>）。今月の見込み（満額・残業代と成果報酬を除く）：額面 <b class="num">{yenFull(preview.g)}</b> − 社会保険 {yenFull(preview.social)} − 税 {yenFull(preview.tax)} ＝ 手取り <b class="num up">{yenFull(preview.net)}</b></p>}
      <div class="grid g-12">
        <Section class="span-5" title="明細の一覧">
          {st.pay.length ? <ul class="cr-slips">{st.pay.map((x, i) => <li><button class={cls(i === sel && 'on')} onClick={() => setSel(i)}><span class="num small">{dayLabel(x.d)}</span><span class="grow">{x.kind === 'bonus' ? '賞与' : x.kind === 'stock' ? '株式報酬' : x.kind === 'benefit' ? x.job : '給与'}</span><span class="num">{yenFull(x.net)}</span></button></li>)}</ul> : <Empty>まだ給与の支給はありません。</Empty>}
        </Section>
        <Section class="span-7" title="給与明細書">
          {p ? (
            <div class="cr-slip">
              <div class="cr-slip-head"><div><b>{p.kind === 'bonus' ? '賞与明細書' : p.kind === 'stock' ? '株式報酬の明細' : p.kind === 'benefit' ? '支給通知書' : '給与明細書'}</b><div class="tiny sub">{p.name}・{p.job}・{p.rank}</div></div><span class="num small">{dayLabel(p.d)}支給</span></div>
              <table class="t cr-slip-t">
                <tbody>
                  <tr class="h"><th colSpan={2}>支給</th></tr>
                  <tr><td>{p.kind === 'salary' ? `基本給（${p.days}日分）` : p.kind === 'bonus' ? '賞与' : '支給額'}</td><td class="num right">{yenFull(p.base)}</td></tr>
                  {p.ot > 0 && <tr><td>残業代（{p.otHours}時間）</td><td class="num right">{yenFull(p.ot)}</td></tr>}
                  {p.allowRank > 0 && <tr><td>役職手当</td><td class="num right">{yenFull(p.allowRank)}</td></tr>}
                  {p.allowCert > 0 && <tr><td>資格手当</td><td class="num right">{yenFull(p.allowCert)}</td></tr>}
                  {p.perf > 0 && <tr><td>成果報酬</td><td class="num right">{yenFull(p.perf)}</td></tr>}
                  <tr class="sum"><td>額面（総支給額）</td><td class="num right">{yenFull(p.gross)}</td></tr>
                  <tr class="h"><th colSpan={2}>控除</th></tr>
                  <tr><td>社会保険料</td><td class="num right down">−{yenFull(p.social)}</td></tr>
                  <tr><td>所得税・住民税</td><td class="num right down">−{yenFull(p.tax)}</td></tr>
                  <tr class="sum net"><td>差引支給額（手取り）</td><td class="num right">{yenFull(p.net)}</td></tr>
                </tbody>
              </table>
              {p.kind === 'stock' && <p class="tiny sub">株式報酬は自社株を市場で買い付けて付与します（買えなかった端数は現金のまま）。</p>}
            </div>
          ) : <Empty>明細を選んでください。</Empty>}
        </Section>
      </div>
    </div>
  );
}

// ===================== キャリア履歴 =====================
const REASON: Record<string, string> = { quit: '自己都合退職', layoff: '会社都合（人員削減）', bankrupt: '倒産', contract: '契約期間満了', switch: '転職', retire: '退職（資産運用に専念）', independent: '独立', school: '学業のため' };
export function HistoryPage() {
  rev.value;
  const c = C(), st = c.st;
  return (
    <div class="stack">
      <div class="page-head"><div><h1>キャリア履歴</h1><p>これまでの勤務先・学歴・出来事。</p></div></div>
      <div class="grid g-12">
        <Section class="span-6" title="職歴">
          {st.job || st.history.length ? (
            <ol class="cr-timeline">
              {st.job && <li class="cur"><b>{JOB_MAP[st.job.job].name}</b>（{c.rankName()}）<div class="tiny sub">{st.job.name}・{dayLabel(st.job.start)}〜 在職中・月給{yenFull(c.monthlyPay())}</div></li>}
              {st.history.map((h) => <li><b>{JOB_MAP[h.job]?.name}</b>（{h.rank}）<div class="tiny sub">{h.name}・{dayLabel(h.start)}〜{dayLabel(h.end)}・{REASON[h.reason]}・最終月給{yenFull(h.pay)}{h.severance ? `・退職金${yenFull(h.severance)}` : ''}</div></li>)}
            </ol>
          ) : <p class="small sub">まだ職歴はありません。</p>}
        </Section>
        <Section class="span-6" title="学歴・分野別の実務経験">
          <p class="small">最終学歴：<b>{c.degreeName()}</b></p>
          {st.degrees.length > 0 && <ul class="cr-plain">{st.degrees.map((d) => <li>{d.name}（{SCHOOL_MAP[d.school]?.name}・{dayLabel(d.d)}）</li>)}</ul>}
          <div class="cr-bars" style={{ marginTop: 10 }}>
            {Object.entries(st.exp).filter(([k]) => !k.startsWith('job:')).sort((a, b) => b[1] - a[1]).map(([k, v]) => <div class="cr-bar-row"><span class="l">{k === 'mgmt' ? '管理職' : FIELD_NAME[k as keyof typeof FIELD_NAME]}</span><span class="b"><i style={{ width: `${Math.min(100, v / DAYS_YEAR / 10 * 100)}%`, background: 'var(--teal)' }} /></span><span class="num small">{(v / DAYS_YEAR).toFixed(1)}年</span></div>)}
          </div>
        </Section>
        <Section class="span-12" title="出来事"><EventLog /></Section>
      </div>
    </div>
  );
}
export { navigate, SkillIcon, NeedChip };
