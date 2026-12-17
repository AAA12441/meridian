// 子ども時代と18歳の独立の「ゲーム用の仮係数」（統計の実測値ではない。ゲームバランスで調整する）
// 出生の抽選に使う統計表は birth_stats.ts（別ファイル）
import type { SkillId } from '../career/skills';

/** 0〜17歳の「任意の教育・活動」への年額の支援の上限（円）。所得帯の低い順。実支出の統計ではない */
export const KID_SUPPORT_CAP = [30_000, 50_000, 80_000, 120_000, 160_000, 200_000, 240_000, 300_000, 360_000, 450_000];

/** お小遣い（月額・円）：年齢の下限ごと */
export const ALLOWANCE: [number, number][] = [[6, 500], [10, 1_000], [13, 3_000], [16, 5_000]];
/** お年玉（年額・円）。三世代世帯は祖父母の分を加える */
export const NEW_YEAR_GIFT = 10_000;
export const NEW_YEAR_GIFT_THREE = 10_000;
/** 18歳の独立祝い（家族から・円）。所得帯の低い順 */
export const LEAVE_GIFT = [10_000, 20_000, 30_000, 30_000, 50_000, 50_000, 50_000, 80_000, 100_000, 100_000];

/** 16〜17歳のアルバイト（条件を満たす短時間の仕事）：時給×週の時間 */
export const PART_TIME_WAGE = 1_050;
export const PART_TIME_HOURS_WEEK = 10;

/** 18歳以降の進学への家族の支援（年額・円。実家から通う場合）。所得帯の低い順。ゲーム用 */
export const HIGHER_SUPPORT = [0, 0, 100_000, 200_000, 300_000, 400_000, 500_000, 600_000, 700_000, 900_000];
/** 給付型の奨学金（年額・円。授業料の減免を含めたゲーム上の扱い）。所得帯の低い順 */
export const GRANT = [700_000, 700_000, 450_000, 250_000, 0, 0, 0, 0, 0, 0];
/** 貸与型の奨学金の返済（月額・円）。卒業・修了の翌月から */
export const LOAN_MONTHLY = 15_000;
/** 実家に住む間の本人負担：住居0、食費は家族と分ける割合 */
export const HOME_FOOD_SHARE = 0.4;

/** 子どもの頃の興味（育つと18歳のスキルに少し足される） */
export type Interest = 'read' | 'craft' | 'play' | 'social' | 'study' | 'art' | 'tech';
export const INTEREST_NAME: Record<Interest, string> = { read: '読書', craft: 'ものづくり', play: '外遊び・運動', social: '友達づきあい', study: '勉強', art: '絵・音楽', tech: '機械・パソコン' };
/** 興味1点あたり18歳で足すスキルのレベル（上限つき） */
export const INTEREST_SKILL: Record<Interest, [SkillId, number][]> = {
  read: [['english', 1.2], ['comm', 0.6]],
  craft: [['design', 1.0], ['mech', 0.8]],
  play: [['comm', 0.6], ['leadership', 0.4]],
  social: [['comm', 1.2], ['service', 0.6]],
  study: [['math', 1.5], ['english', 0.8]],
  art: [['design', 1.2], ['video', 0.4]],
  tech: [['itbasic', 1.5], ['electronics', 0.6]],
};
export const INTEREST_SKILL_CAP = 30;
