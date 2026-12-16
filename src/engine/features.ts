// 機能の有効・無効（v20.2）
/** コンビニ経営（店舗の運営）。v20.2 でユーザーの指示により終了した。false の間は画面を出さず、既存の店舗は読み込み時に売却して現金にする */
export const CONV_ENABLED = false;
/** 起業の「コンビニ」業種が、コンビニ経営（店舗の画面）とつながった特別な会社かどうか。終了後はほかの業種と同じ普通の会社として動く */
export const convLinked = (ind: string | undefined) => convOn() && ind === 'conv';
/** 試験用：終了したコンビニ経営の処理（店舗の計算・法人化・旧セーブ）を確かめる試験だけ、エンジンを有効のときと同じに動かす（画面からは使わない） */
/** 試験用の切り替え（conv：終了したコンビニの処理を動かす、geoOff：世界情勢を止めて従来の動きと比べる） */
export const testFlags = { conv: false, geoOff: false };
/** エンジンの中でコンビニ経営が動くか（画面は CONV_ENABLED だけを見る） */
export const convOn = () => CONV_ENABLED || testFlags.conv;
