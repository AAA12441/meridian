// 副業・フリーランス案件の種類。単価（円/時間）はスキルと実績（評判）で上がる
import type { SkillId } from './skills';

export interface GigType {
  id: string;
  name: string;
  /** 受注に必要なスキル（いずれも満たす） */
  skills: Partial<Record<SkillId, number>>;
  /** 基本時給（円） */
  rate: number;
  /** 1件の作業時間の範囲 */
  hours: [number, number];
  /** 伸びるスキル */
  grow: SkillId[];
  titles: string[];
}

export const GIG_TYPES: GigType[] = [
  { id: 'entry', name: 'データ入力', skills: { office: 10 }, rate: 1_100, hours: [6, 20], grow: ['office'], titles: ['アンケート結果の入力', '名刺データの整理', '商品マスタの登録'] },
  { id: 'writing', name: '記事執筆', skills: { comm: 25 }, rate: 1_500, hours: [5, 15], grow: ['comm', 'marketing'], titles: ['家計管理のコラム', '新商品の紹介記事', '業界ニュースの要約'] },
  { id: 'banner', name: 'バナー・ロゴ制作', skills: { design: 22 }, rate: 2_000, hours: [6, 18], grow: ['design'], titles: ['飲食店のロゴ', 'セール告知のバナー', 'イベントのチラシ'] },
  { id: 'translate_en', name: '英語翻訳', skills: { english: 45 }, rate: 3_000, hours: [8, 30], grow: ['english'], titles: ['製品マニュアルの翻訳', '契約書の下訳', '海外向けWebサイトの翻訳'] },
  { id: 'translate_zh', name: '中国語翻訳', skills: { chinese: 45 }, rate: 3_200, hours: [8, 30], grow: ['chinese'], titles: ['取引先への通知文', '展示会資料の翻訳', '商品説明の翻訳'] },
  { id: 'video', name: '動画編集', skills: { video: 25 }, rate: 2_200, hours: [8, 25], grow: ['video', 'design'], titles: ['配信動画のカット編集', '企業紹介動画', '短尺広告動画'] },
  { id: 'web', name: 'Webサイト制作', skills: { design: 30, prog: 20 }, rate: 3_000, hours: [20, 60], grow: ['design', 'prog'], titles: ['美容室のサイト制作', '採用ページの改修', '小売店の通販サイト'] },
  { id: 'dev', name: 'プログラム開発', skills: { prog: 40 }, rate: 4_200, hours: [20, 80], grow: ['prog', 'db'], titles: ['在庫管理ツールの開発', '業務の自動化スクリプト', '予約システムの改修'] },
  { id: 'data', name: 'データ分析', skills: { data: 40, stats: 30 }, rate: 4_800, hours: [10, 40], grow: ['data', 'stats'], titles: ['売上データの分析', '顧客アンケートの統計分析', '需要予測モデルの作成'] },
  { id: 'itc', name: 'ITコンサルティング', skills: { itbasic: 55, negotiation: 35 }, rate: 7_000, hours: [10, 40], grow: ['pm', 'negotiation'], titles: ['クラウド移行の相談', '社内システム選定の支援', 'セキュリティ診断の助言'] },
  { id: 'mgmtc', name: '経営コンサルティング', skills: { mgmt: 55, corpfin: 40 }, rate: 9_500, hours: [15, 50], grow: ['mgmt', 'corpfin'], titles: ['中小企業の事業計画づくり', '新規出店の採算評価', '資金繰りの改善'] },
  { id: 'tutor', name: 'オンライン講師', skills: { comm: 35 }, rate: 2_800, hours: [6, 24], grow: ['comm', 'leadership'], titles: ['社会人向け勉強会の講師', '資格試験の個別指導', '中高生の家庭教師'] },
  { id: 'estate', name: '不動産管理代行', skills: { realestate: 35 }, rate: 2_600, hours: [8, 24], grow: ['realestate', 'service'], titles: ['空室の内見対応', '入居者募集の代行', '修繕の手配'] },
  { id: 'logi', name: '物流改善支援', skills: { logistics: 45, inventory: 35 }, rate: 5_000, hours: [12, 40], grow: ['logistics', 'inventory'], titles: ['倉庫レイアウトの見直し', '配送ルートの最適化', '在庫回転の改善'] },
  { id: 'acct', name: '記帳・決算代行', skills: { accounting: 40 }, rate: 3_200, hours: [8, 30], grow: ['accounting', 'office'], titles: ['個人事業主の帳簿づけ', '小規模法人の決算書作成', '経費精算の整理'] },
];
export const GIG_MAP = Object.fromEntries(GIG_TYPES.map((g) => [g.id, g]));
export const CLIENTS = ['株式会社みなと商会', '浪華デザイン工房', '蒼都ベーカリー', 'ひだまり整骨院', 'グリーンリーフ不動産', '白鷺トレーディング', 'こはく書店', 'あおば学習塾', 'ミライ物産', '湊川ロジスティクス', '星空キャンプ場', 'オリーブ歯科', '子午線スポーツ', 'さくら税務会計', 'ネクストテック合同会社'];
