// v23：経営アシスト（次のおすすめ行動・経営診断・成長段階のヒント・目標・用語の解説・3段階の設定）
// 計算は engine/firm/assist.ts（乱数なし・会社の状態を変えない）。実行はプレイヤーが移動先の画面で行う。
import { useMemo, useState } from 'preact/hooks';
import { AlertTriangle, ArrowRight, ChevronDown, CircleHelp, Clock, Info, Lightbulb, Sparkles, Target, TrendingUp, X, Stethoscope, Check } from 'lucide-preact';
import { game, navigate, rev } from '../../store';
import { cls } from '../../format';
import { Modal } from '../../components/common';
import { FIRM_IND } from '../../../engine/firm/industries';
import { ASSIST_LEVELS, LIFE_NAME, PRI_NAME, TERMS, analyzeFirm, assistOf, hideAction, visibleActions, type AssistAction, type AssistEnv, type AssistLevel, type Analysis, type Pri } from '../../../engine/firm/assist';
import type { Firm } from '../../../engine/firm/types';
import { sfx } from '../../sfx';

/** 同業の上場企業（ゲーム内）の営業利益率の中央値 */
function peerEnv(f: Firm): AssistEnv {
  const sec = FIRM_IND[f.segs[0]?.ind ?? f.ind]?.sector;
  const xs = game.s.companies.filter((c) => c.sector === sec && c.status === 'listed' && !c.pf).map((c) => c.margin).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  return { peer: xs.length >= 3 ? { margin: xs[Math.floor(xs.length / 2)], n: xs.length } : null };
}
/** 分析（同じ日・同じ会社の状態なら計算し直さない） */
export function useAnalysis(f: Firm): Analysis {
  const r = rev.value;
  const day = game.day;
  return useMemo(() => analyzeFirm(game.firm, f, peerEnv(f)), [f.id, day, f.cash, f.emp, f.ap, f.segs.length, f.months.length, f.listing.status, f.adBudget, f.rdBudget, f.empTarget, f.execPay, f.approvals.length, f.decisions.length, game.firm.st.assist?.level, Math.floor(r / 40)]);
}
export const assistLevel = (): AssistLevel => game.firm.st.assist?.level ?? 'full';
const setLevel = (lv: AssistLevel) => { assistOf(game.firm).level = lv; sfx.play('click'); game.afterChange(); };

const PRI_ICON: Record<Pri, typeof AlertTriangle> = { urgent: AlertTriangle, recommend: Lightbulb, chance: TrendingUp, caution: Info };
const go = (f: Firm, a: AssistAction) => {
  sfx.play('click');
  if (a.tab === 'ov') { document.querySelector('.fm-alert')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  navigate(`/firm/${f.id}/${a.tab}`);
};

function ActionCard({ f, a, open, onToggle }: { f: Firm; a: AssistAction; open: boolean; onToggle: () => void }) {
  const Icon = PRI_ICON[a.pri];
  return (
    <li class={cls('as-card', a.pri, open && 'open')}>
      <button class="as-card-h" aria-expanded={open} onClick={onToggle}>
        <span class="as-ic"><Icon /></span>
        <span class="as-t"><b>【{PRI_NAME[a.pri]}】{a.title}</b><span class="as-why">{a.why}</span></span>
        <ChevronDown class="as-chev" />
      </button>
      {open && (
        <div class="as-card-b">
          <dl class="as-dl">
            <div><dt>期待できる効果</dt><dd>{a.effect}</dd></div>
            <div><dt>必要な資金</dt><dd>{a.cost}</dd></div>
            <div><dt>想定されるリスク</dt><dd>{a.risk}</dd></div>
            <div><dt>見込みの確からしさ</dt><dd>{a.conf}（結果は約束されません）</dd></div>
          </dl>
        </div>
      )}
      <div class="as-card-f">
        <button class="btn sm gold" onClick={() => go(f, a)}>{a.goLabel}<ArrowRight /></button>
        <button class="btn sm ghost" onClick={() => { hideAction(game.firm, f.id, a.id, 5); sfx.play('click'); game.afterChange(); }} title="5日後にもう一度表示します"><Clock />後で</button>
        <button class="btn sm ghost" aria-label="この提案を閉じる" onClick={() => { hideAction(game.firm, f.id, a.id, 30); sfx.play('click'); game.afterChange(); }} title="30日間表示しません（状況が変われば自動で消えます）"><X />閉じる</button>
      </div>
    </li>
  );
}

function Score({ v }: { v: number }) {
  return <span class={cls('as-score', v >= 70 ? 'good' : v >= 45 ? 'mid' : 'bad')}>{v}</span>;
}

export function LevelSwitch({ compact }: { compact?: boolean }) {
  rev.value;
  const lv = assistLevel();
  return (
    <div class={cls('seg as-level', compact && 'compact')} role="radiogroup" aria-label="経営アシストの表示">
      {ASSIST_LEVELS.map((x) => <button role="radio" aria-checked={lv === x.id} class={cls(lv === x.id && 'on')} title={x.desc} onClick={() => setLevel(x.id)}>{compact ? x.name.replace('アシスト', '') : x.name}</button>)}
    </div>
  );
}

/** 用語の「？」：タップで説明（初心者向け・ゲームでの使い方つき）。詳細アシストのときだけ出す */
export function Q({ id }: { id: keyof typeof TERMS }) {
  rev.value;
  const [open, setOpen] = useState(false);
  if (assistLevel() !== 'full') return null;
  const t = TERMS[id];
  return (
    <>
      <button class="as-q" aria-label={`${t.name}とは`} onClick={(e) => { e.stopPropagation(); e.preventDefault(); setOpen(true); }}><CircleHelp /></button>
      {open && (
        <Modal title={`${t.name}とは`} onClose={() => setOpen(false)}>
          <div class="stack small as-term">
            <p>{t.what}</p>
            <p><b>会社への影響</b><br />{t.impact}</p>
            <p><b>ゲームでの使い方</b><br />{t.use}</p>
          </div>
        </Modal>
      )}
    </>
  );
}

/** 概要タブの上部に出す経営アシスト（設定がオフなら切り替えの1行だけ） */
export function AssistPanel({ f }: { f: Firm }) {
  rev.value;
  const lv = assistLevel();
  const an = useAnalysis(f);
  const [open, setOpen] = useState<string | null>(null);
  const [sec, setSec] = useState<'diag' | 'hint' | 'goal' | null>(null);
  if (f.state !== 'active') return null;
  if (lv === 'off') {
    return (
      <div class="as-off small"><span class="sub">経営アシストはオフです（提案・案内を出しません）</span><LevelSwitch compact /></div>
    );
  }
  const acts = visibleActions(game.firm, f, an);
  const full = lv === 'full';
  const firstOpen = open ?? (full && acts[0] ? acts[0].id : null);
  const tone = an.overall === '非常に良好' || an.overall === '良好' ? 'good' : an.overall === '安定' ? 'mid' : 'bad';
  return (
    <section class={cls('panel as-panel', lv)} aria-label="経営アシスト">
      <div class="as-head">
        <div class="as-head-l">
          <Sparkles />
          <div>
            <b>経営アシスト</b>
            <div class="as-tags"><span class={cls('as-life', an.life)}>{LIFE_NAME[an.life]}</span><span class={cls('as-overall', tone)}>{an.overall}・{an.total}点</span></div>
          </div>
        </div>
        <LevelSwitch compact />
      </div>
      {full && <p class="as-lifewhy small sub">{an.lifeWhy}</p>}
      <div class="as-sub">次のおすすめ行動</div>
      {acts.length ? (
        <ul class="as-cards">
          {acts.map((a) => <ActionCard f={f} a={a} open={firstOpen === a.id} onToggle={() => setOpen(firstOpen === a.id ? '' : a.id)} />)}
        </ul>
      ) : <p class="small sub as-none"><Check />{an.actions.length ? '表示中の提案はありません（閉じた提案は状況が変わると再び出ます）' : '大きな問題はありません。今の方針で経営を続けられます'}</p>}

      <div class="as-tabs" role="tablist">
        <button role="tab" aria-selected={sec === 'diag'} class={cls(sec === 'diag' && 'on')} onClick={() => setSec(sec === 'diag' ? null : 'diag')}><Stethoscope />経営診断</button>
        {full && <button role="tab" aria-selected={sec === 'hint'} class={cls(sec === 'hint' && 'on')} onClick={() => setSec(sec === 'hint' ? null : 'hint')}><Lightbulb />{LIFE_NAME[an.life]}のヒント</button>}
        <button role="tab" aria-selected={sec === 'goal'} class={cls(sec === 'goal' && 'on')} onClick={() => setSec(sec === 'goal' ? null : 'goal')}><Target />目標</button>
      </div>
      {sec === 'diag' && <Diag an={an} full={full} />}
      {sec === 'hint' && (
        <ul class="as-hints">
          {an.hints.map((h) => <li class={cls(h.done && 'done')}><span class="as-chk">{h.done ? <Check /> : null}</span><span>{h.text}</span>{h.tab && !h.done && <button class="link small" onClick={() => navigate(`/firm/${f.id}${h.tab === 'ov' ? '' : `/${h.tab}`}`)}>画面へ</button>}</li>)}
        </ul>
      )}
      {sec === 'goal' && (
        <div class="as-goals">
          {an.goals.map((g) => (
            <div class="as-goal">
              <div class="row between small"><b>{g.name}</b><span class="sub">{g.now}</span></div>
              <div class="as-bar" role="progressbar" aria-valuenow={Math.round(g.v * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.round(g.v * 100)}%` }} /></div>
            </div>
          ))}
          <p class="tiny sub">目標は目安です。達成しなくても問題はなく、あなたの方針で自由に経営できます。</p>
        </div>
      )}
    </section>
  );
}

function Diag({ an }: { an: Analysis; full?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div class="as-diag">
      <p class="tiny sub">0〜100点。業種と会社の規模に合わせた基準で評価します（総合 {an.total}点：{an.overall}）。</p>
      <ul>
        {an.diag.map((d) => (
          <li class={cls(open === d.id && 'open')}>
            <button class="as-diag-h" aria-expanded={open === d.id} onClick={() => setOpen(open === d.id ? null : d.id)}>
              <span class="as-dn">{d.name}</span>
              <span class="as-bar sm"><i class={d.score >= 70 ? 'good' : d.score >= 45 ? 'mid' : 'bad'} style={{ width: `${d.score}%` }} /></span>
              <Score v={d.score} />
            </button>
            {open === d.id && <div class="as-diag-b small"><p><b>根拠</b>　{d.reason}</p><p><b>改善の方法</b>　{d.fix}</p></div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** ほかのタブの上に出す1行（最優先の提案があるときだけ） */
export function AssistMini({ f }: { f: Firm }) {
  rev.value;
  const lv = assistLevel();
  const an = useAnalysis(f);
  if (lv === 'off' || f.state !== 'active') return null;
  const top = visibleActions(game.firm, f, an).find((x) => x.pri === 'urgent');
  if (!top) return null;
  return (
    <button class="as-mini" onClick={() => go(f, top)}>
      <AlertTriangle /><span><b>【最優先】{top.title}</b><span class="sub small">　{top.why}</span></span><ArrowRight />
    </button>
  );
}
