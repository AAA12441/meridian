// 拠点（店舗・工場・駐車場など）を1つ建設する前の見積もりと確認（v26.1）
// 開いている間はゲームの時間を止める。数字は unitQuote（乱数なし・状態を変えない）から
import { useEffect, useMemo } from 'preact/hooks';
import { AlertTriangle } from 'lucide-preact';
import { game, holdTime } from '../../store';
import { cls, dayLabel } from '../../format';
import { Modal } from '../../components/common';
import { unitQuote } from '../../../engine/firm/unitquote';
import type { Firm, Segment } from '../../../engine/firm/types';
import { F, act, tn, yo } from './parts';

const COLORS = ['var(--gold)', 'var(--blue)', 'var(--up)', 'var(--sub)'];
const yrs = (y: number | null) => (y === null ? '回収できない見込み' : `約${y.toFixed(1)}年`);

export function UnitBuild({ f, s, onClose }: { f: Firm; s: Segment; onClose: () => void }) {
  const sim = F();
  useEffect(() => holdTime(), []);
  const q = useMemo(() => unitQuote(sim, f, s), [s.id, game.day, f.cash]);
  if (!q) return null;
  const go = () => { if (act(() => sim.buildUnit(f, s), `${q.unitName}の建設を始めました`)) onClose(); };
  const lv = q.risk.level === '高' ? 'neg' : q.risk.level === '中' ? 'warn' : 'pos';
  return (
    <Modal title={`${q.unitName}を1つ建設`} onClose={onClose}>
      <div class="ub" data-ub>
        <div class="ub-total"><span>建設費（合計）</span><b class="num">{yo(q.cost)}</b></div>
        <div class="ub-stack" aria-hidden="true">{q.parts.map((p, i) => <i style={{ width: `${(p.amount / Math.max(1, q.cost)) * 100}%`, background: COLORS[i] }} />)}</div>
        <ul class="ub-parts">{q.parts.map((p, i) => <li><i style={{ background: COLORS[i] }} /><span>{p.name}</span><b class="num">{yo(p.amount)}</b></li>)}</ul>
        <p class="tiny sub">{q.priceNote}。内訳は業種の標準的な割合による目安です。</p>

        <table class="ub-t"><tbody>
          <tr><th>建設期間</th><td class="num">約{q.buildDays}日（{dayLabel(q.doneDay)}完成予定）</td></tr>
          <tr><th>{q.unitName}の数</th><td class="num">{q.unitsNow}{q.unitsBuilding ? `（建設中 ${q.unitsBuilding}）` : ''} → {q.unitsAfter}</td></tr>
          <tr><th>必要な従業員</th><td class="num">{q.staff < 1 ? `${q.staff.toFixed(2)}人分` : `${Math.ceil(q.staff)}人`}・人件費 月{yo(q.laborMo)}</td></tr>
          <tr><th>維持費（賃料・光熱費など）</th><td class="num down">月{yo(q.fixedMo)}</td></tr>
          <tr><th>減価償却費</th><td class="num down">月{yo(q.depMo)}</td></tr>
        </tbody></table>

        <h4>完成して軌道に乗った後の見込み（1か月）</h4>
        <table class="ub-t"><tbody>
          <tr><th>売上の増加</th><td class="num up">+{yo(q.revMo)}</td></tr>
          <tr><th>営業利益の増加</th><td class={cls('num', tn(q.opMo))}>{yo(q.opMo, true)}</td></tr>
          <tr><th>建設費の回収</th><td class="num">{yrs(q.payYears)}</td></tr>
        </tbody></table>
        <p class="tiny sub">完成後、売上が満額になるまで約{q.ramp}日かかります。</p>
        <table class="ub-t ub-scen">
          <thead><tr><th>景気・需要</th><th>月の営業利益</th><th>回収</th></tr></thead>
          <tbody>{q.scen.map((x) => <tr class={x.id === 'std' ? 'on' : ''}><th>{x.name}</th><td class={cls('num', tn(x.opMo))}>{yo(x.opMo, true)}</td><td class="num">{x.payYears === null ? '—' : `${x.payYears.toFixed(1)}年`}</td></tr>)}</tbody>
        </table>

        <table class="ub-t"><tbody>
          <tr><th>いまの会社の現金</th><td class="num">{yo(q.cashNow)}</td></tr>
          <tr><th>建設後の会社の現金</th><td class={cls('num', q.cashAfter < q.minCash ? 'down' : '')}>{yo(q.cashAfter)}</td></tr>
          <tr><th>リスク</th><td><span class={cls('tag', lv)}>{q.risk.level}</span></td></tr>
        </tbody></table>
        {q.risk.reasons.length > 0 && <ul class="small sub ub-why">{q.risk.reasons.map((r) => <li>{r}</li>)}</ul>}
        <p class="tiny sub">見込みはいまの景気・需要からの予測で、保証ではありません。この画面を開いている間はゲームの時間を止めています。</p>
        {q.block && <p class="small down ub-block"><AlertTriangle />{q.block}</p>}
        <div class="row fm-btns ub-foot">
          <button class="btn" onClick={onClose} data-ub-cancel>キャンセル</button>
          <button class="btn gold" disabled={!!q.block} onClick={go} data-ub-go>建設する（{yo(q.cost)}）</button>
        </div>
      </div>
    </Modal>
  );
}
