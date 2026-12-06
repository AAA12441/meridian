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
