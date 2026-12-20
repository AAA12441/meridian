// 機能の有効・無効（v20.2）
/** コンビニ経営（店舗の運営）。v20.2 でユーザーの指示により終了した。false の間は画面を出さず、既存の店舗は読み込み時に売却して現金にする */
export const CONV_ENABLED = false;
/** 起業の「コンビニ」業種が、コンビニ経営（店舗の画面）とつながった特別な会社かどうか。終了後はほかの業種と同じ普通の会社として動く */
export const convLinked = (ind: string | undefined) => convOn() && ind === 'conv';
/** 試験用：終了したコンビニ経営の処理（店舗の計算・法人化・旧セーブ）を確かめる試験だけ、エンジンを有効のときと同じに動かす（画面からは使わない） */
/** 試験用の切り替え（conv：終了したコンビニの処理を動かす、life：終了した人生モードの処理を動かす、rivals：終了したライバル機能を動かす、geoOff：世界情勢を止めて従来の動きと比べる、themesOff：v39 のテーマを止めて従来の動きと比べる） */
export const testFlags = { conv: false, life: false, rivals: false, geoOff: false, themesOff: false, corpOff: false, snsOff: false };
/** エンジンの中でコンビニ経営が動くか（画面は CONV_ENABLED だけを見る） */
export const convOn = () => CONV_ENABLED || testFlags.conv;

/**
 * 人生モード（v33〜v37）。v38 でユーザーの指示により終了した（国家運営モードも同時に終了し、こちらはコードごと削除）。
 * false の間は新しく始められず、人生モードのセーブは読み込み時に無限モードへ切り替える（Game.closeLifetimeMode）。
 * エンジンのコード（src/engine/lifetime/）は、切り替えたセーブの未払い・奨学金の返済と、旧セーブの読み込みのために残している
 */
export const LIFE_ENABLED = false;
/** エンジンの中で人生モードが動くか（試験だけが testFlags.life で有効にする） */
export const lifeOn = () => LIFE_ENABLED || testFlags.life;

/**
 * ライバル・資産家ランキング・人間関係（v31〜v37）。v38 でユーザーの指示により終了した。
 * false の間は新しいゲームに人物を作らず、参加の確認も出さない。ライバルのいるセーブは読み込み時に1回だけ精算して止める
 * （RivalSim.close：持分・貸付は評価額で現金に、借入は現金から返す。足りない分は負債のまま月に1回返済）
 */
export const RIVALS_ENABLED = false;
/** エンジンの中でライバル機能が動くか（試験だけが testFlags.rivals で有効にする） */
export const rivalsOn = () => RIVALS_ENABLED || testFlags.rivals;
