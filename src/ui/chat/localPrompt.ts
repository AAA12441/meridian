// ブラウザ内AIに渡す指示文と資料の形（v26.4.2）。画面の store に依存しない。
// ゲーム専用モデルの学習データ（scripts/train/）も、この関数で同じ形に作る。形を変えたら学習し直す。
import type { ChatBlock, ChatReply } from '../../engine/advisor/chat/types';

/** モデルの大きさごとの資料の長さと、渡す会話の数（学習データも同じ値で作る） */
export const LOCAL_SHAPE = { light: { facts: 1000, hist: 1 }, std: { facts: 1800, hist: 2 } } as const;

export const LOCAL_SYS_GAME = 'あなたは経済ゲームのアドバイザーです。下の「資料」に書かれていることだけを使って、質問に日本語で3〜5文で答えてください。資料にない数字・銘柄・出来事を足してはいけません。将来を断定せず、利益を保証しないでください。';
export const LOCAL_SYS_GENERAL = 'あなたは経済・金融・経営の一般的な質問に答える日本語のアシスタントです。3〜5文で、分かりやすく答えてください。分からないことは「分かりません」と答え、作り話をしないでください。現実の投資を勧めないでください。';

/** 回答の部品を、AIに渡す資料用の文字に直す（グラフの点は渡さない） */
export function blocksToText(blocks: ChatBlock[], max = 2400): string {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.t === 'text' || b.t === 'note') out.push(b.text);
    else if (b.t === 'list') out.push(`${b.h ? `【${b.h}】\n` : ''}${b.items.map((x) => `・${x}`).join('\n')}`);
    else if (b.t === 'table') out.push(`${b.h ? `【${b.h}】\n` : ''}${b.cols.join(' | ')}\n${b.rows.map((r) => r.cells.join(' | ')).join('\n')}`);
    else if (b.t === 'cards') out.push(b.cards.map((c) => `${c.title}：${c.rows.map((r) => `${r[0]} ${r[1]}`).join('、')}`).join('\n'));
    else if (b.t === 'proscons') out.push(`${b.proLabel ?? '良い点'}：${b.pros.join('／')}\n${b.conLabel ?? '気になる点'}：${b.cons.join('／')}`);
    else if (b.t === 'risk') out.push(`${b.h ?? 'リスク'}：${b.label}（${b.items.map((i) => `${i.name} ${i.note}`).join('、')}）`);
    else if (b.t === 'news') out.push(b.items.map((n) => `ニュース（${n.ago}）：${n.title}`).join('\n'));
    else if (b.t === 'pie') out.push(`${b.h ?? '内訳'}：${b.slices.map((s) => `${s.label} ${Math.round(s.value).toLocaleString('ja-JP')}`).join('、')}`);
  }
  return out.join('\n').slice(0, max);
}
export type LocalTurn = { role: 'user' | 'ai'; text: string };
export type LocalMsg = { role: 'system' | 'user' | 'assistant'; content: string };
/** ブラウザ内AIに渡す会話。base は内蔵型の回答（事実の出どころ） */
export function localMessages(base: Pick<ChatReply, 'blocks' | 'unknown'>, question: string, history: LocalTurn[], o: { facts: number; hist: number }): LocalMsg[] {
  const facts = blocksToText(base.blocks, o.facts);
  return [
    { role: 'system', content: base.unknown ? LOCAL_SYS_GENERAL : LOCAL_SYS_GAME },
    ...(o.hist > 0 ? history.slice(-o.hist) : []).map((h) => ({ role: h.role === 'user' ? 'user' as const : 'assistant' as const, content: h.text.slice(0, 200) })),
    { role: 'user', content: base.unknown ? question : `資料：\n${facts}\n\n質問：${question}` },
  ];
}
