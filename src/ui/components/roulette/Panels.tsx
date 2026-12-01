import { useMemo, useState } from 'preact/hooks';
import { X } from 'lucide-preact';
import { BET_INFO, betKey, betLabel, colorOf, payoutTable, type RouletteBet } from '../../../casino/roulette';
import type { RouletteRound } from '../../../engine/types';
import { cls, signedYen, tone, yen } from '../../format';
import { ChipShape } from './Chips';

/** 損益グリッド用の短い表記 */
function compact(v: number) {
  const s = v > 0 ? '+' : v < 0 ? '-' : '';
  const a = Math.abs(v);
  if (a >= 1e8) return `${s}${+(a / 1e8).toFixed(1)}億`;
  if (a >= 1e4) return `${s}${+(a / 1e4).toFixed(a >= 1e5 ? 0 : 1)}万`;
  if (a >= 1000) return `${s}${+(a / 1000).toFixed(1)}K`;
  return `${s}${a}`;
}

export interface PreviewData { title: string; bets: RouletteBet[]; note?: string; existing?: number }

/** ベット対象のプレビュー：種類・数字・倍率・確率・払戻 */
export function PreviewPanel({ data, armed }: { data: PreviewData | null; armed: boolean }) {
  if (!data) return <div class="rl-preview empty"><p class="small sub">テーブルやレーストラックにカーソルを合わせる（スマホではタップする）と、当選対象と払戻額がここに表示されます。</p></div>;
  const one = data.bets.length === 1 ? data.bets[0] : null;
  const total = data.bets.reduce((a, b) => a + b.amount, 0);
  const numbers = [...new Set(data.bets.flatMap((b) => b.numbers))].sort((a, b) => a - b);
  return (
    <div class="rl-preview" aria-live="polite">
      <div class="row between"><b>{data.title}</b>{armed && <span class="tag gold">もう一度タップで配置</span>}</div>
      {one ? (
        <dl class="rl-dl">
          <div><dt>対象数字</dt><dd class="mono">{one.numbers.length > 8 ? `${one.numbers.length}数字` : one.numbers.join('・')}</dd></div>
          <div><dt>配当</dt><dd>{BET_INFO[one.kind].odds}倍＋元本</dd></div>
          <div><dt>当選確率</dt><dd>{one.numbers.length}/37（{((one.numbers.length / 37) * 100).toFixed(2)}%）</dd></div>
          <div><dt>現在のベット額</dt><dd>{yen(data.existing ?? 0)}</dd></div>
          <div><dt>チップ追加後</dt><dd>{yen((data.existing ?? 0) + one.amount)}</dd></div>
          <div><dt>当選時の払戻</dt><dd class="up">{yen(((data.existing ?? 0) + one.amount) * (BET_INFO[one.kind].odds + 1))}</dd></div>
          <div><dt>当選時の純利益</dt><dd class="up">{signedYen(((data.existing ?? 0) + one.amount) * BET_INFO[one.kind].odds)}</dd></div>
        </dl>
      ) : (
        <>
          <p class="tiny sub" style={{ margin: '4px 0' }}>{data.note ?? ''}次の{data.bets.length}件の通常ベットに展開します（合計 {yen(total)}・{numbers.length}数字）。</p>
          <table class="t rl-mini"><tbody>
            {data.bets.map((b) => (
              <tr><td>{betLabel(b)}</td><td class="num">{yen(b.amount)}</td><td class="num sub">当選時 {yen(b.amount * (BET_INFO[b.kind].odds + 1))}</td></tr>
            ))}
          </tbody></table>
        </>
      )}
    </div>
  );
}

/** ベット内訳（個別取消・金額変更） */
export function BetList({ bets, disabled, onRemove, onAmount }: { bets: RouletteBet[]; disabled: boolean; onRemove: (k: string) => void; onAmount: (k: string, v: number) => void }) {
  if (!bets.length) return <div class="empty">ベットはまだありません。チップを選んでテーブルをクリック／タップ、またはドラッグしてください。</div>;
  return (
    <div class="rl-betlist">
      {bets.map((b) => {
        const k = betKey(b);
        return (
          <div class="rl-bet-row" key={k}>
            <svg viewBox="-17 -17 34 36" width="26" height="28" aria-hidden="true"><ChipShape v={b.amount} r={14} /></svg>
            <div class="grow">
              <div class="small">{betLabel(b)}</div>
              <div class="tiny sub">{BET_INFO[b.kind].odds}倍・当選時 {yen(b.amount * (BET_INFO[b.kind].odds + 1))}</div>
            </div>
            <input class="input num rl-amt" type="number" min={100} step={100} value={b.amount} disabled={disabled} aria-label={`${betLabel(b)}の金額`}
              onChange={(e) => onAmount(k, Math.floor(Number((e.target as HTMLInputElement).value)))} />
            <button class="icon-btn" onClick={() => onRemove(k)} disabled={disabled} aria-label={`${betLabel(b)}を取り消す`}><X /></button>
          </div>
        );
      })}
    </div>
  );
}

/** 全37通りの損益プレビュー */
export function PnlPanel({ bets }: { bets: RouletteBet[] }) {
  const t = useMemo(() => payoutTable(bets), [bets]);
  const total = bets.reduce((a, b) => a + b.amount, 0);
  if (!total) return <div class="empty">ベットを置くと、37通りすべての出目での損益がここに表示されます。</div>;
  const nets = t.map((p) => p - total);
  const covered = t.filter((p) => p > 0).length;
  const maxP = Math.max(...nets), maxL = Math.min(...nets);
  const ev = t.reduce((a, b) => a + b, 0) / 37 - total;
  const scale = Math.max(Math.abs(maxP), Math.abs(maxL), 1);
  const cell = (n: number) => {
    const v = nets[n];
    const a = 0.15 + 0.65 * Math.min(1, Math.abs(v) / scale);
    const bg = v > 0 ? `rgba(30,201,143,${a})` : `rgba(240,74,93,${a})`;
    return (
      <div class="rl-pnl-cell" style={{ background: bg }} title={`${n}：払戻 ${yen(t[n])}／純損益 ${signedYen(v)}`}>
        <span class={cls('n', colorOf(n))}>{n}</span><span class="v">{compact(v)}</span>
      </div>
    );
  };
  const rows = [0, 1, 2].map((row) => Array.from({ length: 12 }, (_, c) => c * 3 + (3 - row)));
  return (
    <div class="stack" style={{ gap: 8 }}>
      <dl class="rl-dl two">
        <div><dt>合計ベット額</dt><dd>{yen(total)}</dd></div>
        <div><dt>ベット数字数</dt><dd>{covered}/37（{((covered / 37) * 100).toFixed(1)}%）</dd></div>
        <div><dt>最大利益</dt><dd class={tone(maxP)}>{signedYen(maxP)}</dd></div>
        <div><dt>最大損失</dt><dd class={tone(maxL)}>{signedYen(maxL)}</dd></div>
        <div><dt>期待損益（37通り平均）</dt><dd class="down">{signedYen(ev)}（{((ev / total) * 100).toFixed(2)}%）</dd></div>
        <div><dt>当選しても損になる数字</dt><dd>{t.filter((p) => p > 0 && p < total).length}個</dd></div>
      </dl>
      <div class="rl-pnl" role="img" aria-label="出目ごとの純損益">
        <div class="rl-pnl-zero">{cell(0)}</div>
        <div class="rl-pnl-grid">{rows.flat().map(cell)}</div>
      </div>
      <p class="tiny mute">各数字の出る確率はすべて1/37です。過去の出目は次の結果に影響しません。</p>
    </div>
  );
}

const WINDOWS: [number, string][] = [[20, '直近20回'], [100, '直近100回'], [0, '全期間']];

export function StatsPanel({ rounds, session }: { rounds: RouletteRound[]; count: number; session: string }) {
  const [w, setW] = useState(20);
  const list = w ? rounds.slice(0, w) : rounds;
  const n = list.length;
  const count = new Array(37).fill(0);
  let red = 0, black = 0, zero = 0, odd = 0, even = 0, low = 0, high = 0, bet = 0, pay = 0, maxPay = 0, maxLoss = 0;
  const doz = [0, 0, 0];
  for (const r of list) {
    count[r.n]++;
    if (r.n === 0) zero++; else { if (colorOf(r.n) === 'red') red++; else black++; if (r.n % 2) odd++; else even++; if (r.n <= 18) low++; else high++; doz[Math.floor((r.n - 1) / 12)]++; }
    bet += r.bet; pay += r.payout;
    maxPay = Math.max(maxPay, r.payout);
    maxLoss = Math.min(maxLoss, r.payout - r.bet);
  }
  const sess = rounds.filter((r) => r.session === session);
  const sessNet = sess.reduce((a, r) => a + r.payout - r.bet, 0);
  const pc = (x: number) => (n ? `${((x / n) * 100).toFixed(1)}%` : '—');
  const maxCount = Math.max(1, ...count);
  return (
    <div class="stack" style={{ gap: 10 }}>
      <div class="seg" role="group" aria-label="集計期間">
        {WINDOWS.map(([v, l]) => <button class={cls(w === v && 'on')} aria-pressed={w === v} onClick={() => setW(v)}>{l}</button>)}
      </div>
      {n === 0 ? <p class="small sub">まだプレイ記録がありません。</p> : (
        <>
          <div class="rl-hist">{list.slice(0, 30).map((r) => <span class={colorOf(r.n)}>{r.n}</span>)}</div>
          <dl class="rl-dl">
            <div><dt>プレイ回数</dt><dd>{n}回</dd></div>
            <div><dt>累計純損益</dt><dd class={tone(pay - bet)}>{signedYen(pay - bet)}</dd></div>
            <div><dt>総ベット額</dt><dd>{yen(bet)}</dd></div>
            <div><dt>総払戻額</dt><dd>{yen(pay)}</dd></div>
            <div><dt>最高払戻額</dt><dd>{yen(maxPay)}</dd></div>
            <div><dt>最大損失</dt><dd class={tone(maxLoss)}>{signedYen(maxLoss)}</dd></div>
            <div><dt>赤／黒／0</dt><dd>{red}／{black}／{zero}回（{pc(red)}／{pc(black)}／{pc(zero)}）</dd></div>
            <div><dt>奇数／偶数</dt><dd>{pc(odd)}／{pc(even)}</dd></div>
            <div><dt>ロー（1〜18）／ハイ（19〜36）</dt><dd>{pc(low)}／{pc(high)}</dd></div>
            <div><dt>ダズン 1st／2nd／3rd</dt><dd>{pc(doz[0])}／{pc(doz[1])}／{pc(doz[2])}</dd></div>
            <div><dt>このセッションの収支</dt><dd class={tone(sessNet)}>{signedYen(sessNet)}（{sess.length}回）</dd></div>
          </dl>
          <div>
            <div class="tiny sub" style={{ marginBottom: 4 }}>数字別の出現回数（左から0〜36・期待値は各 {(n / 37).toFixed(1)} 回）</div>
            <div class="rl-freq">
              {count.map((c, i) => <div title={`${i}：${c}回`}><i style={{ height: `${(c / maxCount) * 100}%` }} class={colorOf(i)} /><span>{i}</span></div>)}
            </div>
          </div>
          <p class="tiny mute">毎回の抽選は独立しています。どの数字も毎回1/37で、よく出た数字・出ていない数字が次に出やすくなることはありません。</p>
        </>
      )}
    </div>
  );
}
