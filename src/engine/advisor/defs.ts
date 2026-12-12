// アドバイザーの契約ランクと個性（データ定義）。id はセーブに保存されるので変えない
import type { Finding, GoalKind, NoticeKind, PersonaId, TierId } from './types';

export interface TierDef {
  id: TierId;
  rank: number;
  name: string;
  /** 月額（基準物価。実際の料金は賃金指数に連動） */
  fee: number;
  desc: string;
  features: string[];
}
export const TIERS: TierDef[] = [
  { id: 'free', rank: 0, name: '無料アドバイザー', fee: 0, desc: '基本的な資産の点検と、資金不足・破産リスクの警告',
    features: ['資産健全度スコア（総合点）', '基本的な質問への回答', '資金不足・破産リスクの警告', '優先行動を1件'] },
  { id: 'standard', rank: 1, name: '一般アドバイザー', fee: 10_000, desc: '資産・株式・キャリアを項目別に分析',
    features: ['資産健全度の内訳', '株式・ポートフォリオ診断', '売買提案（同時に3件まで）と提案後の成績評価', 'キャリア・スキルの分析', '優先行動を3件'] },
  { id: 'senior', rank: 2, name: '上級アドバイザー', fee: 50_000, desc: '世界経済と長期の試算まで踏み込む',
    features: ['一般の全機能', '売買提案を6件まで・選択肢の比較', '世界経済の詳しい分析', 'ニュースが自分に与える影響', '投資戦略の比較', '長期の資産シミュレーション', '優先行動を5件'] },
  { id: 'private', rank: 3, name: '専属プライベートアドバイザー', fee: 250_000, desc: 'すべての分析と、あなた専用の計画・レポート',
    features: ['上級の全機能', '売買提案を8件まで', '総合レポート', '下落時の耐久力の点検（リスク管理）', '複数の将来シナリオ', '目標から逆算した行動計画', 'セカンドオピニオンを全員から'] },
];
export const TIER_MAP = Object.fromEntries(TIERS.map((t) => [t.id, t])) as Record<TierId, TierDef>;
export const tierRank = (t: TierId) => TIER_MAP[t].rank;

/** v26.4.4：担当のAI枠（AIアドバイザー）。月額（基準物価。実際の料金は賃金指数に連動）。契約ランクとは別に契約する */
export const AI_ADVISOR = {
  name: 'AIアドバイザー', title: 'AI担当', field: '文章での説明・自由な相談', fee: 25_000,
  motto: 'あなたの数字を、あなたの言葉で',
  style: 'ブラウザ内AI（この端末で動く）か外部AI（自分のAPIキー）が、ゲームのデータをもとに文章で説明する。数字と分析は内蔵の分析と同じ',
  /** 分析の方針の初期値（担当がAIのあいだ使う。`setAiBasis` で10人の考え方から選べる） */
  basis: 'balance' as PersonaId,
};

export interface PersonaDef {
  id: PersonaId;
  name: string;
  title: string;
  /** 専門分野 */
  field: string;
  motto: string;
  style: string;
  hue: number;
  /** 問題の種類ごとの重み（優先順位が変わる。数値や事実は変えない） */
  w: Record<Finding['cat'], number>;
  /** 想定利回り（試算の標準シナリオ・年率%）の考え方は全員同じ。違うのは勧める資産の配分 */
  mix: { cash: number; index: number; dividend: number; growth: number; bond: number };
  /** 口調（文末の言い回し） */
  voice: { open: string[]; close: string[] };
}
const W = (cash: number, debt: number, invest: number, diversify: number, career: number, casino: number, macro: number, income: number, goal: number) => ({ cash, debt, invest, diversify, career, casino, macro, income, goal });
export const PERSONAS: PersonaDef[] = [
  { id: 'balance', name: '相沢 理人', title: '総合バランス型', field: '資産全体の設計', motto: '偏りをなくし、続けられる計画を', style: '収入・支出・投資・キャリアを同じ重さで見て、いちばん効く一手から順に勧める', hue: 42,
    w: W(1, 1, 1, 1, 1, 1, 1, 1, 1), mix: { cash: 20, index: 40, dividend: 15, growth: 15, bond: 10 },
    voice: { open: ['全体を見てお答えします。', '順番に整理します。', '結論からお伝えします。'], close: ['一度に全部は不要です。上から順に進めましょう。', '迷ったら、いちばん上の一手だけで十分です。'] } },
  { id: 'stable', name: '藤堂 静香', title: '安定重視型', field: '守りの資産管理', motto: '減らさないことが、増やすことの土台', style: '現金の厚みと値動きの小ささを最優先。攻めるのは守りが固まってから', hue: 205,
    w: W(1.5, 1.4, 0.7, 1.2, 0.9, 1.3, 1.1, 0.9, 0.9), mix: { cash: 35, index: 30, dividend: 15, growth: 0, bond: 20 },
    voice: { open: ['まず守りから確認します。', '慎重に見ていきます。', '安全側でお答えします。'], close: ['急ぐ必要はありません。足元を固めてからにしましょう。', '大きく負けないことを優先してください。'] } },
  { id: 'growth', name: '鷹野 迅', title: '成長株重視型', field: '成長企業への投資', motto: '伸びる会社に、時間を味方につけて乗る', style: '売上の伸びと利益率を重視。値動きの大きさは受け入れ、資金の置きっぱなしを嫌う', hue: 150,
    w: W(0.8, 0.9, 1.5, 0.9, 1.1, 1, 0.9, 0.8, 1.1), mix: { cash: 10, index: 30, dividend: 5, growth: 50, bond: 5 },
    voice: { open: ['攻めの視点でお答えします。', '伸ばす方向で考えます。', '機会の面から見ます。'], close: ['値動きは大きくなります。耐えられる額で進めてください。', '時間を味方にできる額だけを投じましょう。'] } },
  { id: 'income', name: '御園 佳乃', title: '高配当重視型', field: '配当・分配金の設計', motto: '毎月入ってくるお金を、少しずつ太くする', style: '配当利回りと減配の起こりにくさを重視。受け取る配当を生活費と比べて考える', hue: 28,
    w: W(1, 1.1, 1.1, 1, 0.8, 1.1, 0.9, 1.6, 1.1), mix: { cash: 15, index: 20, dividend: 50, growth: 5, bond: 10 },
    voice: { open: ['受け取るお金の面からお答えします。', '配当の視点で見ます。', '収入の柱として考えます。'], close: ['利回りの高さだけで選ばないでください。', '配当は約束ではありません。分散して受け取りましょう。'] } },
  { id: 'index', name: '白石 悠', title: 'インデックス投資型', field: '積立・分散投資', motto: '市場全体を、淡々と、長く', style: '個別の銘柄選びより、広く分散したファンドの積立を勧める。手数料と継続を重視', hue: 260,
    w: W(1, 1, 1.3, 1.5, 0.9, 1, 0.7, 0.9, 1), mix: { cash: 15, index: 70, dividend: 5, growth: 0, bond: 10 },
    voice: { open: ['仕組みで考えます。', '長く続ける前提でお答えします。', '分散の面から見ます。'], close: ['相場を当てにいく必要はありません。続けることが成果です。', '積立は下がったときこそ止めないのがこつです。'] } },
  { id: 'career', name: '久我 颯太', title: 'キャリア重視型', field: '収入を伸ばすキャリア設計', motto: 'いちばん利回りが高い資産は、自分の稼ぐ力', style: '資産が小さいうちは投資より給与を上げるほうが効く、という立場。転職と学習を具体的に勧める', hue: 330,
    w: W(1, 1, 0.8, 0.8, 1.7, 1, 0.8, 0.9, 1.1), mix: { cash: 25, index: 45, dividend: 10, growth: 10, bond: 10 },
    voice: { open: ['稼ぐ力の面からお答えします。', '収入を軸に考えます。', 'キャリアの視点で見ます。'], close: ['学びへの支出は、回収の見込みを確かめてからにしましょう。', '給与が上がれば、投資に回せる額も自然に増えます。'] } },
  { id: 'macro', name: '神崎 征', title: '経済分析重視型', field: '景気・金利・物価の分析', motto: '風向きを知ってから帆を張る', style: '景気の局面と金利・物価から資産配分を考える。公表された指標だけを根拠にする', hue: 185,
    w: W(1, 1.1, 1, 1, 0.9, 0.9, 1.7, 0.9, 0.9), mix: { cash: 20, index: 35, dividend: 15, growth: 15, bond: 15 },
    voice: { open: ['経済の流れからお答えします。', '景気の局面を踏まえて見ます。', '指標を根拠にお話しします。'], close: ['指標は過去の数字です。先行きを保証するものではありません。', '局面は変わります。決めつけずに配分で備えましょう。'] } },
  { id: 'risk', name: '黒川 玲', title: 'リスク管理型', field: '損失の管理・資金の持続性', motto: '最悪の場合でも続けられるか、を先に確かめる', style: '集中・借入・賭けの大きさを数字で点検。下がったときに困らない形を優先する', hue: 0,
    w: W(1.3, 1.5, 0.8, 1.6, 0.8, 1.6, 1.2, 0.8, 0.8), mix: { cash: 30, index: 40, dividend: 10, growth: 5, bond: 15 },
    voice: { open: ['まず危ない所を点検します。', '損失の面から確認します。', '最悪の場合を先に見ます。'], close: ['利益より先に、失ってよい額を決めてください。', '一つの出来事で計画が崩れない形にしましょう。'] } },
  { id: 'contra', name: '氷室 朔也', title: '逆張り型', field: '売られすぎた銘柄の見極め', motto: '皆が売るとき、会社の中身を見る', style: '大きく下げた銘柄のうち、業績と財務が崩れていないものを探す。理由のある下落には手を出さない', hue: 285,
    w: W(1, 1, 1.3, 1, 0.8, 1, 1.2, 0.8, 1), mix: { cash: 20, index: 25, dividend: 15, growth: 30, bond: 10 },
    voice: { open: ['下げた理由から確認します。', '値段ではなく中身で見ます。', '悲観の中身を分けて考えます。'], close: ['安いことは買う理由になりません。中身が崩れていないことが条件です。', '下げが続くこともあります。分けて買い、額を抑えてください。'] } },
  { id: 'trend', name: '速水 航', title: 'トレンド型', field: '株価の方向と市場の流れ', motto: '流れに逆らわず、崩れたら降りる', style: '上がっている銘柄・業種に乗り、流れが崩れたら早めに減らす。損を小さく切ることを重視', hue: 100,
    w: W(1, 1, 1.2, 0.9, 0.8, 1, 1.3, 0.8, 1), mix: { cash: 20, index: 35, dividend: 5, growth: 35, bond: 5 },
    voice: { open: ['値動きの方向から見ます。', '流れを確認します。', '市場の向きに沿って考えます。'], close: ['流れは突然変わります。崩れたら早めに減らしてください。', '当たり外れより、損を小さくすることが大事です。'] } },
];
export const PERSONA_MAP = Object.fromEntries(PERSONAS.map((p) => [p.id, p])) as Record<PersonaId, PersonaDef>;

export const NOTICE_KINDS: { id: NoticeKind; name: string; desc: string }[] = [
  { id: 'bankrupt', name: '破産リスク', desc: '資金が尽きるおそれが高まったとき' },
  { id: 'cash', name: '生活資金の不足', desc: '手元の現金が生活費の数か月分を下回ったとき' },
  { id: 'crash', name: '株式市場の急落', desc: '市場全体が大きく下げたとき' },
  { id: 'swing', name: '資産の大幅な増減', desc: '純資産が短期間で大きく動いたとき' },
  { id: 'earnings', name: '保有企業の業績悪化', desc: '保有株の決算が大きく悪化したとき' },
  { id: 'divcut', name: '配当の減額', desc: '保有株が減配・無配になったとき' },
  { id: 'concentration', name: '投資の集中', desc: '1銘柄・1業種に偏りすぎたとき' },
  { id: 'recession', name: '景気の変化', desc: '景気後退・危機に入ったとき' },
  { id: 'rate', name: '金利の大きな変化', desc: '政策金利が大きく動いたとき' },
  { id: 'jobloss', name: '失業', desc: '仕事を失ったとき' },
  { id: 'jobready', name: '転職条件の達成', desc: '今より給与の高い求人に応募できるようになったとき' },
  { id: 'casino', name: '娯楽での大きな損失', desc: 'カジノ・宝くじ・競馬の損失が膨らんだとき' },
  { id: 'goal', name: '目標の達成', desc: '設定した目標に届いたとき' },
  { id: 'contract', name: '契約のお知らせ', desc: '契約料の支払い・更新できなかったとき' },
  { id: 'proposal', name: '売買提案', desc: '優先度の高い売買提案が出たとき' },
  { id: 'auto', name: '自動運用の報告', desc: '自動運用で注文を実行したとき・実行できなかったとき' },
  { id: 'holdfall', name: '保有銘柄の急落', desc: '保有株が1日で大きく下げたとき' },
  { id: 'firm', name: '自分の会社の資金・赤字', desc: '会社の赤字が続いたとき・資金が尽きそうなとき' },
  { id: 'debt', name: '返済の負担', desc: '借入の返済が収入に対して重くなったとき' },
  { id: 'divpay', name: '配当金の受け取り', desc: '配当金を受け取ったとき（使い道の提案）' },
  { id: 'unlock', name: '新しい機能の解放', desc: '会社の成長やスキルで、新しい機能が使えるようになったとき' },
  { id: 'road', name: 'キャリアロードマップ', desc: '資格試験・転職の確認、自動受講の停止、ルートの変更案があるとき' },
];

export const GOAL_KINDS: { id: GoalKind; name: string; unit: string; presets?: number[] }[] = [
  { id: 'assets', name: '純資産', unit: '円', presets: [1_000_000, 10_000_000, 100_000_000] },
  { id: 'divMonth', name: '月あたりの配当金', unit: '円', presets: [10_000, 100_000, 300_000] },
  { id: 'divLife', name: '配当金だけで生活する', unit: '' },
  { id: 'salary', name: '月収（額面）', unit: '円', presets: [300_000, 500_000, 1_000_000] },
  { id: 'job', name: '特定の職業に就く', unit: '' },
  { id: 'debtFree', name: '借金を完済する', unit: '' },
  { id: 'fi', name: '経済的自立を達成する', unit: '' },
];

/** カジノの理論上の還元率（各ゲームの実際の設定値。スロットは台ごとに計算する） */
export const BJ_RTP = 0.995, BACCARAT_RTP = 0.9894, DICE_RTP = 0.99;

import type { PropKind, PropStatus } from './types';
export const PROP_KIND: Record<PropKind, { name: string; side: 'buy' | 'sell' | 'hold'; tone: 'buy' | 'sell' | 'cut' | 'take' | 'hold' }> = {
  buy: { name: '新規購入', side: 'buy', tone: 'buy' }, add: { name: '追加購入', side: 'buy', tone: 'buy' }, avgdown: { name: 'ナンピン買い', side: 'buy', tone: 'buy' },
  toIndex: { name: 'インデックスファンドへ', side: 'buy', tone: 'buy' }, toDividend: { name: '高配当へ', side: 'buy', tone: 'buy' },
  trim: { name: '一部売却', side: 'sell', tone: 'sell' }, sellall: { name: '全株売却', side: 'sell', tone: 'sell' }, rebalance: { name: 'リバランス', side: 'sell', tone: 'sell' }, raiseCash: { name: '現金比率の引き上げ', side: 'sell', tone: 'sell' },
  stoploss: { name: '損切り', side: 'sell', tone: 'cut' }, takeprofit: { name: '利益確定', side: 'sell', tone: 'take' }, hold: { name: '継続保有', side: 'hold', tone: 'hold' },
};
export const PROP_STATUS: Record<PropStatus, string> = { new: '新規提案', seen: '未対応', adopted: '採用済み', partial: '一部採用', deferred: '見送り', rejected: '拒否', expired: '有効期限切れ', withdrawn: '撤回' };
/** 比較する期間（ゲーム内の日数） */
export const EVAL_DAYS: [number, string][] = [[1, '1日後'], [7, '1週間後'], [20, '1か月後'], [60, '3か月後'], [120, '6か月後'], [240, '1年後']];
/** 成功率・回避損失の集計に使う評価期間（日） */
export const EVAL_MAIN = 20;
