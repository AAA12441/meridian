import { useEffect, useRef, useState } from 'preact/hooks';
import { CAT_MAP, PRODUCTS, SEGMENTS, SLOT_SHIFT, TYPE_MAP, type SegmentId } from '../../../engine/conv/data';
import type { Basket } from '../../../engine/conv/sim';
import type { Store } from '../../../engine/conv/types';
import { BASE_INTERVAL, game, settings } from '../../store';

const T = 8; // 1タイル=8px（内部解像度）
const SEG_COLOR = Object.fromEntries(SEGMENTS.map((s) => [s.id, s.color])) as Record<SegmentId, string>;

interface Layout {
  W: number; H: number; bx: number; by: number; bw: number; bh: number;
  doorX: number; floorX1: number; floorX2: number; backX: number;
  fridgeX: [number, number]; freezers: { x: number; y: number }[];
  rows: { y: number; x1: number; x2: number }[];
  counterY: number; registers: number[]; coffeeX: number | null; hotX: number | null; selfregs: number[];
  parkingW: number; roadY: number; dockX: number;
  lockers: number; solar: number; signage: number; ac: number; camera: number; cleanbot: number; restockbot: number;
}

function layoutOf(st: Store): Layout {
  const t = TYPE_MAP[st.type];
  const lv = (k: keyof Store['equip']) => st.equip[k] ?? 0;
  const bw = t.w, bh = t.h;
  const parkingW = lv('parking') > 0 ? 6 + lv('parking') : 1;
  const bx = parkingW, by = 1;
  const backX = bx + bw - 5;
  const floorX1 = bx + 1, floorX2 = backX - 1;
  const doorX = bx + Math.floor((backX - bx) / 2);
  const fridgeTiles = Math.min(floorX2 - floorX1 - 1, 3 + lv('fridge') * 3);
  const fridgeX: [number, number] = [floorX1 + 1, floorX1 + fridgeTiles];
  const freezers = Array.from({ length: Math.min(4, lv('freezer')) }, (_, i) => ({ x: floorX2 - 1, y: by + 3 + i * 2 }));
  const rowsMax = Math.max(1, Math.floor((bh - 7) / 2) + 1);
  const nRows = Math.min(rowsMax, 1 + lv('shelf'));
  const rows = Array.from({ length: nRows }, (_, i) => ({ y: by + 3 + i * 2, x1: floorX1 + 3, x2: floorX2 - (freezers.length ? 3 : 2) }));
  const counterY = by + bh - 3;
  const regN = Math.max(t.unmanned ? 0 : 1, lv('register'));
  const registers = Array.from({ length: Math.min(regN, 5) }, (_, i) => floorX1 + 1 + i * 2);
  let cx = floorX1 + 1 + registers.length * 2;
  const coffeeX = lv('coffee') > 0 ? cx++ : null;
  const hotX = lv('hotsnack') > 0 ? cx++ : null;
  const selfregs: number[] = [];
  for (let i = 0; i < Math.min(lv('selfreg'), 8); i++) { const x = doorX + 3 + i; if (x < floorX2) selfregs.push(x); }
  return {
    W: parkingW + bw + 6, H: by + bh + 5, bx, by, bw, bh, doorX, floorX1, floorX2, backX, fridgeX, freezers, rows, counterY,
    registers, coffeeX, hotX, selfregs, parkingW, roadY: by + bh + 2, dockX: bx + bw,
    lockers: lv('locker'), solar: lv('solar'), signage: lv('signage'), ac: lv('ac'), camera: lv('camera'), cleanbot: lv('cleanbot'), restockbot: lv('restockbot'),
  };
}

interface Agent {
  kind: 'cust' | 'staff' | 'bot' | 'truck' | 'car';
  x: number; y: number; path: { x: number; y: number; wait?: number; pay?: boolean }[];
  wait: number; color: string; amount?: number; carry?: boolean; dead?: boolean; t?: number; dir?: number;
}

interface Popup { id: number; x: number; y: number; text: string; born: number }

export function StoreCanvas({ store }: { store: Store }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [pops, setPops] = useState<Popup[]>([]);
  const popRef = useRef<Popup[]>([]);
  const state = useRef({ agents: [] as Agent[], queue: [] as Basket[], lastTick: performance.now(), trucks: 0, popId: 1 });
  const storeRef = useRef(store);
  storeRef.current = store;

  useEffect(() => {
    game.conv.viewStore = store.id;
    const off = game.on((e) => {
      if (e.type === 'tick') state.current.lastTick = performance.now();
      if (e.type !== 'conv') return;
      const v = game.conv.visual;
      if (!v || v.storeId !== storeRef.current.id) return;
      state.current.queue.push(...v.baskets);
      if (state.current.queue.length > 30) state.current.queue.splice(0, state.current.queue.length - 30);
      state.current.trucks += v.trucks;
    });
    return () => { off(); if (game.conv.viewStore === store.id) game.conv.viewStore = null; };
  }, [store.id]);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0;
    let last = performance.now();
    let spawnAcc = 0;
    let L = layoutOf(storeRef.current);
    let layoutKey = '';
    const S = state.current;
    S.agents = [];

    const pushPop = (x: number, y: number, text: string) => {
      const p = { id: S.popId++, x: x + (Math.random() - 0.5) * 1.4, y: y - Math.random() * 0.8, text, born: performance.now() };
      popRef.current = [...popRef.current.filter((q) => performance.now() - q.born < 1400), p].slice(-8);
      setPops(popRef.current);
    };

    const targetFor = (pi: number): { x: number; y: number } => {
      const z = CAT_MAP[PRODUCTS[pi].cat].zone;
      const rnd = (a: number, b: number) => a + Math.floor(Math.random() * Math.max(1, b - a + 1));
      if (z === 'chill') return { x: rnd(L.fridgeX[0], L.fridgeX[1]), y: L.by + 2 };
      if (z === 'frozen' && L.freezers.length) { const f = L.freezers[Math.floor(Math.random() * L.freezers.length)]; return { x: f.x - 1, y: f.y }; }
      if (z === 'hot') return { x: (L.coffeeX ?? L.registers[0] ?? L.doorX), y: L.counterY + 1 };
      const row = L.rows[Math.floor(Math.random() * L.rows.length)];
      return { x: rnd(row.x1, row.x2), y: row.y + 1 };
    };

    const spawnCustomer = (b: Basket) => {
      const startX = Math.random() < 0.5 ? -1 : L.W;
      const sideY = L.by + L.bh + 1;
      const corridor = L.floorX1 + 1;
      const path: Agent['path'] = [{ x: L.doorX, y: sideY }, { x: L.doorX, y: L.by + L.bh - 2 }];
      const items = b.items.slice(0, 4);
      let cy = L.by + L.bh - 2;
      for (const pi of items) {
        const t = targetFor(pi);
        if (t.y !== cy) { path.push({ x: corridor, y: cy }); path.push({ x: corridor, y: t.y }); }
        path.push({ x: t.x, y: t.y, wait: 0.5 });
        cy = t.y;
      }
      const useSelf = L.selfregs.length > 0 && (L.registers.length === 0 || Math.random() < 0.45);
      const rx = useSelf ? L.selfregs[Math.floor(Math.random() * L.selfregs.length)] : L.registers[Math.floor(Math.random() * Math.max(1, L.registers.length))] ?? L.doorX;
      const ry = useSelf ? L.counterY + 1 : L.counterY + 1;
      if (cy !== ry) { path.push({ x: corridor, y: cy }); path.push({ x: corridor, y: ry }); }
      path.push({ x: rx, y: ry, wait: 0.9, pay: true });
      path.push({ x: L.doorX, y: ry }, { x: L.doorX, y: sideY }, { x: startX < 0 ? L.W + 1 : -2, y: sideY });
      S.agents.push({ kind: 'cust', x: startX, y: sideY, path, wait: 0, color: SEG_COLOR[b.seg], amount: b.amount });
    };

    const syncStatic = () => {
      const st = storeRef.current;
      const key = JSON.stringify(st.equip) + st.type;
      if (key !== layoutKey) { L = layoutOf(st); layoutKey = key; S.agents = S.agents.filter((a) => a.kind === 'cust' || a.kind === 'truck'); }
      // スタッフ・ロボット・車の数を合わせる
      const slot = game.s.tick % 8;
      const shift = SLOT_SHIFT[slot];
      const onDuty = st.staff.filter((x) => x.shifts[shift] && !x.absentToday && x.role !== 'area').length;
      const staffAgents = S.agents.filter((a) => a.kind === 'staff');
      if (staffAgents.length !== onDuty) {
        S.agents = S.agents.filter((a) => a.kind !== 'staff');
        for (let i = 0; i < Math.min(onDuty, 10); i++) {
          const atReg = i < L.registers.length;
          const x = atReg ? L.registers[i] : L.rows[i % L.rows.length].x1 + 1;
          const y = atReg ? L.counterY - 1 : L.rows[i % L.rows.length].y + 1;
          S.agents.push({ kind: 'staff', x, y, path: [], wait: 0, color: '#3fae6a', carry: !atReg, t: i });
        }
      }
      const bots = S.agents.filter((a) => a.kind === 'bot').length;
      const wantBots = Math.min(3, L.cleanbot) + Math.min(3, L.restockbot);
      if (bots !== wantBots) {
        S.agents = S.agents.filter((a) => a.kind !== 'bot');
        for (let i = 0; i < wantBots; i++) S.agents.push({ kind: 'bot', x: L.floorX1 + 2 + i, y: L.by + L.bh - 2, path: [], wait: 0, color: i < Math.min(3, L.cleanbot) ? '#9fd8ff' : '#ffd36e', t: i });
      }
      if (L.parkingW > 1) {
        const cars = S.agents.filter((a) => a.kind === 'car').length;
        const want = Math.min(6, Math.round(st.history.length ? (st.history[st.history.length - 1].cust / 300) : 1) + 1);
        if (cars < want && Math.random() < 0.01) S.agents.push({ kind: 'car', x: 1 + (cars % 3) * 2, y: L.by + 1 + Math.floor(cars / 3) * 4, path: [], wait: 8 + Math.random() * 20, color: ['#d6455d', '#5b8def', '#e8e8e8', '#2d2d2d', '#f2c14e'][Math.floor(Math.random() * 5)] });
      }
    };

    const step = (dt: number) => {
      const sp = settings.value.speed || 1;
      // 来店客の出現：キューを1ティックの間に分散
      const interval = BASE_INTERVAL / Math.max(1, sp);
      spawnAcc += dt * 1000;
      const per = Math.max(60, interval / Math.max(1, S.queue.length));
      while (S.queue.length && spawnAcc >= per) {
        spawnAcc -= per;
        const b = S.queue.shift()!;
        if (S.agents.filter((a) => a.kind === 'cust').length < 22) spawnCustomer(b);
      }
      if (!S.queue.length) spawnAcc = 0;
      if (S.trucks > 0) {
        S.trucks--;
        S.agents.push({ kind: 'truck', x: L.W + 4, y: L.roadY, path: [{ x: L.dockX + 2, y: L.roadY }, { x: L.dockX + 2, y: L.by + 2, wait: 2.2 }, { x: L.dockX + 2, y: L.roadY }, { x: -6, y: L.roadY }], wait: 0, color: '#f4f1e8' });
      }
      const speed = 4.2 * (settings.value.reduceMotion ? 1.6 : 1) * Math.min(2, Math.sqrt(sp));
      for (const a of S.agents) {
        if (a.kind === 'staff') {
          a.t = (a.t ?? 0) + dt;
          if (a.carry) { // 品出し：棚の前を往復
            const row = L.rows[Math.floor((a.t / 6 + (a.color.length)) % L.rows.length)] ?? L.rows[0];
            const tx = row.x1 + ((Math.sin(a.t * 0.4) + 1) / 2) * (row.x2 - row.x1);
            a.x += Math.sign(tx - a.x) * Math.min(Math.abs(tx - a.x), dt * 1.5);
            a.y += Math.sign(row.y + 1 - a.y) * Math.min(Math.abs(row.y + 1 - a.y), dt * 1.5);
          }
          continue;
        }
        if (a.kind === 'bot') {
          a.t = (a.t ?? 0) + dt * 0.25;
          const w = L.floorX2 - L.floorX1 - 2;
          a.x = L.floorX1 + 1 + ((Math.sin(a.t + (a.color === '#9fd8ff' ? 0 : 2)) + 1) / 2) * w;
          a.y = a.color === '#9fd8ff' ? L.by + L.bh - 2 : (L.rows[0]?.y ?? L.by + 3) + 1;
          continue;
        }
        if (a.kind === 'car') { a.wait -= dt; if (a.wait <= 0) a.dead = true; continue; }
        if (a.wait > 0) { a.wait -= dt; continue; }
        const tgt = a.path[0];
        if (!tgt) { a.dead = true; continue; }
        const v = a.kind === 'truck' ? speed * 1.6 : speed;
        const dx = tgt.x - a.x, dy = tgt.y - a.y;
        const d = Math.hypot(dx, dy);
        const mv = v * dt;
        if (d <= mv) {
          a.x = tgt.x; a.y = tgt.y;
          a.path.shift();
          if (tgt.wait) a.wait = tgt.wait * (settings.value.reduceMotion ? 0.5 : 1);
          if (tgt.pay && a.amount) pushPop(a.x, a.y - 1, `+${a.amount.toLocaleString()}円`);
        } else { a.x += (dx / d) * mv; a.y += (dy / d) * mv; a.dir = dx < 0 ? -1 : 1; }
      }
      S.agents = S.agents.filter((a) => !a.dead);
    };

    // ===== 描画 =====
    const px = (x: number, y: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
    const tile = (x: number, y: number, w: number, h: number, c: string) => px(x * T, y * T, w * T, h * T, c);

    const draw = (now: number) => {
      const st = storeRef.current;
      const W = L.W * T, H = L.H * T;
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      // 時刻（ティック内を補間）
      const sp = settings.value.speed;
      const frac = sp === 0 ? 0 : Math.min(1, (now - S.lastTick) / (BASE_INTERVAL / sp));
      const hour = ((game.s.tick % 8) * 3 + frac * 3) % 24;
      const night = hour < 5 || hour >= 20 ? 1 : hour < 7 ? (7 - hour) / 2 : hour >= 17 ? (hour - 17) / 3 : 0;
      const weather = game.s.conv.weather;
      // 地面
      ctx.fillStyle = '#5f8f4e'; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < L.W; i += 3) tile(i, 0, 1, 1, '#6d9c58');
      if (L.by < 2) tile(0, 0, L.W, L.by, '#5f8f4e');
      tile(0, L.by + L.bh, L.W, 2, '#c9c2b3'); // 歩道
      for (let x = 0; x < L.W; x++) if (x % 2) tile(x, L.by + L.bh, 1, 2, '#bfb8a8');
      tile(0, L.roadY, L.W, 3, '#3b3f47'); // 道路
      for (let x = 0; x < L.W; x += 3) px(x * T, (L.roadY + 1.45) * T, T * 1.5, 1, '#e8d77a');
      tile(L.dockX, L.by, 6, L.bh, '#4a4e57'); // 搬入路
      tile(L.dockX + 1, L.by + 1, 3, 3, '#5a5e67');
      // 駐車場
      if (L.parkingW > 1) {
        tile(0, L.by, L.parkingW - 1, L.bh, '#4a4e57');
        for (let i = 0; i < 3; i++) for (let j = 0; j < Math.floor(L.bh / 4); j++) px((i * 2 + 1) * T - 1, (L.by + j * 4) * T + 2, 1, T * 3, '#e8e8e8');
      }
      // 建物
      tile(L.bx, L.by, L.bw, L.bh, '#5a4636');
      // 床
      for (let y = L.by + 1; y < L.by + L.bh - 1; y++) for (let x = L.floorX1; x <= L.floorX2; x++) tile(x, y, 1, 1, (x + y) % 2 ? '#efe7d4' : '#e4dbc5');
      // バックヤード
      tile(L.backX, L.by + 1, L.bx + L.bw - 1 - L.backX, L.bh - 2, '#b9ab93');
      tile(L.backX, L.by + 1, 1, L.bh - 2, '#5a4636');
      tile(L.backX, L.by + 2, 1, 1, '#b9ab93');
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) tile(L.backX + 1 + i, L.by + 3 + j * 2, 1, 1, '#a07a4f'); // 段ボール
      px((L.backX + 1) * T + 2, (L.by + 3) * T + 3, 4, 1, '#7a5a37');
      // 冷蔵庫の壁
      for (let x = L.fridgeX[0]; x <= L.fridgeX[1]; x++) {
        tile(x, L.by + 1, 1, 1, '#9cc3da');
        px(x * T + 1, (L.by + 1) * T + 1, T - 2, T - 3, '#d7ecf7');
        const ps = st.prods.filter((p, i) => p.carry && CAT_MAP[PRODUCTS[i].cat].zone === 'chill');
        const fill = ps.length ? ps.filter((p) => p.lots.length).length / ps.length : 0;
        for (let k = 0; k < 3; k++) if (k / 3 < fill) px(x * T + 1 + k * 2, (L.by + 1) * T + 2, 1, 3, ['#d6455d', '#3fae6a', '#f2c14e'][(x + k) % 3]);
      }
      // 冷凍庫
      for (const f of L.freezers) { tile(f.x, f.y, 1, 2, '#7fa9c4'); px(f.x * T + 1, f.y * T + 1, T - 2, 2 * T - 2, '#cfe6f3'); px(f.x * T + 2, f.y * T + 3, 3, 3, '#f2c14e'); }
      // 商品棚（在庫が減ると隙間が見える）
      L.rows.forEach((row, ri) => {
        tile(row.x1, row.y, row.x2 - row.x1 + 1, 1, '#a58d68');
        const amb = st.prods.map((p, i) => ({ p, i })).filter(({ p, i }) => p.carry && CAT_MAP[PRODUCTS[i].cat].zone === 'ambient');
        for (let x = row.x1; x <= row.x2; x++) {
          const item = amb[(x - row.x1 + ri * 7) % Math.max(1, amb.length)];
          const ok = item && item.p.lots.length > 0;
          if (!ok) continue;
          const hue = PRODUCTS[item.i].hue;
          px(x * T + 1, row.y * T + 1, 2, 2, `hsl(${hue} 60% 55%)`);
          px(x * T + 4, row.y * T + 1, 2, 2, `hsl(${(hue + 40) % 360} 60% 60%)`);
          px(x * T + 1, row.y * T + 4, 5, 2, `hsl(${(hue + 80) % 360} 55% 50%)`);
        }
      });
      // レジカウンター
      const cEnd = Math.max(...L.registers.map((x) => x + 1), L.coffeeX ?? 0, L.hotX ?? 0, L.floorX1 + 2);
      if (L.registers.length || L.coffeeX !== null) tile(L.floorX1, L.counterY, cEnd - L.floorX1 + 1, 1, '#8a6b4f');
      for (const rx of L.registers) { px(rx * T + 1, L.counterY * T + 1, 6, 5, '#2b2f36'); px(rx * T + 2, L.counterY * T + 2, 4, 2, '#7fd0ff'); }
      if (L.coffeeX !== null) { px(L.coffeeX * T + 1, L.counterY * T, 6, 7, '#3a2b22'); px(L.coffeeX * T + 3, L.counterY * T + 4, 2, 2, '#f4f1e8'); }
      if (L.hotX !== null) { px(L.hotX * T + 1, L.counterY * T, 6, 7, '#e0b04a'); px(L.hotX * T + 2, L.counterY * T + 2, 4, 3, '#ffdf9e'); }
      // セルフレジ
      for (const sx of L.selfregs) { px(sx * T + 1, L.counterY * T, 6, 7, '#2b2f36'); px(sx * T + 2, L.counterY * T + 1, 4, 3, '#38d6e8'); }
      // 壁・入口
      tile(L.bx, L.by + L.bh - 1, L.bw, 1, '#5a4636');
      tile(L.doorX - 1, L.by + L.bh - 1, 3, 1, '#a9d6e5');
      px((L.doorX - 1) * T, (L.by + L.bh - 1) * T + 3, 3 * T, 1, '#5f7f8a');
      // 看板（入口の上）
      const signColor = L.signage ? `hsl(${(now / 30) % 360} 70% 60%)` : '#2f9e6b';
      tile(L.doorX - 3, L.by + L.bh - 1, 1, 1, signColor);
      tile(L.doorX + 3, L.by + L.bh - 1, 1, 1, signColor);
      // 空調・カメラ
      for (let i = 0; i < Math.min(3, L.ac); i++) px((L.floorX1 + 2 + i * 4) * T, L.by * T + 2, 6, 3, '#e8e8e8');
      for (let i = 0; i < Math.min(4, L.camera); i++) { const cx2 = i % 2 ? L.floorX2 : L.floorX1; const cy2 = i < 2 ? L.by + 1 : L.by + L.bh - 2; px(cx2 * T + 3, cy2 * T + 3, 2, 2, '#d6455d'); }
      // 宅配ロッカー
      for (let i = 0; i < Math.min(3, L.lockers); i++) { tile(L.doorX + 2 + i, L.by + L.bh, 1, 1, '#d9b25f'); px((L.doorX + 2 + i) * T + 1, L.by * T + L.bh * T + 2, 6, 1, '#8a6b2a'); }
      // 太陽光（バックヤードの屋根）
      for (let i = 0; i < Math.min(4, L.solar * 2); i++) { tile(L.backX + 1 + (i % 2) * 2, L.by + L.bh - 3 - Math.floor(i / 2) * 2, 2, 1, '#29457a'); px((L.backX + 1 + (i % 2) * 2) * T, (L.by + L.bh - 3 - Math.floor(i / 2) * 2) * T + 3, 16, 1, '#5b8def'); }
      // エージェント
      const agents = [...S.agents].sort((a, b) => a.y - b.y);
      for (const a of agents) {
        const x = a.x * T, y = a.y * T;
        if (a.kind === 'truck') { px(x - 4, y - 2, 20, 9, '#f4f1e8'); px(x + 12, y - 1, 5, 7, '#2f9e6b'); px(x - 2, y + 7, 3, 2, '#1b1f27'); px(x + 11, y + 7, 3, 2, '#1b1f27'); px(x - 2, y, 12, 2, '#2f9e6b'); continue; }
        if (a.kind === 'car') { px(x, y, 7, 12, a.color); px(x + 1, y + 2, 5, 3, '#9cc3da'); continue; }
        if (a.kind === 'bot') { px(x + 1, y + 1, 6, 6, a.color); px(x + 3, y + 3, 2, 2, '#1b1f27'); continue; }
        const body = a.kind === 'staff' ? '#3fae6a' : a.color;
        const bob = Math.floor(now / 160 + x) % 2;
        px(x + 2, y - 3 + (a.kind === 'cust' ? bob * 0 : 0), 4, 3, '#f1c9a5');
        px(x + 2, y - 4, 4, 1, a.kind === 'staff' ? '#2f6e45' : '#3b2a20');
        px(x + 1, y, 6, 4, body);
        if (a.kind === 'staff') px(x + 1, y + 1, 6, 1, '#f2a65a');
        px(x + 2, y + 4, 1 + bob, 2, '#2b2f36');
        px(x + 5 - bob, y + 4, 1 + bob, 2, '#2b2f36');
        if (a.carry) px(x + 5, y + 1, 3, 3, '#a07a4f');
      }
      // 天候
      if (weather === 'rain' || weather === 'typhoon' || weather === 'snow') {
        const n = weather === 'typhoon' ? 90 : 50;
        ctx.fillStyle = weather === 'snow' ? 'rgba(255,255,255,0.85)' : 'rgba(170,200,230,0.6)';
        for (let i = 0; i < n; i++) {
          const rx = ((i * 97 + now * (weather === 'snow' ? 0.01 : 0.12)) % W);
          const ry = ((i * 53 + now * (weather === 'snow' ? 0.02 : 0.25)) % H);
          if (rx > L.bx * T && rx < (L.bx + L.bw) * T && ry > L.by * T && ry < (L.by + L.bh) * T) continue;
          ctx.fillRect(Math.round(rx), Math.round(ry), weather === 'snow' ? 1 : 1, weather === 'snow' ? 1 : 3);
        }
      }
      // 夜（屋外を暗く、店内は明るいまま）
      if (night > 0) {
        ctx.fillStyle = `rgba(8, 14, 40, ${0.6 * night})`;
        ctx.fillRect(0, 0, W, L.by * T);
        ctx.fillRect(0, L.by * T, L.bx * T, L.bh * T);
        ctx.fillRect((L.bx + L.bw) * T, L.by * T, W - (L.bx + L.bw) * T, L.bh * T);
        ctx.fillRect(0, (L.by + L.bh) * T, W, H - (L.by + L.bh) * T);
        ctx.fillStyle = `rgba(255, 230, 160, ${0.18 * night})`;
        ctx.fillRect((L.doorX - 2) * T, (L.by + L.bh) * T, 5 * T, 2 * T);
        ctx.fillStyle = `rgba(8, 14, 40, ${0.12 * night})`;
        ctx.fillRect(L.bx * T, L.by * T, L.bw * T, L.bh * T);
      }
      if (!st.open) { ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(L.bx * T, L.by * T, L.bw * T, L.bh * T); }
    };

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      syncStatic();
      if (storeRef.current.open) step(dt);
      draw(now);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const clean = setInterval(() => {
      const keep = popRef.current.filter((q) => performance.now() - q.born < 1400);
      if (keep.length !== popRef.current.length) { popRef.current = keep; setPops(keep); }
    }, 400);
    return () => { cancelAnimationFrame(raf); clearInterval(clean); };
  }, [store.id]);

  const L = layoutOf(store);
  return (
    <div class="store-canvas" style={{ aspectRatio: `${L.W} / ${L.H}` }}>
      <canvas ref={ref} role="img" aria-label={`${store.name}の店内の様子`} />
      <div class="store-sign" style={{ left: `${((L.doorX + 0.5) / L.W) * 100}%`, top: `${((L.by + L.bh - 1) / L.H) * 100}%` }}>{game.s.conv.chainName}</div>
      {pops.map((p) => (
        <div class="sale-pop" key={p.id} style={{ left: `${((p.x + 0.5) / L.W) * 100}%`, top: `${(p.y / L.H) * 100}%` }}>{p.text}</div>
      ))}
    </div>
  );
}
