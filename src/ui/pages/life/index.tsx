// 人生モード（v33）の画面：概要・目標・家計・時間配分・人間関係・年表・80歳の振り返り（/life…）
// 既存の金融アプリ風の見た目のまま。イラストは人物の小さなドット絵の顔と、年表の小さなアイコンだけ
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  Hourglass, Target, Wallet, Clock, Users, ScrollText, Award, SkipForward, HeartHandshake, Briefcase, Palette, TrendingDown, Cake, Coins, Flag, Baby, Infinity as InfIcon, HardDrive, Download,
} from 'lucide-preact';
import { game, rev, hrefOf, navigate, skipTo, skipProgress, skipTarget, toast, carryToEndless, exportSave, decisionsBlocking } from '../../store';
import { cls, yen, shortYen, gameDate } from '../../format';
import { Modal, Toggle } from '../../components/common';
import { PixelFace } from '../../components/PixelFace';
import { GOALS, GOAL_MAP, POLICIES, HOBBIES, HOBBY_MAP, HOBBY_STAGE_NAME, LOCAL_STAGE_NAME, KIND_NAME, decadeOf, DECADES, CHILD_DECADES } from '../../../engine/lifetime/data';
import { LIFE_END_AGE, type LogEntry, type Person, type PolicyId } from '../../../engine/lifetime/types';
import { carryNotes } from '../../../engine/lifetime/carry';
import { slotInfos, SLOT_COUNT, currentSlot } from '../../../engine/save';

const TABS = [
  { path: '/life', label: '概要', icon: Hourglass },
  { path: '/life/goal', label: '目標', icon: Target },
  { path: '/life/money', label: '家計', icon: Wallet },
  { path: '/life/time', label: '時間配分', icon: Clock },
  { path: '/life/people', label: '人間関係', icon: Users },
  { path: '/life/timeline', label: '年表', icon: ScrollText },
];
const L = () => game.life;
const ageOf = (d: number) => L().age(d);
const ageBand = (a: number): 'young' | 'mid' | 'old' => (a < 40 ? 'young' : a < 65 ? 'mid' : 'old');

/** 完結した枠で開ける画面（ほかの画面は振り返りに置き換える。売買などの操作を防ぐ） */
export function frozenAllowed(r: string): boolean { return r === '/settings' || r === '/history' || r === '/achievements' || r === '/help' || r === '/life' || r.startsWith('/life/'); }

function Tabs({ cur }: { cur: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { const nav = ref.current, a = nav?.querySelector<HTMLElement>('a.on'); if (nav && a) nav.scrollLeft = Math.max(0, a.offsetLeft - nav.clientWidth / 2 + a.clientWidth / 2); }, [cur]);
  const on = (p: string) => (p === '/life' ? cur === '/life' : cur === p || cur.startsWith(p + '/'));
  return <nav class="wx-tabs cr-tabs" ref={ref} aria-label="人生のメニュー">{TABS.map((t) => <a href={hrefOf(t.path)} class={cls(on(t.path) && 'on')} aria-current={on(t.path) ? 'page' : undefined}><t.icon />{t.label}</a>)}</nav>;
}

export function LifeApp({ path }: { path: string }) {
  rev.value;
  if (!L()?.on) return <EndlessNote />;
  const p = path.split('/').filter(Boolean);
  if (game.frozen() && (p[1] === undefined || p[1] === 'result')) return <ResultPage />;
  let page;
  switch (p[1]) {
    case undefined: page = <Overview />; break;
    case 'goal': page = <GoalPage />; break;
    case 'money': page = <MoneyPage />; break;
    case 'time': page = <TimePage />; break;
    case 'people': page = <PeoplePage />; break;
    case 'timeline': page = <TimelinePage />; break;
    case 'result': page = <ResultPage />; break;
    default: page = <Overview />;
  }
  return <div class="cr-app life-app"><Tabs cur={path} />{page}</div>;
}

function EndlessNote() {
  const carried = !!game.s.lt;
  return (
    <div class="stack life-app">
      <section class="panel"><div class="panel-head"><h2><InfIcon />無限モードで遊んでいます</h2></div>
        <div class="panel-body small">
          {carried ? <p>この枠は、80歳まで歩んだ人生を引き継いで無限モードで続けています。当時の振り返りは元の枠で見られます。</p>
            : <p>人生モード（0歳から80歳まで）は、「設定 → セーブデータ（3枠）」で新しく始めるときに選べます。いまの枠はこのまま無限モードで遊べます（切り替えはありません）。</p>}
          <a class="btn sm" href={hrefOf('/settings')}><HardDrive />セーブデータを開く</a>
        </div>
      </section>
    </div>
  );
}

// ================= 概要 =================
function AgeBar() {
  const l = L(), a = l.ageExact(), a0 = l.a0();
  const pct = (a - a0) / (LIFE_END_AGE - a0);
  const ticks = [10, 18, 30, 40, 50, 60, 70].filter((x) => x > a0);
  return (
    <div class="life-agebar" aria-label={`${Math.floor(a)}歳。80歳まで残り${Math.ceil(l.daysLeft() / 240)}年`}>
      <div class="lab-track"><i style={{ width: `${pct * 100}%` }} />{ticks.map((x) => <span class="lab-tick" style={{ left: `${(x - a0) / (LIFE_END_AGE - a0) * 100}%` }} />)}</div>
      <div class="lab-legend"><span>{a0}歳</span><span>{Math.floor(a)}歳・{decadeOf(Math.floor(a)).theme}</span><span>80歳</span></div>
    </div>
  );
}
export function SkipButtons({ compact }: { compact?: boolean }) {
  rev.value;
  const l = L();
  if (!l?.on || game.frozen()) return null;
  const sk = skipProgress.value;
  const held = decisionsBlocking.value.length > 0;
  const tgs = (['month', 'milestone', 'birthday'] as const).map((k) => ({ k, ...skipTarget(k) }));
  const nm = { month: '翌月まで', milestone: '次の節目まで', birthday: '次の誕生日まで' };
  if (sk !== null) return <button class="btn sm" onClick={() => skipTo('month')} aria-label="早送りを中止">中止（{Math.round(sk * 100)}%）</button>;
  return (
    <div class={cls('life-skip', compact && 'compact')}>
      {tgs.map((t) => (
        <button class="btn sm" disabled={held} onClick={() => skipTo(t.k)} title={`${t.label}（${gameDate(t.day).month}月${gameDate(t.day).dom}日）まで。重要な判断・資金不足・80歳では止まります`}>
          <SkipForward />{nm[t.k]}<small class="sub">{t.day - game.day}日{compact ? '' : `・${t.label}`}</small>
        </button>
      ))}
      {!compact && <label class="tiny sub life-stopbd"><input type="checkbox" checked={!!game.s.lt?.stopBirthday} onChange={(e) => l.setStopBirthday(e.currentTarget.checked)} />誕生日には早送りを止める</label>}
    </div>
  );
}
function Overview() {
  const l = L(), st = game.s.lt!, f = l.forecast();
  const a = l.age(), dec = decadeOf(a);
  const next = l.nextMilestone();
  const dear = [...st.people].filter((p) => p.st !== 'gone' && p.kind !== 'rival').sort((x, y) => y.bond - x.bond).slice(0, 4);
  const free = (st.alloc.social + st.alloc.hobby + st.alloc.local);
  return (
    <div class="stack">
      <section class="panel life-hero">
        <div class="panel-body">
          <div class="life-hero-top"><div><div class="tiny sub">人生モード</div><div class="life-age">{a}<small>歳</small></div></div><div class="life-hero-goal"><div class="tiny sub">目標</div><b>{GOAL_MAP[st.goal.id].name}</b>{st.goal.done && <span class="tag gold">達成</span>}</div></div>
          <AgeBar />
          <p class="small sub">{a}代のテーマ：{dec.theme}。よくある悩み：{dec.worry}</p>
          <SkipButtons />
        </div>
      </section>
      <div class="grid g-12">
        <section class="panel span-6"><div class="panel-head"><h2><Wallet />今月の家計</h2><a class="btn sm ghost" href={hrefOf('/life/money')}>詳しく</a></div>
          <div class="panel-body life-kv">
            <div><span>手元の現金</span><b class="num">{yen(f.cash)}</b></div>
            <div><span>次の支払日（{gameDate(f.next).month}月{gameDate(f.next).dom}日）</span><b class="num">{yen(f.bill.total)}<small class="sub">（見込み）</small></b></div>
            <div><span>収入が途絶えても暮らせる</span><b class={cls('num', f.months < 3 && 'down')}>{f.months}か月{f.months < 120 ? `と${shortYen(f.rest)}` : ''}</b></div>
            {st.arrears > 0 && <div><span>生活費の未払い</span><b class="num down">{yen(st.arrears)}</b></div>}
          </div>
        </section>
        <section class="panel span-6"><div class="panel-head"><h2><Clock />自由時間と体調</h2><a class="btn sm ghost" href={hrefOf('/life/time')}>配分</a></div>
          <div class="panel-body life-kv">
            <div><span>方針</span><b>{POLICIES.find((p) => p.id === st.alloc.policy)?.name}</b></div>
            <div><span>平日の自由時間の予定</span><b>{free}時間／日</b></div>
            <div><span>健康</span><b class={cls(st.health < 45 && 'down')}>{Math.round(st.health)}</b></div>
            {st.health < 55 && <p class="tiny sub">疲れとストレスが続いています。働き方を「休養重視」にするか、睡眠を増やすと少しずつ戻ります。</p>}
          </div>
        </section>
        <section class="panel span-6"><div class="panel-head"><h2><HeartHandshake />大切な人</h2><a class="btn sm ghost" href={hrefOf('/life/people')}>すべて</a></div>
          <div class="panel-body life-people-mini">
            {dear.map((p) => <div class="lpm"><PixelFace seed={p.face} size={32} age={ageBand(a)} /><div><b>{p.name}</b><span class="tiny sub">{p.rel === 'together' ? '一緒に暮らす人' : p.rel === 'dating' ? '交際中' : KIND_NAME[p.kind]}・{Math.round(p.bond)}</span></div></div>)}
            {!dear.length && <p class="small sub">まだ大切な人がいません。交流に時間を使うと出会いがあります。</p>}
          </div>
        </section>
        <section class="panel span-6"><div class="panel-head"><h2><Flag />次の予定</h2></div>
          <div class="panel-body life-kv">
            <div><span>{next.label}</span><b>{next.day - game.day}日後</b></div>
            {st.commits.map((c) => <div><span>約束：{c.label}</span><b>週{c.hpw}時間（あと{c.until - game.day}日）</b></div>)}
            {st.temp && <div><span>短期の仕事</span><b>あと{st.temp.until - game.day}日</b></div>}
          </div>
        </section>
      </div>
    </div>
  );
}

// ================= 目標 =================
function GoalPage() {
  const l = L(), st = game.s.lt!;
  const can = l.canChangeGoal();
  const [pick, setPick] = useState<string | null>(null);
  const prog = l.goalProgress();
  const run = (r: { ok: boolean; error?: string; text?: string }) => toast(r.ok ? r.text ?? '完了しました' : r.error ?? '', r.ok ? 'pos' : 'neg');
  return (
    <div class="stack">
      <section class="panel"><div class="panel-head"><h2><Target />いまの目標：{GOAL_MAP[st.goal.id].name}</h2>{st.goal.done && <span class="tag gold">達成（{ageOf(st.goal.done)}歳）</span>}</div>
        <div class="panel-body">
          <ul class="life-cond">{GOAL_MAP[st.goal.id].cond.map((c) => <li>{c}</li>)}</ul>
          {prog.length > 0 && <div class="life-prog">{prog.map((x) => <div class={cls('lp', x.ok && 'ok')}><span>{x.ok ? '達成' : '途中'}</span><b>{x.label}</b><small class="sub">{x.now}</small></div>)}</div>}
          <p class="tiny sub">判定はこの目標にした日（{ageOf(st.goal.since)}歳）からの歩みで行います。目標を切り替えただけで、まだ経験していない成果は数えません。</p>
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2>目標を変える</h2><span class="tiny sub">{can.why}</span></div>
        <div class="panel-body life-goals">
          {GOALS.map((g) => (
            <button class={cls('life-goal', g.id === st.goal.id && 'on')} disabled={!can.ok || (g.id === st.goal.id && !st.goal.done)} onClick={() => setPick(g.id)}>
              <b>{g.name}</b><span class="small sub">{g.desc}</span>
            </button>
          ))}
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2>これまでの目標</h2></div>
        <div class="panel-body"><ul class="life-list">{st.goals.map((g) => <li><b>{GOAL_MAP[g.id].name}</b><span class="sub small">{ageOf(g.since)}歳から{g.until !== undefined ? `${ageOf(g.until)}歳まで` : ''}{g.done !== undefined ? `・${ageOf(g.done)}歳で達成` : ''}</span></li>)}</ul></div>
      </section>
      {pick && <Modal title={`目標を「${GOAL_MAP[pick as keyof typeof GOAL_MAP].name}」にしますか？`} onClose={() => setPick(null)}>
        <p class="small">いまの目標の記録は残ります。新しい目標は、今日からの歩みで判定します。</p>
        <div class="row" style={{ justifyContent: 'flex-end', marginTop: 12, gap: 8 }}><button class="btn" onClick={() => setPick(null)}>やめる</button><button class="btn gold" onClick={() => { run(l.setGoal(pick as never)); setPick(null); }}>変える</button></div>
      </Modal>}
    </div>
  );
}

// ================= 家計 =================
function MoneyPage() {
  const l = L(), st = game.s.lt!, f = l.forecast(), b = f.bill;
  const c = game.career;
  const [v, setV] = useState(String(Math.round(c.st.living / 10_000)));
  const run = (r: { ok: boolean; error?: string }, t: string) => toast(r.ok ? t : r.error ?? '', r.ok ? 'pos' : 'neg');
  const rows: [string, number][] = [['住居', b.house], ['食費', b.food], ['日用品・交通・その他', b.daily], ['交流・趣味・地域活動', b.leisure + b.over], ['養育費', b.kids]];
  const jobless = !c.st.job;
  return (
    <div class="stack">
      <section class="panel"><div class="panel-head"><h2><Wallet />家計の見通し</h2><span class="tiny sub">支払いは毎月の初め（前の月の分）に1回</span></div>
        <div class="panel-body life-kv">
          <div><span>手元の現金</span><b class="num">{yen(f.cash)}</b></div>
          <div><span>次の支払日</span><b>{gameDate(f.next).month}月{gameDate(f.next).dom}日（{f.next - game.day}日後）</b></div>
          <div><span>支払見込み（今月の実績を含む予測）</span><b class="num">{yen(b.total)}</b></div>
          <div><span>収入が途絶えた場合に暮らせる月数</span><b class={cls('num', f.months < 3 && 'down')}>{f.months}か月と{yen(f.rest)}</b></div>
          {st.arrears > 0 && <div><span>生活費の未払い（純資産から差し引き済み）</span><b class="num down">{yen(st.arrears)}</b></div>}
          <p class="tiny sub">収入なし・物価が今のままの場合の目安です（毎月 {yen(f.monthly)}）。給与・配当などの入金は含めていません。</p>
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2>今月の生活費の内訳（予測）</h2></div>
        <div class="panel-body">
          <table class="t life-tbl"><tbody>
            {rows.filter(([, x]) => x > 0 || true).map(([k, x]) => <tr><td>{k}</td><td class="num">{yen(x)}</td></tr>)}
            <tr class="sum"><td>合計</td><td class="num">{yen(b.total)}</td></tr>
          </tbody></table>
          {b.share > 0 && <p class="tiny sub">一緒に暮らす人が住居費のうち {yen(b.share)} を負担しています（話し合って決めた分。相手の資産はあなたの資産に足していません）。</p>}
          {b.over > 0 && <p class="tiny sub">交流・趣味の費用が予算の上限（生活費の15%）を {yen(b.over)} 超えています。</p>}
          <div class="life-budget"><label for="lf-living" class="small">毎月の生活費の予算（万円・基準物価）</label><input id="lf-living" class="input num" inputMode="numeric" style={{ width: 90 }} value={v} onInput={(e) => setV(e.currentTarget.value)} /><button class="btn sm" onClick={() => run(c.setLiving(Number(v) * 10_000), '予算を更新しました')}>変更</button></div>
          <p class="tiny sub">人生モードでは生活費を止められません。暮らしを小さくするときは予算を下げます（下げすぎると交流・趣味の費用が上限を超えやすくなります）。</p>
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2><Coins />足りないとき</h2></div>
        <div class="panel-body life-actions">
          {jobless && <button class="btn sm gold" disabled={!!st.temp} onClick={() => run(l.startTemp(), '短期の仕事を始めました')}>短期の仕事を始める（費用ゼロ）</button>}
          <a class="btn sm" href={hrefOf('/career/jobs')}>求人を探す</a>
          <a class="btn sm" href={hrefOf('/career/gigs')}>副業案件</a>
          <a class="btn sm" href={hrefOf('/bank/deposit')}>預金を確認</a>
          <a class="btn sm" href={hrefOf('/portfolio')}>保有資産を見る</a>
          <a class="btn sm" href={hrefOf('/solo')}>個人事業</a>
          <p class="tiny sub">売却・借入はそれぞれの画面で自分で選んで行います（自動では行いません）。足りない分は未払いとして記録され、ゲームは続きます。</p>
        </div>
      </section>
    </div>
  );
}

// ================= 時間配分 =================
function TimePage() {
  const l = L(), st = game.s.lt!;
  const [sel, setSel] = useState<PolicyId>(st.alloc.policy);
  const [cu, setCu] = useState({ social: st.alloc.social, hobby: st.alloc.hobby, local: st.alloc.local });
  const P = POLICIES.find((p) => p.id === sel)!;
  const a = sel === 'custom' ? cu : P.alloc;
  const pv = l.policyPreview(a);
  const plan = game.career.dayPlan(game.day);
  const run = (r: { ok: boolean; error?: string; text?: string }) => toast(r.ok ? r.text ?? '' : r.error ?? '', r.ok ? 'pos' : 'neg');
  const seg: [string, number, string][] = [['睡眠', plan.sleep, 'sl'], ['勤務・通勤', plan.work + plan.ot + plan.commute, 'wk'], ['学習', plan.study, 'st'], ['副業', plan.side, 'sd'], ['交流・趣味など', plan.life?.h ?? 0, 'lf'], ['休養・家事', plan.rest, 'rs']];
  return (
    <div class="stack">
      <section class="panel"><div class="panel-head"><h2><Clock />今日の24時間</h2><span class="tiny sub">{plan.holiday ? '休日' : '平日'}</span></div>
        <div class="panel-body">
          <div class="life-day" role="img" aria-label={seg.map(([k, v]) => `${k}${v.toFixed(1)}時間`).join('、')}>{seg.filter(([, v]) => v > 0).map(([k, v, c]) => <i class={`ld-${c}`} style={{ flex: v }} title={`${k} ${v.toFixed(1)}時間`} />)}</div>
          <div class="life-day-legend">{seg.map(([k, v, c]) => <span><i class={`ld-${c}`} />{k} {v.toFixed(1)}h</span>)}</div>
          <p class="tiny sub">勤務・学習・副業・睡眠は「仕事・キャリア → 時間・生活」の予定が基準です。交流・趣味は残った時間からだけ使い、重ならないようにしています。趣味や交流は休養の半分として数えます。</p>
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2>自由時間の方針</h2></div>
        <div class="panel-body">
          <div class="life-goals">{POLICIES.map((p) => <button class={cls('life-goal', sel === p.id && 'on')} onClick={() => setSel(p.id)}><b>{p.name}</b><span class="small sub">{p.desc}</span></button>)}</div>
          {sel === 'custom' && <div class="life-custom">{(['social', 'hobby', 'local'] as const).map((k) => <label class="small">{{ social: '交流', hobby: '趣味', local: '地域活動' }[k]}（平日 時間／日）<input type="range" min="0" max="4" step="0.5" value={cu[k]} onInput={(e) => setCu({ ...cu, [k]: Number(e.currentTarget.value) })} /><b>{cu[k]}</b></label>)}</div>}
          <p class="small">変更すると：交流 週{pv.week.social}時間・趣味 週{pv.week.hobby}時間・地域活動 週{pv.week.local}時間、費用の目安 月{yen(pv.month)}（生活費の予算の内側。上限を超えた分は追加）{P.tmpl ? `。働き方は「${({ study: '学習集中', side: '副業重視', balance: 'バランス', rest: '休養重視' } as Record<string, string>)[P.tmpl]}」にします` : ''}</p>
          <button class="btn gold sm" onClick={() => run(l.setPolicy(sel, sel === 'custom' ? cu : undefined))}>この方針にする</button>
        </div>
      </section>
      <section class="panel"><div class="panel-head"><h2><Palette />趣味と地域活動</h2></div>
        <div class="panel-body">
          <div class="life-kv"><div><span>趣味</span><b>{st.hobby.kind ? HOBBY_MAP[st.hobby.kind].name : '未定'}・{Math.round(st.hobby.h)}時間・{HOBBY_STAGE_NAME[st.hobby.stage]}</b></div><div><span>地域活動</span><b>{Math.round(st.local.h)}時間・{LOCAL_STAGE_NAME[st.local.stage]}</b></div></div>
          <div class="goal-chips" style={{ marginTop: 8 }}>{HOBBIES.map((h) => <button class={cls('chip', st.hobby.kind === h.id && 'on')} onClick={() => run(l.setHobby(h.id))}>{h.name}</button>)}</div>
        </div>
      </section>
    </div>
  );
}

// ================= 人間関係 =================
function PeoplePage() {
  const l = L(), st = game.s.lt!, a = l.age();
  const run = (r: { ok: boolean; error?: string; text?: string }) => toast(r.ok ? r.text ?? '' : r.error ?? '', r.ok ? 'pos' : 'neg');
  const ps = [...st.people].sort((x, y) => (x.st === 'gone' ? 1 : 0) - (y.st === 'gone' ? 1 : 0) || y.bond - x.bond);
  const together = st.people.find((p) => p.rel === 'together' && p.st !== 'gone');
  return (
    <div class="stack">
      <p class="small sub">結婚・同居・子育て・独身・どの生き方も選べます。申し込みや提案には相手の返事があります。</p>
      {together && <div class="row" style={{ gap: 8 }}><button class="btn sm" onClick={() => run(l.child())}>子どもを迎えることを話し合う</button><span class="tiny sub">同居1年以上・相手の同意が必要。養育費が生活費に加わります</span></div>}
      <div class="life-people">
        {ps.map((p) => <PersonCard p={p} age={a} run={run} />)}
      </div>
    </div>
  );
}
function PersonCard({ p, age, run }: { p: Person; age: number; run: (r: { ok: boolean; error?: string; text?: string }) => void }) {
  const l = L();
  const rel = p.rel === 'together' ? '一緒に暮らす人' : p.rel === 'dating' ? '交際中' : KIND_NAME[p.kind];
  return (
    <section class={cls('panel life-person', p.st && 'dim')}>
      <div class="lp-head"><PixelFace seed={p.face} size={40} age={ageBand(age)} label={`${p.name}さんの顔`} /><div><b>{p.name}</b><div class="tiny sub">{rel}{p.st === 'away' ? '・疎遠' : p.st === 'gone' ? '・会えない' : ''}・{ageOf(p.met)}歳で出会う</div></div><div class="lp-bond" title="つながりの強さ"><span>{Math.round(p.bond)}</span><i style={{ width: `${p.bond}%` }} /></div></div>
      <ul class="lp-mem">{p.mem.slice(0, 3).map((m) => <li><span class="sub">{ageOf(m.d)}歳</span>{m.t}</li>)}</ul>
      {p.kind !== 'rival' && p.st !== 'gone' && <div class="lp-act">
        <button class="btn sm" onClick={() => run(l.meetUp(p.id))}>会う（1万円）</button>
        {(p.kind === 'friend' || p.kind === 'colleague') && !p.rel && p.bond >= 60 && <button class="btn sm" onClick={() => run(l.propose(p.id))}>交際を申し込む</button>}
        {p.rel === 'dating' && <button class="btn sm" onClick={() => run(l.cohabit(p.id))}>一緒に暮らそうと提案</button>}
      </div>}
      {p.kind === 'rival' && <p class="tiny sub">ライバル機能の人物です（関係は<a href={hrefOf(`/rivals/p/${p.rid}`)}>ライバルの画面</a>で）。</p>}
    </section>
  );
}

// ================= 年表 =================
const LOG_ICON: Record<LogEntry['k'], typeof Award> = { kid: Baby, goal: Award, work: Briefcase, people: HeartHandshake, money: Coins, hobby: Palette, chain: Flag, age: Cake, crisis: TrendingDown };
function TimelinePage() {
  const st = game.s.lt!;
  const by = [...(L().a0() === 0 ? CHILD_DECADES : []), ...DECADES].map((d) => ({ d, xs: st.log.filter((e) => ageOf(e.d) >= d.age && ageOf(e.d) < d.age + 10) })).filter((x) => x.xs.length);
  return (
    <div class="stack">
      {by.map(({ d, xs }) => (
        <section class="panel"><div class="panel-head"><h2>{d.age}代</h2><span class="tiny sub">{d.theme}</span></div>
          <div class="panel-body"><ol class="life-tl">{xs.slice().reverse().slice(0, 60).map((e) => { const I = LOG_ICON[e.k]; return <li class={cls(e.tone)}><I /><span class="sub">{ageOf(e.d)}歳</span><span>{e.t}</span></li>; })}</ol></div>
        </section>
      ))}
      <section class="panel"><div class="panel-head"><h2>年ごとの記録</h2></div>
        <div class="panel-body" style={{ overflowX: 'auto' }}><table class="t life-tbl"><thead><tr><th>年齢</th><th>純資産</th><th>手取り（年）</th><th>健康</th><th>仕事</th></tr></thead><tbody>{st.yr.slice().reverse().map((y) => <tr><td>{y.age}歳</td><td class="num">{shortYen(y.nw)}</td><td class="num">{shortYen(y.inc)}</td><td class="num">{y.health}</td><td>{y.job}</td></tr>)}</tbody></table></div>
      </section>
    </div>
  );
}

// ================= 80歳の振り返り =================
export function LifeFrozen() {
  return <div class="stack"><div class="life-frozen-note small">この人生は80歳で完結しました。この枠は振り返り専用です（売買・時間の進行はできません）。</div><ResultPage /></div>;
}
function ResultPage() {
  rev.value;
  const st = game.s.lt;
  const R = st?.done;
  const [carry, setCarry] = useState(false);
  if (!st || !R) return <p class="small sub">80歳を迎えると、ここに人生の振り返りが表示されます。</p>;
  const dl = () => { const blob = new Blob([exportSave()], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `meridian-life-${currentSlot()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  return (
    <div class="stack life-result">
      <section class="panel life-hero"><div class="panel-body">
        <div class="tiny sub">人生の記録（{L().a0()}歳〜{R.age}歳）・開始 {shortYen(R.startCash)}・{R.diff}</div>
        <h1 class="life-res-title">{GOAL_MAP[R.goal].name}</h1>
        <div class="life-goal-hist">{R.goals.map((g) => <span class={cls("tag", g.done !== undefined && "gold")}>{GOAL_MAP[g.id].name}{g.done !== undefined ? `（${ageOf(g.done)}歳で達成）` : ''}</span>)}</div>
        <div class="kpis" style={{ marginTop: 10 }}><div class="kpi"><div class="label">開始の純資産</div><div class="value">{shortYen(R.nw.start)}</div></div><div class="kpi"><div class="label">最高の純資産</div><div class="value">{shortYen(R.nw.peak)}</div></div><div class="kpi"><div class="label">80歳の純資産</div><div class="value">{shortYen(R.nw.final)}</div></div></div>
        <p class="tiny sub">純資産だけで人生の優劣は決めません。下の記録は、あなたが選んだことと、その後に起きたことです。</p>
      </div></section>
      {R.birth && <section class="panel"><div class="panel-head"><h2><Baby />生まれたところから</h2></div><div class="panel-body life-kv">
        <div><span>生まれた環境</span><b>{R.birth.text}</b></div>
        {R.birth.first && <div><span>最初の思い出</span><b>{R.birth.first}</b></div>}
        <div><span>18歳の貯金</span><b>{yen(R.birth.sav)}</b></div>
        <div><span>18歳の進路</span><b>{R.birth.path || '—'}</b></div>
        {R.loan ? <div><span>奨学金（貸与）の残り</span><b class="down">{yen(R.loan)}</b></div> : null}
        <p class="tiny sub">生まれた家庭は「日本の統計を参考にした架空の家庭」から抽選したものです。家庭の所得で、愛情・性格・能力・その後の人生は決まりません。</p>
      </div></section>}
      {R.stories.length > 0 && <section class="panel"><div class="panel-head"><h2>選んだこと、そして数年後</h2></div><div class="panel-body"><ol class="life-stories">{R.stories.map((s) => <li><b>{s.choice}</b><span>→ {s.years}年後：{s.result}</span></li>)}</ol></div></section>}
      <section class="panel"><div class="panel-head"><h2>年表</h2></div><div class="panel-body life-decades">{R.decades.map((d) => <div><h3>{d.age}代</h3>{d.lines.length ? <ul>{d.lines.map((x) => <li>{x}</li>)}</ul> : <p class="tiny sub">記録に残る出来事はありません</p>}</div>)}</div></section>
      <div class="grid g-12">
        <section class="panel span-6"><div class="panel-head"><h2><Briefcase />仕事と学び</h2></div><div class="panel-body life-kv"><div><span>働いた先</span><b>{R.work.jobs.join('・') || 'なし'}</b></div><div><span>資格</span><b>{R.work.certs}件</b></div><div><span>創業した会社</span><b>{R.work.firms}社</b></div><div><span>勤めた期間</span><b>約{Math.round(R.work.months / 12)}年</b></div></div></section>
        <section class="panel span-6"><div class="panel-head"><h2><HeartHandshake />人との約束</h2></div><div class="panel-body life-kv"><div><span>出会った人</span><b>{R.people.n}人</b></div><div><span>果たした約束</span><b>{R.people.kept}件</b></div>{R.people.close.map((p) => <div><span>{KIND_NAME[p.kind]}</span><b>{p.name}（{p.bond}）</b></div>)}</div></section>
        <section class="panel span-6"><div class="panel-head"><h2><Palette />余暇</h2></div><div class="panel-body life-kv"><div><span>趣味</span><b>{R.leisure.hobby || '特になし'}・{HOBBY_STAGE_NAME[R.leisure.stage]}</b></div><div><span>地域活動</span><b>{LOCAL_STAGE_NAME[R.leisure.local]}</b></div><div><span>交流・趣味・地域に使った時間</span><b>{R.leisure.hours.toLocaleString('ja-JP')}時間</b></div></div></section>
        <section class="panel span-6"><div class="panel-head"><h2><TrendingDown />危機からの再出発</h2></div><div class="panel-body">{R.recover.length ? <ul class="life-list">{R.recover.map((x) => <li>{x}</li>)}</ul> : <p class="small sub">大きな危機はありませんでした</p>}{(R.open.orders + R.open.tickets + R.open.casino) > 0 && <p class="tiny sub">80歳の時点で結果が決まっていないもの：注文{R.open.orders}件・馬券や宝くじ{R.open.tickets}件・ゲーム{R.open.casino}件（未確定として記録）</p>}</div></section>
      </div>
      <section class="panel"><div class="panel-head"><h2>これから</h2></div>
        <div class="panel-body life-actions">
          <a class="btn sm" href={hrefOf('/life/timeline')}><ScrollText />人生を振り返る</a>
          <a class="btn sm" href={hrefOf('/settings')}><HardDrive />別の人生を始める（枠を選ぶ）</a>
          <button class="btn sm gold" onClick={() => setCarry(true)}><InfIcon />別の空き枠で無限モードを続ける</button>
          <button class="btn sm ghost" onClick={dl}><Download />記録を書き出す</button>
        </div>
      </section>
      {carry && <CarryModal onClose={() => setCarry(false)} />}
    </div>
  );
}
function CarryModal({ onClose }: { onClose: () => void }) {
  const [free, setFree] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void slotInfos().then((xs) => setFree(xs.map((m, i) => (m ? 0 : i + 1)).filter(Boolean))); }, []);
  const go = async (n: number) => { setBusy(true); const r = await carryToEndless(n); setBusy(false); if (!r.ok) toast(r.error ?? '引き継げませんでした', 'neg'); else onClose(); };
  return (
    <Modal title="無限モードで続ける" onClose={onClose}>
      <p class="small">この人生の記録（セーブ{currentSlot()}）はそのまま残し、写しを空き枠に作って無限モードで続けます。</p>
      <ul class="life-list small">{carryNotes(game).map((x) => <li>{x}</li>)}</ul>
      {free === null ? <p class="small sub">確認中…</p> : free.length ? (
        <div class="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 10 }}>{free.map((n) => <button class="btn gold" disabled={busy} onClick={() => go(n)}>セーブ{n}に写して続ける</button>)}</div>
      ) : <p class="form-err">空き枠がありません（全{SLOT_COUNT}枠を使用中）。「設定 → セーブデータ」で枠を空けるか、書き出してから空けてください。自動で削除・上書きはしません。<br /><a class="btn sm" href={hrefOf('/settings')} onClick={onClose}>枠の管理へ</a></p>}
    </Modal>
  );
}

/** ホームの小さな人生カード（人生モードのときだけ。ホームの編集で隠せる） */
export function LifeHomeCard() {
  rev.value;
  const l = L();
  if (!l?.on) return null;
  const st = game.s.lt!;
  if (st.done) return (
    <section class="panel life-card"><div class="panel-head"><h2><Award />人生の記録が完成しました</h2></div><div class="panel-body"><a class="btn sm gold" href={hrefOf('/life/result')}>振り返りを見る</a></div></section>
  );
  const f = l.forecast();
  const dear = st.people.filter((p) => p.st !== 'gone' && p.kind !== 'rival').sort((a, b) => b.bond - a.bond)[0];
  const promise = st.commits[0];
  return (
    <section class="panel life-card">
      <div class="panel-head"><h2><Hourglass />{l.age()}歳・人生</h2><a class="btn sm ghost" href={hrefOf('/life')}>開く</a></div>
      <div class="panel-body">
        <div class="life-card-grid">
          <a href={hrefOf('/life/goal')}><span class="tiny sub">次の目標</span><b>{GOAL_MAP[st.goal.id].name}{st.goal.done ? '（達成）' : ''}</b></a>
          <a href={hrefOf('/life/money')}><span class="tiny sub">今月の家計</span><b class={cls(f.short && 'down')}>支払い {shortYen(f.bill.total)}・{f.months}か月分</b></a>
          <a href={hrefOf('/life/time')}><span class="tiny sub">自由時間</span><b>平日 {st.alloc.social + st.alloc.hobby + st.alloc.local}時間／日</b></a>
          <a href={hrefOf('/life/people')}><span class="tiny sub">次の約束</span><b>{promise ? promise.label : dear ? `${dear.name}さんと会う` : 'なし'}</b></a>
        </div>
        <SkipButtons compact />
      </div>
    </section>
  );
}
export { navigate };
