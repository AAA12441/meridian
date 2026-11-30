import { expect, test } from 'vitest';
import { Game, newState } from '../src/engine/game';
import { compress, decompress, deserialize, serialize } from '../src/engine/save';

test('圧縮セーブは元に戻り、サイズが大幅に小さい', () => {
  const g = new Game(newState('normal', 3));
  g.s.cash = 5e6;
  g.conv.openStore('standard', 'residential', { initialStock: true, hireStaff: true, manager: true });
  for (let i = 0; i < 200; i++) g.step();
  const text = serialize(g.s);
  const packed = compress(text);
  expect(decompress(packed)).toBe(text);
  expect(packed.length).toBeLessThan(text.length / 2);
  const st = deserialize(decompress(packed));
  expect(st.cash).toBeCloseTo(g.s.cash, 3);
  expect(st.conv.stores[0].staff.some((x) => x.role === 'manager')).toBe(true);
  console.log('save size', (text.length / 1e6).toFixed(2), 'MB → compressed', (packed.length / 1e3).toFixed(0), 'KB');
});

test('旧形式（非圧縮）のセーブもそのまま読める', () => {
  const g = new Game(newState('normal', 4));
  const text = serialize(g.s);
  expect(decompress(text)).toBe(text);
});
