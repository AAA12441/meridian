// v43.1：スロットの絵柄の差し替え・空白表示の改善の確認
// ・抽選確率・配当（理論還元率）が差し替え前と1e-12まで同じ（絵は見た目だけ）
// ・全8機種の絵柄・ロビーの筐体の窓・テーブルゲームの印がそろっている（素材の抜け＝空白のマスがない）
// ・クラシックの「空白」(X) だけは意図的に絵を持たない
import { describe, expect, test } from 'vitest';
import { THEMES, SYMS, computeRtp } from '../src/casino/slots';
import { CLASSICS, CSYM_NAME, computeClassic, type CSym } from '../src/casino/classic';
import { art, artFailed, markArtFailed } from '../src/ui/casinoArt';
import { CAB_WINDOWS } from '../src/ui/casinoCabinets';

// v43.0.0（差し替え前）の値
const VIDEO_RTP: Record<string, number> = {
  golden: 0.9538792919872345, cyber: 0.9672573224664469, galaxy: 0.9575667931091719, dragon: 0.9614850520027436, wallst: 0.9741167162665165,
};
const CLASSIC_RTP: Record<string, number> = { classic7: 0.9675801749270587, fruit: 0.9643790353852045, goldrush: 0.9574464207612015 };

describe('抽選確率・配当は変わらない', () => {
  test('ビデオスロット5機種の理論還元率', () => {
    for (const t of THEMES) expect(computeRtp(t).total).toBeCloseTo(VIDEO_RTP[t.id], 12);
    expect(THEMES.map((t) => t.id).sort()).toEqual(Object.keys(VIDEO_RTP).sort());
  });
  test('クラシック3機種の理論還元率', () => {
    for (const m of CLASSICS) expect(computeClassic(m).rtp).toBeCloseTo(CLASSIC_RTP[m.id], 12);
    expect(CLASSICS.map((m) => m.id).sort()).toEqual(Object.keys(CLASSIC_RTP).sort());
  });
});

describe('絵柄の抜けがない', () => {
  test('ビデオスロット：全機種×全シンボル', () => {
    const miss = THEMES.flatMap((t) => SYMS.filter((s) => !art(`slot_${t.id}_${s}`)).map((s) => `${t.id}_${s}`));
    expect(miss).toEqual([]);
  });
  test('クラシック：空白以外の全シンボル。空白は意図的に絵がない', () => {
    const syms = Object.keys(CSYM_NAME) as CSym[];
    expect(syms.filter((s) => s !== 'X' && !art(`cl_${s}`))).toEqual([]);
    expect(art('cl_X')).toBeUndefined();
    // 各機種のリールに出るシンボルはすべて名前（読み上げ）を持つ
    for (const m of CLASSICS) for (const r of m.reels) for (const s of Object.keys(r)) expect(CSYM_NAME[s as CSym]).toBeTruthy();
  });
  test('ロビー：8機種の筐体の絵と窓、テーブルゲームの印', () => {
    const ids = [...THEMES.map((t) => t.id), ...CLASSICS.map((m) => m.id)];
    for (const id of ids) {
      expect(art(`cab_${id}`), id).toBeTruthy();
      const w = CAB_WINDOWS[id];
      expect(w, id).toBeTruthy();
      const classic = CLASSICS.some((m) => m.id === id);
      expect(w.reels.length, id).toBe(classic ? 3 : 1);
      for (const b of [...w.reels, ...(w.marquee ? [w.marquee] : [])]) {
        expect(b[0] >= 0 && b[1] >= 0 && b[0] + b[2] <= 100.5 && b[1] + b[3] <= 100.5, id).toBe(true);
      }
    }
    for (const g of ['roulette', 'blackjack', 'baccarat', 'dice', 'poker', 'hilo']) expect(art(`lb_ico_${g}`), g).toBeTruthy();
  });
  test('読み込みに失敗した絵は以後使わない（呼び出し側は従来の図に戻す）', () => {
    expect(art('slot_golden_H1')).toBeTruthy();
    markArtFailed('slot_golden_H1');
    expect(artFailed('slot_golden_H1')).toBe(true);
    expect(art('slot_golden_H1')).toBeUndefined();
  });
});
