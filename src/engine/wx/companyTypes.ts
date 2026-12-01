// 架空企業のプロフィール（静的データ）。動的な株価・業績は GameState.companies 側にある。
import type { SectorId } from '../types';
import type { CountryId, IndustryId } from './types';

/** ロゴの指定（SVGを手続き的に描く） */
export interface LogoSpec {
  /** 図形の種類 0..15（0=円環, 1=菱形, 2=三角の重なり, 3=稲妻, 4=葉, 5=六角, 6=波, 7=歯車, 8=星, 9=積層, 10=矢印, 11=眼, 12=山, 13=回路, 14=雫, 15=半月） */
  mark: number;
  /** 主色・副色（#rrggbb） */
  c1: string;
  c2: string;
}

export interface CompanyProfile {
  /** 配当方針の上書き（既定は業種・国から決める）。streak は開始前の架空の連続増配年数 */
  dv?: { pol?: import('../dividends').DivPolicy; freq?: import('../dividends').DivFreq; streak?: number; m0?: number };
  cty: CountryId;
  ind: IndustryId;
  founded: number;          // 創業年（架空の暦。1800〜2025の範囲で現実的に）
  ceo: string;              // 架空の人物名（国の文化に合った名前）
  hq: string;               // 本社所在都市（countries.ts の cities か首都）
  products: string[];       // 主力製品（オリジナルの製品名、2〜4個）
  segments: [string, number][];        // 事業別売上構成（%、合計100）
  regions: [CountryId | 'other', number][]; // 地域別売上（%、合計100）
  customers: string[];      // 主要取引先（他社のティッカー）
  suppliers: string[];      // 主要仕入先（ティッカー）
  competitors: string[];    // 競合（ティッカー）
  rnd: number;              // 研究開発費（売上比、0..0.4）
  share: number;            // 市場シェア（%、所属産業の世界シェア）
  brand: number;            // ブランド力 1..5
  tech: number;             // 技術力 1..5
  moat: string;             // 競争優位性（1文）
  logo: LogoSpec;
}

/** 海外企業の初期データ */
export interface CompanySeed extends CompanyProfile {
  ticker: string;           // 英大文字3〜5文字。既存ティッカーと重複しないこと
  name: string;             // 架空の企業名（カタカナまたは漢字、実在企業と混同しないもの）
  desc: string;             // 事業内容（1〜2文）
  sector: SectorId;         // 株式市場のセクター（値動きのパラメータ）
  price: number;            // 初期株価（現地通貨建て）
  rev: number;              // 年間売上高（億円換算）
  margin: number;           // 営業利益率（-0.9..0.6）
  growth: number;           // 売上成長率（年率、-0.1..0.8）
  div: number;              // 配当利回り（0..0.08）
  health: number;           // 財務健全性 1..5
}
