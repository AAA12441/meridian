// チャットのパネル（v25）。右からスライドして開く。会話の表示・入力・操作ボタン・確認ダイアログ。
// お金や会社を動かす操作は、必ず確認ダイアログで内容を見せ、プレイヤーが確定したときだけ既存のゲームの処理を呼ぶ。
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ArrowUp, ChevronRight, RotateCcw, Settings as Cog, Square, Trash2, TriangleAlert, X } from 'lucide-preact';
import type { ChatAction } from '../../engine/advisor/chat/types';
import { PERSONA_MAP, TIER_MAP } from '../../engine/advisor/defs';
import { isOpen } from '../../engine/advisor/trade';
import { FUND_MAP, type FundId } from '../../engine/funds/defs';
import { Face } from '../pages/advisor/shared';
import { Modal, Stepper, isMobile } from '../components/common';
import { game, navigate, rev, route, tabInactive, toast } from '../store';
import { cls, signedYen, yen } from '../format';
import { screenHelp } from '../../engine/advisor/kb';
import { Blocks } from './Blocks';
import { ENGINE_NAME } from './engines';
import { busy, cancel, chatCfg, clearChat, closeChat, msgs, patchMsg, retry, send, status, type ChatMsg } from './store';

type Pending = { msg: number; idx: number; a: Exclude<ChatAction, { k: 'nav' } | { k: 'ask' }> };

/** 確認ダイアログ：実行前に、数量・代金・手数料・実行後の現金を見せる。確定は1回だけ */
function Confirm({ p, onClose }: { p: Pending; onClose: () => void }) {
  rev.value;
  const a = p.a, g = game;
  const [qty, setQty] = useState(a.k === 'trade' ? a.qty : a.k === 'fund' ? a.amt : 0);
  const [err, setErr] = useState('');
  const lock = useRef(false);
  const finish = (text: string) => { patchMsg(p.msg, { done: { ...(msgs.value.find((m) => m.id === p.msg)?.done ?? {}), [p.idx]: text } }); toast(text, 'pos'); onClose(); };
  const run = (fn: () => { ok: boolean; error?: string }, okText: () => string) => {
    if (lock.current) return;                       // 二重に押しても1回だけ
    if (tabInactive.value) { setErr('別のタブでこのセーブを開いています。このタブでは操作できません'); return; }
    if (msgs.value.find((m) => m.id === p.msg)?.done?.[p.idx]) { onClose(); return; }
    lock.current = true;
    const r = fn();
    if (r.ok) finish(okText()); else { lock.current = false; setErr(r.error ?? '実行できませんでした'); }
  };
  if (a.k === 'trade') {
    const c = g.company(a.cid);
    if (!c) return <Modal title="注文の確認" onClose={onClose}><p>この銘柄はいま取引できません。</p></Modal>;
    const buy = a.side === 'buy', prop = a.prop !== undefined ? g.advisor.prop(a.prop) : undefined;
    const tracked = !!prop && isOpen(prop) && prop.cid === a.cid;
    const max = buy ? g.maxBuyQty(c.id, g.s.cash) : g.availableShares(c.id);
    const q = qty > 0 ? g.quote(c.id, a.side, qty) : null, bad = qty > 0 ? g.checkQty(c, a.side, qty) : '数量を入力してください';
    const short = buy && q ? q.total > g.s.cash : false;
    const held = g.s.holdings[c.id];
    return (
      <Modal title={`${buy ? '購入' : '売却'}の確認`} onClose={onClose}>
        <div class="ac-confirm">
          <p class="ac-cf-lead"><b>{c.name}</b>（{c.ticker}）を成行で{buy ? '買います' : '売ります'}。内容を確かめてから確定してください。</p>
          <div class="ac-cf-qty"><span>数量（株）</span><Stepper value={qty} onChange={(v) => { setQty(v); setErr(''); }} max={Math.max(0, max)} label="数量" /></div>
          <dl class="ac-cf-list">
            <dt>現在値</dt><dd>{yen(c.price)}</dd>
            <dt>約定の見込み単価</dt><dd>{q ? yen(q.price, 1) : '—'}</dd>
            <dt>{buy ? '代金' : '売却額'}</dt><dd>{q ? yen(q.gross) : '—'}</dd>
            <dt>手数料</dt><dd>{q ? yen(q.fee) : '—'}</dd>
            <dt>{buy ? '支払う額' : '受け取る額'}</dt><dd><b>{q ? yen(q.total) : '—'}</b></dd>
            <dt>実行後の現金</dt><dd class={short ? 'neg' : ''}>{q ? yen(g.s.cash + (buy ? -q.total : q.total)) : yen(g.s.cash)}</dd>
            {held && !buy && q && <><dt>売却損益の見込み</dt><dd>{signedYen(q.total - (held.cost / held.shares) * qty)}</dd></>}
            <dt>{buy ? '買える上限' : '売れる株数'}</dt><dd>{Math.max(0, max).toLocaleString('ja-JP')}株</dd>
          </dl>
          <p class="ac-cf-warn"><TriangleAlert />株価は下がることがあります。約定の単価は、確定した時点の株価と注文の大きさで決まります。{tracked ? 'この取引は、アドバイザーの提案の成績に記録されます。' : ''}</p>
          {(err || bad || short) && <p class="ac-cf-err" role="alert">{err || bad || '現金が足りません'}</p>}
          <div class="ac-cf-btns">
            <button type="button" class="btn" onClick={onClose}>やめる</button>
            <button type="button" class={cls('btn', buy ? 'buy' : 'sell')} disabled={!!bad || short || !q} onClick={() => run(
              () => (tracked ? g.advisor.execute(a.prop!, qty) : g.marketOrder(c.id, a.side, qty)),
              () => `${c.name}を${qty.toLocaleString('ja-JP')}株 ${buy ? '購入' : '売却'}しました`,
            )}>{buy ? '購入を確定する' : '売却を確定する'}</button>
          </div>
        </div>
      </Modal>
    );
  }
  if (a.k === 'fund') {
    const d = FUND_MAP[a.fid as FundId], nav0 = d ? g.funds.navNow(d.id) : 0;
    if (!d) return <Modal title="購入の確認" onClose={onClose}><p>このファンドはいま取引できません。</p></Modal>;
    const prop = a.prop !== undefined ? g.advisor.prop(a.prop) : undefined;
    const tracked = !!prop && isOpen(prop) && prop.cid === a.fid;
    const short = qty > g.s.cash, bad = qty < 100 ? '100円以上で入力してください' : '';
    return (
      <Modal title="購入の確認" onClose={onClose}>
        <div class="ac-confirm">
          <p class="ac-cf-lead"><b>{d.name}</b>を購入します。内容を確かめてから確定してください。</p>
          <div class="ac-cf-qty"><span>金額（円）</span><Stepper value={qty} onChange={(v) => { setQty(v); setErr(''); }} step={10000} max={Math.max(0, Math.floor(g.s.cash))} label="金額" /></div>
          <dl class="ac-cf-list">
            <dt>基準価額</dt><dd>{yen(nav0)}</dd><dt>信託報酬</dt><dd>年{d.fee}%</dd><dt>購入時の手数料</dt><dd>なし</dd>
            <dt>支払う額</dt><dd><b>{yen(qty)}</b></dd><dt>実行後の現金</dt><dd class={short ? 'neg' : ''}>{yen(g.s.cash - qty)}</dd>
          </dl>
          <p class="ac-cf-warn"><TriangleAlert />基準価額は下がることがあり、元本は保証されません。{tracked ? 'この取引は、アドバイザーの提案の成績に記録されます。' : ''}</p>
          {(err || bad || short) && <p class="ac-cf-err" role="alert">{err || bad || '現金が足りません'}</p>}
          <div class="ac-cf-btns">
            <button type="button" class="btn" onClick={onClose}>やめる</button>
            <button type="button" class="btn buy" disabled={!!bad || short} onClick={() => run(() => (tracked ? g.advisor.execute(a.prop!, qty) : g.funds.buy(d.id, qty)), () => `${d.short || d.name}を${yen(qty)}購入しました`)}>購入を確定する</button>
          </div>
        </div>
      </Modal>
    );
  }
  if (a.k === 'hire') {
    const t = TIER_MAP[a.tier], fee = g.advisor.monthlyFee(a.tier);
    return (
      <Modal title="契約の確認" onClose={onClose}>
        <div class="ac-confirm">
          <p class="ac-cf-lead"><b>{t.name}</b>と契約します。{t.desc}。</p>
          <dl class="ac-cf-list"><dt>契約料（月額・今日支払う額）</dt><dd><b>{yen(fee)}</b></dd><dt>実行後の現金</dt><dd class={fee > g.s.cash ? 'neg' : ''}>{yen(g.s.cash - fee)}</dd></dl>
          <p class="ac-cf-warn"><TriangleAlert />契約料は毎月かかります。契約は「アドバイザー → 契約」でいつでも変えられます。</p>
          {(err || fee > g.s.cash) && <p class="ac-cf-err" role="alert">{err || '現金が足りません'}</p>}
          <div class="ac-cf-btns"><button type="button" class="btn" onClick={onClose}>やめる</button><button type="button" class="btn gold" disabled={fee > g.s.cash} onClick={() => run(() => g.advisor.hire(a.tier), () => `${t.name}と契約しました`)}>契約を確定する</button></div>
        </div>
      </Modal>
    );
  }
  if (a.k === 'firmRepay') {
    const f = g.firm.firm(a.firm), loan = f?.loans.find((l) => l.id === a.loan);
    if (!f || !loan) return <Modal title="返済の確認" onClose={onClose}><p>この借入はもうありません。</p></Modal>;
    const amt = Math.min(a.amt, loan.bal), short = amt > f.cash;
    return (
      <Modal title="返済の確認" onClose={onClose}>
        <div class="ac-confirm">
          <p class="ac-cf-lead"><b>{f.name}</b>の借入を、会社の現金から返済します。</p>
          <dl class="ac-cf-list"><dt>借入の残高</dt><dd>{yen(loan.bal)}（年{loan.rate}%）</dd><dt>返済する額</dt><dd><b>{yen(amt)}</b></dd><dt>返済後の会社の現金</dt><dd class={short ? 'neg' : ''}>{yen(f.cash - amt)}</dd></dl>
          <p class="ac-cf-warn"><TriangleAlert />返済すると会社の手元資金が減ります。運転資金に余裕があるかを確かめてください。</p>
          {(err || short) && <p class="ac-cf-err" role="alert">{err || '会社の現金が足りません'}</p>}
          <div class="ac-cf-btns"><button type="button" class="btn" onClick={onClose}>やめる</button><button type="button" class="btn gold" disabled={short} onClick={() => run(() => g.firm.repay(f, loan.id, amt), () => `${f.name}の借入を${yen(amt)}返済しました`)}>返済を確定する</button></div>
        </div>
      </Modal>
    );
  }
  const loan = (g.s.estate?.loans ?? []).find((l) => l.id === a.loan);
  if (!loan) return <Modal title="繰上返済の確認" onClose={onClose}><p>このローンはもうありません。</p></Modal>;
  const amt = Math.min(a.amt, loan.balance), short = amt > g.s.cash;
  return (
    <Modal title="繰上返済の確認" onClose={onClose}>
      <div class="ac-confirm">
        <p class="ac-cf-lead">不動産ローンを、個人の現金から繰上返済します（返済期間を短くします）。</p>
        <dl class="ac-cf-list"><dt>ローンの残高</dt><dd>{yen(loan.balance)}</dd><dt>返済する額</dt><dd><b>{yen(amt)}</b></dd><dt>実行後の現金</dt><dd class={short ? 'neg' : ''}>{yen(g.s.cash - amt)}</dd></dl>
        <p class="ac-cf-warn"><TriangleAlert />返済した現金は戻せません。生活費の備えが残るかを確かめてください。</p>
        {(err || short) && <p class="ac-cf-err" role="alert">{err || '現金が足りません'}</p>}
        <div class="ac-cf-btns"><button type="button" class="btn" onClick={onClose}>やめる</button><button type="button" class="btn gold" disabled={short} onClick={() => run(() => g.estate.prepay(loan.id, amt, 'term'), () => `ローンを${yen(amt)}繰上返済しました`)}>返済を確定する</button></div>
      </div>
    </Modal>
  );
}

const SEV = ['', '参考', '注意', '重要'];
function Bubble({ m, last, onAct, go }: { m: ChatMsg; last: boolean; onAct: (m: ChatMsg, i: number, a: ChatAction) => void; go: (p: string) => void }) {
  if (m.role === 'user') return <div class="ac-msg ac-user"><p>{m.text}</p></div>;
  return (
    <div class={cls('ac-msg ac-ai', m.pro && `ac-pro sev${m.pro.sev}`, m.err && 'ac-err')}>
      {m.pro && <div class="ac-pro-h"><span>{SEV[m.pro.sev]}</span>アドバイザーからのお知らせ</div>}
      {m.fell && <p class="ac-fell">{m.fell}</p>}
      {m.blocks ? <Blocks blocks={m.blocks} go={go} /> : <p class="ac-p">{m.text}</p>}
      {m.err && last && <button type="button" class="btn sm" onClick={retry}><RotateCcw />もう一度試す</button>}
      {!!m.actions?.length && (
        <div class="ac-acts">
          {m.actions.map((a, i) => (m.done?.[i]
            ? <span class="ac-done">✓ {m.done[i]}</span>
            : <button type="button" class={cls('ac-act', a.k === 'trade' && (a.side === 'buy' ? 'buy' : 'sell'), (a.k === 'fund') && 'buy', (a.k === 'nav' || a.k === 'ask') && 'link')} onClick={() => onAct(m, i, a)}>{a.label}{(a.k === 'nav') && <ChevronRight />}</button>))}
        </div>
      )}
      {m.engine && m.engine !== 'builtin' && <div class="ac-eng">{ENGINE_NAME[m.engine]}</div>}
    </div>
  );
}

export function Panel() {
  const list = msgs.value, cfg = chatCfg(), cur = route.value;
  const st = game.advisor.st, P = PERSONA_MAP[st.persona];
  const [text, setText] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [askClear, setAskClear] = useState(false);
  const body = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null), root = useRef<HTMLElement>(null);
  const stick = useRef(true);
  // 新しい発言が来たら、いちばん下を見ているときだけ下へ送る
  useLayoutEffect(() => { const el = body.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [list.length, busy.value]);
  // iPhone のキーボード：見えている範囲（visualViewport）にパネルの高さを合わせ、入力欄が隠れないようにする
  useEffect(() => {
    const vv = window.visualViewport, el = root.current;
    if (!vv || !el) return;
    let raf = 0;
    const fit = () => { raf = 0; el.style.setProperty('--ac-h', `${Math.round(vv.height)}px`); el.style.setProperty('--ac-top', `${Math.round(vv.offsetTop)}px`); if (stick.current && body.current) body.current.scrollTop = body.current.scrollHeight; };
    const q = () => { if (!raf) raf = requestAnimationFrame(fit); };
    fit(); vv.addEventListener('resize', q); vv.addEventListener('scroll', q);
    return () => { vv.removeEventListener('resize', q); vv.removeEventListener('scroll', q); if (raf) cancelAnimationFrame(raf); };
  }, []);
  // Esc で閉じる（確認ダイアログが開いているときは、ダイアログ側が閉じる）
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !pending && !askClear) closeChat(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [pending, askClear]);
  // 画面を離れたら（パネルが外れたら）生成を止める
  useEffect(() => () => cancel(), []);
  useEffect(() => { if (!isMobile.value) input.current?.focus(); }, []);

  const go = (path: string) => { navigate(path); if (isMobile.value) closeChat(); };
  const submit = (q?: string) => { const v = (q ?? text).trim(); if (!v || busy.value) return; stick.current = true; setText(''); if (input.current) input.current.style.height = ''; void send(v); };
  const onAct = (m: ChatMsg, i: number, a: ChatAction) => {
    if (a.k === 'nav') go(a.path);
    else if (a.k === 'ask') submit(a.q);
    else if (tabInactive.value) toast('別のタブでこのセーブを開いています', 'neg');
    else setPending({ msg: m.id, idx: i, a });
  };
  const lastAi = [...list].reverse().find((m) => m.role === 'ai');
  const help = screenHelp(cur);
  const chips = busy.value ? [] : lastAi?.chips?.length && list[list.length - 1] === lastAi ? lastAi.chips : ['この画面の見方を教えて', '今一番優先すべきことは？', 'おすすめの株は？', '今の世界経済はどんな状況？'];
  return (
    <aside class="ac-panel" ref={root} aria-label="AIアドバイザーとのチャット">
      <header class="ac-head">
        <Face id={st.persona} size={34} />
        <div class="ac-who"><b>{P.name}</b><small>{ENGINE_NAME[cfg.engine]}・{help.title}を表示中</small></div>
        <button type="button" class="icon-btn" aria-label="チャットの設定を開く" title="設定" onClick={() => go('/settings')}><Cog /></button>
        <button type="button" class="icon-btn" aria-label="会話の履歴を消す" title="履歴を消す" disabled={!list.length} onClick={() => setAskClear(true)}><Trash2 /></button>
        <button type="button" class="icon-btn" aria-label="チャットを閉じる" title="閉じる" onClick={closeChat}><X /></button>
      </header>
      <div class="ac-body" ref={body} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }} aria-live="polite">
        {!list.length && (
          <div class="ac-hello">
            <p class="ac-em">{P.name}です。資産・株式・会社経営・世界経済・ゲームの進め方について、いまのゲームのデータを見てお答えします。</p>
            <p>開いている画面（いまは「{help.title}」）についても聞けます。売買などの操作は、必ず確認の画面を出してから行います。</p>
            <p class="ac-note">ゲーム内の架空の経済についての助言です。現実の投資の助言ではありません。将来の値動きは保証されません。</p>
          </div>
        )}
        {list.map((m, i) => <Bubble key={m.id} m={m} last={i === list.length - 1} onAct={onAct} go={go} />)}
        {busy.value && <div class="ac-msg ac-ai ac-wait" role="status"><span class="ac-dots"><i /><i /><i /></span>{status.value || '考えています'}</div>}
      </div>
      {chips.length > 0 && <div class="ac-chips">{chips.map((c) => <button type="button" onClick={() => submit(c)}>{c}</button>)}</div>}
      <form class="ac-input" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <textarea ref={input} rows={1} value={text} maxLength={300} placeholder="質問を入力" aria-label="アドバイザーへの質問" enterkeyhint="send"
          onInput={(e) => { const el = e.currentTarget; setText(el.value); el.style.height = ''; el.style.height = `${Math.min(120, el.scrollHeight)}px`; }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !isMobile.value) { e.preventDefault(); submit(); } }} />
        {busy.value
          ? <button type="button" class="ac-send stop" aria-label="回答の生成を止める" onClick={cancel}><Square /></button>
          : <button type="submit" class="ac-send" aria-label="送信" disabled={!text.trim()}><ArrowUp /></button>}
      </form>
      {pending && <Confirm p={pending} onClose={() => setPending(null)} />}
      {askClear && (
        <Modal title="会話の履歴を消しますか？" onClose={() => setAskClear(false)}>
          <div class="ac-confirm">
            <p class="ac-cf-lead">このセーブの会話の履歴をすべて消します。売買の提案の成績（投資成績）は消えません。</p>
            <div class="ac-cf-btns"><button type="button" class="btn" onClick={() => setAskClear(false)}>やめる</button><button type="button" class="btn danger" onClick={() => { clearChat(); setAskClear(false); }}>履歴を消す</button></div>
          </div>
        </Modal>
      )}
    </aside>
  );
}
