// 武力紛争の被害・損失・進行の係数（v35）。すべてゲームの仮定（調整用の仮値）で、現実の発生率・被害率・実測ではない。
// 国単位の集約モデル：影響を受ける人口の割合・深刻度・経過日数・生活基盤の負担・避難と帰還の状態から作る。
// キーは段階：国際 3〜7、内戦は 'c'。設計と検証は docs/MILITARY_CONFLICT.md。
export type ArmKey = 3 | 4 | 5 | 6 | 7 | 'c';
const T = <V>(x: Record<string, V>) => x as Record<ArmKey, V>;

/** 影響を受ける人口の割合（当事国。国ごとに全ての紛争で合計の上限 AFF_CAP） */
export const AFF = T({ 3: 0.01, 4: 0.04, 5: 0.12, 6: 0.16, 7: 0.22, c: 0.2 });
export const AFF_CAP = 0.5;
/** 軍人等の死亡（1日・兵力に対する割合） */
export const MKR = T({ 3: 0.000008, 4: 0.00003, 5: 0.00016, 6: 0.0002, 7: 0.00025, c: 0.00012 });
/** 民間人の直接死亡（1日・影響を受ける人口に対する割合） */
export const CKR = T({ 3: 0.0000002, 4: 0.000001, 5: 0.000004, 6: 0.000005, 7: 0.000006, c: 0.000006 });
/** 負傷（延べ件数。死亡に対する倍率） */
export const WND_MIL = 3, WND_CIV = 2.5;
/** 行方不明の発生（直接死亡に対する割合）と、1日あたりの解決（その半分は死亡の確認＝区分不明の死者へ、残りは所在の確認） */
export const MISS_IN = 0.15, MISS_RES = 0.01, MISS_DEAD = 0.5;
/** 内戦の死者のうち区分が確認できない割合 */
export const CIVIL_UNK = 0.3;
/** 新たな国内避難（1日・影響を受ける人口に対する割合）・国外への移動（1日・国内避難中に対する割合。国内から国外への移動は二重に数えない） */
export const DISP = T({ 3: 0.00002, 4: 0.0001, 5: 0.0005, 6: 0.0007, 7: 0.0009, c: 0.0007 });
export const ABROAD = 0.0006;
/** 帰還（1日・避難中に対する割合）：直接の戦闘が止まっているとき／続いているとき。即時には解消しない */
export const RET_IDP = 0.004, RET_REF = 0.0012, RET_FIGHT = 0.0003;
/** 兵力が不明・0の当事国の推定の兵力（人口千人あたり。ゲーム推計） */
export const FORCE_FALLBACK = 3;

/** 生産の低下割合（その紛争による追加的な水準の低下。0〜1）。段階ごと。停戦・凍結・縮小で小さくなる */
export const OUT_LOSS = T({ 3: 0.01, 4: 0.03, 5: 0.12, 6: 0.15, 7: 0.2, c: 0.14 });
/** 国ごとの生産低下の上限（同じ国の複数の危機を合わせて） */
export const OUT_CAP = 0.6;
/** 戦後（終結後）に残る生産損失：戦中の割合×この値×（1−復興の進み） */
export const OUT_POST = 0.4;
/** 物的損害（1日・資本ストック＝GDPの3倍×影響の割合に対する割合） */
export const DMG = T({ 3: 0.00002, 4: 0.0001, 5: 0.0004, 6: 0.0005, 7: 0.0006, c: 0.0004 });
export const CAPITAL_GDP = 3;
/** 貿易の減少（輸出に対する割合） */
export const TRADE = T({ 3: 0.02, 4: 0.05, 5: 0.15, 6: 0.2, 7: 0.25, c: 0.15 });

/** 段階ごとの直接被害の強さ（進行の状態） */
export const PH_HARM: Record<string, number> = { active: 1, spread: 1.15, protract: 0.85, talks: 0.75, shrink: 0.6, ceasefire: 0, frozen: 0 };
/** 停戦違反の期間の強さ */
export const VIO_HARM = 0.3;

// ======================= 進行（期間 D 日あたりの確率。経過 Δ 日には 1−(1−p)^(Δ/D) で換算） =======================
/** 交渉の決裂（60日あたり。交渉中） */
export const P_BREAK = 0.3;
/** 暫定停戦への合意（30日あたり。交渉値が70以上のとき） */
export const P_CEASE = 0.5;
/** 停戦の段階が進む（30日あたり。段階ごとの最短日数を満たしたあと） */
export const P_CS_UP: Record<number, [number, number]> = { 1: [30, 0.45], 2: [60, 0.35] };
/** 停戦違反（30日あたり）と、違反が停戦の決裂（再燃）につながる割合（停戦の段階ごと） */
export const P_VIO: Record<number, number> = { 1: 0.25, 2: 0.12, 3: 0.035 };
export const P_COLLAPSE: Record<number, number> = { 1: 0.35, 2: 0.22, 3: 0.12 };
/** 凍結への移行（120日あたり。長期化と膠着が重なり、交渉が進まないとき）と、凍結からの出口（240日あたり） */
export const P_FREEZE = 0.35;
export const P_FZ_EXIT = { med: 0.12, rec: 0.1, reset: 0.08, relapse: 0.04 };
/** 一方の陣営の崩れによる終結（120日あたり。戦力差が大きく、相手の疲弊が高いとき） */
export const P_DECISIVE = 0.2;
/** 停戦を経ない収束（30日あたりの基準。小規模なほど起きやすい） */
export const P_SETTLE: Record<number, number> = { 3: 1.2, 4: 0.35, 5: 0.06, 6: 0.04, 7: 0.03 };
/** 和平意欲の基準（段階ごと。小規模な紛争ほど利害が限られ、早く収めたい） */
export const W_BASE: Record<number, number> = { 3: 50, 4: 38, 5: 25, 6: 22, 7: 20 };
/** 泥沼化と判定する最短の武力紛争の日数 */
export const MIRE_MIN = 120;
/** 膠着の判定の期間（日）と前進の閾値（ポイント） */
export const STALL_D = 60, STALL_TK = 5;
