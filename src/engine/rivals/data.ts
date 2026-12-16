// 主要ライバル30人（全員架空の人物）と、性格・スタイル・話し方の定義。
// 名前・経歴は架空。国籍だけ実在の国（ISO）を使う（国は実在・企業は架空の方針に合わせる）
import type { SectorId } from '../types';
import type { Abil, Factor, Style, Tier, Voice } from './types';

export interface RivalDef {
  no: number; nm: string; age: number; nat: string; tier: Tier; job: string; title: string;
  /** 初期の純資産（円） */
  nw: number;
  pers: string[]; style: Style; voice: Voice; fav: SectorId[]; weak: string;
  prof: string; bio: string; goal: string;
  ab: Partial<Abil>;
  /** 女性の似顔絵 */
  f?: boolean;
  /** 特徴（画面の説明） */
  feat?: string;
}

export const RIVAL_DEFS: RivalDef[] = [
  // ======== 指定の10人 ========
  { no: 1, nm: '神崎 蓮', age: 26, nat: 'JP', tier: 'young', job: '若手起業家', title: 'AIスタートアップ創業準備中', nw: 1_200_000,
    pers: ['野心家', '負けず嫌い'], style: 'business', voice: 'energetic', fav: ['ai', 'telecom', 'cyber'], weak: '過剰な借入',
    prof: '大学でAIを学び、受託開発で貯めた資金で起業を目指す。プレイヤーと同じ時期に事業を始めるライバル。',
    bio: '地方の工業高校から奨学金で情報系の大学へ。在学中に作った翻訳ツールが小さく話題になった。', goal: '自分の会社を上場させ、業界の頂点に立つ',
    ab: { inv: 48, mgmt: 62, nego: 58, info: 60, risk: 82, judge: 52, pat: 35, amb: 95, cred: 40, soc: 64 }, feat: 'プレイヤーと同時期に起業するライバル' },
  { no: 2, nm: '白石 美咲', age: 29, nat: 'JP', tier: 'indiv', job: '会社員（不動産投資家志望）', title: '不動産投資を目指す会社員', nw: 3_000_000, f: true,
    pers: ['冷静', '計画的'], style: 'estate', voice: 'polite', fav: ['realestate', 'industrial'], weak: '金利上昇',
    prof: '建設会社の経理部で働きながら、給与と貯蓄で最初の収益物件を目指している。',
    bio: '家計簿を10年以上つけている。返済比率と利回りの表を作るのが趣味。', goal: '家賃収入だけで暮らせるようになる',
    ab: { inv: 55, mgmt: 50, nego: 52, info: 66, risk: 35, judge: 70, pat: 80, amb: 55, cred: 72, soc: 50 } },
  { no: 3, nm: '橘 悠斗', age: 23, nat: 'JP', tier: 'rookie', job: '個人投資家', title: '成長株に賭ける若手投資家', nw: 900_000,
    pers: ['大胆', '楽観的'], style: 'growth', voice: 'casual', fav: ['semi', 'ai'], weak: 'バブル崩壊',
    prof: 'アルバイト代を半導体とAIの銘柄に集中投資している。「次の10倍株」を探すのが口ぐせ。',
    bio: '高校時代に始めた少額投資で一度大きく勝ち、それ以来の強気。', goal: '20代で資産1億円',
    ab: { inv: 52, mgmt: 30, nego: 40, info: 55, risk: 92, judge: 40, pat: 25, amb: 80, cred: 35, soc: 62 } },
  { no: 4, nm: '高橋 誠', age: 35, nat: 'JP', tier: 'rookie', job: '会社員', title: 'こつこつ積み立てる会社員', nw: 1_500_000,
    pers: ['慎重', '堅実'], style: 'income', voice: 'gentle', fav: ['infra', 'food', 'telecom'], weak: '急成長相場に乗り遅れる',
    prof: '配当株と積立投資を長く続けている会社員。派手さはないが、暴落でも売らない。',
    bio: '父親の事業の失敗を見て育ち、借金を極端に嫌う。', goal: '配当で年100万円',
    ab: { inv: 58, mgmt: 40, nego: 42, info: 50, risk: 25, judge: 68, pat: 92, amb: 35, cred: 78, soc: 48 } },
  { no: 5, nm: '藤原 莉奈', age: 25, nat: 'JP', tier: 'rookie', job: '個人事業主', title: 'キッチンカーのオーナー', nw: 800_000, f: true,
    pers: ['社交的', '努力家'], style: 'business', voice: 'energetic', fav: ['consumer', 'food'], weak: '急激な事業拡大',
    prof: 'キッチンカーで弁当を売る個人事業主。常連客を増やし、いつか店舗と会社を持ちたい。',
    bio: '飲食店のアルバイトから独立。SNSでの発信が得意。', goal: '自分の店をチェーンにする',
    ab: { inv: 35, mgmt: 60, nego: 62, info: 48, risk: 60, judge: 50, pat: 70, amb: 75, cred: 55, soc: 90 } },
  { no: 6, nm: '黒川 修司', age: 48, nat: 'JP', tier: 'large', job: '企業買収投資家', title: '黒川キャピタル代表', nw: 8_000_000_000,
    pers: ['冷徹', '合理的'], style: 'value', voice: 'cool', fav: ['industrial', 'consumer', 'materials'], weak: '買収先の経営再建の失敗',
    prof: '割安な会社や経営不振の会社を買い取り、立て直して売る。プレイヤーの会社にも買収を持ちかける。',
    bio: '外資系の投資銀行を経て独立。交渉の場で笑ったところを見た者はいない。', goal: '国内最大の再生ファンドを作る',
    ab: { inv: 80, mgmt: 70, nego: 92, info: 85, risk: 62, judge: 86, pat: 70, amb: 85, cred: 70, soc: 40 }, feat: 'プレイヤーの会社に買収を提案する' },
  { no: 7, nm: '九条 麗華', age: 42, nat: 'JP', tier: 'large', job: '高級不動産会社経営者', title: '九条エステート社長', nw: 25_000_000_000, f: true,
    pers: ['高圧的', '戦略的'], style: 'estate', voice: 'haughty', fav: ['realestate', 'consumer'], weak: '不動産不況',
    prof: '都心の再開発と高級物件を手がける不動産会社を率いる。勝つためなら手段を選ばない。',
    bio: '創業家の三代目。父の代の不良債権を整理して会社を立て直した。', goal: '都心の景色を自分の手で変える',
    ab: { inv: 70, mgmt: 82, nego: 85, info: 72, risk: 70, judge: 74, pat: 60, amb: 90, cred: 75, soc: 55 } },
  { no: 8, nm: '天城 蒼', age: 32, nat: 'JP', tier: 'vc', job: 'ベンチャーキャピタリスト', title: '天城ベンチャーズ代表', nw: 3_000_000_000,
    pers: ['直感的', '挑戦的'], style: 'venture', voice: 'casual', fav: ['ai', 'biotech', 'space'], weak: '投資先の連続倒産',
    prof: '未上場の会社に分散して出資する。直感で人を見て、若い起業家を応援するのが好き。',
    bio: '自分の会社を売却した資金でファンドを始めた。', goal: '100社に投資して、世界を変える1社を見つける',
    ab: { inv: 72, mgmt: 60, nego: 70, info: 75, risk: 85, judge: 62, pat: 66, amb: 78, cred: 62, soc: 85 } },
  { no: 9, nm: 'エリック・モーガン', age: 54, nat: 'US', tier: 'foreign', job: '海外ファンド経営者', title: 'モーガン・グローバル会長', nw: 150_000_000_000,
    pers: ['合理的', '競争的'], style: 'macro', voice: 'foreign', fav: ['finance', 'energy', 'telecom'], weak: '世界同時不況',
    prof: '世界中の株式・債券・通貨に分散投資する大型ファンドの経営者。大型買収にも積極的。',
    bio: '債券トレーダーとして財を成した。日本市場の割安株に長く注目している。', goal: '世界一の資産運用会社',
    ab: { inv: 85, mgmt: 75, nego: 82, info: 90, risk: 60, judge: 84, pat: 72, amb: 88, cred: 80, soc: 60 } },
  { no: 10, nm: '東雲 宗一郎', age: 68, nat: 'JP', tier: 'zaibatsu', job: '巨大財閥会長', title: '東雲グループ会長', nw: 800_000_000_000,
    pers: ['威厳', '長期志向'], style: 'macro', voice: 'elder', fav: ['finance', 'energy', 'infra', 'materials'], weak: '巨大組織の経営効率',
    prof: '金融・資源・インフラを中核とする財閥の会長。百年先を見て投資する、長い目で見た最終的なライバル。',
    bio: '戦後に祖父が興した商会を、半世紀かけて国内有数の企業集団に育てた。', goal: '次の世代に強い東雲を残す',
    ab: { inv: 78, mgmt: 80, nego: 80, info: 82, risk: 40, judge: 88, pat: 95, amb: 70, cred: 92, soc: 60 }, feat: '長期的な最終ライバル候補' },
  // ======== 駆け出しの投資家（残り3人） ========
  { no: 11, nm: '森 拓海', age: 21, nat: 'JP', tier: 'rookie', job: '大学生', title: '値動きを追う学生トレーダー', nw: 650_000,
    pers: ['好奇心旺盛', 'せっかち'], style: 'momentum', voice: 'casual', fav: ['ai', 'startup', 'space'], weak: '情報に振り回される',
    prof: '授業の合間にチャートを見ている大学生。話題の銘柄にすぐ飛びつく。', bio: '投資サークルの代表。', goal: '卒業までに資産を倍にする',
    ab: { inv: 42, mgmt: 25, nego: 35, info: 58, risk: 78, judge: 35, pat: 20, amb: 70, cred: 30, soc: 70 } },
  { no: 12, nm: '小野寺 葵', age: 27, nat: 'JP', tier: 'rookie', job: '看護師', title: '夜勤明けの積立投資家', nw: 2_000_000, f: true,
    pers: ['穏やか', '慎重'], style: 'index', voice: 'gentle', fav: ['pharma', 'food'], weak: '慎重すぎて動けない',
    prof: '指数に連動するファンドを毎月積み立てている。値動きはほとんど見ない。', bio: '病院の先輩に勧められて積立を始めた。', goal: '老後の不安をなくす',
    ab: { inv: 50, mgmt: 35, nego: 38, info: 40, risk: 30, judge: 64, pat: 90, amb: 30, cred: 70, soc: 60 } },
  { no: 13, nm: '王 小龍', age: 24, nat: 'CN', tier: 'rookie', job: '留学生', title: '起業を目指す留学生', nw: 1_100_000,
    pers: ['勤勉', '負けず嫌い'], style: 'growth', voice: 'polite', fav: ['semi', 'telecom', 'robotics'], weak: '為替の変動',
    prof: '工学を学ぶ留学生。半導体の勉強会を主宰し、いつか日中をつなぐ会社を作りたい。', bio: '奨学金とアルバイトで生活している。', goal: '卒業後に起業する',
    ab: { inv: 50, mgmt: 52, nego: 55, info: 62, risk: 60, judge: 58, pat: 70, amb: 85, cred: 50, soc: 55 } },
  // ======== 個人投資家（残り4人） ========
  { no: 14, nm: '佐伯 健吾', age: 41, nat: 'JP', tier: 'indiv', job: '個人投資家（元証券会社）', title: '逆張りの元証券マン', nw: 18_000_000,
    pers: ['皮肉屋', '冷静'], style: 'contra', voice: 'cool', fav: ['finance', 'materials', 'energy'], weak: '逆張りが早すぎる',
    prof: '証券会社を辞めて専業になった。みんなが売るときに買うのが信条。', bio: '金融危機の大暴落で買い向かい、資産を築いた。', goal: '次の暴落で一生分を稼ぐ',
    ab: { inv: 70, mgmt: 40, nego: 55, info: 72, risk: 70, judge: 72, pat: 75, amb: 60, cred: 58, soc: 38 } },
  { no: 15, nm: '山吹 ことね', age: 33, nat: 'JP', tier: 'indiv', job: '配当投資ブロガー', title: '配当で暮らすブロガー', nw: 9_000_000, f: true,
    pers: ['几帳面', '社交的'], style: 'income', voice: 'polite', fav: ['infra', 'telecom', 'food', 'finance'], weak: '減配',
    prof: '高配当株の記録を毎月公開している人気ブロガー。読者との交流も多い。', bio: '会社を辞めて配当と広告収入で暮らす。', goal: '月の配当30万円',
    ab: { inv: 60, mgmt: 45, nego: 50, info: 65, risk: 35, judge: 62, pat: 85, amb: 50, cred: 68, soc: 85 } },
  { no: 16, nm: '鬼塚 剛', age: 45, nat: 'JP', tier: 'indiv', job: 'デイトレーダー', title: '勢いに乗る短期売買の名手', nw: 25_000_000,
    pers: ['豪快', '短気'], style: 'momentum', voice: 'rough', fav: ['semi', 'space', 'biotech', 'startup'], weak: '売買のしすぎ',
    prof: '上がっている銘柄に乗り、すぐ降りる。手数料と気の短さが課題。', bio: '元は運送会社の運転手。', goal: '相場で名を残す',
    ab: { inv: 62, mgmt: 30, nego: 45, info: 60, risk: 88, judge: 55, pat: 15, amb: 78, cred: 40, soc: 50 } },
  { no: 17, nm: 'ラジ・パテル', age: 38, nat: 'IN', tier: 'indiv', job: 'ITエンジニア', title: '技術株に詳しいエンジニア投資家', nw: 12_000_000,
    pers: ['論理的', '温厚'], style: 'growth', voice: 'polite', fav: ['ai', 'cyber', 'telecom'], weak: '割高な株を持ち続ける',
    prof: '日本のIT企業で働くエンジニア。技術の目利きで成長株を選ぶ。', bio: '10年前に来日。週末は投資の勉強会を開く。', goal: '家族のために資産を築く',
    ab: { inv: 64, mgmt: 50, nego: 48, info: 70, risk: 62, judge: 66, pat: 70, amb: 55, cred: 66, soc: 60 } },
  // ======== 若手起業家（残り3人） ========
  { no: 18, nm: '早乙女 カイ', age: 28, nat: 'JP', tier: 'young', job: '起業家', title: 'D2Cブランドの創業者', nw: 20_000_000,
    pers: ['派手', '行動派'], style: 'business', voice: 'energetic', fav: ['consumer', 'food'], weak: '広告費の使いすぎ',
    prof: 'ネット直販の服飾ブランドを経営。SNSでの宣伝が得意。', bio: '大学を中退して起業。2社目。', goal: '海外に店を出す',
    ab: { inv: 45, mgmt: 64, nego: 66, info: 58, risk: 76, judge: 50, pat: 40, amb: 88, cred: 48, soc: 88 } },
  { no: 19, nm: '一ノ瀬 遥', age: 30, nat: 'JP', tier: 'young', job: '起業家', title: 'フィンテック企業の創業者', nw: 35_000_000, f: true,
    pers: ['理知的', '慎重'], style: 'business', voice: 'cool', fav: ['finance', 'cyber'], weak: '規制の変化',
    prof: '中小企業向けの決済の会社を経営。黒字を重視する手堅い経営者。', bio: '銀行のシステム部門から独立。', goal: '日本の中小企業の資金繰りを変える',
    ab: { inv: 60, mgmt: 74, nego: 60, info: 70, risk: 45, judge: 76, pat: 72, amb: 70, cred: 72, soc: 52 } },
  { no: 20, nm: '大河内 翔', age: 27, nat: 'JP', tier: 'young', job: '起業家', title: '小型ロケットの開発者', nw: 8_000_000,
    pers: ['熱血', '夢想家'], style: 'business', voice: 'energetic', fav: ['space', 'robotics'], weak: '資金繰り',
    prof: '小型ロケットを作る会社を立ち上げた。技術は確かだが資金がいつも足りない。', bio: '大学の宇宙工学研究室の出身。', goal: '自分のロケットで衛星を打ち上げる',
    ab: { inv: 38, mgmt: 52, nego: 50, info: 55, risk: 90, judge: 45, pat: 80, amb: 95, cred: 45, soc: 60 } },
  // ======== 不動産投資家（3人） ========
  { no: 21, nm: '有馬 静香', age: 52, nat: 'JP', tier: 'estate', job: '大家', title: '郊外のアパート経営者', nw: 120_000_000, f: true,
    pers: ['温和', '堅実'], style: 'estate', voice: 'gentle', fav: ['realestate'], weak: '建物の老朽化',
    prof: '親から継いだアパートを少しずつ増やしてきた大家。入居者との関係を大切にする。', bio: '元は小学校の先生。', goal: '空室ゼロの物件を子どもに残す',
    ab: { inv: 50, mgmt: 60, nego: 55, info: 50, risk: 30, judge: 66, pat: 88, amb: 30, cred: 80, soc: 75 } },
  { no: 22, nm: '権田 豪', age: 58, nat: 'JP', tier: 'estate', job: '不動産会社社長', title: '権田不動産 社長', nw: 420_000_000,
    pers: ['豪快', '義理堅い'], style: 'estate', voice: 'rough', fav: ['realestate', 'logistics'], weak: '借入に頼った拡大',
    prof: '借入を使って倉庫とビルを次々に買う。義理と人情の人。', bio: '一代で地域の不動産会社を育てた。', goal: '地域で一番の不動産会社',
    ab: { inv: 55, mgmt: 66, nego: 75, info: 58, risk: 72, judge: 55, pat: 60, amb: 70, cred: 64, soc: 78 } },
  { no: 23, nm: 'リー・メイリン', age: 36, nat: 'SG', tier: 'estate', job: '不動産ファンド運用者', title: 'アジア不動産ファンドの運用者', nw: 250_000_000, f: true,
    pers: ['冷静', '国際派'], style: 'estate', voice: 'foreign', fav: ['realestate', 'finance'], weak: '為替と金利の同時上昇',
    prof: 'アジアの都市の物件に投資するファンドの運用者。日本の物件の利回りに注目している。', bio: '国際金融の街で育った。', goal: 'アジア一の不動産ファンド',
    ab: { inv: 70, mgmt: 64, nego: 72, info: 80, risk: 50, judge: 74, pat: 66, amb: 70, cred: 74, soc: 62 } },
  // ======== 中堅企業の経営者（3人） ========
  { no: 24, nm: '真壁 隆之', age: 50, nat: 'JP', tier: 'mid', job: '中堅企業経営者', title: '真壁精機 社長', nw: 1_800_000_000,
    pers: ['職人気質', '頑固'], style: 'business', voice: 'blunt', fav: ['industrial', 'robotics', 'semi'], weak: '技術へのこだわりで販売が遅れる',
    prof: '精密部品のメーカーを率いる二代目。品質には一切の妥協をしない。', bio: '工場の現場から叩き上げで社長に。', goal: '世界で通用する部品メーカー',
    ab: { inv: 50, mgmt: 72, nego: 55, info: 60, risk: 45, judge: 70, pat: 85, amb: 60, cred: 80, soc: 40 } },
  { no: 25, nm: '桐生 沙耶', age: 44, nat: 'JP', tier: 'mid', job: '中堅企業経営者', title: '桐生フーズ 社長', nw: 600_000_000, f: true,
    pers: ['面倒見がいい', '粘り強い'], style: 'business', voice: 'polite', fav: ['food', 'consumer'], weak: '原材料の値上がり',
    prof: '地元の弁当チェーンを経営。従業員を大切にし、人材の引き抜きには敏感。', bio: '母の惣菜店を受け継いで拡大した。', goal: '全国に店を広げる',
    ab: { inv: 48, mgmt: 76, nego: 66, info: 58, risk: 45, judge: 68, pat: 82, amb: 60, cred: 78, soc: 80 } },
  { no: 26, nm: '千石 剛志', age: 61, nat: 'JP', tier: 'mid', job: '中堅企業経営者', title: '千石運輸 会長', nw: 2_500_000_000,
    pers: ['老練', '用心深い'], style: 'business', voice: 'elder', fav: ['logistics', 'auto', 'energy'], weak: '燃料価格の高騰',
    prof: 'トラック数台から始めた物流会社を育てた。後継者選びに悩んでいる。', bio: '若いころは自分でハンドルを握った。', goal: '会社を次の世代に引き継ぐ',
    ab: { inv: 55, mgmt: 74, nego: 70, info: 62, risk: 40, judge: 72, pat: 80, amb: 45, cred: 82, soc: 66 } },
  // ======== 大手企業の経営者（残り1人） ========
  { no: 27, nm: '西條 京介', age: 39, nat: 'JP', tier: 'large', job: '大手企業経営者', title: '西條テクノロジーズ CEO', nw: 12_000_000_000,
    pers: ['自信家', '先見性'], style: 'growth', voice: 'haughty', fav: ['ai', 'telecom', 'cyber'], weak: '過大な買収',
    prof: '20代で創業したIT企業を大手に育てた。神崎蓮のような若手を見下している。', bio: '学生時代に作った検索サービスが出発点。', goal: '世界の時価総額ランキングに入る',
    ab: { inv: 72, mgmt: 80, nego: 74, info: 78, risk: 70, judge: 70, pat: 55, amb: 92, cred: 70, soc: 55 } },
  // ======== ベンチャー投資家（残り1人） ========
  { no: 28, nm: 'アナ・シルヴァ', age: 41, nat: 'BR', tier: 'vc', job: 'ベンチャーキャピタリスト', title: 'シルヴァ・ベンチャーズ代表', nw: 6_000_000_000, f: true,
    pers: ['分析的', '粘り強い'], style: 'venture', voice: 'foreign', fav: ['biotech', 'ai', 'pharma'], weak: '評価額の高い案件への集中',
    prof: '医療とAIの未上場企業に投資する。データで判断する投資家で、天城とは考え方が正反対。', bio: '研究者から投資家に転身した。', goal: '難病を治す会社を育てる',
    ab: { inv: 74, mgmt: 62, nego: 68, info: 82, risk: 70, judge: 78, pat: 80, amb: 70, cred: 72, soc: 58 } },
  // ======== 海外投資家（残り1人） ========
  { no: 29, nm: 'ハンス・ベッカー', age: 63, nat: 'DE', tier: 'foreign', job: '海外投資家', title: 'ベッカー産業財団 理事長', nw: 45_000_000_000,
    pers: ['几帳面', '保守的'], style: 'value', voice: 'foreign', fav: ['industrial', 'auto', 'energy'], weak: 'エネルギー価格の急変',
    prof: '家業の機械メーカーの財団を運用する。割安で堅実な製造業の株を長く持つ。', bio: '技術者として家業に入り、のちに財団を任された。', goal: '財団の資産を減らさず次の世代へ',
    ab: { inv: 76, mgmt: 70, nego: 66, info: 74, risk: 32, judge: 82, pat: 92, amb: 40, cred: 88, soc: 46 } },
  // ======== 巨大財閥の経営者（残り1人） ========
  { no: 30, nm: '御堂 雅臣', age: 57, nat: 'JP', tier: 'zaibatsu', job: '巨大財閥の経営者', title: '御堂ホールディングス 会長', nw: 220_000_000_000,
    pers: ['野心家', '計算高い'], style: 'macro', voice: 'haughty', fav: ['energy', 'materials', 'logistics', 'realestate'], weak: '資源価格の下落',
    prof: '総合商社を中核とする企業集団の会長。東雲グループを追い抜くことに執念を燃やす。', bio: '傍流の子会社から本流に上り詰めた。', goal: '東雲を抜いて国内一の財閥になる',
    ab: { inv: 74, mgmt: 82, nego: 86, info: 80, risk: 60, judge: 76, pat: 70, amb: 92, cred: 78, soc: 52 } },
];

/** 区分の名前と初期資産の範囲（新人の生成と画面の説明に使う） */
export const TIER: Record<Tier, { name: string; lo: number; hi: number }> = {
  rookie: { name: '駆け出しの投資家', lo: 500_000, hi: 3_000_000 },
  indiv: { name: '個人投資家', lo: 3_000_000, hi: 30_000_000 },
  young: { name: '若手起業家', lo: 5_000_000, hi: 50_000_000 },
  estate: { name: '不動産投資家', lo: 30_000_000, hi: 500_000_000 },
  mid: { name: '中堅企業経営者', lo: 100_000_000, hi: 3_000_000_000 },
  large: { name: '大手企業経営者', lo: 3_000_000_000, hi: 50_000_000_000 },
  vc: { name: 'ベンチャー投資家', lo: 500_000_000, hi: 10_000_000_000 },
  foreign: { name: '海外投資家', lo: 10_000_000_000, hi: 300_000_000_000 },
  zaibatsu: { name: '巨大財閥の経営者', lo: 100_000_000_000, hi: 1_000_000_000_000 },
};

export const STYLE_NAME: Record<Style, string> = {
  value: '割安株投資', growth: '成長株投資', contra: '逆張り投資', income: '配当・長期保有', index: '指数の積立', momentum: '順張り（勢い重視）',
  estate: '不動産投資', business: '事業経営', venture: 'ベンチャー投資', macro: '世界分散・大型投資', balanced: 'バランス型',
};

/**
 * スタイルごとの評価項目の重み（合計1）。依頼の例（堅実型・成長型・逆張り型）をそのまま使い、ほかは同じ考え方で決めた
 * income＝堅実型、growth＝成長型、contra＝逆張り型
 */
export const STYLE_W: Record<Style, Partial<Record<Factor, number>>> = {
  income: { val: 0.25, hlth: 0.25, div: 0.2, safe: 0.2, gro: 0.1 },
  growth: { gro: 0.35, ind: 0.25, trend: 0.2, prof: 0.1, safe: 0.1 },
  contra: { val: 0.35, dd: 0.2, hlth: 0.25, rec: 0.2 },
  value: { val: 0.4, hlth: 0.2, prof: 0.15, div: 0.1, rec: 0.15 },
  index: { liq: 0.4, safe: 0.3, hlth: 0.3 },
  momentum: { trend: 0.45, gro: 0.2, ind: 0.15, liq: 0.2 },
  estate: { div: 0.3, hlth: 0.3, safe: 0.2, val: 0.2 },
  business: { gro: 0.3, ind: 0.3, prof: 0.2, trend: 0.2 },
  venture: { gro: 0.4, ind: 0.3, trend: 0.15, prof: 0.15 },
  macro: { cyc: 0.3, val: 0.2, liq: 0.2, hlth: 0.15, div: 0.15 },
  balanced: { val: 0.2, gro: 0.2, hlth: 0.2, div: 0.15, trend: 0.1, safe: 0.15 },
};

/** スタイルごとの資産配分の目安（株・投信・債券・不動産・事業・ベンチャー・現金） */
export const STYLE_MIX: Record<Style, { st: number; fd: number; bd: number; es: number; bz: number; vc: number; cs: number }> = {
  income: { st: 0.55, fd: 0.2, bd: 0.05, es: 0, bz: 0, vc: 0, cs: 0.2 },
  growth: { st: 0.8, fd: 0.05, bd: 0, es: 0, bz: 0, vc: 0, cs: 0.15 },
  contra: { st: 0.6, fd: 0, bd: 0.1, es: 0, bz: 0, vc: 0, cs: 0.3 },
  value: { st: 0.45, fd: 0, bd: 0.05, es: 0.05, bz: 0.35, vc: 0, cs: 0.1 },
  index: { st: 0.1, fd: 0.7, bd: 0.05, es: 0, bz: 0, vc: 0, cs: 0.15 },
  momentum: { st: 0.85, fd: 0, bd: 0, es: 0, bz: 0, vc: 0, cs: 0.15 },
  estate: { st: 0.1, fd: 0.05, bd: 0, es: 0.75, bz: 0, vc: 0, cs: 0.1 },
  business: { st: 0.1, fd: 0, bd: 0, es: 0, bz: 0.8, vc: 0, cs: 0.1 },
  venture: { st: 0.15, fd: 0.05, bd: 0.05, es: 0, bz: 0.1, vc: 0.5, cs: 0.15 },
  macro: { st: 0.3, fd: 0.05, bd: 0.15, es: 0.1, bz: 0.35, vc: 0, cs: 0.05 },
  balanced: { st: 0.4, fd: 0.2, bd: 0.1, es: 0.1, bz: 0, vc: 0, cs: 0.2 },
};

/** 新人の名前（架空の組み合わせ） */
export const SURN = ['相沢', '朝比奈', '石田', '泉', '岩城', '上野', '江口', '大沢', '岡部', '加賀', '片桐', '金森', '北条', '久我', '栗原', '小林', '桜井', '篠原', '杉本', '瀬川', '高瀬', '竹内', '辰巳', '津田', '寺島', '中条', '永井', '成瀬', '新田', '野村', '浜野', '日向', '平野', '福永', '星野', '本多', '松岡', '三浦', '水野', '宮本', '村井', '望月', '矢野', '山根', '結城', '吉岡', '若林', '渡瀬'];
export const GIVEN_M = ['蒼真', '颯太', '大和', '陽翔', '湊', '樹', '悠真', '奏', '律', '朔', '健太', '直樹', '修', '亮', '隼人', '優斗', '航', '慎吾', '誠一', '和也'];
export const GIVEN_F = ['陽菜', '結衣', '凛', '紬', '芽依', '美月', '彩花', '詩織', '千夏', '真央', '理沙', '杏', '楓', '麻衣', '玲奈', '早紀', '友香', '由佳', '夏帆', '七海'];
export const FOREIGN_NM: Record<string, string[]> = {
  US: ['ジェイク・ミラー', 'サラ・コリンズ', 'ダニエル・ブルック', 'エミリー・ハート'],
  GB: ['オリバー・グラント', 'シャーロット・ヘイズ'],
  CN: ['陳 志遠', '林 雪華', '張 偉成'],
  KR: ['パク・ジフン', 'キム・ソヨン'],
  SG: ['タン・ウェイミン', 'ン・シューリン'],
  IN: ['アルジュン・メータ', 'プリヤ・ナイル'],
  DE: ['ルーカス・ハーン', 'ミア・シュルツ'],
  FR: ['ルイ・ベルナール', 'カミーユ・ルロワ'],
  AE: ['ハリド・アル＝マンスーリ'],
  AU: ['リアム・パーカー', 'クロエ・ベネット'],
};

/** 職業ごとの月給の目安（新人・再就職） */
export const JOBS: { job: string; sal: number }[] = [
  { job: '会社員', sal: 280_000 }, { job: 'エンジニア', sal: 380_000 }, { job: '営業職', sal: 320_000 }, { job: '公務員', sal: 300_000 },
  { job: '看護師', sal: 310_000 }, { job: '経理職', sal: 300_000 }, { job: 'デザイナー', sal: 290_000 }, { job: '店長', sal: 330_000 },
];

/** 事業の名前に使う言葉（業種ごと） */
export const BIZ_WORDS: Partial<Record<SectorId, string[]>> & { _: string[] } = {
  ai: ['AIラボ', 'インテリジェンス', 'データワークス'], telecom: ['ネットワークス', 'コネクト'], cyber: ['セキュア', 'シールド'],
  semi: ['デバイス', 'シリコン'], robotics: ['ロボティクス', 'オートメーション'], space: ['スペース', 'オービット'],
  biotech: ['バイオ', 'ライフサイエンス'], pharma: ['ファーマ', 'メディカル'], food: ['フーズ', 'デリ', 'キッチン'],
  consumer: ['リテール', 'スタイル', 'マーケット'], finance: ['キャピタル', 'ペイメント', 'ファイナンス'], realestate: ['エステート', '不動産', 'プロパティ'],
  logistics: ['ロジスティクス', '運輸'], industrial: ['工業', '精機', 'エンジニアリング'], materials: ['マテリアル', '素材'], energy: ['エナジー', '資源'],
  infra: ['インフラ', '電力'], auto: ['モビリティ', 'オート'], startup: ['ラボ', 'ワークス'],
  _: ['ホールディングス', 'グループ', '商会'],
};
