import { lcoDef } from '../lco/catalog';
// 質問の意図を分類する（外部のAIは使わない）。キーワード・言い換え・直前の相談の文脈で判定する。
import type { Company } from '../types';

export type IntentId =
  | 'todo' | 'safe' | 'bankrupt' | 'rich' | 'picks' | 'whyfall' | 'policy' | 'job' | 'skill' | 'divlife' | 'future'
  | 'economy' | 'news' | 'casino' | 'goal' | 'compare' | 'report' | 'second' | 'stress' | 'debt' | 'cost' | 'contract'
  | 'stock' | 'lstock' | 'help' | 'greet' | 'unknown';

export interface Parsed { intent: IntentId; score: number; cid?: string; li?: number; years?: number; predict?: boolean; more?: boolean; second?: IntentId }

type Rule = [RegExp, number];
const R: Record<Exclude<IntentId, 'stock' | 'lstock' | 'unknown'>, Rule[]> = {
  todo: [[/(何|なに|なん)を?(す|やれ|した|やった)/, 3], [/(次|今|いま|これから).{0,6}(やる|する|すべき|べき|行動|一手)/, 3], [/(優先|アドバイス|助言|おすすめの行動|どうすれば(いい|良い|よい)|どうしたら(いい|良い|よい)|やること|todo)/, 2], [/するべき|すべき|したらいい/, 1]],
  safe: [[/(安全|健全|大丈夫|だいじょうぶ|問題ない|平気)/, 3], [/(資産|家計|財務|お金).{0,6}(状況|状態|診断|点検|チェック|評価)/, 3], [/(健全度|スコア|点数|何点|診断して)/, 3]],
  bankrupt: [[/(破産|破綻|倒産|一文無し|すっからかん|詰む|詰み)/, 4], [/(お金|資金|現金|貯金).{0,5}(尽き|なくな|無くな|底|枯渇|足りな)/, 3], [/(やばい|危ない|危険).{0,4}(\?|？|か|です)?/, 1]],
  rich: [[/(お?金持ち|富裕|億万|大金|億り人)/, 4], [/(資産|お金).{0,5}(増や|ふや|殖や|貯め|ため)/, 3], [/(稼ぐ|稼ぎたい|儲け|もうけ|儲か)/, 2], [/どうすれば.{0,6}(なれる|増える|貯まる)/, 1]],
  picks: [[/(おすすめ|お勧め|オススメ|推奨|良い|いい|有望).{0,6}(株|銘柄|企業|会社|ファンド|投資先)/, 4], [/(何|なに|どれ|どの|どこ).{0,5}(株|銘柄|ファンド).{0,6}(買|選|良|い)/, 4], [/(株|銘柄|ファンド).{0,8}(教えて|おしえて|紹介|選んで|探して|提案)/, 3], [/(買う|買い)(べき|たい|時|どき)/, 2], [/何を買/, 3]],
  whyfall: [[/(なぜ|何故|どうして|なんで|理由|原因).{0,14}(下落|下が|さが|値下|暴落|急落|安く|減っ|マイナス|含み損)/, 5], [/(下落|下が|値下|暴落|急落|含み損).{0,10}(なぜ|何故|どうして|なんで|理由|原因|わけ)/, 5], [/(保有株|持ち株|持っている株).{0,8}(下|悪|損)/, 3]],
  policy: [[/(投資方針|運用方針|ポートフォリオ|資産配分|アセットアロケーション|分散|配分)/, 4], [/(偏り|偏って|集中しすぎ|リスク.{0,3}(高|取りすぎ))/, 3], [/(今の|この)(投資|運用|買い方).{0,8}(問題|大丈夫|正しい|合って|どう)/, 4], [/(投資|運用).{0,6}(診断|見直し|点検|チェック)/, 3]],
  job: [[/(転職|就職|求人|職業|仕事|キャリア|昇進|出世|年収|月収|給料|給与)/, 3], [/(どの|どんな|次の?|おすすめの).{0,5}(職|仕事|会社)/, 3], [/(就く|就ける|働く|働け|なれる).{0,4}(べき|か|\?|？)?/, 1]],
  skill: [[/(スキル|勉強|学習|講座|資格|学校|大学|習得|学ぶ|学べ|学び)/, 4], [/(何|なに|どれ|どの).{0,5}(勉強|学|講座|資格)/, 3]],
  divlife: [[/配当.{0,10}(生活|暮ら|食べ|まかな|だけ)/, 6], [/(不労所得|fire|ファイア|経済的自立|早期リタイア|リタイア|働かず)/, 4], [/(配当金?|分配金|インカム)/, 2]],
  future: [[/(\d+|何|数十?)\s*年後/, 5], [/(将来|老後|未来|先々).{0,8}(いくら|資産|貯ま|どうな|試算)/, 4], [/(いくら|どれくらい|どのくらい).{0,6}(貯ま|たま|増え|なる)/, 3], [/(シミュレーション|試算|見通し|予測して)/, 3]],
  economy: [[/(経済|景気|金利|利上げ|利下げ|インフレ|デフレ|物価|gdp|失業率?|不況|好況|金融政策|中央銀行|国際情勢)/, 3], [/(今|いま|現在|最近)の?(経済|景気|相場|市場|マーケット)/, 4], [/(相場|市場|マーケット).{0,6}(状況|どう|教えて|見通し)/, 3]],
  news: [[/(ニュース|報道|材料|イベント|出来事)/, 3], [/(影響|関係).{0,6}(ある|あります|受け|は\?|は？|教えて)/, 2], [/(ニュース|危機|利上げ|利下げ).{0,10}(自分|私|わたし|保有|資産|生活).{0,6}影響/, 4]],
  casino: [[/(カジノ|ギャンブル|賭け|かけ金|賭博|ルーレット|スロット|ブラックジャック|バカラ|ポーカー|ダイス|ハイ.?ロー|宝くじ|競馬|馬券)/, 4], [/(勝てる|勝ち方|必勝|攻略|当たる|当てる|期待値|還元率|勝率)/, 3]],
  goal: [[/(目標|ゴール|進捗|達成率|達成でき)/, 4], [/(いつ|何年).{0,6}(達成|届く|貯まる|なれる)/, 3]],
  compare: [[/(比較|比べ|くらべ|どっち|どちら|違い|vs)/, 3], [/(インデックス|高配当|成長株|積立|個別株).{0,10}(インデックス|高配当|成長株|積立|個別株)/, 4], [/(投資)?戦略/, 3]],
  report: [[/(レポート|報告書|総合(評価|診断|分析)|まとめて|全体(像|を)|総括)/, 4]],
  second: [[/(セカンドオピニオン|他の(アドバイザー|人|意見)|別の(意見|アドバイザー|見方)|みんなの意見|全員の意見)/, 6]],
  stress: [[/(暴落|急落|危機|ショック|最悪).{0,8}(したら|来たら|きたら|なったら|起きたら|場合|耐え|備え)/, 5], [/(ストレステスト|耐久|リスク管理|ヘッジ|最大損失|どれくらい(減|損))/, 4]],
  debt: [[/(借金|ローン|負債|返済|借入|借り入れ|利息|延滞|完済)/, 4]],
  cost: [[/(生活費|支出|出費|節約|固定費|家計簿|使いすぎ|削減|貯蓄率)/, 4]],
  contract: [[/(契約|料金|月額|ランク|プラン|解約|雇|アップグレード)/, 3], [/(アドバイザー).{0,6}(変更|変え|選|違い|種類)/, 4]],
  help: [[/(使い方|ヘルプ|何が(聞|でき)|なにが(聞|でき)|できること|質問例|どんな質問)/, 5]],
  greet: [[/^(こんにちは|こんばんは|おはよう|はじめまして|よろしく|やあ|どうも|ありがとう|助かった|了解|わかった|ok)/, 3]],
};
const FOLLOW = /^(なぜ|何故|どうして|なんで|理由は|根拠|詳しく|もっと|具体的|ほかに|他に|それで|続き|つまり|本当|ほんと|それは|例えば|たとえば)/;
const PREDICT = /(次|つぎ).{0,6}(出る|来る|くる|当た|勝)|必勝|攻略法|絶対.{0,4}(勝|当)|当たる(番号|数字|馬|台)|どれが(当|勝|来)|予想して|予測して/;

export function normalize(q: string): string {
  return q.normalize('NFKC').toLowerCase().replace(/[\s　、。,.!！「」『』（）()・…~〜]/g, '');
}

/** 質問に出てきた企業（ティッカーか社名）。社名は2文字以上の一致 */
export function findCompany(q: string, companies: Company[]): Company | undefined {
  const n = q.normalize('NFKC');
  const up = n.toUpperCase();
  let best: Company | undefined, len = 0;
  for (const c of companies) {
    if (c.status === 'delisted') continue;
    if (c.name.length >= 2 && n.includes(c.name) && c.name.length > len) { best = c; len = c.name.length; }
    else if (c.ticker.length >= 3 && new RegExp(`(^|[^A-Z0-9])${c.ticker.toUpperCase().replace(/[^A-Z0-9]/g, '')}([^A-Z0-9]|$)`).test(up) && c.ticker.length > len) { best = c; len = c.ticker.length; }
  }
  return best;
}

/** v20：標準銘柄の社名・ティッカーを探す（見つかれば通し番号） */
export function findLco(q: string, book: { c: { i: number }[] } | undefined): number | undefined {
  if (!book) return undefined;
  const n = q.normalize('NFKC'), up = n.toUpperCase();
  let best: number | undefined, len = 0;
  for (const x of book.c) {
    const d = lcoDef(x.i);
    if (d.name.length >= 3 && n.includes(d.name) && d.name.length > len) { best = x.i; len = d.name.length; continue; }
    const head = d.name.split(' ')[0];
    if (head.length >= 5 && n.includes(head) && head.length > len) { best = x.i; len = head.length; continue; }
    if (new RegExp(`(^|[^A-Z0-9])${d.ticker}([^A-Z0-9]|$)`).test(up) && d.ticker.length > len) { best = x.i; len = d.ticker.length; }
  }
  return best;
}

export function classify(q: string, companies: Company[], ctx?: { intent: string; cid?: string }): Parsed {
  const n = normalize(q);
  if (!n) return { intent: 'unknown', score: 0 };
  const scores: [IntentId, number][] = [];
  for (const [id, rules] of Object.entries(R) as [IntentId, Rule[]][]) {
    let sc = 0;
    for (const [re, w] of rules) if (re.test(n)) sc += w;
    if (sc > 0) scores.push([id, sc]);
  }
  scores.sort((a, b) => b[1] - a[1]);
  const co = findCompany(q, companies);
  const ym = n.match(/(\d+)年後/);
  const years = ym ? Math.max(1, Math.min(40, parseInt(ym[1], 10))) : undefined;
  const predict = PREDICT.test(n);
  let [intent, score] = scores[0] ?? (['unknown', 0] as [IntentId, number]);
  // 「勝てる？」「期待値は？」だけの質問は、直前が娯楽の相談ならその続き
  if (co && (intent === 'unknown' || intent === 'greet' || score <= 3 || intent === 'picks' && /どう|買い|売り|分析|評価|について/.test(n))) {
    if (intent !== 'whyfall') return { intent: 'stock', score: 5, cid: co.id, years, predict };
  }
  if ((intent === 'unknown' || score < 2) && ctx && FOLLOW.test(n)) return { intent: ctx.intent as IntentId, score: 2, cid: ctx.cid, more: true, years, predict };
  if (intent === 'greet' && scores.length > 1) [intent, score] = scores[1];
  if (score < 2) return { intent: 'unknown', score, years, predict };
  return { intent, score, cid: co?.id, years, predict, second: scores[1]?.[1] >= 3 ? scores[1][0] : undefined };
}

/** 画面に出す質問の候補 */
export const SUGGEST: { q: string; intent: IntentId }[] = [
  { q: '今何をするべき？', intent: 'todo' }, { q: '今の資産状況は安全？', intent: 'safe' }, { q: '破産する可能性はある？', intent: 'bankrupt' },
  { q: 'おすすめの株は？', intent: 'picks' }, { q: '今の投資方針に問題はある？', intent: 'policy' }, { q: 'なぜ保有株が下落している？', intent: 'whyfall' },
  { q: '次はどの職業に就くべき？', intent: 'job' }, { q: 'どのスキルを勉強すればいい？', intent: 'skill' }, { q: '今の経済状況を教えて', intent: 'economy' },
  { q: '配当金だけで生活できる？', intent: 'divlife' }, { q: '10年後にはいくら貯まる？', intent: 'future' }, { q: 'どうすればお金持ちになれる？', intent: 'rich' },
  { q: 'カジノの収支を分析して', intent: 'casino' }, { q: '最近のニュースは自分に影響ある？', intent: 'news' }, { q: '暴落したらどうなる？', intent: 'stress' },
  { q: '投資戦略を比較して', intent: 'compare' }, { q: '目標の進み具合は？', intent: 'goal' }, { q: '総合レポートを作って', intent: 'report' },
];
