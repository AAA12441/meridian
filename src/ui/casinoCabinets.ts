// v43.1：scripts/casino_windows.py が筐体の絵から書き出した窓の位置（絵の幅・高さに対する %：左・上・幅・高さ）。手で直さない
export type Box = [number, number, number, number];
export interface CabWin { w: number; h: number; reels: Box[]; marquee?: Box }
export const CAB_WINDOWS: Record<string, CabWin> = {
  classic7: { w: 216, h: 330, reels: [[19.4, 37.3, 18.5, 22.7], [40.3, 37.3, 18.1, 22.7], [60.6, 37.3, 18.5, 22.7]], marquee: [13.0, 19.1, 73.6, 11.8] },
  cyber: { w: 220, h: 330, reels: [[17.3, 30.0, 65.5, 28.8]] },
  dragon: { w: 220, h: 330, reels: [[21.8, 32.7, 55.5, 22.4]] },
  fruit: { w: 219, h: 330, reels: [[19.2, 36.7, 18.3, 23.3], [40.2, 36.7, 18.3, 23.3], [60.7, 36.7, 18.3, 23.3]], marquee: [13.2, 18.2, 73.1, 12.4] },
  galaxy: { w: 220, h: 330, reels: [[16.8, 30.0, 66.4, 29.1]] },
  golden: { w: 220, h: 330, reels: [[16.8, 30.0, 66.4, 29.1]] },
  goldrush: { w: 220, h: 330, reels: [[19.5, 37.3, 18.2, 23.3], [40.0, 37.3, 17.7, 23.0], [60.5, 37.3, 17.7, 23.0]], marquee: [14.1, 18.8, 71.4, 11.8] },
  wallst: { w: 216, h: 330, reels: [[21.8, 35.2, 55.6, 24.2]], marquee: [13.4, 18.2, 72.7, 12.1] },
};
