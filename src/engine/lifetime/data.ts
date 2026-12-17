// 人生モードの定義（目標・時間の方針・年代のテーマ・人物の名前・趣味）。ゲーム独自の設定値
import type { Alloc, GoalId, PersonKind, PolicyId } from './types';

export interface GoalDef { id: GoalId; name: string; desc: string; cond: string[] }
export const GOALS: GoalDef[] = [
  { id: 'time', name: '自分の時間を取り戻す', desc: '働く時間を減らし、給与以外の継続的な収入で暮らす',
    cond: ['1日の労働（勤務・残業・副業）が平均4時間以下の月に', '給与を除く継続的な手取り（配当・家賃・利子・個人事業）で生活費を賄う', 'これを12か月連続で達成（借入・資産の売却代金・一時的な当選金は数えない）'] },
  { id: 'company', name: 'ゼロから会社を育てる', desc: '自分で創業した会社を黒字の会社に育てる',
    cond: ['この目標にした後に創業した会社で', '黒字（純利益がプラス）の決算を3期達成', '達成後は経営を続けるか、次の担い手に託すかを選べる'] },
  { id: 'expert', name: '専門家になる', desc: '一つの分野で学び、資格か実務を積み、後輩を育てる',
    cond: ['いちばん得意なスキルをこの目標にした時から10レベル以上伸ばす', '新しい資格を取る、または一つの分野の実務経験を2年分（480日）積む（どちらでもよい）', '後輩（部下・教室の生徒など）とのつながりを育てる（強さ60以上）'] },
  { id: 'people', name: '大切な人と暮らす', desc: '自分で選んだ人との約束を果たし、長いつながりを育てる',
    cond: ['大切な人との約束を果たす（形を変えた実現も含む）', '知り合って5年以上の人とのつながりを強さ75以上に育てる', '友人・仲間・家族のだれでもよい（独身でも達成できる）'] },
  { id: 'hobby', name: '第二の人生を楽しむ', desc: '長年の趣味や地域活動で、作品展・教室・支援の場をつくる',
    cond: ['趣味か地域活動に時間を使い続ける', '作品展・教室・地域の企画のどれかを完成させる（趣味の段階3、または地域活動の段階3）'] },
  { id: 'free', name: '自由に生きる', desc: '決まった目標を置かない。歩んだ道から印象的な出来事を振り返る',
    cond: ['達成条件はありません', '80歳の振り返りで、あなたの選択と数年後の結果を3つまで紹介します'] },
];
export const GOAL_MAP = Object.fromEntries(GOALS.map((g) => [g.id, g])) as Record<GoalId, GoalDef>;

/** 自由時間の方針（キャリアの働き方テンプレートにつなぐ） */
export interface PolicyDef { id: PolicyId; name: string; desc: string; alloc: Omit<Alloc, 'policy'>; tmpl?: string }
export const POLICIES: PolicyDef[] = [
  { id: 'career', name: 'キャリア重視', desc: '学習の時間を厚くし、交流は少しだけ', alloc: { social: 0.5, hobby: 0, local: 0 }, tmpl: 'study' },
  { id: 'indep', name: '独立準備', desc: '副業に時間を使い、仲間づくりも少し', alloc: { social: 0.5, hobby: 0, local: 0 }, tmpl: 'side' },
  { id: 'social', name: '交流重視', desc: '友人・家族・仲間と過ごす時間を多めに', alloc: { social: 1.5, hobby: 0.5, local: 0.5 }, tmpl: 'balance' },
  { id: 'leisure', name: '余暇重視', desc: '趣味と休養を中心に。疲れをためない', alloc: { social: 0.5, hobby: 1.5, local: 0.5 }, tmpl: 'rest' },
  { id: 'custom', name: '自分で配分', desc: '交流・趣味・地域活動の時間を自分で決める', alloc: { social: 1, hobby: 0.5, local: 0 } },
];
export const POLICY_MAP = Object.fromEntries(POLICIES.map((p) => [p.id, p])) as Record<PolicyId, PolicyDef>;

/** 自由時間1時間あたりの費用（基準物価・円）。月末の家計に入れる */
export const HOUR_COST = { social: 600, hobby: 400, local: 100 };
/** 生活費（キャリアの「生活費」の設定額）の内訳の割合。合計は設定額と一致させる（端数は「日用品・交通・その他」へ） */
export const BUDGET_SPLIT = { house: 0.4, food: 0.3 };
/** 同居の相手が負担する住居費の割合（話し合って決めた分。相手の資産はあなたの資産に足さない） */
export const PARTNER_SHARE = 0.35;
/** 子どもの養育費（月・基準物価。22歳まで） */
export const KID_COST = 40_000;
export const KID_YEARS = 22;
/** 短期の仕事（費用ゼロの再出発）。平日1日6時間・日払い。収入は給与より低い */
export const TEMP_WAGE = 7_000;
export const TEMP_HOURS = 6;
export const TEMP_DAYS = 60;

export const DECADES: { age: number; theme: string; worry: string }[] = [
  { age: 20, theme: '自立・学習・就職・友人', worry: '半年分の生活費を残すか、資格や開業に使うか' },
  { age: 30, theme: '専門性・独立・暮らし', worry: '昇進を受けるか、共同創業の誘いに応じるか' },
  { age: 40, theme: '事業・人脈・余暇', worry: '事業を広げるか、経営を任せて時間を取り戻すか' },
  { age: 50, theme: '第二の挑戦・育成', worry: '新しい分野に投資するか、後輩を育てるか' },
  { age: 60, theme: '働き方の変更・資産の活用', worry: '現役を続けるか、働く時間を減らして別の目標を追うか' },
  { age: 70, theme: '集大成・継承・長年の約束', worry: '会社の将来や残った時間を、だれと何に使うか' },
];
/** 0歳から始めた人生の子ども時代（年表と80歳の振り返り用） */
export const CHILD_DECADES: { age: number; theme: string; worry: string }[] = [
  { age: 0, theme: '家族・遊び・学校', worry: 'お小遣いを使うか、貯めるか' },
  { age: 10, theme: '部活・友人・進路', worry: '高校で何を学び、18歳でどの道に進むか' },
];
export const decadeOf = (age: number) => age < 20 ? CHILD_DECADES[age < 10 ? 0 : 1] : DECADES[Math.max(0, Math.min(DECADES.length - 1, Math.floor((age - 20) / 10)))];

export const KIND_NAME: Record<PersonKind, string> = { friend: '友人', colleague: '仕事仲間', mentor: '恩師', partner: 'パートナー', family: '家族', junior: '後輩', rival: 'ライバル' };

// 架空の人物の名前（実在の人物ではない）
const SEI = ['青木', '石川', '上田', '大西', '小川', '片山', '木下', '久保', '小林', '佐野', '柴田', '杉本', '高木', '竹内', '谷口', '中野', '西村', '野口', '橋本', '平田', '藤井', '松岡', '三浦', '森田', '山崎', '吉川', '若林', '和田'];
const MEI = ['葵', '明', '彩', '杏', '一樹', '悠', '楓', '和也', '健', '光', '颯', '早紀', '聡', '翔', '千尋', '剛', '直人', '菜々', '陽向', '浩', '舞', '誠', '瑞希', '湊', '優', '結衣', '涼', '玲'];
export function personName(r: () => number): string { return SEI[Math.floor(r() * SEI.length)] + ' ' + MEI[Math.floor(r() * MEI.length)]; }

export const HOBBIES: { id: string; name: string; work: string }[] = [
  { id: 'photo', name: '写真', work: '写真展' },
  { id: 'pottery', name: '陶芸', work: '作品展' },
  { id: 'music', name: '音楽', work: '演奏会' },
  { id: 'garden', name: '園芸', work: '庭の公開' },
  { id: 'cook', name: '料理', work: '料理の会' },
  { id: 'model', name: '模型づくり', work: '展示会' },
];
export const HOBBY_MAP = Object.fromEntries(HOBBIES.map((h) => [h.id, h])) as Record<string, (typeof HOBBIES)[number]>;
/** 趣味・地域活動の段階（累計時間） */
export const HOBBY_STAGE_H = [0, 120, 400, 900];
export const LOCAL_STAGE_H = [0, 80, 250, 600];
export const HOBBY_STAGE_NAME = ['はじめたばかり', '続けている', '仲間がいる', '人に見せる・教える'];
export const LOCAL_STAGE_NAME = ['参加していない', '顔見知りができた', '世話役', '地域の企画を実現'];
