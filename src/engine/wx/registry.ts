// GameState → WorldEconomy の対応（テストで複数のゲームを同時に動かしても混ざらないよう、状態ごとに登録する）
import type { GameState } from '../types';
import type { WorldEconomy } from './index';

const REG = new WeakMap<GameState, WorldEconomy>();
export const registerWx = (s: GameState, w: WorldEconomy) => { REG.set(s, w); };
export const wxOf = (s: GameState): WorldEconomy | undefined => REG.get(s);
