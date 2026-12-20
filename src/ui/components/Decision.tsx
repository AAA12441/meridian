// 重要な判断の画面（v16）。時間を止めているカードを1件ずつ、画面の中央に出す。
// ・背景を少し暗くし、選択肢を選んで「決定」を押すまで時間は進まない（止める処理はエンジンの Game.step が行う）
// ・「詳細を見る」で画面をたたみ、資産や会社の状況を確認できる（上部の帯からいつでも戻れる）
// ・決定後は結果を表示し、残りのカードがあれば続けて表示する
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  AlertTriangle, Award, Briefcase, Building2, Coins, Factory, FileSignature, FlaskConical, Globe, Handshake, Landmark, Leaf, MessagesSquare,
  Pause, Rocket, Store, Tag, TrendingDown, Users, Wallet, ChevronRight, X, Check, Minus, Plus, Info, CalendarClock,
} from 'lucide-preact';
import { game, decisionsAll, decisionsBlocking, decisionMinimized, openDecision, refreshDecisions, navigate, rev, route } from '../store';
import { DCAT_NAME, type Decision, type Outcome } from '../../engine/decide';
import { cls, gameDate } from '../format';
import { play } from '../../audio/sounds';

export const DECISION_ICON: Record<string, any> = {
  alert: AlertTriangle, award: Award, briefcase: Briefcase, building: Building2, coins: Coins, factory: Factory, contract: FileSignature, flask: FlaskConical,
  globe: Globe, handshake: Handshake, landmark: Landmark, leaf: Leaf, advisor: MessagesSquare, rocket: Rocket, store: Store, tag: Tag, trendDown: TrendingDown,
  users: Users, wallet: Wallet,
};
const dateLabel = (day: number) => { const d = gameDate(day); return `${d.year}年目 ${d.month}月${d.dom}日（${d.wd}）`; };

/** いま中央に出すカード（開いたカード → 時間を止めているカードの先頭） */
function current(): { card: Decision | null; blocking: boolean } {
  const key = openDecision.value;
  if (key) { const c = decisionsAll.value.find((d) => d.key === key); if (c) return { card: c, blocking: decisionsBlocking.value.some((d) => d.key === key) }; }
  if (!decisionMinimized.value && decisionsBlocking.value.length) return { card: decisionsBlocking.value[0], blocking: true };
  return { card: null, blocking: false };
}

export function DecisionHost() {
  rev.value;
  const { card, blocking } = current();
  const [done, setDone] = useState<{ card: Decision; label: string; out: Outcome; go?: string } | null>(null);
  if (done) return <ResultView done={done} onNext={() => { const go = done.go; setDone(null); if (go) { decisionMinimized.value = decisionsBlocking.value.length > 0; navigate(go); } }} />;
  if (!card) return decisionsBlocking.value.length ? <PausedBar /> : null;
  return <DecisionView key={card.key} card={card} blocking={blocking} onDone={setDone} />;
}

/** 画面をたたんでいる間の帯（時間が止まっていることを常に示す） */
function PausedBar() {
  const n = decisionsBlocking.value.length;
  // ホームでは最上部に同じ内容を出すので、帯は出さない（同じ案件を何か所でも強調しない）
  if (route.value === '/') return null;
  return (
    <button class="dq-bar" onClick={() => { decisionMinimized.value = false; play('ui.modal_open'); }} aria-label={`判断待ち${n}件。時間を止めています。判断の画面を開く`}>
      <Pause /><span><b>判断待ち {n}件</b>・時間を止めています</span><span class="dq-bar-go">選ぶ<ChevronRight /></span>
    </button>
  );
}

function DecisionView({ card, blocking, onDone }: { card: Decision; blocking: boolean; onDone: (d: { card: Decision; label: string; out: Outcome; go?: string }) => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const Icon = DECISION_ICON[card.icon] ?? AlertTriangle;
  const remain = decisionsBlocking.value.length;
  useEffect(() => { box.current?.focus(); play('ui.modal_open'); }, []);
  const choose = () => {
    if (!pick || busy) return;
    const ch = card.choices.find((c) => c.id === pick);
    if (!ch || ch.disabled) return;
    setBusy(true); // 連打しても1回だけ（エンジン側も解決済みのカードは処理しない）
    const out = game.decide(card.key, pick);
    play(out.ok ? (out.tone === 'pos' ? 'nt.good' : out.tone === 'neg' ? 'nt.bad' : 'ui.confirm') : 'ui.error');
    if (!out.ok && game.decisions().some((d) => d.key === card.key)) { setBusy(false); onDone({ card, label: ch.label, out }); return; }
    if (openDecision.value === card.key) openDecision.value = null;
    refreshDecisions();
    onDone({ card, label: ch.label, out, go: ch.go });
  };
  const close = () => { openDecision.value = null; play('ui.modal_close'); };
  const minimize = () => { decisionMinimized.value = true; if (openDecision.value === card.key) openDecision.value = null; if (card.go) navigate(card.go.path); };
  return (
    <div class="dq-overlay" role="presentation">
      <div class={cls('dq-modal', card.sev)} role="dialog" aria-modal="true" aria-labelledby="dq-title" tabIndex={-1} ref={box}>
        <header class="dq-head">
          <div class={cls('dq-icon', card.sev)}><Icon /></div>
          <div class="dq-ttl">
            <div class="dq-meta"><span class={cls('dq-sev', card.sev)}>{card.sev === 'major' ? '重大' : '重要'}</span><span>{DCAT_NAME[card.cat]}</span><span>{dateLabel(card.day)}</span></div>
            <h2 id="dq-title">{card.title}</h2>
          </div>
          {!blocking && <button class="icon-btn" onClick={close} aria-label="閉じる"><X /></button>}
        </header>
        {blocking && <div class="dq-paused"><Pause />時間を止めています{remain > 1 ? `（判断待ち ${remain}件）` : ''}</div>}
        <div class="dq-body">
          <dl class="dq-facts">
            <div><dt>理由</dt><dd>{card.why}</dd></div>
            <div><dt>現在</dt><dd>{card.now}</dd></div>
            <div><dt>影響</dt><dd>{card.impact}</dd></div>
          </dl>
          <div class="dq-choices" role="radiogroup" aria-label="選択肢">
            {card.choices.map((c) => (
              <button role="radio" aria-checked={pick === c.id} class={cls('dq-choice', pick === c.id && 'on', c.disabled && 'off')} disabled={!!c.disabled} onClick={() => { setPick(c.id); play('ui.click'); }}>
                <div class="dq-c-head"><span class="dq-radio" aria-hidden="true">{pick === c.id && <Check />}</span><b>{c.label}</b></div>
                {c.disabled ? <div class="dq-c-off">{c.disabled}</div> : (
                  <ul class="dq-pc">
                    {c.pros.map((p) => <li class="pro"><Plus aria-label="メリット" />{p}</li>)}
                    {c.cons.map((p) => <li class="con"><Minus aria-label="デメリット" />{p}</li>)}
                    {c.cost && <li class="cost"><Coins aria-label="費用" />{c.cost}</li>}
                    {c.risk && <li class="risk"><Info aria-label="見込み" />{c.risk}</li>}
                  </ul>
                )}
              </button>
            ))}
          </div>
          {(() => {
            // 期限と、期限までに選ばなかったときの扱い（保存される出来事だけ。時間を止めている間は期限は近づかない）
            const c = card as Decision & { until?: number; dflt?: string };
            if (c.until === undefined) return null;
            const left = Math.max(0, c.until - game.day);
            const d = c.dflt ? c.choices.find((x) => x.id === c.dflt) : null;
            return <div class="dq-deadline"><CalendarClock aria-hidden="true" /><span>回答の期限：{dateLabel(c.until)}（あと{left}日）{blocking ? '・選ぶまで時間は止まっています' : ''}{d ? `。期限までに選ばないと「${d.label}」として扱います` : ''}</span></div>;
          })()}
          {card.advice && <div class="dq-advice"><MessagesSquare /><div><b>アドバイザー</b><p>{card.advice}</p><span class="tiny sub">見立てであり、結果を約束するものではありません</span></div></div>}
          {more && <div class="dq-more tiny sub">選択肢の結果には不確実な部分があります。「見込み」と書かれた値は予想です。判断の記録は「通知」の画面で確認できます。</div>}
        </div>
        <footer class="dq-foot">
          <button class="btn" onClick={() => { if (card.go) minimize(); else setMore(!more); }}>詳細を見る</button>
          <button class="btn gold" disabled={!pick || busy} onClick={choose}>{pick ? 'この内容で決定' : '選択肢を選んでください'}</button>
        </footer>
      </div>
    </div>
  );
}

function ResultView({ done, onNext }: { done: { card: Decision; label: string; out: Outcome; go?: string }; onNext: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const left = decisionsBlocking.value.length;
  const { out } = done;
  return (
    <div class="dq-overlay" role="presentation">
      <div class="dq-modal dq-result" role="alertdialog" aria-modal="true" aria-labelledby="dq-res">
        <div class={cls('dq-res-icon', out.ok ? out.tone : 'neg')}>{out.ok ? <Check /> : <AlertTriangle />}</div>
        <h2 id="dq-res">{out.ok ? '決定しました' : '実行できませんでした'}</h2>
        <p class="dq-res-choice">{done.card.title}<br /><b>→ {done.label}</b></p>
        <p class="dq-res-text">{out.text}</p>
        <button class="btn gold block" ref={ref} onClick={onNext}>{!out.ok ? '選び直す' : left > 0 ? `次の判断へ（残り${left}件）` : done.go ? '画面へ移動する' : '閉じて再開する'}</button>
      </div>
    </div>
  );
}
