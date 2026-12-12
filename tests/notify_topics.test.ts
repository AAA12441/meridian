// 画面に出す通知の種類（v26.4.1）：文面からの種類の推定
import { describe, expect, test } from 'vitest';
import { NOTE_TOPICS, topicOf } from '../src/ui/notify';

describe('通知の種類', () => {
  test('文面から種類を推定し、明示された種類を優先する', () => {
    expect(topicOf('ロードマップ：「Pythonデータ分析」の受講を始めました')).toBe('career');
    expect(topicOf('給与 32万円 が振り込まれました')).toBe('career');
    expect(topicOf('物件の家賃 12万円 を受け取りました')).toBe('estate');
    expect(topicOf('アドバイザー：保有株の配分を見直しましょう')).toBe('advisor');
    expect(topicOf('宝くじが当選しました')).toBe('fun');
    expect(topicOf('指値注文が約定しました')).toBe('trade');
    expect(topicOf('保有中の銘柄が急落')).toBe('stock');
    expect(topicOf('中央銀行が利上げを決定')).toBe('news');
    expect(topicOf('なにか別のお知らせ')).toBe('other');
    expect(topicOf('なにか別のお知らせ', 'firm')).toBe('firm');
  });
  test('種類の一覧に重複がない', () => {
    expect(new Set(NOTE_TOPICS.map((t) => t.id)).size).toBe(NOTE_TOPICS.length);
  });
});
