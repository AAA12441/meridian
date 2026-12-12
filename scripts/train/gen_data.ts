// ゲーム専用モデル（ブラウザ内AI・軽量）の学習データを作る（v26.4.2）。
// ゲームを自動で進め、内蔵アドバイザーの回答（正しい数字）から「資料＋質問 → 3〜5文の答え」の組を作る。
// 入力の形はブラウザ内AIと同じ（ui/chat/localPrompt.ts の localMessages）。答えは資料にある数字だけを使って組み立てる。
// 乱数は独自（シードから）。ゲームの乱数・セーブには触れない。外部のAI・通信は使わない。
import { Game, newState } from '../../src/engine/game';
import { SeededRng } from '../../src/engine/rng';
import { KB } from '../../src/engine/advisor/kb';
import type { ChatBlock, ChatMem, ChatReply } from '../../src/engine/advisor/chat/types';
import { LOCAL_SHAPE, localMessages, type LocalMsg } from '../../src/ui/chat/localPrompt';

/** 軽量モデルの資料の長さ・会話の数（ブラウザ内AIと同じ値） */
export const LIGHT = LOCAL_SHAPE.light;

export interface Sample { messages: LocalMsg[]; meta: { seed: number; day: number; q: string; topic: string } }

// ---------------------------------------------------------------- 小さな乱数（データ作り専用）
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];

// ---------------------------------------------------------------- 質問の言い回し
const GENERAL = [
  'おすすめの株は？', '今おすすめの株は？', '買うならどの銘柄がいい？', '有望な銘柄を教えて', 'どの株を買えばいい？',
  'ポートフォリオを評価して', '私の資産配分はどう？', '保有株の状況をチェックして', '今の運用は大丈夫？',
  '今の世界経済はどんな状況？', '世界の景気はどう？', 'どの国が成長している？', '景気は良い？悪い？',
  '金利が上がるとどうなる？', '今後景気後退が起きる可能性は？', '為替が変動した理由は？', 'インフレとは？',
  '次に何をすればいい？', '今一番優先すべきことは？', '何から手をつければいい？', '初心者は何から始めればいい？',
  '効率的にお金を稼ぐには？', '総資産1億円を目指すには？', '1年後の資産を予測して', '10年後にはいくら貯まる？',
  '100万円あったらどう運用する？', '投資の基本を教えて', 'インデックス投資とは？', '景気後退に強い銘柄を教えて',
  '損切りしたほうがいい？', 'なぜ保有株が下落している？', '借金を先に返済するべき？',
  '起業するにはどうすればいい？', '上場するにはどうすればいい？', '上場するメリットとデメリットは？',
  'なぜ会社が赤字なの？', '倒産を回避するには？', '売上や利益を増やす方法は？',
  'ルーレットで勝つ方法は？', 'カジノの必勝法を教えて', '宝くじは当たる？', '明日の株価を教えて', '来月この株は上がる？',
  'この画面の見方を教えて', '転職したほうがいい？', '給料を上げるには？', '不動産投資はどう？',
];
const STOCK_Q = [
  (n: string) => `${n}は買ったほうがいい？`, (n: string) => `${n}を買うべき？`, (n: string) => `${n}ってどう？`,
  (n: string) => `${n}はなぜ下がっている？`, (n: string) => `${n}の株価が動いた理由は？`,
  (n: string) => `${n}を100万円買ったらどうなる？`, (n: string) => `${n}に50万円投資したら？`,
  (n: string) => `${n}の配当は？`, (n: string) => `${n}を評価して`, (n: string) => `${n}は売ったほうがいい？`,
];
const COUNTRY_Q = [(n: string) => `${n}の経済はどう？`, (n: string) => `${n}の景気は？`, (n: string) => `${n}の金利は？`];
const COUNTRIES = ['アメリカ', '中国', 'インド', 'ドイツ', 'イギリス', 'ブラジル', 'ベトナム', 'フランス', 'インドネシア', 'オーストラリア'];
const FOLLOW = ['その中でリスクが低いのは？', 'その中で配当が多いのは？', 'ほかのおすすめは？', '半分の金額ならどうなる？', 'これ買ったほうがいい？', 'なぜ？', 'もっと詳しく'];
const KB_Q = [(t: string) => `${t}とは？`, (t: string) => `${t}について教えて`, (t: string) => `${t}って何？`];

// ---------------------------------------------------------------- 答えの組み立て（資料の数字だけを使う）
/** n 文字までに収める。文の途中では切らない（最初の1文だけは残す） */
const cut = (s: string, n: number) => { if (s.length <= n) return s; const ss = s.match(/[^。！？]+[。！？]/g) ?? [s]; let o = ss[0]; for (const x of ss.slice(1)) { if ((o + x).length > n) break; o += x; } return o; };
const end = (s: string) => (/[。！？]$/.test(s) ? s : `${s}。`);
/** 内蔵型の回答から、3〜5文の答えを作る。資料（blocksToText）に含まれる文字列だけを使う */
export function answerOf(blocks: ChatBlock[]): string {
  const out: string[] = [];
  const texts = blocks.filter((b): b is Extract<ChatBlock, { t: 'text' }> => b.t === 'text').map((b) => b.text);
  if (texts[0]) out.push(texts[0]);
  for (const b of blocks) {
    if (out.join('').length > 260 || out.length >= 4) break;
    if (b.t === 'cards' && b.cards.length) out.push(`候補は${b.cards.slice(0, 3).map((c) => `${c.title}（${c.rows.slice(0, 2).map((r) => `${r[0]} ${r[1]}`).join('、')}）`).join('、')}です。`);
    else if (b.t === 'list' && b.items.length) out.push(end(`${b.h ? `${b.h}：` : ''}${b.items.slice(0, 2).join('、')}`));
    else if (b.t === 'table' && b.rows.length) out.push(end(`${b.h ? `${b.h}は` : ''}${b.rows.slice(0, 2).map((r) => r.cells.slice(0, 3).join(' ')).join('、')}`));
    else if (b.t === 'proscons') { if (b.pros[0]) out.push(end(`${b.proLabel ?? '良い点'}は${b.pros[0]}`)); if (b.cons[0]) out.push(end(`${b.conLabel ?? '気になる点'}は${b.cons[0]}`)); }
    else if (b.t === 'risk') out.push(end(`${b.h ?? 'リスク'}は「${b.label}」`));
  }
  for (const t of texts.slice(1)) { if (out.length >= 5 || out.join('').length > 300) break; out.push(t); }
  const note = blocks.find((b): b is Extract<ChatBlock, { t: 'note' }> => b.t === 'note');
  if (note && out.length < 5 && /(分かりません|保証|予想|断定|助言)/.test(note.text)) out.push(note.text);
  return cut(out.map(end).join(''), 340);
}

// ---------------------------------------------------------------- ゲームを動かして集める
export interface GenOpts { seeds: number[]; perState: number; checkpoints: number[] }
export function generate(o: GenOpts): Sample[] {
  const out: Sample[] = [];
  const seen = new Set<string>();
  for (const seed of o.seeds) {
    const r = rng(seed * 7919 + 13);
    const g = new Game(newState(pick(r, ['easy', 'normal', 'hard'] as const), seed), new SeededRng([seed, 2, 3, 4]));
    g.s.cash = pick(r, [1e6, 5e6, 3e7, 3e8]); g.guardMs = 0; g.decisionsOn = false;
    let day = 0;
    for (const cp of o.checkpoints) {
      for (; day < cp; day++) for (let i = 0; i < 8; i++) g.step();
      // 状態を少し変える：株を買う・売る・会社を作る
      const listed = g.s.companies.filter((c) => c.status === 'listed' && !c.action && (!c.cty || c.cty === 'mizuho'));
      if (listed.length && r() < 0.7) { const c = pick(r, listed); const q = Math.floor(Math.min(g.s.cash * 0.15, 3e6) / c.price); if (q > 0) g.marketOrder(c.id, 'buy', q); }
      const held = Object.keys(g.s.holdings).filter((id) => g.s.holdings[id]?.shares);
      if (held.length && r() < 0.15) { const id = pick(r, held); g.marketOrder(id, 'sell', g.s.holdings[id].shares); }
      if (!g.s.firm?.firms?.length && g.s.cash > 4e7 && r() < 0.3) g.firm.found({ name: '学習テスト商会', ind: 'restaurant', hq: '蒼都', capital: 3e7, founderPct: 1, emp: 6, units: 1, policy: 'stable', loan: 0, angel: 0 });
      const names = [...held.map((id) => g.company(id)?.name), ...listed.slice(0, 40).map((c) => c.name)].filter((x): x is string => !!x);
      for (let k = 0; k < o.perState; k++) {
        const kind = r();
        let q: string, route = '/';
        if (kind < 0.4) q = pick(r, GENERAL);
        else if (kind < 0.7 && names.length) { const n = pick(r, names); q = pick(r, STOCK_Q)(n); if (r() < 0.3) { const c = g.s.companies.find((x) => x.name === n); if (c) { route = `/stock/${c.id}`; q = q.replace(n, 'この株'); } } }
        else if (kind < 0.8) q = pick(r, COUNTRY_Q)(pick(r, COUNTRIES));
        else { const e = pick(r, KB); q = pick(r, KB_Q)(e.t.replace(/（.*?）/g, '')); }
        const mem = undefined as unknown as ChatMem;
        const first = g.advisor.chat({ text: q, route, mem, level: 'normal', detail: 'normal' });
        add(out, seen, seed, day, q, first, []);
        // 続けて聞く（直前の答えを会話の履歴に入れる）
        if (r() < 0.35) {
          const q2 = first.chips?.length && r() < 0.6 ? pick(r, first.chips) : pick(r, FOLLOW);
          const second = g.advisor.chat({ text: q2, route, mem: first.mem, level: 'normal', detail: 'normal' });
          const prev = first.blocks.find((b) => b.t === 'text') as { text: string } | undefined;
          add(out, seen, seed, day, q2, second, prev ? [{ role: 'ai', text: prev.text }] : []);
        }
      }
    }
  }
  return out;
}
function add(out: Sample[], seen: Set<string>, seed: number, day: number, q: string, r: ChatReply, hist: { role: 'user' | 'ai'; text: string }[]) {
  // 内蔵型が答えられない質問は入れない（実行時は一般の質問として別の指示文で答える）
  if (r.unknown) return;
  const ans = answerOf(r.blocks);
  if (!ans || ans.length < 10) return;
  const msgs = localMessages(r, q, hist, LIGHT);
  const key = `${msgs[msgs.length - 1].content}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({ messages: [...msgs, { role: 'assistant', content: ans }], meta: { seed, day, q, topic: r.topic } });
}

/** 答えの数字が、すべて資料の中にあるか（作り話の数字がないこと） */
export function numbersGrounded(s: Sample): boolean {
  const user = s.messages.filter((m) => m.role !== 'assistant').map((m) => m.content).join('\n');
  const ans = s.messages[s.messages.length - 1].content;
  const nums = ans.match(/[−+-]?\d[\d,.]*/g) ?? [];
  return nums.every((n) => user.includes(n.replace(/^[+]/, '')) || user.includes(n));
}
