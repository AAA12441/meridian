// 通知の重要度と通知の一覧（v15）。
// 緊急（倒産の危機・資金不足・延滞など）／重要（決算・大幅な値動き・配当・重大な経済イベント・買収提案など）／一般（日常の出来事）。
// 一般の通知は画面に出さず一覧にだけ残し、短い間に通知が続いたときは「ほか◯件」にまとめる。
import { computed, signal } from '@preact/signals';

export type Level = 'urgent' | 'important' | 'normal';
export interface Note { id: number; at: number; day: number; level: Level; text: string; sub?: string; tone: 'pos' | 'neg' | 'neu' | 'gold'; go?: string; read: boolean }
export const LEVEL_NAME: Record<Level, string> = { urgent: '緊急', important: '重要', normal: '一般' };

const KEY = 'meridian.inbox';
const MAX = 200;
function load(): Note[] { try { const x = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(x) ? x.slice(0, MAX) : []; } catch { return []; } }
export const inbox = signal<Note[]>(load());
export const inboxUnread = computed(() => inbox.value.filter((n) => !n.read && n.level !== 'normal').length);
let saveT: ReturnType<typeof setTimeout> | null = null;
function persist() { if (saveT) return; saveT = setTimeout(() => { saveT = null; try { localStorage.setItem(KEY, JSON.stringify(inbox.value.slice(0, MAX))); } catch { /* 保存できなくても動作は続ける */ } }, 800); }

const URGENT = /倒産|経営破綻|資金が足りず|資金繰り|延滞|滞って|未払|競売|営業停止|債務超過|解任|再任が否決|敵対的|支配権を失|資金が尽き|強制/;
const IMPORTANT = /決算|配当|買収|TOB|上場|提案|承認|当選|急落|急騰|重要|株主総会|要求|格付け|倒産しました|完成|審査|分割|満期|昇進|内定|採用|実績|ランク/;

/** 通知の重要度を決める。明示されていればそれを使う */
export function classify(text: string, tone: Note['tone'], hint?: Level): Level {
  if (hint) return hint;
  if (URGENT.test(text) && tone !== 'pos') return 'urgent';
  if (tone === 'gold' || IMPORTANT.test(text)) return 'important';
  return 'normal';
}

let nid = Date.now() % 1e9;
/** 通知を一覧に足す。同じ日の同じ文面は重ねない。戻り値は追加した通知（重複なら null） */
export function pushNote(n: Omit<Note, 'id' | 'at' | 'read'>): Note | null {
  const L = inbox.value;
  if (L.slice(0, 30).some((x) => x.text === n.text && x.day === n.day)) return null;
  const note: Note = { ...n, id: nid++, at: Date.now(), read: n.level === 'normal' };
  inbox.value = [note, ...L].slice(0, MAX);
  persist();
  return note;
}
export function markRead(id?: number) { inbox.value = inbox.value.map((x) => (id === undefined || x.id === id ? { ...x, read: true } : x)); persist(); }
export function clearInbox() { inbox.value = []; persist(); }

/** 通知の種類（v26.4.1）。画面に出すかどうかを種類ごとに選べる */
export type NoteTopic = 'trade' | 'stock' | 'news' | 'firm' | 'career' | 'estate' | 'advisor' | 'fun' | 'achieve' | 'other';
export const NOTE_TOPICS: { id: NoteTopic; name: string; desc: string }[] = [
  { id: 'trade', name: '売買・注文', desc: '指値・逆指値の約定、積立の実行' },
  { id: 'stock', name: '保有株・配当', desc: '決算・配当・急落・上場廃止など' },
  { id: 'news', name: '経済ニュース', desc: '重要ニュース・世界経済の出来事' },
  { id: 'firm', name: '自分の会社・事業', desc: '会社経営・個人事業' },
  { id: 'career', name: '仕事・学習', desc: '給与・選考・講座・資格・ロードマップ' },
  { id: 'estate', name: '不動産', desc: '家賃・ローン・物件' },
  { id: 'advisor', name: 'アドバイザー', desc: '助言・売買提案・自動運用' },
  { id: 'fun', name: 'カジノ・宝くじ・競馬', desc: '当選・結果' },
  { id: 'achieve', name: '実績・ランク', desc: '実績の解除' },
  { id: 'other', name: 'その他', desc: '上のどれにも当てはまらない通知' },
];
/** 通知の文面から種類を推定する（明示されていればそれを使う） */
export function topicOf(text: string, hint?: NoteTopic): NoteTopic {
  if (hint) return hint;
  if (/アドバイザー|売買提案|自動運用/.test(text)) return 'advisor';
  if (/ロードマップ|給与|賞与|内定|採用|選考|面接|昇進|退職|解雇|講座|資格|スキル|入学|卒業|副業|求人|転職|勤務/.test(text)) return 'career';
  if (/物件|家賃|不動産|ローン|入居|リフォーム|競売/.test(text)) return 'estate';
  if (/カジノ|ジャックポット|宝くじ|当選|競馬|馬券|スロット|ルーレット/.test(text)) return 'fun';
  if (/個人事業|自社|自分の会社|拠点|従業員|役員報酬|増資|上場準備/.test(text)) return 'firm';
  if (/約定|注文|積立|株を(購入|売却)/.test(text)) return 'trade';
  if (/決算|配当|急落|急騰|上場廃止|株価|保有|分割|TOB/.test(text)) return 'stock';
  if (/景気|金利|利上げ|利下げ|物価|為替|GDP|失業|危機|原油|中央銀行|政府|選挙/.test(text)) return 'news';
  return 'other';
}

/** 画面に出すかどうか（設定と、短い間に続いた通知のまとめ） */
const recent: number[] = [];
export function shouldPopup(level: Level, pref: 'all' | 'important' | 'urgent' = 'important'): 'show' | 'batch' | 'none' {
  const rank = { normal: 0, important: 1, urgent: 2 }[level];
  const need = { all: 0, important: 1, urgent: 2 }[pref];
  if (rank < need) return 'none';
  const now = Date.now();
  while (recent.length && now - recent[0] > 6000) recent.shift();
  if (level !== 'urgent' && recent.length >= 3) return 'batch';
  recent.push(now);
  return 'show';
}
