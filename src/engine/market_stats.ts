// 現実の株式市場の統計（v19）。株価モデル（market.ts）の目標値と、検証（tests/market_real.test.ts）の比較に使う。
// ・ここにあるのは公開されている統計の「値」だけ。株価の時系列そのものは保存していない。
// ・est: true は推定（日次データからの計算ではなく、近い市場の統計や公開値からの逆算）。
// ・日次の値は「1取引日」あたり。ゲームの1日＝1取引日、1年＝240日（現実は約252日）。年率は240日で換算する。

export interface Src { id: string; name: string; url: string; period: string; note?: string }
/** 出典（期間・方法） */
export const SOURCES: Src[] = [
  { id: 'crest', name: 'Crestmont Research「Stock Yo-Yo」', url: 'https://www.crestmontresearch.com/docs/Stock-Yo-Yo.pdf', period: 'S&P500 1951–2024 日次', note: '上昇日・下落日の割合（年代別・強気/弱気の長期局面別）' },
  { id: 'spdji', name: 'S&P Dow Jones Indices（Indexology）', url: 'https://www.indexologyblog.com/?p=4149', period: 'S&P500 1928– 日次', note: '上昇日の平均+0.745%、下落日の平均-0.789%' },
  { id: 'dorsey', name: 'Nasdaq Dorsey Wright「SPX Volatility Study」', url: 'https://dorseywright.nasdaq.com/research/bigwire/2026/02/24/02-24-2026/spx-volatility-study-update', period: 'S&P500 1987/4–2025', note: '±1%以上動いた日は年平均で取引日の約26%' },
  { id: 'vanguard', name: 'Vanguard（S&P500日次リターン）', url: 'https://corporate.vanguard.com/etc.clientlibs/corporatesite/clientlibs/clientlib-site/resources/dwcharts/LFRwD.htm', period: 'S&P500 1980–2024 日次', note: '最良の20日のうち10日は年間マイナスの年、最悪の20日のうち11日はプラスの年' },
  { id: 'tasty', name: 'tastylive（SPXの大きな値動きの連続）', url: 'https://tastylive.com/news-insights/understanding-significant-market-moves-risks-opportunities', period: 'S&P500 約20年', note: '±1%未満の日はほぼ独立、それ以上の値動きは続きやすい（変動率の集中）' },
  { id: 'bespoke', name: 'Bespoke Investment Group（強気・弱気相場）', url: 'https://www.aol.com/finance/heres-exactly-long-average-p-230000799.html', period: 'S&P500 1929–2023', note: '強気相場の平均1,011日、弱気相場の平均286日（暦日）、強気相場の平均上昇+114%' },
  { id: 'djmd', name: 'Dow Jones Market Data（弱気相場の下落幅）', url: 'https://www.kiplinger.com/slideshow/investing/t052-s001-8-facts-you-need-to-know-about-bear-markets/index.html', period: 'S&P500 1929–', note: '弱気相場の平均下落33.5%、中央値33.2%。S&P DJIによると平均56か月ごとに発生' },
  { id: 'years', name: 'S&P500の年間リターン（1928–）', url: 'https://www.daytrading.com/sp-500-average-percent-gain-in-up-year-vs-down-year', period: 'S&P500 1928–', note: '上昇した年は約72%、平均+20%。下落した年は平均-13.5%' },
  { id: 'msci', name: 'MSCI 指数ファクトシート（ACWI・新興国・インド・韓国など）', url: 'https://www.msci.com/indexes', period: '10年（2016–2026）・設定来', note: '年率の標準偏差（月次）・最大下落' },
  { id: 'nikkei', name: '日経「Nikkei 225 Monthly Factsheet」', url: 'https://indexes.nikkei.co.jp/en/nkave/factsheet?idx=nk225', period: '1・3・5年（2026年9月まで）', note: '年率の標準偏差 3年22.2%・5年19.8%' },
  { id: 'plab', name: 'PortfoliosLab（指数の最大下落・10年リターン）', url: 'https://portfolioslab.com/symbol/^GSPC', period: '各指数の取得可能期間', note: 'S&P500・NASDAQ100・ハンセン・SENSEX・DAX・FTSE100・日経平均' },
  { id: 'damo_ind', name: 'Damodaran「Standard Deviations by Sector (US)」「Betas」', url: 'https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/optvar.html', period: '2026年1月（直近2年の週次）', note: '業界ごとの個別株の標準偏差（単純平均）とベータ。5,994社' },
  { id: 'damo_cap', name: 'Damodaran「Risk Measures by Market Cap Class (US)」', url: 'https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/mktcaprisk.html', period: '2026年1月', note: '時価総額10分位ごとの株価の標準偏差の中央値（3,894社）' },
  { id: 'bessem', name: 'Bessembinder「Do Stocks Outperform Treasury Bills?」(JFE 2018)', url: 'https://econpapers.repec.org/RePEc:eee:jfinec:v:129:y:2018:i:3:p:440-457', period: 'CRSP 1926–2016（上場廃止を含む全銘柄）', note: '上場期間の中央値90か月。58%の銘柄が生涯で短期国債に負ける。上位4%が全体の富を生む' },
  { id: 'factset', name: 'FactSet「Earnings Insight」', url: 'https://insight.factset.com/market-is-punishing-negative-eps-surprises-less-than-average-for-sp-500-companies-for-q3', period: 'S&P500 5年平均（2021–2026）', note: '予想を上回る企業は5年平均で約75%。発表前後4日の株価反応：上回り+1.0%、下回り-2.3〜-3.1%。上回っても約46%が下落した四半期もある' },
  { id: 'ams', name: 'Andrade・Mitchell・Stafford (2001)、Jensen・Ruback (1983)', url: 'https://www.eventstudytools.com/mergers-acquisitions', period: '米国 1973–1998 ほか', note: '買収される企業+16〜30%、買う企業-0.7%（3日）' },
  { id: 'palmrose', name: 'Palmrose・Richardson・Scholz (2004) 決算の訂正', url: 'https://www.scribd.com/document/508886337/Palmrose-2004', period: '米国 1995–1999 403件', note: '訂正の発表2日で平均約-9%。不正を含むものほど大きい' },
  { id: 'bk', name: 'Bernanke・Kuttner (2005)', url: 'https://www.federalreserve.gov/pubs/feds/2004/200416/200416abs.html', period: '米国 1989–2002', note: '予想外の0.25%の利下げで株価指数が約+1%' },
  { id: 'buyback', name: '自社株買いの発表の事例研究（Vermaelen ほか）', url: 'https://sta.uwi.edu/conferences/financeconference/Conference%20Papers/Session%2014/Stockholder%20Wealth%20Implications%20Of%20The%20Firm%27s%20Choice%20Between%20Dividends%20And%20Stock%20Repurchases.pdf', period: '米国ほか', note: '市場での買い付けの発表で3日間に約+1〜4%（公開買付は+7〜15%）。毎年20〜30%の発表では株価が下がる' },
  { id: 'news', name: 'Heston・Sinha (2016)、Tetlock (2007)', url: 'https://www.federalreserve.gov/econresdata/feds/2016/files/2016048pap.pdf', period: '90万件の記事', note: '好材料の記事はすぐ織り込まれ、悪材料は遅れて織り込まれる' },
];

export interface IndexStat {
  name: string; /** ゲームの国 id（対応がない場合は undefined） */ cty?: string;
  annVol: number; annRet?: number; maxDD: number; upDays?: number; big1?: number; est?: string[]; src: string[];
}
/** 市場別の統計（年率・小数）。est に書いた項目は推定 */
export const INDEX_STATS: Record<string, IndexStat> = {
  sp500: { name: 'S&P500', cty: 'armelia', annVol: 0.16, annRet: 0.117, maxDD: -0.568, upDays: 0.537, big1: 0.26, est: ['annVol'], src: ['crest', 'dorsey', 'plab'] },
  ndx100: { name: 'NASDAQ100', annVol: 0.22, annRet: 0.168, maxDD: -0.829, est: ['annVol'], src: ['plab'] },
  nikkei: { name: '日経平均', cty: 'mizuho', annVol: 0.198, maxDD: -0.819, upDays: 0.52, est: ['upDays'], src: ['nikkei', 'plab'] },
  topix: { name: 'TOPIX', cty: 'mizuho', annVol: 0.17, maxDD: -0.70, est: ['annVol', 'maxDD'], src: ['nikkei'] },
  shanghai: { name: '上海総合', cty: 'huaron', annVol: 0.24, maxDD: -0.72, est: ['annVol', 'maxDD'], src: ['msci'] },
  hsi: { name: 'ハンセン', annVol: 0.22, annRet: 0.019, maxDD: -0.652, est: ['annVol'], src: ['plab'] },
  sensex: { name: 'SENSEX', cty: 'indra', annVol: 0.164, annRet: 0.110, maxDD: -0.609, src: ['plab', 'msci'] },
  kospi: { name: 'KOSPI', cty: 'hanseong', annVol: 0.21, maxDD: -0.655, src: ['msci'] },
  dax: { name: 'DAX', cty: 'eisen', annVol: 0.19, annRet: 0.094, maxDD: -0.727, est: ['annVol'], src: ['plab'] },
  ftse: { name: 'FTSE100', cty: 'albion', annVol: 0.15, maxDD: -0.366, est: ['annVol'], src: ['plab'] },
  acwi: { name: 'MSCI ACWI', annVol: 0.147, annRet: 0.1225, maxDD: -0.584, src: ['msci'] },
  em: { name: 'MSCI 新興国', annVol: 0.165, maxDD: -0.651, src: ['msci'] },
};

/** S&P500 の日次の特徴（1928–・1951–2024） */
export const DAILY = {
  upDays: 0.537, downDays: 0.463, meanUp: 0.00745, meanDown: -0.00789, big1: 0.26, src: ['crest', 'spdji', 'dorsey'],
  /** 1取引日の変動の区分（指数）。日次の標準偏差約1.0%・裾の厚い分布（自由度4のt分布）から計算した推定値。CSVを受け取ったら計算し直す */
  bucketsIndexEst: [0.0004, 0.0016, 0.0085, 0.13, 0.40, 0.003, 0.32, 0.13, 0.010, 0.0022, 0.0003],
  /** 個別株（大型〜中型。年変動約30%＝日次約1.9%）の推定 */
  bucketsStockEst: [0.0035, 0.012, 0.045, 0.27, 0.19, 0.012, 0.18, 0.24, 0.035, 0.011, 0.0025],
};

/** 強気・弱気相場（S&P500 1929–2023） */
export const CYCLE_STATS = {
  bullDays: 1011, bearDays: 286, bullGain: 1.14, bearLoss: -0.335, bearEveryMonths: 56, upYears: 0.72, upYearMean: 0.20, downYearMean: -0.135, src: ['bespoke', 'djmd', 'years'],
};

/** 業界別（Damodaran 2026年1月・米国。個別株の標準偏差の単純平均は小型株が多く高めに出るので、ゲームでは全体平均48.07%に対する比で使う） */
export const INDUSTRY_STATS: Record<string, { name: string; std: number; beta: number; firms: number; proxy: string }> = {
  infra: { name: '公共インフラ', std: 0.1496, beta: 0.24, firms: 14, proxy: 'Utility (General)' },
  food: { name: '食品', std: 0.4347, beta: 0.61, firms: 78, proxy: 'Food Processing' },
  pharma: { name: '医薬品', std: 0.7664, beta: 0.98, firms: 228, proxy: 'Drugs (Pharmaceutical)' },
  finance: { name: '金融・銀行', std: 0.2274, beta: 0.76, firms: 15, proxy: 'Bank (Money Center)' },
  realestate: { name: '不動産', std: 0.2637, beta: 0.64, firms: 190, proxy: 'R.E.I.T.' },
  energy: { name: '石油・ガス', std: 0.4222, beta: 0.72, firms: 142, proxy: 'Oil/Gas (Production and Exploration)' },
  cyber: { name: 'サイバーセキュリティ・IT', std: 0.5679, beta: 1.28, firms: 309, proxy: 'Software (System & Application)' },
  semi: { name: '半導体', std: 0.5583, beta: 1.52, firms: 66, proxy: 'Semiconductor' },
  ai: { name: 'AI・ソフトウェア', std: 0.5679, beta: 1.28, firms: 309, proxy: 'Software (System & Application)' },
  robotics: { name: 'ロボット', std: 0.7271, beta: 0.96, firms: 112, proxy: 'Electrical Equipment（ベータは Machinery）' },
  biotech: { name: 'バイオ', std: 0.7568, beta: 1.14, firms: 496, proxy: 'Drugs (Biotechnology)' },
  space: { name: '宇宙', std: 0.4645, beta: 0.95, firms: 79, proxy: 'Aerospace/Defense（宇宙の新興企業はより高い：推定）' },
  startup: { name: '新興企業', std: 0.6127, beta: 0.87, firms: 393, proxy: '時価総額 下から2番目の10分位' },
  auto: { name: '自動車', std: 0.6183, beta: 1.46, firms: 33, proxy: 'Auto & Truck' },
  industrial: { name: '資本財', std: 0.4503, beta: 0.96, firms: 105, proxy: 'Machinery' },
  consumer: { name: '小売・レジャー', std: 0.4334, beta: 0.81, firms: 23, proxy: 'Retail (General)' },
  materials: { name: '鉱業・素材', std: 0.7756, beta: 1.04, firms: 73, proxy: 'Metals & Mining' },
  logistics: { name: '物流・航空', std: 0.3813, beta: 0.86, firms: 19, proxy: 'Transportation（航空は59.0%・ベータ1.19）' },
  telecom: { name: '通信', std: 0.6029, beta: 0.63, firms: 39, proxy: 'Telecom. Services' },
  renewable: { name: '再生可能エネルギー', std: 0.6514, beta: 0.86, firms: 15, proxy: 'Green & Renewable Energy' },
  total: { name: '全体', std: 0.4807, beta: 0.91, firms: 5994, proxy: 'Total Market' },
};

/** 時価総額の10分位（上が最大）ごとの株価の標準偏差の中央値（Damodaran 2026年1月） */
export const SIZE_VOL = [0.2412, 0.2770, 0.3126, 0.3728, 0.4256, 0.4331, 0.5449, 0.5286, 0.6127, 0.5737];

/** 個別株の一生（Bessembinder 2018。上場廃止を含む全銘柄） */
export const LIFETIME = { medianListedMonths: 90, failVsBills: 0.58, wealthTop: 0.04, src: ['bessem'] };

/** イベントへの株価の反応（発表の前後数日の超過リターン）。[平均, ばらつき（標準偏差）] */
export const EVENT_REACTION = {
  earningsBeatShare: 0.75, earningsBeat: [0.010, 0.05], earningsMiss: [-0.026, 0.06],
  mnaTarget: [0.20, 0.10], mnaAcquirer: [-0.007, 0.04], restatement: [-0.09, 0.08],
  buyback: [0.02, 0.03], buybackNegShare: 0.25, divCutEst: [-0.04, 0.04], divRaiseEst: [0.01, 0.02],
  rateSurprise25bp: 0.01,
  src: ['factset', 'ams', 'palmrose', 'buyback', 'bk'],
};
