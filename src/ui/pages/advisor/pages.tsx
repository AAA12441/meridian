// アドバイザーの各画面：相談・通知・目標・将来の試算・契約と担当・履歴
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { ArrowRight, Check, Send, Trash2 } from 'lucide-preact';
import { Empty, Modal, Toggle, isMobile } from '../../components/common';
import type { Answer, GoalKind, PersonaId, TierId } from '../../../engine/advisor/types';
import { AI_ADVISOR, GOAL_KINDS, NOTICE_KINDS, PERSONAS, PERSONA_MAP, TIERS, TIER_MAP, tierRank } from '../../../engine/advisor/defs';
import { SUGGEST } from '../../../engine/advisor/intent';
import { BASE_RET, OPT_ADD, PES_SUB, PROJ_MARKS, defaultInput, project } from '../../../engine/advisor/project';
import { JOB_DEFS } from '../../../engine/career/jobs';
import { game, navigate, rev, toast } from '../../store';
import { cls, dayLabel, pctPlain, shortYen, yen } from '../../format';
import { sfx } from '../../sfx';
import { chatCfg, openChat, send, setChatCfg } from '../../chat/store';
import { ENGINE_NAME, LOCAL_TIERS, localSizeOf, webgpuOk } from '../../chat/engines';
import { AiExplain, AiFace, AnswerView, CurRankTag, Face, LockNote, aiQuestion } from './shared';

type Msg = { me: string } | { a: Answer };
/** 画面を開いているあいだの会話（保存されるのは質問と結論の履歴だけ） */
const thread = signal<Msg[]>([]);

/** v26.4.4：AIが担当のときの相談（常駐のAIチャットで答える） */
function AiChat() {
  const c = chatCfg();
  useEffect(() => { if (!isMobile.value) openChat(); }, []);
  const ask = (q: string) => { sfx.play('click'); openChat(); void send(q); };
  return (
    <section class="panel av-chat">
      <div class="panel-head"><h2><AiFace size={24} />{AI_ADVISOR.name}に相談</h2><CurRankTag /></div>
      <div style={{ padding: 16, display: 'grid', gap: 10, lineHeight: 1.8 }}>
        <p style={{ margin: 0 }}>AIアドバイザーは、画面の右端から開くチャットで答えます。どの画面からでも、開いている画面や直前の会話をふまえて相談できます。</p>
        <p class="small sub" style={{ margin: 0 }}>使うAI：{ENGINE_NAME[c.engine]}{c.engine === 'builtin' && '（設定の「AIエンジン」でブラウザ内AIか外部AIを選ぶと、AIが文章で答えます）'}</p>
        <div><button class="btn gold" onClick={() => { sfx.play('click'); openChat(); }}><Send />AIチャットを開く</button></div>
        <div class="av-sug" role="group" aria-label="おすすめの質問">{SUGGEST.map((s) => <button class="chip" onClick={() => ask(s.q)}>{s.q}</button>)}</div>
      </div>
    </section>
  );
}

export function Chat() {
  rev.value; // 状態が変わったら描き直す
  const adv = game.advisor;
  if (adv.aiOn) return <AiChat />;
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => { if (!thread.value.length) thread.value = [{ a: adv.peek('greet') }]; }, []);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const list = end.current?.parentElement?.querySelectorAll('.av-me');
    list?.[list.length - 1]?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [thread.value.length]);
  const ask = (q: string) => {
    const t = q.trim();
    if (!t) return;
    sfx.play('click');
    thread.value = [...thread.value, { me: t }, { a: adv.ask(t) }].slice(-40);
    setText('');
  };
  return (
    <section class="panel av-chat">
      <div class="panel-head"><h2><Face id={adv.st.persona} size={24} />{PERSONA_MAP[adv.st.persona].name}に相談</h2><CurRankTag /></div>
      <div class="av-thread" aria-live="polite">
        {thread.value.map((m) => ('me' in m ? <div class="av-me" style={{ scrollMarginTop: 120 }}>{m.me}</div> : <AnswerView a={m.a} onAsk={ask} />))}
        <div ref={end} />
      </div>
      <div class="av-ask" style={{ marginTop: 'auto' }}>
        {chatCfg().on && <div class="small sub" style={{ marginBottom: 6 }}>どの画面からでも相談できるチャットもあります（開いている画面や直前の会話をふまえて答えます）。 <button type="button" class="btn sm" onClick={openChat}>チャットを開く</button></div>}
        <div class="av-sug" role="group" aria-label="おすすめの質問">{SUGGEST.map((s) => <button class="chip" onClick={() => ask(s.q)}>{s.q}</button>)}</div>
        <form class="av-form" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
          <input value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)} placeholder="例：今何をするべき？" aria-label="アドバイザーへの質問" maxLength={200} enterkeyhint="send" autocomplete="off" />
          <button class="btn gold" type="submit" disabled={!text.trim()} aria-label="質問を送る"><Send />送る</button>
        </form>
      </div>
    </section>
  );
}

export function Notices() {
  rev.value; // 状態が変わったら描き直す
  const adv = game.advisor, st = adv.st;
  const freeKinds = ['bankrupt', 'cash', 'casino', 'jobloss', 'goal', 'contract', 'holdfall', 'firm', 'debt', 'divpay', 'unlock', 'road'];
  return (
    <div class="grid g-12">
      <section class="panel span-7">
        <div class="panel-head"><h2>通知センター</h2><div class="row">{adv.unread() > 0 && <button class="btn sm" onClick={() => adv.markRead()}><Check />すべて既読</button>}{st.notices.length > 0 && <button class="btn sm ghost" onClick={() => adv.clearNotices()}><Trash2 />消去</button>}</div></div>
        {st.notices.length ? st.notices.map((n) => (
          <div class={cls('av-note', `s${n.sev}`, !n.read && 'unread')}>
            <i aria-hidden="true" />
            <div>
              <h3>{n.title}</h3><p>{n.body}</p>
              <div class="meta"><span>{dayLabel(n.d)}</span><span>{n.sev === 3 ? '重要' : n.sev === 2 ? '注意' : '参考'}・{NOTICE_KINDS.find((k) => k.id === n.kind)?.name}</span>
                {n.route && <button class="btn sm" onClick={() => { adv.markRead(n.id); navigate(n.route!); }}>確認する<ArrowRight /></button>}
                <AiExplain q={aiQuestion(n.kind)} />
                {!n.read && <button class="btn sm ghost" onClick={() => adv.markRead(n.id)}>既読にする</button>}
              </div>
            </div>
          </div>
        )) : <Empty>通知はまだありません。資産や市場に大きな変化があったときにお知らせします。</Empty>}
      </section>
      <section class="panel span-5">
        <div class="panel-head"><h2>通知の設定</h2></div>
        <div class="av-set" style={{ borderTop: 0 }}><span>アドバイザーからの通知<small>オフにすると、すべての通知を止めます</small></span><Toggle checked={st.notifyOn} onChange={(v) => adv.setNotify(v)} label="アドバイザーからの通知" /></div>
        {NOTICE_KINDS.map((k) => {
          const avail = adv.rank >= 1 || freeKinds.includes(k.id);
          return <div class="av-set"><span>{k.name}<small>{k.desc}{!avail && '（一般アドバイザー以上）'}</small></span><Toggle checked={st.notifyOn && avail && !st.mute[k.id]} onChange={(v) => adv.setMute(k.id, !v)} label={k.name} /></div>;
        })}
        <div class="av-fine">同じ内容の通知は、一定の期間は繰り返しません。重要度が「注意」以上のものは画面上部にも表示します。</div>
      </section>
    </div>
  );
}

export function Goals() {
  rev.value; // 状態が変わったら描き直す
  const adv = game.advisor, st = adv.st;
  const [kind, setKind] = useState<GoalKind>('assets');
  const [val, setVal] = useState('10000000');
  const [job, setJob] = useState('');
  const def = GOAL_KINDS.find((k) => k.id === kind)!;
  const jobs = useMemo(() => [...JOB_DEFS].sort((a, b) => a.pay - b.pay), []);
  const add = () => {
    const r = adv.addGoal(kind, def.presets ? Number(val) || 0 : 0, kind === 'job' ? job : undefined);
    if (r.ok) { sfx.play('click'); toast('目標を設定しました', 'gold'); } else toast(r.error, 'neg');
  };
  return (
    <div class="grid g-12">
      <section class="panel span-7">
        <div class="panel-head"><h2>設定した目標</h2><span class="tiny sub">{st.goals.length}件</span></div>
        {st.goals.length ? st.goals.map((g) => { const s = adv.goalStatus(g); return (
          <div class="av-goal">
            <div class="top"><h3>{s.title}{s.done && <span class="av-rank" style={{ marginLeft: 8 }}>達成</span>}</h3><span class="pct">{pctPlain(s.pct, 0)}</span></div>
            <div class="bar" role="progressbar" aria-valuenow={Math.round(s.pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`${s.title}の達成率`}><i style={{ width: `${s.pct * 100}%` }} /></div>
            <p>現在 {s.now} → 目標 {s.target}・達成の見通し：{s.eta}</p>
            {!s.done && adv.rank >= 1 && <p>{s.need}</p>}
            {!s.done && adv.rank >= 3 && <p style={{ color: 'var(--text)' }}>{s.advice}</p>}
            <div class="row"><button class="btn sm" onClick={() => navigate(s.path)}>関連画面へ<ArrowRight /></button><button class="btn sm ghost danger" onClick={() => adv.removeGoal(g.id)}><Trash2 />削除</button></div>
          </div>
        ); }) : <Empty>まだ目標がありません。右の欄から設定できます。</Empty>}
        {adv.rank < 3 && st.goals.length > 0 && <LockNote need={adv.rank < 1 ? 'standard' : 'private'} what={adv.rank < 1 ? '必要な毎月の積み増し額' : '目標から逆算した行動計画'} />}
      </section>
      <section class="panel span-5">
        <div class="panel-head"><h2>目標を追加</h2></div>
        <div class="av-newgoal">
          <label class="tiny sub" for="av-kind">目標の種類</label>
          <select id="av-kind" value={kind} onChange={(e) => { const k = (e.target as HTMLSelectElement).value as GoalKind; setKind(k); const p = GOAL_KINDS.find((x) => x.id === k)!.presets; if (p) setVal(String(p[1] ?? p[0])); }}>
            {GOAL_KINDS.map((k) => <option value={k.id}>{k.name}</option>)}
          </select>
          {def.presets && (<>
            <div class="row2">{def.presets.map((p) => <button class={cls('chip', Number(val) === p && 'on')} onClick={() => setVal(String(p))}>{shortYen(p)}</button>)}</div>
            <label class="tiny sub" for="av-val">目標額（円）</label>
            <input id="av-val" type="number" inputMode="numeric" min={1000} step={10000} value={val} onInput={(e) => setVal((e.target as HTMLInputElement).value)} />
            <div class="tiny sub">{Number(val) > 0 ? yen(Number(val)) : ''}</div>
          </>)}
          {kind === 'job' && (<>
            <label class="tiny sub" for="av-job">めざす職業</label>
            <select id="av-job" value={job} onChange={(e) => setJob((e.target as HTMLSelectElement).value)}><option value="">選んでください</option>{jobs.map((j) => <option value={j.id}>{j.name}（目安 {shortYen(j.pay)}）</option>)}</select>
          </>)}
          <button class="btn gold" onClick={add} disabled={kind === 'job' && !job}>この目標を設定する</button>
          <div class="tiny mute">達成の見通しは、今の収支と年{BASE_RET}%の想定利回りからの計算です。結果を保証するものではありません。</div>
        </div>
      </section>
    </div>
  );
}

const fmtAxis = (v: number) => shortYen(v);
export function Plan() {
  rev.value; // 状態が変わったら描き直す
  const adv = game.advisor, sn = adv.overview().sn;
  const d0 = useMemo(() => defaultInput(sn), []);
  const [income, setIncome] = useState(String(d0.income)), [expense, setExpense] = useState(String(d0.expense));
  const [rate, setRate] = useState(String(Math.round(d0.investRate * 100))), [ret, setRet] = useState(String(d0.ret)), [years, setYears] = useState(20);
  if (adv.rank < 2) return <section class="panel"><div class="panel-head"><h2>将来の資産シミュレーション</h2></div><Empty>今の収支が続いた場合の資産を、楽観・標準・悲観の3つの筋書きで20年先まで試算します。</Empty><LockNote need="senior" what="長期の資産シミュレーション" /></section>;
  const num = (s: string, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number(s) || 0));
  const inp = { ...d0, income: num(income, 0, 1e12), expense: num(expense, 0, 1e12), investRate: num(rate, 0, 100) / 100, ret: num(ret, -10, 20), years };
  const pts = project(inp);
  const mob = isMobile.value;
  const n = pts.length - 1, W = mob ? 360 : 640, Hh = mob ? 230 : 250, L = mob ? 52 : 58, R = 14, T = 12, B = 26;
  const max = Math.max(1, ...pts.map((p) => p.opt)), min = 0;
  const X = (m: number) => L + (m / n) * (W - L - R), Y = (v: number) => T + (1 - (v - min) / (max - min)) * (Hh - T - B);
  const line = (k: 'opt' | 'base' | 'pes') => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.m).toFixed(1)} ${Y(p[k]).toFixed(1)}`).join('');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => min + (max - min) * t);
  const yrs = years <= 10 ? [0, 2, 4, 6, 8, 10] : years <= 20 ? [0, 5, 10, 15, 20] : [0, 10, 20, 30];
  const marks = PROJ_MARKS.filter(([m]) => m <= n);
  return (
    <div class="grid g-12">
      <section class="panel span-12">
        <div class="panel-head"><h2>将来の資産シミュレーション</h2><div class="seg" role="group" aria-label="期間">{[10, 20, 30].map((y) => <button class={cls(years === y && 'on')} onClick={() => setYears(y)} aria-pressed={years === y}>{y}年</button>)}</div></div>
        <div class="av-inputs">
          <label>毎月の収入（円）<input type="number" inputMode="numeric" step={10000} value={income} onInput={(e) => setIncome((e.target as HTMLInputElement).value)} /></label>
          <label>毎月の支出（円）<input type="number" inputMode="numeric" step={10000} value={expense} onInput={(e) => setExpense((e.target as HTMLInputElement).value)} /></label>
          <label>黒字のうち投資に回す割合（%）<input type="number" inputMode="numeric" min={0} max={100} step={5} value={rate} onInput={(e) => setRate((e.target as HTMLInputElement).value)} /></label>
          <label>想定利回り・標準（年%）<input type="number" inputMode="decimal" min={-10} max={20} step={0.5} value={ret} onInput={(e) => setRet((e.target as HTMLInputElement).value)} /></label>
        </div>
        <div class="av-key"><span><i style={{ background: 'var(--up)' }} />楽観（利回り+{OPT_ADD}・黒字1.1倍）</span><span><i style={{ background: 'var(--gold)' }} />標準</span><span><i style={{ background: 'var(--down)' }} />悲観（利回り−{PES_SUB}・黒字0.8倍）</span></div>
        <div class="av-chart">
          <svg viewBox={`0 0 ${W} ${Hh}`} role="img" aria-label={`将来の資産の試算。${years}年後は標準 ${shortYen(pts[n].base)}、楽観 ${shortYen(pts[n].opt)}、悲観 ${shortYen(pts[n].pes)}`}>
            {ticks.map((t) => <g><line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} stroke="var(--line)" stroke-width="1" /><text x={L - 6} y={Y(t) + 4} text-anchor="end" font-size="11" fill="var(--sub)" font-family="var(--mono)">{fmtAxis(t)}</text></g>)}
            {yrs.map((y) => <text x={X(Math.min(n, y * 12))} y={Hh - 8} text-anchor="middle" font-size="11" fill="var(--sub)">{y === 0 ? '今' : `${y}年後`}</text>)}
            <path d={line('opt')} fill="none" stroke="var(--up)" stroke-width="2" />
            <path d={line('pes')} fill="none" stroke="var(--down)" stroke-width="2" />
            <path d={line('base')} fill="none" stroke="var(--gold)" stroke-width="2.5" />
            {marks.map(([m]) => <circle cx={X(m)} cy={Y(pts[m].base)} r="3" fill="var(--gold)" />)}
          </svg>
        </div>
        <div class="av-tbl" style={{ margin: '0 16px 12px' }} tabIndex={0} role="region" aria-label="時点ごとの試算">
          <table><thead><tr><th scope="col">時点</th><th scope="col">悲観</th><th scope="col">標準</th><th scope="col">楽観</th></tr></thead>
            <tbody>{marks.map(([m, label]) => <tr><td>{label}</td><td>{shortYen(pts[m].pes)}</td><td>{shortYen(pts[m].base)}</td><td>{shortYen(pts[m].opt)}</td></tr>)}</tbody></table>
        </div>
        <div class="av-fine">
          前提：いまの現金 {shortYen(inp.cash)} は増えず、投資資産 {shortYen(inp.invested)}（株式・投資信託・国債・金・不動産・店舗の純額）は想定利回りで増減する。毎月の黒字を上の割合で投資に回し、赤字のときは現金→投資資産の順に取り崩す。昇給・転職・物価・税金・大きな買い物は入れていません。<br />
          この試算は計算上の見通しで、将来の結果を保証するものではありません。初期値は今の収支（収入 {shortYen(d0.income)}・支出 {shortYen(d0.expense)}）です。
        </div>
      </section>
    </div>
  );
}

export function Contract() {
  rev.value; // 状態が変わったら描き直す
  const adv = game.advisor, st = adv.st;
  const [ask, setAsk] = useState<TierId | null>(null);
  const change = (t: TierId) => {
    const r = adv.hire(t);
    if (r.ok) { sfx.play('click'); toast(`${TIER_MAP[t].name}に変更しました`, 'gold'); } else toast(r.error, 'neg');
    setAsk(null);
  };
  const pick = (id: PersonaId) => { const r = adv.setPersona(id); if (r.ok) { sfx.play('click'); toast(`担当を${PERSONA_MAP[id].name}に変更しました`, 'neu'); } };
  // v26.4.4：担当のAI枠
  const [aiAsk, setAiAsk] = useState<null | 'hire' | 'engine'>(null);
  const aiFee = adv.aiFee(), aiPaid = !!st.ai && game.day < st.ai.paidUntil;
  const hireAi = () => {
    const r = adv.hireAi();
    if (!r.ok) { toast(r.error, 'neg'); setAiAsk(null); return; }
    sfx.play('click'); toast(`担当を${AI_ADVISOR.name}に変更しました`, 'gold');
    // AIの種類がまだ「内蔵型」なら、使うAIを選んでもらう
    setAiAsk(chatCfg().engine === 'builtin' ? 'engine' : null);
  };
  const endAi = () => { const r = adv.endAi(); if (r.ok) { sfx.play('click'); toast(`担当を${PERSONA_MAP[adv.st.persona].name}に戻しました`, 'neu'); } };
  const tier = LOCAL_TIERS[localSizeOf(chatCfg())];
  return (
    <div class="grid g-12">
      <section class="panel span-12">
        <div class="panel-head"><h2>契約ランク</h2><span class="tiny sub">{st.tier !== 'free' ? `次の更新：${dayLabel(st.paidUntil)}・累計の契約料 ${yen(st.fees)}` : '契約料はかかっていません'}</span></div>
        <div style={{ padding: 14 }}>
          <div class="av-tiers">
            {TIERS.map((t) => {
              const cur = t.id === st.tier, up = t.rank > tierRank(st.tier), fee = adv.monthlyFee(t.id);
              return (
                <div class={cls('av-tier', cur && 'cur')}>
                  <h3>{t.name}</h3>
                  <div class="fee">{fee > 0 ? yen(fee) : '無料'}{fee > 0 && <small>／月</small>}</div>
                  <div class="tiny sub">{t.desc}</div>
                  <ul>{t.features.map((f) => <li>{f}</li>)}</ul>
                  {cur ? <button class="btn" disabled><Check />契約中</button> : <button class={cls('btn', up && 'gold')} onClick={() => (up ? setAsk(t.id) : change(t.id))} disabled={up && game.s.cash < fee}>{up ? (game.s.cash < fee ? '現金が足りません' : 'このランクで契約する') : 'このランクに下げる'}</button>}
                </div>
              );
            })}
          </div>
          <p class="av-fine" style={{ padding: '12px 0 0' }}>契約料は月に1回、現金から支払います（賃金の水準に連動）。ランクを上げるとその場で1か月分を支払い、下げる場合は追加の支払いはありません。支払えないときは無料に戻ります。<br />自動運用（売買提案のタブでオン・オフ）は一般以上で使えます。無料に戻ると自動運用は止まります。<br />AIアドバイザーが担当のあいだは、どのランクでも全機能が使えます（ランクの契約料は別にかかるので、AIだけで十分なら無料に下げられます）。<br />上位のランクで増えるのは分析の項目と説明の詳しさです。将来の株価・これから起きる出来事・賭けの結果が分かるようにはなりません。</p>
        </div>
      </section>
      <section class="panel span-12">
        <div class="panel-head"><h2>担当アドバイザー</h2><span class="tiny sub">変更は無料。数字と事実は誰が担当でも同じで、優先順位と勧め方が変わります</span></div>
        <div style={{ padding: 14 }}>
          <div class="av-people">
            <div class={cls('av-person', 'av-ai', st.ai?.on && 'cur')} data-ai-advisor>
              <AiFace size={52} />
              <span><b>{AI_ADVISOR.name}</b>{st.ai?.on && <span class="av-rank" style={{ marginLeft: 8 }}>担当中</span>}<br /><span class="t">{AI_ADVISOR.title}・{AI_ADVISOR.field}・<b>{yen(aiFee)}</b>／月</span><p>「{AI_ADVISOR.motto}」<br />{AI_ADVISOR.style}</p>
                <span class="tiny" style={{ display: 'block', margin: '6px 0' }}>担当のあいだは<b>契約ランクに関係なく全機能</b>（専属プライベートと同じ：売買提案8件・自動運用・世界経済の分析・長期の試算・総合レポート・目標の行動計画・全員のセカンドオピニオンなど）が使えます。</span>
                {st.ai && <label class="small" style={{ display: 'grid', gap: 4, margin: '4px 0 8px', minWidth: 0 }}>分析の方針（優先順位と提案の考え方）<select class="input sm" style={{ width: '100%', maxWidth: '100%', minWidth: 0 }} data-ai-basis value={st.ai.basis ?? AI_ADVISOR.basis} onChange={(e) => { const r = adv.setAiBasis(e.currentTarget.value as PersonaId); if (r.ok) { sfx.play('click'); toast(`AIの分析の方針を「${PERSONA_MAP[e.currentTarget.value as PersonaId].title}」にしました`, 'neu'); } }} aria-label="AIの分析の方針">{PERSONAS.map((p) => <option value={p.id}>{p.title}</option>)}</select></label>}
                {st.ai?.on
                  ? <span class="row wrap" style={{ gap: 6 }}><span class="tiny sub">次の更新：{dayLabel(st.ai.paidUntil)}</span><button class="btn sm ghost" onClick={endAi}>担当をやめる</button></span>
                  : <button class="btn sm gold" disabled={!aiPaid && game.s.cash < aiFee} onClick={() => (aiPaid ? hireAi() : setAiAsk('hire'))}>{aiPaid ? '担当に戻す（支払い済み）' : game.s.cash < aiFee ? '現金が足りません' : 'AIと契約する'}</button>}
              </span>
            </div>
            {PERSONAS.map((p) => (
              <button class={cls('av-person', !st.ai?.on && p.id === st.persona && 'cur')} onClick={() => pick(p.id)} aria-pressed={!st.ai?.on && p.id === st.persona}>
                <Face id={p.id} size={52} />
                <span><b>{p.name}</b>{!st.ai?.on && p.id === st.persona && <span class="av-rank" style={{ marginLeft: 8 }}>担当中</span>}<br /><span class="t">{p.title}・{p.field}</span><p>「{p.motto}」<br />{p.style}</p></span>
              </button>
            ))}
          </div>
        </div>
      </section>
      {aiAsk === 'hire' && (
        <Modal title={`${AI_ADVISOR.name}と契約しますか？`} onClose={() => setAiAsk(null)}>
          <p style={{ lineHeight: 1.8 }}>いま <b>{yen(aiFee)}</b>（1か月分）を現金から支払い、担当をAIにします。以後は月に1回、同じ額を自動で支払います（賃金の水準に連動）。契約ランクとは別の料金です。</p>
          <ul class="small" style={{ lineHeight: 1.8, paddingLeft: '1.2em' }}>
            <li>アドバイザーの「チャット相談」がAIチャットになり、通知・優先行動・ニュース解説に「AIで説明」ボタンが付きます</li>
            <li>担当のあいだは、契約ランクに関係なくすべての機能（専属プライベートアドバイザーと同じ）が使えます。売買提案・自動運用・目標・シミュレーション・レポート・セカンドオピニオンもそのまま使えます</li>
            <li>数字と分析は内蔵の分析と同じです。優先順位と提案の方針は、10人のアドバイザーの考え方から選べます（初めは総合バランス型）</li>
            <li>担当を人に戻すといつでも終えられます（支払い済みの期間の返金はありません）。支払えない月は契約前の担当に戻ります</li>
          </ul>
          <p class="tiny sub">使える現金：{yen(game.s.cash)}</p>
          <div class="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}><button class="btn" onClick={() => setAiAsk(null)}>やめる</button><button class="btn gold" onClick={hireAi}>契約する</button></div>
        </Modal>
      )}
      {aiAsk === 'engine' && (
        <Modal title="AIの種類を選んでください" onClose={() => setAiAsk(null)}>
          <p style={{ lineHeight: 1.8 }}>いまは「内蔵型」（決まった文章）で答える設定です。AIに文章で答えさせるには、どちらかを選んでください。あとから設定で変えられます。</p>
          <div style={{ display: 'grid', gap: 10 }}>
            <button class="btn gold" disabled={!webgpuOk()} onClick={() => { setChatCfg({ engine: 'local', localOk: true }); setAiAsk(null); toast('ブラウザ内AIを使います（最初の質問のときにモデルを読み込みます）', 'gold'); }}>ブラウザ内AI（この端末で動く・無料・{tier.size}のダウンロード）</button>
            {!webgpuOk() && <span class="tiny sub">この端末・ブラウザは WebGPU に対応していないため、ブラウザ内AIは使えません</span>}
            <button class="btn" onClick={() => { setAiAsk(null); navigate('/settings'); }}>外部AI（自分のAPIキー）を設定する</button>
            <button class="btn ghost" onClick={() => setAiAsk(null)}>あとで決める</button>
          </div>
        </Modal>
      )}
      {ask && (
        <Modal title={`${TIER_MAP[ask].name}と契約しますか？`} onClose={() => setAsk(null)}>
          <p style={{ lineHeight: 1.8 }}>いま <b>{yen(adv.monthlyFee(ask))}</b>（1か月分）を現金から支払います。以後は月に1回、同じ額を自動で支払います。いつでも下のランクに戻せます。</p>
          <p class="tiny sub">使える現金：{yen(game.s.cash)}</p>
          <div class="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}><button class="btn" onClick={() => setAsk(null)}>やめる</button><button class="btn gold" onClick={() => change(ask)}>契約する</button></div>
        </Modal>
      )}
    </div>
  );
}

export function Log() {
  rev.value; // 状態が変わったら描き直す
  const st = game.advisor.st;
  return (
    <section class="panel">
      <div class="panel-head"><h2>相談の履歴</h2><span class="tiny sub">直近{st.log.length}件（質問と結論を保存）</span></div>
      {st.log.length ? st.log.map((l) => (
        <div class="av-log"><div class="d">{dayLabel(l.d)}・{PERSONA_MAP[l.persona]?.name}</div><div class="q">Q. {l.q}</div><div class="a">{l.head}</div></div>
      )) : <Empty>まだ相談の記録がありません。</Empty>}
    </section>
  );
}
