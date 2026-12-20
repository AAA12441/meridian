// 国ごとの制度の組み合わせ（v41）：予算・法律・首班指名での議院の関係、拒否権と再可決、半大統領制の権限、選挙法の細部、中央銀行の独立性。
// ・一つの「民主度」から全部を決めない。表にない国は data_inst.ts の制度の特徴（P/R/S/O…）からゲーム用の既定値を作り、「推定」と表示する。
// ・資料：各行の src。確度 A＝条文・公式の説明で確かめた事実／B＝開発時の知識による制度の概要（本文の再取得はしていない）／E＝ゲームの推定。
//   基準日（at）以後の改正は反映していない。現実の制度の運用の細部（慣行・例外）は省略した点を omit に書く。
import { cbRule } from '../people/rules';
import type { DimKey, PCountry } from '../types';

export interface Src { item: string; name: string; url: string; at: string; checked: string; q: 'A' | 'B' | 'E'; note?: string }
export interface InstX {
  /** 予算：下院だけで成立できる（lo）／両院が必要（both） */
  bud: 'lo' | 'both';
  /** 通常の法律で上院が否決したとき、下院が再可決できる割合（null はできない）。delay は一定期間の後に下院の議決で成立 */
  ovr: number | null; delay?: number;
  /** 首班指名：下院の議決が優先（lo）／両院・その他 */
  pm: 'lo' | 'both' | 'pres' | 'na';
  /** 大統領の拒否権と、議会の再可決に必要な割合（両院） */
  veto: { ovr: number } | null;
  /** 半大統領制：大統領が主導する分野（慣行を含む） */
  presDom: DimKey[] | null;
  /** 上院だけの敗北で政府首班は交代しない */
  upNoResign: boolean;
  /** ドイツの2023年改正法（2025年の選挙に適用）：第二票の配分を超える小選挙区の当選は議席にならない */
  zsd?: boolean;
  /** 中央銀行の独立性（people/rules.ts の cbRule。0〜1） */
  cb: number;
  src: Src[];
  omit: string[];
  est: boolean;
}

const C = '2026-12-20';
const NOTE_B = '仕様書が挙げた出発点の資料。開発環境のネットワークの制限で本文は再取得しておらず、内容は開発時の知識による';
const X: Record<string, Partial<InstX> & { src: Src[]; omit: string[] }> = {
  JP: {
    bud: 'lo', ovr: 2 / 3, pm: 'lo', veto: null, presDom: null, upNoResign: true,
    src: [
      { item: '予算の衆議院の優越（参議院が異なる議決をし両院協議会で一致しないとき、または30日以内に議決しないとき衆議院の議決が国会の議決）', name: '日本国憲法 第60条（衆議院）', url: 'https://www.shugiin.go.jp/Internet/itdb_annai.nsf/html/statics/shiryo/dl-constitution.htm', at: '1947-05', checked: C, q: 'B', note: NOTE_B },
      { item: '法律案：参議院が異なる議決をしたとき、衆議院で出席議員の3分の2以上で再可決すれば法律となる', name: '日本国憲法 第59条', url: 'https://www.shugiin.go.jp/Internet/itdb_annai.nsf/html/statics/shiryo/dl-constitution.htm', at: '1947-05', checked: C, q: 'B', note: NOTE_B },
      { item: '内閣総理大臣の指名：両院の議決が異なり一致しないとき、または衆議院の議決後10日以内に参議院が指名しないとき衆議院の議決', name: '日本国憲法 第67条', url: 'https://www.shugiin.go.jp/Internet/itdb_annai.nsf/html/statics/shiryo/dl-constitution.htm', at: '1947-05', checked: C, q: 'B', note: NOTE_B },
      { item: '内閣不信任の可決（衆議院）→10日以内に衆議院の解散か総辞職。総選挙の後に初めて国会が召集されたとき内閣は総辞職', name: '日本国憲法 第69条・第70条', url: 'https://www.shugiin.go.jp/Internet/itdb_annai.nsf/html/statics/shiryo/dl-constitution.htm', at: '1947-05', checked: C, q: 'B', note: NOTE_B },
    ],
    omit: ['両院協議会の手続きは日数に置き換えた', '条約の承認は扱わない', '参議院の問責決議は法的な効果がないため扱わない'],
  },
  DE: {
    bud: 'lo', ovr: 0.5, pm: 'lo', veto: null, presDom: null, upNoResign: true, zsd: true,
    src: [
      { item: '連邦議会630議席。第二票（政党票）で議席を配分し、小選挙区の当選は第二票の配分で裏付けられる場合だけ議席になる（第二票カバー原則）。5%の阻止条項、小選挙区3勝の例外', name: '連邦選挙管理官「2025年連邦議会選挙の選挙制度」', url: 'https://www.bundeswahlleiterin.de/en/bundestagswahlen/2025/informationen-waehler/wahlsystem.html', at: '2025-02', checked: C, q: 'B', note: NOTE_B },
      { item: '連邦首相は連邦議会が選出（基本法第63条）。連立協定と首相の選出は別の手続き', name: '基本法（概要）', url: 'https://www.bundeswahlleiterin.de/en/bundestagswahlen/2025/informationen-waehler/wahlsystem.html', at: '2025-02', checked: C, q: 'B', note: NOTE_B },
    ],
    omit: ['連邦参議院の同意が必要な法律と異議だけの法律の区別は、連邦議会の過半数で異議を退けられる形に単純化', '州の選挙は扱わない', '小選挙区の当選の取り消しは件数だけ記録'],
  },
  US: {
    bud: 'both', ovr: null, pm: 'pres', veto: { ovr: 2 / 3 }, presDom: null, upNoResign: true,
    src: [
      { item: '立法・行政・司法の三権。大統領は法案に拒否権を持ち、議会は両院の3分の2で再可決できる。下院は2年、上院は6年（2年ごとに3分の1）、大統領は4年', name: 'USAGov「Branches of the U.S. government」', url: 'https://www.usa.gov/branches-of-government/', at: '2025', checked: C, q: 'B', note: NOTE_B },
    ],
    omit: ['上院の議事妨害（フィリバスター）は扱わない', '大統領令は行政措置として扱い、裁判所の差し止めは扱わない', '予算の継続決議は「暫定予算」として扱う'],
  },
  FR: {
    bud: 'lo', ovr: 0.5, pm: 'pres', veto: null, presDom: ['defense', 'diplo', 'sanction', 'coop', 'expCtl'], upNoResign: true,
    src: [{ item: '半大統領制：大統領が首相を任命し、国民議会を解散できる。外交・防衛は大統領が主導する慣行（保革共存のときは調整が必要）', name: '第五共和国憲法（概要）', url: 'https://www.idea.int/publications/catalogue/electoral-system-design-new-international-idea-handbook', at: '1958', checked: C, q: 'E', note: '制度の概要は開発時の知識。出典の URL は選挙制度の一般的な資料' }],
    omit: ['憲法49条3項（法案の採決なしの成立）は扱わない'],
  },
  GB: { bud: 'lo', ovr: 0.5, delay: 240, pm: 'lo', veto: null, presDom: null, upNoResign: true, src: [], omit: ['貴族院は1年の引き延ばしの後に庶民院の議決で成立する形に単純化'] },
  IT: { bud: 'both', ovr: null, pm: 'both', veto: null, presDom: null, upNoResign: false, src: [], omit: ['両院が対等（内閣は両院の信任が必要）'] },
  KR: { bud: 'lo', ovr: null, pm: 'pres', veto: { ovr: 2 / 3 }, presDom: null, upNoResign: true, src: [], omit: ['一院制。大統領の再議要求は国会の在籍過半数の出席・3分の2で再可決'] },
  BR: { bud: 'both', ovr: null, pm: 'pres', veto: { ovr: 0.5 }, presDom: null, upNoResign: true, src: [], omit: ['拒否権は両院合同の会議の絶対多数で覆る形に単純化'] },
  MX: { bud: 'lo', ovr: null, pm: 'pres', veto: { ovr: 2 / 3 }, presDom: null, upNoResign: true, src: [], omit: ['予算（歳出）は下院だけで承認'] },
  PH: { bud: 'both', ovr: null, pm: 'pres', veto: { ovr: 2 / 3 }, presDom: null, upNoResign: true, src: [], omit: [] },
  IN: { bud: 'lo', ovr: 0.5, pm: 'lo', veto: null, presDom: null, upNoResign: true, src: [], omit: ['金銭法案は下院だけ。通常の法律の不一致は両院合同の会議（単純化）'] },
  CN: {
    bud: 'lo', ovr: null, pm: 'na', veto: null, presDom: null, upNoResign: true,
    src: [{ item: '党大会で選ばれた中央委員会の第1回全体会議が総書記を選ぶ。国家主席・国務院総理は全国人民代表大会が別の日程で選ぶ', name: '新華社（2022年10月23日）', url: 'https://english.news.cn/20221023/f771b931666e4184ae33892f6aa34afd/c.html', at: '2022-10', checked: C, q: 'B', note: NOTE_B }],
    omit: ['党内の非公式な力関係はゲーム内のモデル値（架空）', '個別の選出の事例は後継の決まり方のすべてを示すものではない'],
  },
  VN: {
    bud: 'lo', ovr: null, pm: 'na', veto: null, presDom: null, upNoResign: true,
    src: [
      { item: '第14回党大会で中央委員会を選出', name: 'ベトナム政府の電子新聞（2026年1月）', url: 'https://en.baochinhphu.vn/14th-national-party-congress-elects-members-to-14th-party-central-committee-111260122192832093.htm', at: '2026-01', checked: C, q: 'B', note: NOTE_B },
      { item: '中央委員会の第1回総会で書記長を選出。国家主席・首相は国会が別に選ぶ', name: 'ベトナム政府の電子新聞（2026年1月）', url: 'https://en.baochinhphu.vn/to-lam-re-elected-as-party-general-secretary-111260123091955916.htm', at: '2026-01', checked: C, q: 'B', note: NOTE_B },
    ],
    omit: ['ゲーム内では実在の人物に方針・能力を付けない。指導部の方針は政党の路線からの推定'],
  },
};

const CACHE = new Map<string, InstX>();
/** 国の制度（表にない国は制度の特徴から作る既定値＝推定） */
export function instX(pc: Pick<PCountry, 'iso' | 'feat'>): InstX {
  const hit = CACHE.get(pc.iso);
  if (hit) return hit;
  const f = new Set(pc.feat);
  const row = X[pc.iso];
  const cb = cbRule(pc.iso, pc.feat).indep;
  const base: InstX = {
    bud: f.has('R') ? 'both' : 'lo',
    ovr: f.has('P') ? 0.5 : null,
    pm: f.has('R') ? 'pres' : f.has('P') || f.has('S') ? 'lo' : 'na',
    veto: f.has('R') ? { ovr: 2 / 3 } : null,
    presDom: f.has('S') ? ['defense', 'diplo', 'sanction'] : null,
    upNoResign: true,
    cb, src: [], omit: ['制度の細部は確認しておらず、ゲーム用の既定値'], est: true,
  };
  const out: InstX = row ? { ...base, ...row, cb, est: false, omit: row.omit.length ? row.omit : base.omit } : base;
  CACHE.set(pc.iso, out);
  return out;
}
/** 資料の一覧（画面・報告用） */
export function instSources(): { iso: string; src: Src[]; omit: string[] }[] {
  return Object.entries(X).map(([iso, r]) => ({ iso, src: r.src, omit: r.omit }));
}
/** 研究の参考（平均の値を全世界一律の係数にしない） */
export const RESEARCH_SRC: Src = { item: '景気の局面で財政乗数が変わる（遊休の生産能力があるときに大きい）という考え方だけを使い、係数はゲームの値', name: 'IMF Working Paper「Fiscal Multipliers and the State of the Economy」', url: 'https://www.imf.org/en/publications/wp/issues/2016/12/31/fiscal-multipliers-and-the-state-of-the-economy-40146', at: '2016', checked: C, q: 'B', note: NOTE_B };
