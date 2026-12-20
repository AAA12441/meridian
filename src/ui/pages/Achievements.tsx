import { Award, BarChart3, Crown, Lock, Medal } from 'lucide-preact';
import { ACHIEVEMENTS as ALL_ACH } from '../../engine/achievements';
import { CONV_ENABLED, RIVALS_ENABLED } from '../../engine/features';
import { RANKS } from '../../engine/data';
import { game, rev } from '../store';
import { cls, dayLabel, pctPlain, signedYen, tone, yen } from '../format';

export function Achievements() {
  rev.value;
  const s = game.s;
  const st = s.stats;
  const total = game.totalAssets();
  // v20.2：コンビニ経営の終了後は、まだ取っていないコンビニの実績を出さない（取った実績は残す）
  const ACHIEVEMENTS = ALL_ACH.filter((a) => ((CONV_ENABLED || !a.id.startsWith('conv-')) && (RIVALS_ENABLED || !a.id.startsWith('rv-'))) || s.achievements[a.id]);
  const got = ACHIEVEMENTS.filter((a) => s.achievements[a.id]).length;
  const rows: [string, string, string?][] = [
    ['プレイ日数', `${game.day}日（${dayLabel(game.day)}）`],
    ['難易度', { easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい' }[s.difficulty]],
    ['総資産', yen(total)],
    ['過去最高資産', yen(st.peakAssets)],
    ['最大ドローダウン', pctPlain(st.maxDrawdown), 'down'],
    ['累計利益', yen(st.cumProfit), 'up'],
    ['累計損失', yen(st.cumLoss), 'down'],
    ['株式の確定損益', signedYen(st.realizedStock), tone(st.realizedStock)],
    ['受取配当金', yen(st.dividends)],
    ['支払手数料', yen(st.fees)],
    ['投資勝率', st.tradesClosed ? `${pctPlain(st.tradesWon / st.tradesClosed)}（${st.tradesWon}/${st.tradesClosed}）` : '—'],
    ['最高利益の取引', signedYen(st.bestTrade), 'up'],
    ['最大損失の取引', signedYen(st.worstTrade), 'down'],
    ['倒産による損失回数', `${st.bankruptcies}回`],
    ['カジノ収支', signedYen(st.casinoNet), tone(st.casinoNet)],
    ['カジノのプレイ回数', `${st.casinoRounds.toLocaleString()}回`],
    ['カジノ勝率', st.casinoRounds ? pctPlain(st.casinoWins / st.casinoRounds) : '—'],
    ['最大連勝／最大連敗', `${st.maxWinStreak}連勝／${st.maxLoseStreak}連敗`],
    ['カジノ最大の勝ち', yen(st.biggestCasinoWin), 'up'],
    ['ジャックポット', `${st.jackpots}回`],
  ];
  return (
    <div class="stack">
      <div class="page-head"><div><h1>実績・称号</h1><p>現在のランクは「{RANKS[s.rankIndex].name}」・実績 {got}/{ACHIEVEMENTS.length}</p></div></div>
      <div class="grid g-12">
        <section class="panel span-4">
          <div class="panel-head"><h2><Crown />資産ランク</h2></div>
          <div class="ladder">
            {[...RANKS].map((r, i) => ({ r, i })).reverse().map(({ r, i }) => (
              <div class={cls(i <= s.rankIndex && 'done', i === s.rankIndex && 'cur')}>
                <span class="pip" />
                <span>{r.name}</span>
                <span class="num sub small">{i === 0 ? '100万円未満' : `${yen(r.min)}〜`}</span>
              </div>
            ))}
          </div>
        </section>
        <section class="panel span-8">
          <div class="panel-head"><h2><BarChart3 />プレイ統計</h2></div>
          <div class="panel-body">
            <dl class="dl" style={{ margin: 0 }}>
              {rows.map(([k, v, t]) => <div><dt>{k}</dt><dd class={t}>{v}</dd></div>)}
            </dl>
          </div>
        </section>
      </div>
      <section class="panel">
        <div class="panel-head"><h2><Award />実績</h2><span class="tiny sub">{got}/{ACHIEVEMENTS.length} 解除</span></div>
        <div class="panel-body">
          <div class="ach-grid">
            {ACHIEVEMENTS.map((a) => {
              const on = !!s.achievements[a.id];
              return (
                <div class={cls('ach', on && 'on')}>
                  <div class="ic">{on ? <Medal /> : <Lock />}</div>
                  <div><h4>{a.name}</h4><p class="small sub">{a.desc}</p>{on && <p class="tiny gold" style={{ marginTop: 2 }}>{s.rv?.atJoin?.includes(a.id) ? 'ランキングへの参加時点で達成済み' : `${Math.floor(s.achievements[a.id] / 8) + 1}日目に達成`}</p>}</div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
