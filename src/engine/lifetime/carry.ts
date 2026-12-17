// 完結した人生を無限モードへ引き継ぐ写し（v33）。元の完結枠は変えない
// ・現金・資産・会社・注文・負債・世界の時刻・乱数・既存の契約はそのまま
// ・人生専用の判断・時間の約束・短期の仕事は止める。生活費の未払いは負債として残り、無限モードでも月に1回返済だけを続ける
// ・家族の資産を合算しない・負債を消さない・利益を二重に付けない。写しの前後で純資産が一致しなければ確定しない
import { Game } from '../game';
import { deserialize, serialize } from '../save';
import type { GameState } from '../types';

export interface CarryResult { ok: boolean; error?: string; state?: GameState; nw: number; arrears: number }

/** 引継ぎで変わること（確定前に見せる） */
export function carryNotes(g: Game): string[] {
  const lt = g.s.lt;
  const out = [
    '時間の期限はなくなり、年齢・終了までの表示は出なくなります',
    `生活費は無限モードの方式（給与・手当の手取りから差し引く。設定で止められる）に戻ります${g.career.st.livingOn === false ? '（いまの設定：差し引かない）' : ''}`,
    '人生の目標・連続イベント・交流などの時間の約束は止まります（記録は残ります）',
    '現金・保有資産・会社・注文・借入はそのまま引き継ぎます',
  ];
  if (lt && lt.arrears > 0) out.push(`生活費の未払い ${Math.round(lt.arrears).toLocaleString('ja-JP')}円は負債として残り、毎月の初めに現金から返します`);
  return out;
}

export function carryCopy(g: Game): CarryResult {
  const s = g.s;
  if (s.mode !== 'lifetime' || !s.lt?.done) return { ok: false, error: '80歳まで歩んだ人生だけを引き継げます', nw: 0, arrears: 0 };
  const nw = g.totalAssets();
  let st: GameState;
  try { st = deserialize(serialize(s)); } catch (e) { return { ok: false, error: `写しを作れませんでした：${(e as Error).message}`, nw, arrears: 0 }; }
  st.mode = 'endless';
  const lt = st.lt!;
  lt.carried = Math.floor(st.tick / 8);
  lt.last = lt.carried;
  lt.ask = []; lt.commits = []; lt.temp = undefined;
  // 純資産の確認（読み込み直した Game で計算し直す）
  const g2 = new Game(deserialize(serialize(st)));
  const nw2 = g2.totalAssets();
  if (Math.abs(nw2 - nw) > 1) return { ok: false, error: `純資産が一致しません（${Math.round(nw)} → ${Math.round(nw2)}）`, nw, arrears: lt.arrears };
  return { ok: true, state: st, nw, arrears: lt.arrears };
}
