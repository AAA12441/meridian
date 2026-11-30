import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { SeededRng } from '../src/engine/rng';

test('ゲーム1年分の競馬の処理時間（参考値）', () => {
  const g = new Game(newState('normal', 31), new SeededRng(31));
  const R: any = g.racing;
  let t = 0;
  const st = R.stepTick.bind(R), sd = R.stepDay.bind(R);
  R.stepTick = () => { const s = performance.now(); st(); t += performance.now() - s; };
  R.stepDay = (d: number) => { const s = performance.now(); sd(d); t += performance.now() - s; };
  for (let i = 0; i < 1920; i++) g.step();
  console.log(`racing 1年分: ${t.toFixed(0)}ms`);
  expect(t).toBeLessThan(2000);
});
