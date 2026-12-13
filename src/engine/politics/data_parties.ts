// 実在の政党の初期データ（v30）
// ・対象は政党ごとの議席を開発時に確かめられた主要国（約45か国）。それ以外の国は、ゲーム開始時に「勢力（推定）」を作る（init.ts）。
// ・議席は直近の選挙結果、または開発時の資料による現在の会派の概数。基準日と品質は国ごとに data_inst.ts の品質の列と同じ。
// ・「公開されている支持率」は、出典と日付を確かめた値だけを入れる方針で、今回は入れていない（すべて「不明」）。
//   ゲーム内の支持率は、議席・得票から作る推定値から始まり、シミュレーションで変化する（画面では「ゲーム内推定」と表示）。
// ・政策の位置（経済・社会・対外・環境・安全保障）は、公表されている綱領のおおまかな方向をもとにゲームのために単純化した設定値で、
//   政党の評価・優劣を表すものではない。どの方向の政策も、経済への効果は状況（景気・財政・市場の予想）しだいで変わる。
// ・党首などの人物名は、開始時点の情報として国家元首・政府首脳だけを持つ。ゲーム内の出来事に実在の人物を登場させない。
//
// 1行 = 1政党。列（| 区切り）：
// iso | 略号（国内で一意） | 正式名称（現地語・英語表記） | 日本語名 | 略称 | 色 | 下院の議席 | 上院の議席 | 設立年 | 位置 e,s,n,g,d | 立場 | 種別
// 位置：e 経済（-2 政府の役割を重視 … +2 市場を重視）/ s 社会（-2 改革的 … +2 伝統的）/ n 対外（-2 開放・国際協調 … +2 自国優先・保護）/ g 環境（0〜2）/ d 安全保障（-2 抑制 … +2 強化）
// 立場：g 政権の中心 / c 連立・閣外協力 / o 野党 / ? 開発時に政権の構成を確認できなかった（ゲーム開始時に連立交渉を行う）
// 種別：p 政党 / b 複数政党の合計（政党ごとの内訳を確認できなかった勢力）
export const PARTY_ROWS = `
US|DEM|Democratic Party|民主党|民主|#1F5FBF|258|53|1828|-0.6,-1.3,-0.2,1.2,0.3|o|p
US|REP|Republican Party|共和党|共和|#C8102E|177|44|1854|1.0,1.4,1.5,0.0,1.2|g|p
JP|LDP|Liberal Democratic Party|自由民主党|自民|#3CA324|316|101|1955|0.7,1.1,0.6,0.3,1.3|g|p
JP|CRA|Centrist Reform Alliance|中道改革連合|中道|#6A5ACD|49|0|2026|-0.3,-0.4,-0.3,0.8,-0.3|o|p
JP|ISHIN|Japan Innovation Party|日本維新の会|維新|#6CBB3C|36|19|2015|1.2,0.4,0.3,0.2,0.8|c|p
JP|DPFP|Democratic Party For the People|国民民主党|国民|#F8BC00|28|25|2020|0.4,0.0,0.2,0.5,0.5|o|p
JP|SANSEI|Sanseito|参政党|参政|#FF7F00|15|15|2020|0.2,1.6,1.8,0.3,1.2|o|p
JP|MIRAI|Team Mirai|チームみらい|みらい|#00B7CE|11|1|2025|0.6,-0.4,-0.5,0.7,0.0|o|p
JP|JCP|Japanese Communist Party|日本共産党|共産|#DB001C|4|7|1922|-1.8,-1.3,0.2,1.3,-1.8|o|p
JP|REIWA|Reiwa Shinsengumi|れいわ新選組|れいわ|#E4007F|1|6|2019|-1.5,-0.8,0.6,0.8,-1.0|o|p
JP|CDP|Constitutional Democratic Party|立憲民主党|立憲|#1D4F9C|0|40|2020|-0.6,-0.9,-0.3,1.0,-0.6|o|p
JP|KOMEI|Komeito|公明党|公明|#F55881|0|21|1964|-0.2,0.0,-0.4,0.6,-0.4|o|p
DE|UNION|CDU/CSU|キリスト教民主・社会同盟|CDU/CSU|#151518|208|0|1945|0.8,0.8,0.2,0.4,1.0|g|p
DE|AFD|Alternative für Deutschland|ドイツのための選択肢|AfD|#009EE0|152|0|2013|0.8,1.8,1.9,0.0,0.6|o|p
DE|SPD|Sozialdemokratische Partei Deutschlands|社会民主党|SPD|#E3000F|120|0|1863|-0.6,-0.6,-0.2,0.9,0.4|c|p
DE|GRUENE|Bündnis 90/Die Grünen|緑の党|緑|#46962B|85|0|1993|-0.4,-1.4,-1.0,2.0,0.6|o|p
DE|LINKE|Die Linke|左派党|左派|#BE3075|64|0|2007|-1.7,-1.3,0.0,1.2,-1.5|o|p
DE|SSW|Südschleswigscher Wählerverband|南シュレースヴィヒ選挙人同盟|SSW|#003C8F|1|0|1948|-0.3,-0.5,-0.5,1.0,0.0|o|p
GB|LAB|Labour Party|労働党|労働|#E4003B|411|200|1900|-0.5,-0.6,-0.3,1.1,0.6|g|p
GB|CON|Conservative Party|保守党|保守|#0087DC|121|275|1834|1.0,0.8,0.6,0.4,1.0|o|p
GB|LD|Liberal Democrats|自由民主党|自民|#FAA61A|72|78|1988|0.0,-1.0,-1.2,1.3,0.3|o|p
GB|SNP|Scottish National Party|スコットランド国民党|SNP|#C9B800|9|0|1934|-0.6,-0.8,-0.5,1.2,-0.4|o|p
GB|SF|Sinn Féin|シン・フェイン党|SF|#326760|7|0|1905|-1.0,-0.8,0.4,0.8,-1.0|o|p
GB|REFORM|Reform UK|リフォームUK|リフォーム|#12B6CF|5|0|2018|1.0,1.4,1.8,0.0,0.8|o|p
GB|DUP|Democratic Unionist Party|民主統一党|DUP|#D46A4C|5|0|1971|0.2,1.6,0.8,0.2,0.8|o|p
GB|GREEN|Green Party|緑の党|緑|#6AB023|4|0|1990|-1.4,-1.5,-0.8,2.0,-1.2|o|p
GB|PC|Plaid Cymru|プライド・カムリ|PC|#005B54|4|0|1925|-0.9,-0.9,-0.3,1.4,-0.6|o|p
GB|_OTH|Others (Northern Ireland parties etc.)|その他の政党（北アイルランドの政党・議長など）|その他|#9E9E9E|6|0|0|0,0,0,0.6,0|o|b
FR|RN|Rassemblement national|国民連合|RN|#0D378A|123|3|1972|0.0,1.6,1.9,0.3,0.6|o|p
FR|EPR|Renaissance|再生（ルネサンス）|ルネサンス|#E6B800|91|22|2016|1.0,-0.5,-0.8,0.8,0.8|g|p
FR|LFI|La France insoumise|不服従のフランス|LFI|#CC2443|71|0|2016|-1.8,-1.2,0.5,1.4,-1.2|o|p
FR|PS|Parti socialiste|社会党|PS|#ED1651|66|64|1969|-0.8,-1.0,-0.5,1.2,0.4|o|p
FR|LR|Les Républicains|共和党|LR|#0066CC|49|133|2015|1.0,1.0,0.6,0.3,1.0|c|p
FR|ECO|Les Écologistes|エコロジスト|環境|#00A000|38|16|2010|-1.2,-1.4,-0.8,2.0,-0.4|o|p
FR|MODEM|Mouvement démocrate|民主運動|MoDem|#FF9900|36|0|2007|0.3,-0.3,-1.0,0.8,0.5|c|p
FR|HOR|Horizons|オリゾン|オリゾン|#0001B8|34|18|2021|1.0,0.0,-0.6,0.6,0.8|c|p
FR|LIOT|LIOT (Libertés, indépendants, outre-mer et territoires)|自由・独立・海外・地域（会派）|LIOT|#B8B800|22|0|2018|0.0,0.0,0.0,0.7,0.0|o|p
FR|PCF|Parti communiste français|共産党（GDR会派）|PCF|#DD0000|17|18|1920|-1.8,-0.8,0.4,0.8,-1.2|o|p
FR|UDR|Union des droites pour la République|共和国のための右派連合|UDR|#1B2A4A|16|0|2024|0.8,1.4,1.5,0.2,0.8|o|p
FR|UDI|Union centriste (Sénat)|中道連合（上院会派）|UC|#00A6D6|0|56|2012|0.6,0.3,-0.8,0.6,0.6|c|p
IT|FDI|Fratelli d'Italia|イタリアの同胞|FdI|#003897|119|65|2012|0.5,1.5,1.3,0.2,1.0|g|p
IT|PD|Partito Democratico|民主党|PD|#EF1C27|69|40|2007|-0.5,-0.9,-0.6,1.1,0.5|o|p
IT|LEGA|Lega|同盟|同盟|#008000|66|29|1991|0.6,1.5,1.6,0.1,0.4|c|p
IT|M5S|Movimento 5 Stelle|五つ星運動|M5S|#E0C000|52|28|2009|-0.9,-0.3,0.3,1.2,-0.8|o|p
IT|FI|Forza Italia|フォルツァ・イタリア|FI|#0087DC|45|18|2013|1.2,0.8,0.2,0.3,0.8|c|p
IT|AZIV|Azione – Italia Viva|アツィオーネ・イタリア・ヴィーヴァ|Az-IV|#2B70B6|21|9|2022|1.0,-0.5,-0.8,0.7,0.8|o|p
IT|AVS|Alleanza Verdi e Sinistra|緑・左派同盟|AVS|#6BAE2D|12|4|2022|-1.5,-1.4,-0.6,2.0,-1.2|o|p
IT|NM|Noi Moderati|我ら穏健派|NM|#1560BD|9|2|2022|0.8,0.6,0.2,0.3,0.8|c|p
CA|LPC|Liberal Party of Canada|自由党|自由|#D71920|169|0|1867|-0.2,-0.9,-0.8,1.2,0.6|g|p
CA|CPC|Conservative Party of Canada|保守党|保守|#1A4782|144|12|2003|1.1,0.9,0.4,0.1,1.0|o|p
CA|BQ|Bloc Québécois|ケベック連合|BQ|#33B2CC|22|0|1991|-0.4,-0.4,0.5,1.2,0.0|o|p
CA|NDP|New Democratic Party|新民主党|NDP|#F37021|7|0|1961|-1.3,-1.1,0.0,1.5,-0.3|o|p
CA|GPC|Green Party of Canada|緑の党|緑|#3D9B35|1|0|1983|-0.8,-1.2,-0.8,2.0,-0.8|o|p
AU|ALP|Australian Labor Party|労働党|労働|#DE3533|94|29|1901|-0.4,-0.7,-0.3,1.2,0.8|g|p
AU|LIB|Liberal Party of Australia|自由党|自由|#0047AB|33|21|1944|1.1,0.8,0.4,0.2,1.1|o|p
AU|NAT|National Party of Australia|国民党|国民|#006644|10|6|1920|0.6,1.3,0.8,0.0,1.0|o|p
AU|GRN|Australian Greens|緑の党|緑|#10C25B|1|10|1992|-1.4,-1.5,-0.8,2.0,-1.0|o|p
AU|ONP|Pauline Hanson's One Nation|ワン・ネーション|ONP|#F36C21|0|4|1997|0.4,1.7,1.9,0.0,1.0|o|p
KR|DPK|Democratic Party of Korea|共に民主党|民主|#152484|170|0|2014|-0.5,-0.7,-0.2,1.0,0.2|g|p
KR|PPP|People Power Party|国民の力|国民の力|#E61E2B|107|0|2020|0.8,1.0,0.4,0.3,1.2|o|p
KR|RKP|Rebuilding Korea Party|祖国革新党|祖国|#0073CF|12|0|2024|-0.8,-1.0,0.0,0.9,-0.2|c|p
KR|REF|Reform Party|改革新党|改革|#FF7210|3|0|2024|0.9,0.2,0.0,0.4,0.6|o|p
KR|PROG|Progressive Party|進歩党|進歩|#D6001C|3|0|2017|-1.6,-1.2,0.4,1.0,-1.2|c|p
IN|BJP|Bharatiya Janata Party|インド人民党|BJP|#FF9933|240|99|1980|0.6,1.4,1.2,0.4,1.3|g|p
IN|INC|Indian National Congress|インド国民会議派|INC|#19AAED|99|27|1885|-0.4,-0.6,-0.2,0.8,0.4|o|p
IN|SP|Samajwadi Party|社会主義党|SP|#E02020|37|4|1992|-0.7,-0.4,0.2,0.5,0.0|o|p
IN|AITC|All India Trinamool Congress|全インド草の根会議派|AITC|#20C646|29|13|1998|-0.6,-0.4,0.0,0.6,0.0|o|p
IN|DMK|Dravida Munnetra Kazhagam|ドラヴィダ進歩連盟|DMK|#DD1100|22|10|1949|-0.6,-0.9,0.0,0.6,-0.2|o|p
IN|TDP|Telugu Desam Party|テルグ・デーサム党|TDP|#D4C000|16|2|1982|0.4,0.2,0.2,0.4,0.4|c|p
IN|JDU|Janata Dal (United)|ジャナタ・ダル（統一派）|JD(U)|#003366|12|4|2003|-0.2,0.0,0.2,0.4,0.2|c|p
IN|_NDA|Other NDA parties|その他の与党連合（NDA）の政党|NDA他|#F4A460|25|20|0|0.3,0.8,0.8,0.4,0.8|c|b
IN|_OPP|Other opposition parties|その他の野党の政党|野党他|#8FA3B8|63|30|0|-0.5,-0.4,0.2,0.6,0.0|o|b
BR|PL|Partido Liberal|自由党|PL|#0D2D6C|121|0|2006|1.0,1.6,1.2,0.1,1.2|o|p
BR|PT|Partido dos Trabalhadores|労働者党|PT|#CC0000|70|0|1980|-1.2,-0.9,0.4,1.0,-0.3|g|p
BR|_CEN|Centre bloc (MDB, PSD, Podemos etc.)|中道の諸政党（MDB・PSDなど）|中道|#E0A800|113|0|0|0.4,0.4,0.2,0.4,0.3|c|b
BR|_RGT|Other right parties (PP, União Brasil, Republicanos etc.)|その他の右派の諸政党（PP・União Brasilなど）|右派他|#3A6EA5|155|0|0|0.9,1.0,0.6,0.2,0.8|o|b
BR|_LFT|Other left parties (PSB, PDT, PSOL etc.)|その他の左派の諸政党（PSB・PDT・PSOLなど）|左派他|#E05050|54|0|0|-1.0,-1.0,0.2,1.2,-0.5|c|b
MX|MORENA|Movimiento Regeneración Nacional|国家再生運動|Morena|#B5261E|253|67|2011|-1.0,-0.4,0.9,0.6,0.0|g|p
MX|PAN|Partido Acción Nacional|国民行動党|PAN|#0059A8|72|22|1939|1.0,1.1,0.2,0.3,0.6|o|p
MX|PVEM|Partido Verde Ecologista de México|緑の環境党|PVEM|#50B747|62|14|1986|0.0,0.0,0.4,1.0,0.0|c|p
MX|PTM|Partido del Trabajo|労働党|PT|#D92027|47|6|1990|-1.4,-0.4,0.8,0.6,-0.2|c|p
MX|PRI|Partido Revolucionario Institucional|制度的革命党|PRI|#00923F|37|13|1929|0.3,0.4,0.4,0.4,0.4|o|p
MX|MC|Movimiento Ciudadano|市民運動|MC|#FF8300|27|6|1999|0.2,-0.6,-0.2,1.0,0.0|o|p
ES|PP|Partido Popular|国民党|PP|#1D84CE|137|143|1989|1.0,1.0,0.4,0.4,0.9|o|p
ES|PSOE|Partido Socialista Obrero Español|社会労働党|PSOE|#E30613|121|92|1879|-0.6,-1.0,-0.6,1.2,0.4|g|p
ES|VOX|Vox|ボックス|Vox|#63BE21|33|0|2013|0.8,1.8,1.8,0.0,1.0|o|p
ES|SUMAR|Sumar|スマール|Sumar|#E51C55|31|0|2023|-1.5,-1.4,-0.4,1.8,-1.0|c|p
ES|ERC|Esquerra Republicana de Catalunya|カタルーニャ共和左翼|ERC|#FFB232|7|0|1931|-0.8,-1.0,0.0,1.2,-0.6|c|p
ES|JUNTS|Junts per Catalunya|カタルーニャのために共に|Junts|#00C3B2|7|0|2020|0.6,0.2,0.0,0.6,0.0|o|p
ES|BILDU|EH Bildu|EHビルドゥ|Bildu|#A3C940|6|0|2012|-1.4,-1.0,0.2,1.4,-1.2|c|p
ES|PNV|Partido Nacionalista Vasco|バスク民族党|PNV|#008000|5|0|1895|0.4,0.2,0.0,0.8,0.0|c|p
ES|_OTH|Others (BNG, CC, UPN)|その他の政党（BNG・CC・UPN）|その他|#9E9E9E|3|31|0|0,0,0,0.6,0|o|b
ID|GERINDRA|Partai Gerakan Indonesia Raya|グリンドラ党|Gerindra|#8B0000|86|0|2008|0.2,1.0,1.4,0.2,1.4|g|p
ID|PDIP|Partai Demokrasi Indonesia Perjuangan|闘争民主党|PDI-P|#CC0000|110|0|1999|-0.6,-0.2,0.8,0.4,0.4|o|p
ID|GOLKAR|Partai Golongan Karya|ゴルカル党|Golkar|#D4B000|102|0|1964|0.6,0.6,0.4,0.3,0.6|c|p
ID|NASDEM|Partai NasDem|ナスデム党|NasDem|#000080|69|0|2011|0.3,0.0,0.3,0.4,0.4|c|p
ID|PKB|Partai Kebangkitan Bangsa|民族覚醒党|PKB|#00A651|68|0|1998|-0.2,1.0,0.4,0.4,0.2|c|p
ID|PKS|Partai Keadilan Sejahtera|福祉正義党|PKS|#FF6600|53|0|2002|0.3,1.8,0.6,0.3,0.6|c|p
ID|PAN|Partai Amanat Nasional|国民信託党|PAN|#1E90FF|48|0|1998|0.4,1.2,0.4,0.3,0.4|c|p
ID|DEMOKRAT|Partai Demokrat|民主党|Demokrat|#1E3A8A|44|0|2001|0.5,0.5,0.2,0.4,0.6|c|p
NL|D66|Democraten 66|民主66|D66|#01AF40|26|5|1966|0.5,-1.4,-1.2,1.4,0.6|g|p
NL|PVV|Partij voor de Vrijheid|自由党|PVV|#002759|26|4|2006|0.2,1.6,1.9,0.0,0.8|o|p
NL|VVD|Volkspartij voor Vrijheid en Democratie|自由民主国民党|VVD|#FF7709|22|10|1948|1.4,0.2,0.2,0.4,1.0|c|p
NL|GLPVDA|GroenLinks–PvdA|緑の左派・労働党|GL-PvdA|#DF111A|20|14|2023|-1.0,-1.3,-0.8,1.8,0.2|o|p
NL|CDA|Christen-Democratisch Appèl|キリスト教民主アピール|CDA|#007B5F|18|6|1980|0.4,0.8,0.0,0.7,0.8|c|p
NL|JA21|JA21|JA21|JA21|#242B57|9|3|2020|1.2,1.2,1.4,0.1,1.2|o|p
NL|FVD|Forum voor Democratie|民主主義フォーラム|FvD|#841818|7|2|2016|0.8,1.8,1.9,0.0,0.4|o|p
NL|BBB|BoerBurgerBeweging|農民市民運動|BBB|#95C11F|4|16|2019|0.4,1.0,0.8,0.2,0.6|o|p
NL|_OTH|Others (Denk, SGP, PvdD, CU, SP, 50PLUS, Volt)|その他の政党（Denk・SGP・PvdD・CU・SP・50PLUS・Volt）|その他|#9E9E9E|18|15|0|-0.4,0.0,-0.2,1.0,0.0|o|b
TR|AKP|Adalet ve Kalkınma Partisi|公正発展党|AKP|#FFA500|268|0|2001|0.6,1.5,1.2,0.3,1.2|g|p
TR|CHP|Cumhuriyet Halk Partisi|共和人民党|CHP|#ED1C24|169|0|1923|-0.4,-0.6,0.4,0.8,0.6|o|p
TR|DEM|Halkların Eşitlik ve Demokrasi Partisi|人民平等民主党|DEM|#8B008B|61|0|2023|-1.0,-1.0,-0.5,1.2,-0.8|o|p
TR|MHP|Milliyetçi Hareket Partisi|民族主義者行動党|MHP|#C8102E|50|0|1969|0.2,1.6,1.8,0.0,1.6|c|p
TR|IYI|İYİ Parti|善良党|İYİ|#1FB4E5|43|0|2017|0.4,1.0,1.2,0.3,1.0|o|p
TR|_OTH|Others (YRP, TİP)|その他の政党（YRP・TİP）|その他|#9E9E9E|9|0|0|-0.4,0.6,0.6,0.5,0.0|o|b
CH|SVP|Schweizerische Volkspartei|スイス国民党|SVP|#4B8B3B|62|6|1971|1.0,1.4,1.6,0.2,1.0|g|p
CH|SP|Sozialdemokratische Partei|社会民主党|SP|#F0554D|41|9|1888|-1.0,-1.2,-0.8,1.6,-0.6|g|p
CH|MITTE|Die Mitte|中央党|中央|#FF9B00|29|15|2021|0.3,0.4,0.0,0.8,0.4|g|p
CH|FDP|FDP.Die Liberalen|自由民主党|FDP|#0E52A0|28|11|1894|1.4,-0.2,-0.6,0.5,0.6|g|p
CH|GPS|Grüne Partei der Schweiz|緑の党|緑|#84B547|23|3|1983|-1.0,-1.4,-0.8,2.0,-1.0|o|p
CH|GLP|Grünliberale Partei|緑の自由党|GLP|#A6CF42|10|1|2007|0.8,-1.0,-1.0,1.8,0.2|o|p
CH|_OTH|Others (EVP, EDU, Lega, MCG)|その他の政党（EVP・EDU・Lega・MCG）|その他|#9E9E9E|7|1|0|0.2,1.0,0.6,0.6,0.4|o|b
PL|PIS|Prawo i Sprawiedliwość|法と正義|PiS|#263778|194|34|2001|-0.4,1.6,1.4,0.2,1.4|o|p
PL|KO|Koalicja Obywatelska|市民連立|KO|#F68F2D|157|41|2001|0.6,-0.6,-0.8,0.8,1.0|g|p
PL|PSL|Polskie Stronnictwo Ludowe|農民党|PSL|#1BB100|32|6|1990|0.0,0.8,0.4,0.6,0.8|c|p
PL|P2050|Polska 2050|ポーランド2050|P2050|#D4A600|33|5|2020|0.4,-0.2,-0.6,1.2,0.8|c|p
PL|LEWICA|Lewica|左派|左派|#AC1457|26|9|2019|-1.2,-1.4,-0.6,1.4,0.4|c|p
PL|KONF|Konfederacja|同盟（コンフェデラツィア）|Konf|#122746|18|0|2018|1.6,1.6,1.6,0.0,1.0|o|p
TW|KMT|Kuomintang|中国国民党|国民党|#000099|52|0|1919|0.6,0.6,-0.6,0.4,0.4|o|p
TW|DPP|Democratic Progressive Party|民主進歩党|民進党|#1B9431|51|0|1986|-0.2,-0.8,0.6,1.0,1.2|g|p
TW|TPP|Taiwan People's Party|台湾民衆党|民衆党|#28C8C8|8|0|2019|0.4,-0.2,0.0,0.6,0.4|o|p
BE|NVA|Nieuw-Vlaamse Alliantie|新フラームス同盟|N-VA|#E8C800|24|0|2001|1.0,0.8,0.8,0.3,1.0|g|p
BE|VB|Vlaams Belang|フラームス・ベラング|VB|#E0A000|20|0|1978|0.4,1.8,1.9,0.0,0.8|o|p
BE|MR|Mouvement Réformateur|改革運動|MR|#0047AB|20|0|2002|1.4,0.4,0.0,0.3,0.8|c|p
BE|PSB|Parti Socialiste|社会党|PS|#FF0000|16|0|1978|-1.2,-1.0,-0.2,1.0,-0.2|o|p
BE|PTB|PVDA-PTB|労働党|PVDA-PTB|#AA050E|15|0|1979|-1.9,-1.0,0.2,1.2,-1.4|o|p
BE|LE|Les Engagés|レ・ザンガジェ|LE|#00B5B5|14|0|2022|0.2,0.2,-0.6,1.0,0.4|c|p
BE|VOORUIT|Vooruit|フォールアウト|Vooruit|#FF2900|13|0|1978|-0.8,-0.8,-0.4,1.2,0.2|c|p
BE|CDV|Christen-Democratisch en Vlaams|キリスト教民主フランデレン党|CD&V|#F5822A|11|0|1968|0.2,0.8,-0.2,0.7,0.6|c|p
BE|_OTH|Others (Open VLD, Groen, Ecolo, DéFI)|その他の政党（Open VLD・Groen・Ecolo・DéFI）|その他|#9E9E9E|17|0|0|0.2,-1.0,-0.8,1.4,0.2|o|b
SE|S|Socialdemokraterna|社会民主労働党|S|#E8112D|100|0|1889|-0.7,-0.6,-0.4,1.2,0.6|?|p
SE|M|Moderaterna|穏健党|M|#52BDEC|70|0|1904|1.2,0.4,0.0,0.6,1.2|?|p
SE|SD|Sverigedemokraterna|スウェーデン民主党|SD|#C8C800|62|0|1988|0.4,1.6,1.8,0.0,1.2|?|p
SE|V|Vänsterpartiet|左翼党|V|#DA291C|29|0|1917|-1.6,-1.2,0.0,1.6,-1.0|?|p
SE|C|Centerpartiet|中央党|C|#009933|25|0|1913|0.8,-0.6,-0.6,1.4,0.8|?|p
SE|KD|Kristdemokraterna|キリスト教民主党|KD|#000077|22|0|1964|0.8,1.2,0.4,0.4,1.0|?|p
SE|MP|Miljöpartiet|環境党・緑|MP|#83CF39|22|0|1981|-0.8,-1.4,-0.8,2.0,-0.6|?|p
SE|L|Liberalerna|自由党|L|#006AB3|19|0|1934|1.0,-0.8,-1.0,0.8,1.2|?|p
AT|FPOE|Freiheitliche Partei Österreichs|自由党|FPÖ|#0056A2|57|0|1956|0.6,1.6,1.8,0.0,0.6|o|p
AT|OEVP|Österreichische Volkspartei|国民党|ÖVP|#3BA9B8|51|0|1945|0.9,0.9,0.4,0.5,0.6|g|p
AT|SPOE|Sozialdemokratische Partei Österreichs|社会民主党|SPÖ|#CE000C|41|0|1889|-1.0,-0.8,-0.2,1.0,0.0|c|p
AT|NEOS|NEOS|ネオス|NEOS|#E84188|18|0|2012|1.2,-0.8,-1.0,1.0,0.4|c|p
AT|GRUENE|Die Grünen|緑の党|緑|#88B626|16|0|1986|-0.6,-1.4,-1.0,2.0,-0.8|o|p
NO|AP|Arbeiderpartiet|労働党|Ap|#E70F1C|53|0|1887|-0.6,-0.6,-0.4,1.0,0.8|g|p
NO|FRP|Fremskrittspartiet|進歩党|FrP|#024C93|47|0|1973|1.4,1.0,1.2,0.0,1.0|o|p
NO|H|Høyre|保守党|H|#0065F1|24|0|1884|1.2,0.4,-0.2,0.6,1.2|o|p
NO|SV|Sosialistisk Venstreparti|社会主義左翼党|SV|#EB4040|9|0|1975|-1.4,-1.2,-0.4,1.8,-0.8|c|p
NO|SP|Senterpartiet|中央党|Sp|#00843D|9|0|1920|-0.2,0.6,1.0,0.6,0.6|o|p
NO|R|Rødt|赤党|R|#E90302|9|0|2007|-1.9,-1.2,0.4,1.4,-1.4|c|p
NO|KRF|Kristelig Folkeparti|キリスト教民主党|KrF|#D4AF00|7|0|1933|0.2,1.6,-0.2,0.8,0.6|o|p
NO|_OTH|Others (MDG, Venstre etc.)|その他の政党（MDG・自由党など）|その他|#9E9E9E|11|0|0|-0.2,-1.0,-0.6,1.8,0.0|c|b
IL|LIKUD|Likud|リクード|リクード|#1F4E9C|27|0|1973|1.0,1.4,1.4,0.2,1.8|?|p
IL|YASHAR|Yashar!|ヤシャル（2026年の選挙で躍進した新党）|ヤシャル|#3A7BD5|21|0|2025|0.4,0.0,0.6,0.6,1.4|?|p
IL|BEYACHAD|Beyachad|ベヤハド（統一名簿）|ベヤハド|#4FA3E0|12|0|2026|0.6,0.2,0.6,0.5,1.4|?|p
IL|JL|Joint List|統一リスト（アラブ系政党の名簿）|統一リスト|#2E8B57|11|0|2015|-1.0,-0.4,-0.6,0.8,-1.6|?|p
IL|DEMS|The Democrats|民主党（ハデモクラティム）|民主|#E33B3B|8|0|2024|-0.6,-1.4,-0.6,1.2,0.6|?|p
IL|RAAM|United Arab List (Ra'am)|ラアム（統一アラブ・リスト）|ラアム|#1E7B34|8|0|1996|-0.4,1.2,-0.4,0.6,-1.0|?|p
IL|YB|Yisrael Beiteinu|イスラエル我が家|YB|#0B3D91|7|0|1999|0.8,-0.6,1.2,0.4,1.8|?|p
IL|OL|OL (abbreviation reported)|OL（報道の略称のみ確認）|OL|#5A4A9A|7|0|0|0.4,1.4,1.4,0.2,1.6|?|p
IL|UTJ|United Torah Judaism|統一トーラー・ユダヤ教|UTJ|#202020|7|0|1992|-0.2,2.0,0.6,0.2,0.4|?|p
IL|SHAS|Shas|シャス|シャス|#000080|6|0|1984|-0.4,2.0,0.6,0.2,0.6|?|p
IL|RZP|Religious Zionist Party / Zehut|宗教シオニズム党・ゼフート|RZP|#5C3A93|6|0|2023|0.8,2.0,1.8,0.0,2.0|?|p
RU|UR|United Russia|統一ロシア|統一ロシア|#2862B3|349|0|2001|0.0,1.4,1.6,0.2,1.8|g|p
RU|KPRF|Communist Party of the Russian Federation|ロシア連邦共産党|共産党|#CC0000|37|0|1993|-1.8,1.0,1.6,0.4,1.4|o|p
RU|LDPR|Liberal Democratic Party of Russia|ロシア自由民主党|LDPR|#2E58A6|23|0|1989|0.0,1.4,1.9,0.0,1.8|o|p
RU|NP|New People|新しい人々|新しい人々|#00B2A9|19|0|2020|1.0,0.0,0.6,0.6,0.8|o|p
RU|SRZP|A Just Russia – For Truth|公正ロシア・真実のために|公正ロシア|#E1B400|17|0|2006|-1.0,1.0,1.6,0.4,1.4|o|p
RU|RODINA|Rodina|祖国|祖国|#8B0000|1|0|2003|-0.2,1.6,1.9,0.2,1.8|o|p
CN|CPC|Communist Party of China|中国共産党|共産党|#DE2910|2090|0|1921|-0.8,0.8,1.0,1.0,1.4|g|p
CN|_UF|Eight minor parties (United Front)|民主諸党派（8党の合計・共産党の指導を受け入れる）|民主党派|#F08080|300|0|1945|-0.6,0.6,0.8,1.0,1.0|c|b
VN|CPV|Communist Party of Vietnam|ベトナム共産党|共産党|#DA251D|485|0|1930|-0.6,0.8,0.8,0.8,1.0|g|p
KP|WPK|Workers' Party of Korea|朝鮮労働党|労働党|#C60C30|607|0|1945|-2.0,1.6,2.0,0.2,2.0|g|p
KP|_UF|Allied parties (KSDP, Chondoist Chongu)|友党（朝鮮社会民主党・天道教青友党）|友党|#E08080|72|0|1945|-1.8,1.4,2.0,0.2,1.8|c|b
CU|PCC|Partido Comunista de Cuba|キューバ共産党|共産党|#D21034|470|0|1965|-2.0,0.4,1.4,0.6,1.0|g|p
LA|LPRP|Lao People's Revolutionary Party|ラオス人民革命党|人民革命党|#CE1126|171|0|1955|-0.8,0.8,0.8,0.6,0.8|g|p
ZA|ANC|African National Congress|アフリカ民族会議|ANC|#00A859|159|0|1912|-0.6,-0.4,0.2,0.8,0.2|g|p
ZA|DA|Democratic Alliance|民主同盟|DA|#005BA6|87|0|2000|1.2,-0.4,-0.6,0.8,0.4|c|p
ZA|MK|uMkhonto weSizwe Party|ウムコント・ウェシズウェ党|MK|#1B5E20|58|0|2023|-1.4,0.6,1.0,0.4,0.4|o|p
ZA|EFF|Economic Freedom Fighters|経済的自由の戦士|EFF|#C8102E|39|0|2013|-1.9,-0.4,1.2,0.6,0.0|o|p
ZA|IFP|Inkatha Freedom Party|インカタ自由党|IFP|#E06000|17|0|1975|0.4,1.0,0.6,0.4,0.6|c|p
ZA|PA|Patriotic Alliance|愛国同盟|PA|#00563F|9|0|2013|0.4,1.2,1.2,0.2,0.8|c|p
ZA|VFP|Freedom Front Plus|自由戦線プラス|VF+|#F4811F|6|0|1994|1.0,1.4,0.8,0.2,0.8|c|p
ZA|_OTH|Others (ActionSA, ACDP, UDM, Rise Mzansi etc.)|その他の小政党の合計|その他|#9E9E9E|25|0|0|0.2,0.4,0.4,0.6,0.4|o|b
SG|PAP|People's Action Party|人民行動党|PAP|#D7191C|87|0|1954|0.8,0.6,-1.0,0.8,1.0|g|p
SG|WP|Workers' Party|労働者党|WP|#1E90FF|10|0|1957|-0.4,-0.2,-0.4,0.8,0.4|o|p
TH|BJT|Bhumjaithai Party|タイの誇り党|BJT|#1F3A93|191|0|2008|0.6,1.0,0.6,0.4,0.8|g|p
TH|PPLE|People's Party|国民党（ประชาชน）|国民党|#FF7F00|120|0|2024|0.0,-1.4,-0.4,1.2,-0.6|o|p
TH|PTP|Pheu Thai Party|タイ貢献党|PTP|#E30613|74|0|1998|-0.4,0.0,0.4,0.6,0.2|c|p
TH|_OTH|Other parties|その他の政党の合計|その他|#9E9E9E|114|0|0|0.4,1.0,0.6,0.4,0.8|o|b
IE|FF|Fianna Fáil|共和党（フィアナ・フォイル）|FF|#66BB66|48|0|1926|0.4,0.4,-0.6,0.8,0.2|g|p
IE|SF|Sinn Féin|シン・フェイン党|SF|#326760|39|0|1905|-1.0,-0.8,0.4,0.8,-1.0|o|p
IE|FG|Fine Gael|統一アイルランド党（フィネ・ゲール）|FG|#6699FF|38|0|1933|0.8,0.0,-0.8,0.8,0.4|c|p
IE|LAB|Labour Party|労働党|労働|#CC0000|11|0|1912|-0.8,-1.0,-0.6,1.2,-0.2|o|p
IE|SD|Social Democrats|社会民主党|SD|#752F8B|11|0|2015|-0.8,-1.2,-0.6,1.4,-0.4|o|p
IE|_OTH|Others (Aontú, PBP–Solidarity, Greens, Independent Ireland)|その他の政党の合計|その他|#9E9E9E|10|0|0|-0.4,0.2,0.2,1.0,-0.2|o|b
PT|AD|Aliança Democrática (PSD/CDS-PP)|民主同盟（社会民主党・民主社会中央党）|AD|#FF8C00|91|0|1974|0.9,0.6,-0.2,0.6,0.8|g|p
PT|CHEGA|Chega|シェーガ|Chega|#202056|60|0|2019|0.6,1.6,1.6,0.0,1.0|o|p
PT|PSPT|Partido Socialista|社会党|PS|#FF66FF|58|0|1973|-0.6,-0.8,-0.6,1.2,0.4|o|p
PT|IL|Iniciativa Liberal|自由主義イニシアチブ|IL|#00ADEF|9|0|2017|1.8,-0.6,-0.8,0.4,0.6|o|p
PT|_OTH|Others (Livre, CDU, BE, PAN, JPP)|その他の政党の合計|その他|#9E9E9E|12|0|0|-1.2,-1.2,-0.4,1.6,-0.8|o|b
CZ|ANO|ANO 2011|ANO 2011|ANO|#261060|80|0|2011|0.2,0.6,1.2,0.2,0.4|g|p
CZ|SPOLU|SPOLU (ODS, KDU-ČSL, TOP 09)|共に（ODS・KDU-ČSL・TOP 09）|SPOLU|#1E3C78|52|0|2021|1.2,0.4,-0.6,0.6,1.2|o|p
CZ|STAN|Starostové a nezávislí|市長と無所属|STAN|#5D8C00|22|0|2004|0.6,-0.4,-0.8,0.8,1.0|o|p
CZ|PIRATI|Česká pirátská strana|海賊党|海賊|#303030|18|0|2009|0.0,-1.4,-1.0,1.4,0.4|o|p
CZ|SPD|Svoboda a přímá demokracie|自由と直接民主主義|SPD|#2571B8|15|0|2015|0.2,1.6,1.9,0.0,0.4|c|p
CZ|AUTO|Motoristé sobě|モトリステー|モトリステー|#E0B000|13|0|2022|1.0,1.0,1.4,0.0,0.6|c|p
GR|ND|Nea Dimokratia|新民主主義党|ND|#0047AB|158|0|1974|1.0,0.8,0.2,0.6,1.2|g|p
GR|SYRIZA|SYRIZA|急進左派連合|SYRIZA|#E07020|48|0|2004|-1.2,-1.0,0.0,1.2,-0.4|o|p
GR|PASOK|PASOK–KINAL|全ギリシャ社会主義運動|PASOK|#00A651|32|0|1974|-0.6,-0.6,-0.4,1.0,0.6|o|p
GR|KKE|Kommounistiko Komma Elladas|ギリシャ共産党|KKE|#E30613|20|0|1918|-2.0,-0.2,1.2,0.6,-1.6|o|p
GR|_OTH|Others (Greek Solution, Niki, Plefsi Eleftherias, Spartiates)|その他の政党の合計|その他|#9E9E9E|42|0|0|0.2,1.4,1.4,0.2,1.0|o|b
HU|TISZA|Tisztelet és Szabadság Párt|ティサ（尊重と自由の党）|ティサ|#D7263D|141|0|2020|0.4,0.0,-0.4,0.8,0.8|g|p
HU|FIDESZ|Fidesz–KDNP|フィデス・キリスト教民主国民党|フィデス|#FD8204|52|0|1988|0.0,1.6,1.6,0.3,0.8|o|p
HU|MIHAZANK|Mi Hazánk|我らの祖国運動|我らの祖国|#688E23|6|0|2018|0.2,1.9,1.9,0.0,1.0|o|p
FI|KOK|Kansallinen Kokoomus|国民連合党|KOK|#006288|48|0|1918|1.2,0.2,-0.4,0.6,1.4|g|p
FI|PS|Perussuomalaiset|フィン人党|PS|#D4B800|46|0|1995|0.4,1.4,1.8,0.0,1.2|c|p
FI|SDP|Suomen Sosialidemokraattinen Puolue|社会民主党|SDP|#E11931|43|0|1899|-0.8,-0.8,-0.4,1.2,1.0|o|p
FI|KESK|Suomen Keskusta|中央党|KESK|#01954B|23|0|1906|0.2,0.4,0.4,0.8,1.0|o|p
FI|VIHR|Vihreä liitto|緑の同盟|緑|#61BF1A|13|0|1987|-0.6,-1.4,-0.8,2.0,0.6|o|p
FI|VAS|Vasemmistoliitto|左翼同盟|左翼|#F00A64|11|0|1990|-1.6,-1.2,-0.2,1.6,-0.6|o|p
FI|SFP|Svenska folkpartiet|スウェーデン人民党|SFP|#E0C060|9|0|1906|0.8,-0.6,-0.8,1.0,1.0|c|p
FI|KD|Kristillisdemokraatit|キリスト教民主党|KD|#2B67C9|5|0|1958|0.4,1.6,0.2,0.6,1.2|c|p
DK|SOC|Socialdemokratiet|社会民主党|S|#A82721|38|0|1871|-0.6,0.2,0.4,1.2,1.0|?|p
DK|SF|Socialistisk Folkeparti|社会主義人民党|SF|#E07EA8|20|0|1959|-1.2,-1.2,-0.6,1.8,0.4|?|p
DK|V|Venstre|自由党（ヴェンスタ）|V|#254264|18|0|1870|1.2,0.4,0.0,0.6,1.2|?|p
DK|LA|Liberal Alliance|自由同盟|LA|#3FB2BE|16|0|2007|1.8,-0.4,-0.2,0.4,1.0|?|p
DK|DF|Dansk Folkeparti|デンマーク国民党|DF|#C8A000|16|0|1995|0.0,1.4,1.8,0.2,1.2|?|p
DK|MOD|Moderaterne|穏健党|M|#842990|14|0|2022|0.8,0.0,-0.4,0.8,1.0|?|p
DK|KF|Det Konservative Folkeparti|保守国民党|K|#96B226|13|0|1915|1.2,0.8,0.0,0.6,1.4|?|p
DK|EL|Enhedslisten|赤緑連合|Ø|#E6801A|11|0|1989|-1.9,-1.2,0.0,1.8,-1.0|?|p
DK|DD|Danmarksdemokraterne|デンマーク民主党|DD|#00505C|10|0|2022|0.6,1.2,1.4,0.2,1.0|?|p
DK|RV|Radikale Venstre|急進自由党|RV|#733280|10|0|1905|0.4,-1.2,-1.2,1.4,0.6|?|p
DK|_OTH|Others (Alternativet, Borgernes Parti)|その他の政党（オルタナティブ・市民党）|その他|#9E9E9E|9|0|0|0.0,0.0,0.4,1.4,0.4|?|b
NZ|NAT|New Zealand National Party|国民党|国民|#00529F|40|0|1936|1.0,0.6,0.2,0.4,1.0|?|p
NZ|LAB|New Zealand Labour Party|労働党|労働|#D82A20|36|0|1916|-0.6,-0.8,-0.4,1.2,0.4|?|p
NZ|GRN|Green Party of Aotearoa New Zealand|緑の党|緑|#098137|17|0|1990|-1.4,-1.5,-0.8,2.0,-1.0|?|p
NZ|ACT|ACT New Zealand|ACT党|ACT|#D4C000|13|0|1994|1.8,0.2,-0.6,0.2,1.0|?|p
NZ|NZF|New Zealand First|ニュージーランド・ファースト|NZF|#202020|12|0|1993|0.0,1.2,1.6,0.2,1.0|?|p
NZ|TOP|The Opportunity Party|オポチュニティ党|TOP|#32DAC3|7|0|2016|0.4,-1.0,-0.8,1.4,0.2|?|p
NZ|TPM|Te Pāti Māori|マオリ党|TPM|#B2001A|5|0|2004|-1.2,-1.0,0.6,1.4,-1.0|?|p
MY|PH|Pakatan Harapan|希望連盟|PH|#ED1C24|82|0|2015|0.0,-0.4,-0.2,0.8,0.2|g|b
MY|PN|Perikatan Nasional|国民同盟|PN|#003F87|74|0|2020|0.0,1.6,0.8,0.4,0.6|o|b
MY|BN|Barisan Nasional|国民戦線|BN|#000080|30|0|1973|0.4,0.8,0.6,0.4,0.6|c|b
MY|GPS|Gabungan Parti Sarawak|サラワク政党連合|GPS|#FF8C00|23|0|2018|0.4,0.4,0.6,0.4,0.4|c|b
MY|_OTH|Others (GRS, Warisan etc.)|その他の政党の合計|その他|#9E9E9E|13|0|0|0.2,0.4,0.4,0.6,0.2|c|b
`;

/** 無所属・欠員・未確定の議席（下院・上院）。iso | 下院の無所属 | 下院の欠員 | 上院の無所属 | 上院の欠員 */
export const INDEP_ROWS = `
US|0|0|2|1
JP|5|0|13|0
GB|6|0|247|0
FR|14|0|18|0
IT|7|0|5|0
CA|0|0|93|0
AU|12|0|6|0
KR|5|0|0|0
IN|0|0|36|0
BR|0|0|81|0
ES|0|0|0|0
CH|0|0|0|0
TW|2|0|0|0
NO|0|0|0|0
CN|587|0|0|0
KP|8|0|0|0
VN|15|0|0|0
LA|4|0|0|0
RU|4|0|178|0
TH|0|1|200|0
IE|17|0|0|0
FI|2|0|0|0
DK|4|0|0|0
PL|0|0|5|0
NL|0|0|0|0
ID|0|0|152|0
DE|0|0|69|0
CZ|0|0|81|0
ZA|0|0|90|0
MX|0|0|0|0
`;

/** 開始時点の国家元首・政府首脳（人物名）。開発時に確認できた国だけ。iso | 元首 | 首脳 | 注記 */
export const LEADER_ROWS = `
US|ドナルド・トランプ|ドナルド・トランプ|
JP|天皇（徳仁）|高市早苗|
DE|フランク＝ヴァルター・シュタインマイヤー|フリードリヒ・メルツ|
GB|チャールズ3世|アンディ・バーナム|2026年7月に就任（報道）
FR|エマニュエル・マクロン|セバスティアン・ルコルニュ|
IT|セルジョ・マッタレッラ|ジョルジャ・メローニ|
CA|チャールズ3世|マーク・カーニー|
AU|チャールズ3世|アンソニー・アルバニージー|
KR|李在明|金民錫|
IN|ドラウパディー・ムルム|ナレンドラ・モディ|
BR|ルイス・イナシオ・ルラ・ダ・シルヴァ|ルイス・イナシオ・ルラ・ダ・シルヴァ|2026年10月の決選投票で再選（報道）
MX|クラウディア・シェインバウム|クラウディア・シェインバウム|
ES|フェリペ6世|ペドロ・サンチェス|
ID|プラボウォ・スビアント|プラボウォ・スビアント|
NL|ウィレム＝アレクサンダー|ロブ・イェッテン|少数与党（D66・CDA・VVD）
TR|レジェップ・タイイップ・エルドアン|レジェップ・タイイップ・エルドアン|
PL|カロル・ナヴロツキ|ドナルド・トゥスク|
TW|頼清徳|卓栄泰|
BE|フィリップ|バルト・デ・ウェーフェル|
SE|カール16世グスタフ|不明（2026年9月の選挙後の組閣を確認できず）|
AT|アレクサンダー・ファン・デア・ベレン|クリスティアン・シュトッカー|
NO|ハーラル5世|ヨナス・ガール・ストーレ|
IL|イツハク・ヘルツォグ|ベンヤミン・ネタニヤフ（選挙後の暫定）|2026年10月の選挙後の組閣を確認できず
RU|ウラジーミル・プーチン|ミハイル・ミシュスチン|
CN|習近平|李強|
KP|金正恩|不明|
CU|ミゲル・ディアス＝カネル|マヌエル・マレロ|
ZA|シリル・ラマポーザ|シリル・ラマポーザ|
SG|ターマン・シャンムガラトナム|ローレンス・ウォン|
TH|ワチラロンコン国王（ラーマ10世）|アヌティン・チャーンウィーラクン|
IE|キャサリン・コノリー|ミホル・マーティン|
PT|アントニオ・ジョゼ・セグーロ|ルイス・モンテネグロ|
CZ|ペトル・パヴェル|アンドレイ・バビシュ|
GR|コンスタンティノス・タスーラス|キリアコス・ミツォタキス|
HU|シュヨク・タマーシュ|マジャル・ペーテル|2026年4月の選挙で政権交代（報道）
FI|アレクサンデル・ストゥブ|ペッテリ・オルポ|
DK|フレゼリク10世|不明（2026年3月の選挙後の組閣を確認できず）|
NZ|チャールズ3世|不明（2026年11月の選挙後の連立交渉中）|
MY|スルタン・イブラヒム|アンワル・イブラヒム|
`;

export interface PartyRow {
  iso: string; code: string; name: string; ja: string; abbr: string; color: string;
  lo: number; up: number; founded: number; p: [number, number, number, number, number];
  role: 'g' | 'c' | 'o' | '?'; bloc: boolean;
}
let pc: PartyRow[] | null = null;
export function partyRows(): PartyRow[] {
  if (pc) return pc;
  pc = [];
  for (const line of PARTY_ROWS.trim().split('\n')) {
    const f = line.split('|');
    if (f.length < 12) continue;
    const [iso, code, name, ja, abbr, color, lo, up, founded, pos, role, kind] = f;
    const p = pos.split(',').map(Number) as PartyRow['p'];
    pc.push({ iso, code, name, ja, abbr, color, lo: +lo, up: +up, founded: +founded, p, role: role as PartyRow['role'], bloc: kind === 'b' });
  }
  return pc;
}
export function indepOf(iso: string): { loI: number; loV: number; upI: number; upV: number } {
  for (const line of INDEP_ROWS.trim().split('\n')) {
    const f = line.split('|');
    if (f[0] === iso) return { loI: +f[1], loV: +f[2], upI: +f[3], upV: +f[4] };
  }
  return { loI: 0, loV: 0, upI: 0, upV: 0 };
}
export function leaderOf(iso: string): { hos: string; hog: string; note: string } | null {
  for (const line of LEADER_ROWS.trim().split('\n')) {
    const f = line.split('|');
    if (f[0] === iso) return { hos: f[1], hog: f[2], note: f[3] ?? '' };
  }
  return null;
}
