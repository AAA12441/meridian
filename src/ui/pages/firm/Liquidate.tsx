// 会社を清算（自主的に解散）する前の見積もりと確認（v26.2）
// 開いている間はゲームの時間を止める。数字は liquidationQuote（乱数なし・状態を変えない）から
import { useEffect, useMemo, useState } from 'preact/hooks';
import { AlertTriangle } from 'lucide-preact';
import { game, holdTime } from '../../store';
import { cls } from '../../format';
import { Modal } from '../../components/common';
import { liquidationQuote } from '../../../engine/firm/liquidquote';
import type { Firm } from '../../../engine/firm/types';
import { F, act, pc, yo } from './parts';

export function Liquidate({ f, onClose }: { f: Firm; onClose: () => void }) {
  const sim = F();
  useEffect(() => holdTime(), []);
  const [agree, setAgree] = useState(false);
  const q = useMemo(() => liquidationQuote(sim, f), [f.id, game.day, f.cash, game.s.cash]);
  const go = () => { if (act(() => sim.liquidate(f), `${f.name}を清算しました`)) onClose(); };
  return (
    <Modal title={`${f.name}を清算する`} onClose={onClose}>
      <div class="ub lq" data-lq>
        <p class="small">会社を解散し、資産を売却して取引先への未払金と借入を返し、残ったお金を株主に持株数に応じて分配します。</p>
        <div class={cls('ub-total', q.myNet >= 0 && 'pos')}><span>{q.myNet >= 0 ? 'あなたが受け取る見込み' : 'あなたが払う見込み（個人保証）'}</span><b class="num" data-lq-net>{yo(q.myNet, true)}</b></div>

        <h4>資産の売却（回収の見込み）</h4>
        <table class="ub-t">
          <thead><tr><th>資産</th><th>帳簿の額</th><th>回収</th></tr></thead>
          <tbody>
            {q.assets.map((a) => <tr><th>{a.name}{a.rate < 1 && <span class="tiny sub">（{pc(a.rate, 0)}で売却）</span>}</th><td class="num">{yo(a.book)}</td><td class="num">{yo(a.value)}</td></tr>)}
            <tr class="on"><th>回収額の合計</th><td /><td class="num"><b>{yo(q.recovery)}</b></td></tr>
          </tbody>
        </table>

        <h4>返す順番と分配</h4>
        <table class="ub-t"><tbody>
          <tr><th>取引先への未払金</th><td class={cls('num', q.payAp > 0 && 'down')}>{q.payAp > 0 ? `−${yo(q.payAp)}` : 'なし'}{q.payAp < q.ap && <span class="lq-sub">{yo(q.ap)}のうち</span>}</td></tr>
          <tr><th>借入の返済</th><td class={cls('num', q.payDebt > 0 && 'down')}>{q.debt <= 0 ? '借入なし' : q.payDebt > 0 ? `−${yo(q.payDebt)}` : '返せない'}{q.debt > 0 && <span class="lq-sub">{yo(q.debt)}のうち・返済率 {pc(q.repayRatio, 0)}</span>}</td></tr>
          <tr><th>株主に分配する額（残余財産）</th><td class="num">{yo(q.residual)}</td></tr>
          <tr><th>あなたの持株</th><td class="num">{q.myShares.toLocaleString('ja-JP')}株（{pc(q.myPct)}）</td></tr>
          <tr><th>あなたの受け取り</th><td class={cls('num', q.myGets > 0 && 'up')}>{q.myGets > 0 ? `+${yo(q.myGets)}` : 'なし'}</td></tr>
          {q.guarantee > 0 && <tr><th>個人保証の支払い</th><td class="num down">−{yo(q.guaranteePay)}{q.guaranteePay < q.guarantee && <span class="lq-sub">保証額 {yo(q.guarantee)}</span>}</td></tr>}
          {q.parents.map((p) => <tr><th>親会社（{p.name}）の現金へ</th><td class="num">+{yo(p.amount)}</td></tr>)}
        </tbody></table>

        <h4>比べる値</h4>
        <table class="ub-t"><tbody>
          <tr><th>いまの企業価値（あなたの持分）</th><td class="num">{yo(q.myValueNow)}</td></tr>
          <tr><th>これまでのあなたの出資額</th><td class="num">{yo(q.myCost)}</td></tr>
        </tbody></table>
        {q.myValueNow > Math.max(0, q.myNet) * 1.2 && <p class="tiny sub">清算は資産を安く売るため、いまの企業価値より受け取りが少なくなります。買収の提案が届いたときに会社ごと売るほうが、多く受け取れることがあります。</p>}

        <h4>清算すると</h4>
        <ul class="small ub-why">{q.effects.map((e) => <li>{e}</li>)}</ul>
        <p class="small">{q.vote.note}</p>
        <p class="tiny sub">回収額はいまの帳簿からの見込みです。この画面を開いている間はゲームの時間を止めています。</p>
        {q.block ? <p class="small down ub-block"><AlertTriangle />{q.block}</p> : (
          <label class="row lq-agree small"><input type="checkbox" checked={agree} onChange={(e) => setAgree((e.target as HTMLInputElement).checked)} data-lq-agree />元に戻せないことを理解しました</label>
        )}
        <div class="row fm-btns ub-foot">
          <button class="btn" onClick={onClose} data-lq-cancel>キャンセル</button>
          <button class="btn danger" disabled={!!q.block || !agree} onClick={go} data-lq-go>清算する</button>
        </div>
      </div>
    </Modal>
  );
}
