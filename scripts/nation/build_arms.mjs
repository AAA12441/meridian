// 国家運営モード：兵器カタログと国別の収録候補を、仕様書の付録A・B（scripts/nation/arms_src/）から生成する
// 使い方：node scripts/nation/build_arms.mjs   → src/engine/nation/arms/catalog_gen.ts
// モデルの id は名前のハッシュ（並び順に依存しない。名前を変えない限り変わらない）
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const rows = (f) => readFileSync(join(here, 'arms_src', f), 'utf8').split('\n').filter((l) => l.startsWith('|')).slice(2).map((l) => l.split('|').slice(1, -1).map((x) => x.trim()));

const ROLE = { 歩兵: 'inf', 警備: 'grd', 地上戦: 'tank', 機動支援: 'mob', 歩兵支援: 'ifv', 火力支援: 'art', 輸送救難: 'util', 制空: 'ftr', 航空輸送: 'tpt', 偵察哨戒: 'rec', 回転翼: 'hel', 航空支援: 'cas', 海上護衛: 'esc', 艦隊防空: 'aaw', 水中任務: 'sub', 航空運用: 'cv', 海上輸送: 'lift', 沿岸警備: 'pat' };
const fnv = (t) => { let h = 0x811c9dc5; for (const ch of Buffer.from(t, 'utf8')) { h ^= ch; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const idOf = (name) => 'a' + fnv(name);

const B = rows('appendix_b.md');
const byName = new Map(), ids = new Set();
const models = [];
for (const r of B) {
  const [name, role, ...v] = r;
  if (byName.has(name)) throw new Error(`付録B：名前の重複 ${name}`);
  if (!ROLE[role]) throw new Error(`付録B：未知の役割 ${role}（${name}）`);
  const nums = v.map(Number);
  if (nums.length !== 7 || nums.some((x) => !Number.isFinite(x))) throw new Error(`付録B：数値が不正 ${name}`);
  const id = idOf(name);
  if (ids.has(id)) throw new Error(`id の衝突 ${name}`);
  ids.add(id); byName.set(name, id);
  models.push([id, name, ROLE[role], ...nums].join('|'));
}

const A = rows('appendix_a.md');
const nations = [], missing = [];
for (const r of A) {
  const [iso, , pol, ...cols] = r;
  if (cols.length !== 4) throw new Error(`付録A：列数 ${iso}`);
  const out = cols.map((c) => (c === '-' ? '' : c.split('、').map((x) => x.trim()).filter(Boolean).map((nm) => { const id = byName.get(nm); if (!id) missing.push(`${iso}:${nm}`); return id; }).join(',')));
  nations.push([iso, pol === '警備中心' ? 'g' : 'n', ...out].join('|'));
}
if (missing.length) throw new Error(`付録Aにあって付録Bにないモデル：${missing.join(' ')}`);

const out = `// 自動生成：scripts/nation/build_arms.mjs（仕様書の付録A・Bから作る。手で直さない）
// 数値はすべてゲーム専用の仮想値（ゲーム内評価）。実測の性能・実際の調達価格・現実の優劣・現実の保有状況を示さない
/** モデル：id|名称|役割|任務|防護|機動|稼働|調達|維持|燃料（任務〜稼働は同じ役割の中の100点尺度。調達〜燃料は負担の指数） */
export const ARM_MODEL_ROWS = ${JSON.stringify(models.join('\n'))};
/** 国別の収録候補（ゲームの収録候補。現実の現役保有を保証しない）：ISO|初期方針（n＝通常・g＝警備中心）|歩兵・警備|車両・火砲|航空|海上・水上 */
export const ARM_NATION_ROWS = ${JSON.stringify(nations.join('\n'))};
`;
mkdirSync(join(root, 'src/engine/nation/arms'), { recursive: true });
writeFileSync(join(root, 'src/engine/nation/arms/catalog_gen.ts'), out);
console.log(`models ${models.length}・nations ${nations.length}`);
