// 設定画面の「AIアドバイザー（チャット）」（v25）
import { useEffect, useState } from 'preact/hooks';
import { MessagesSquare } from 'lucide-preact';
import { NOTICE_KINDS } from '../../engine/advisor/defs';
import { Modal, Toggle } from '../components/common';
import { game, hrefOf, rev, toast } from '../store';
import { DEFAULT_EXT_MODEL, ENGINE_NAME, EXT_MODELS, LOCAL_TIERS, NO_GPU_MSG, getApiKey, isMobileDevice, lastCrash, loadLocal, localSizeOf, localState, setApiKey, unloadLocal, webgpuOk, type EngineId } from './engines';
import { chatCfg, clearChat, msgs, setChatCfg } from './store';

function Row({ title, desc, children }: { title: string; desc?: string; children: any }) {
  return (
    <div class="row between wrap set-row">
      <div class="grow" style={{ minWidth: 180 }}><div style={{ fontWeight: 600 }}>{title}</div>{desc && <div class="small sub">{desc}</div>}</div>
      {children}
    </div>
  );
}
const Seg = <T extends string>({ value, opts, onPick, label }: { value: T; opts: readonly (readonly [T, string])[]; onPick: (v: T) => void; label: string }) => (
  <div class="seg speed-seg" role="group" aria-label={label}>{opts.map(([k, l]) => <button class={value === k ? 'on' : ''} aria-pressed={value === k} onClick={() => onPick(k)}>{l}</button>)}</div>
);

export function ChatSettingsSection() {
  rev.value;
  const c = chatCfg(), adv = game.advisor, st = adv.st;
  const size = localSizeOf(c), tier = LOCAL_TIERS[size];
  const [key, setKey] = useState(''), [hasKey, setHasKey] = useState(!!getApiKey());
  const [ask, setAsk] = useState<null | 'external' | 'local' | 'clear'>(null);
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((n) => n + 1); localState.listeners.add(f); return () => { localState.listeners.delete(f); }; }, []);
  const pick = (e: EngineId) => {
    if (e === 'external' && !c.extOk) { setAsk('external'); return; }
    if (e === 'local' && !c.localOk) { setAsk('local'); return; }
    if (e !== 'local') unloadLocal();
    setChatCfg({ engine: e });
  };
  const muted = NOTICE_KINDS.filter((k) => st.mute[k.id]).length;
  return (
    <section class="panel span-12" id="chat-settings">
      <div class="panel-head"><h2><MessagesSquare />AIアドバイザー（チャット）</h2></div>
      <div class="panel-body">
        <Row title="AIアドバイザーを使う" desc="画面の右端から開くチャットで、資産・株式・会社経営・世界経済・ゲームの進め方を相談できます"><Toggle checked={c.on} onChange={(v) => setChatCfg({ on: v })} label="AIアドバイザーを使う" /></Row>
        {c.on && <>
          <Row title="常駐アイコンを表示" desc="画面の右端に、チャットを開く小さなタブを出します。オフにしても「アドバイザー → 相談」の画面から開けます"><Toggle checked={c.dock} onChange={(v) => setChatCfg({ dock: v })} label="常駐アイコンを表示" /></Row>
          <Row title="自動アドバイス" desc="保有株の急落・会社の赤字・資金不足などの重要な変化を、チャットに知らせます（同じ内容は繰り返しません）"><Toggle checked={c.auto} onChange={(v) => setChatCfg({ auto: v })} label="自動アドバイス" /></Row>
          {c.auto && <>
            <Row title="通知の頻度" desc="少なめ：重要なものだけ・間隔を2倍に。多め：同じ種類の通知の間隔を半分に">
              <Seg label="通知の頻度" value={st.freq ?? 'normal'} opts={[['low', '少なめ'], ['normal', 'ふつう'], ['high', '多め']] as const} onPick={(v) => adv.setFreq(v)} />
            </Row>
            <div class="set-row">
              <div style={{ fontWeight: 600 }}>通知する内容</div>
              <div class="small sub" style={{ marginBottom: 8 }}>知らせてほしくない種類を外せます{muted ? `（${muted}種類を外しています）` : ''}。無料のアドバイザーでは、資金・破産・保有株・会社・返済などの重要な通知だけが届きます</div>
              <div class="seg speed-seg" style={{ flexWrap: 'wrap' }}>{NOTICE_KINDS.map((k) => <button class={!st.mute[k.id] ? 'on' : ''} aria-pressed={!st.mute[k.id]} title={k.desc} onClick={() => adv.setMute(k.id, !st.mute[k.id])}>{k.name}</button>)}</div>
            </div>
          </>}
          <Row title="回答のレベル" desc="初心者向け：用語のメモを付けます。上級者向け：指標を省かずに出します">
            <Seg label="回答のレベル" value={c.level} opts={[['beginner', '初心者向け'], ['normal', '標準'], ['expert', '上級者向け']] as const} onPick={(v) => setChatCfg({ level: v })} />
          </Row>
          <Row title="回答の詳しさ">
            <Seg label="回答の詳しさ" value={c.detail} opts={[['short', '短く'], ['normal', 'ふつう'], ['long', '詳しく']] as const} onPick={(v) => setChatCfg({ detail: v })} />
          </Row>
          <div class="set-row">
            <div class="row between wrap" style={{ gap: '10px 16px' }}>
              <div class="grow" style={{ minWidth: 180 }}><div style={{ fontWeight: 600 }}>AIエンジン</div><div class="small sub">標準は「内蔵型」です。通信せず、無料で、オフラインでも動きます</div></div>
              <Seg label="AIエンジン" value={c.engine} opts={[['builtin', '内蔵型'], ['local', 'ブラウザ内AI'], ['external', '外部AI']] as const} onPick={pick} />
            </div>
            {c.engine === 'builtin' && <div class="ac-set-box">ゲーム内のデータと、あらかじめ用意した経済・金融・経営の知識で答えます。データはどこにも送りません。用意した範囲にない質問には「答えられない」と返します。</div>}
            {c.engine === 'local' && (
              <div class="ac-set-box">
                <div><b>ブラウザ内AI</b><span class="ac-set-tag">試験的</span></div>
                <div>小さな言語モデルをこの端末の中で動かします。数字は内蔵型が集めたゲーム内のデータを使い、文章の言い回しをAIが作ります。会話の内容は外部に送りません（モデルのファイルだけを配布元から取得します）。</div>
                <ul>
                  <li>ダウンロード：{tier.size}（{tier.name}）。Wi‑Fi での利用を勧めます。2回目からは端末に保存したファイルを使います</li>
                  <li>WebGPU に対応したブラウザが必要です：{webgpuOk() ? 'この端末は対応しています' : 'この端末・ブラウザは対応していません（内蔵型で答えます）'}</li>
                  <li>読み込む前にゲームを保存します。メモリが足りずページが落ちても、進行は消えません。次に開いたときは内蔵型で答えます</li>
                  <li>iPhone・iPad はメモリが少ないため、アプリを切り替えたりしばらく使わなかったりすると、モデルがメモリから外れることがあります。そのときは次の質問で自動で読み込み直します（ダウンロードはしません）</li>
                  <li>状態：{localState.v === 'ready' ? `読み込み済み（${localState.msg}）` : localState.v === 'loading' ? localState.msg : localState.v === 'error' ? (lastCrash ? `${localState.msg}いまは内蔵型で答えます` : `読み込めませんでした（${localState.msg}）。内蔵型で答えます`) : localState.v === 'unsupported' ? localState.msg : 'まだ読み込んでいません（最初の質問のときに読み込みます）'}</li>
                </ul>
                <div class="row between wrap" style={{ gap: 8 }}>
                  <span>モデル</span>
                  <Seg label="ブラウザ内AIのモデル" value={c.localModel ?? 'auto'} opts={[['auto', `自動（${LOCAL_TIERS[isMobileDevice() ? 'light' : 'std'].name.replace(/（.*）/, '')}）`], ['light', '軽量'], ['std', '標準']] as const} onPick={(v) => { if (localSizeOf({ localModel: v }) !== size) unloadLocal(); setChatCfg({ localModel: v }); }} />
                </div>
                <div class="small sub" data-local-tier={size}>{tier.name}：{tier.size}。{tier.note}</div>
                <div class="row wrap" style={{ gap: 8 }}>
                  <button class="btn sm" data-local-load disabled={!webgpuOk() || localState.v === 'loading' || localState.v === 'ready'} onClick={() => { void loadLocal(size).catch(() => undefined); }}>{lastCrash || localState.v === 'error' ? 'もう一度読み込む' : 'いま読み込む'}</button>
                  {localState.v === 'error' && localState.msg === NO_GPU_MSG && <button class="btn sm" data-reload-page onClick={() => location.reload()}>ページを再読み込み（セーブは保たれます）</button>}
                  <button class="btn sm ghost" onClick={() => { unloadLocal(); setChatCfg({ engine: 'builtin', localOk: false }); }}>使うのをやめる</button>
                </div>
              </div>
            )}
            {c.engine === 'external' && (
              <div class="ac-set-box">
                <div><b>外部AI（Claude API）</b><span class="ac-set-tag">任意</span></div>
                <div>あなた自身のAPIキーで、外部のAIに質問を送ります。AIは読み取り専用の道具でゲーム内の公開情報（資産・保有銘柄・会社・世界経済など）を参照します。売買などの操作はできず、提案のボタンを出すだけです。利用料はAPIの提供元からあなたに請求されます。</div>
                <div class="ac-set-key">
                  <input type="password" autocomplete="off" spellcheck={false} placeholder={hasKey ? '保存済み（変えるときだけ入力）' : 'APIキーを入力'} value={key} onInput={(e) => setKey(e.currentTarget.value)} aria-label="APIキー" />
                  <button class="btn sm" disabled={!key.trim()} onClick={() => { setApiKey(key); setKey(''); setHasKey(true); toast('APIキーをこの端末に保存しました', 'pos'); }}>保存</button>
                  <button class="btn sm ghost" disabled={!hasKey} onClick={() => { setApiKey(''); setHasKey(false); toast('APIキーを消しました', 'neu'); }}>キーを消す</button>
                </div>
                <div class="small sub">キーはこの端末のブラウザの中だけに保存します。セーブデータ・書き出しファイル・クラウド保存には入りません。共有の端末では使わないでください。</div>
                <div class="row between wrap" style={{ gap: 8 }}>
                  <span>モデル</span>
                  <Seg label="モデル" value={c.extModel || DEFAULT_EXT_MODEL} opts={EXT_MODELS.map((m) => [m.id, m.name] as const)} onPick={(v) => setChatCfg({ extModel: v })} />
                </div>
                <div class="row between wrap" style={{ gap: 8 }}>
                  <span>接続先（任意）</span>
                  <input class="ac-set-in" type="url" inputMode="url" placeholder="空欄＝公式のAPI" value={c.extBase ?? ''} onChange={(e) => setChatCfg({ extBase: e.currentTarget.value.trim() })} aria-label="接続先のURL" />
                </div>
                <div class="small sub">自分で用意した中継サーバー（キーをサーバー側で持つ方式）を使うときだけ、そのURLを入れます。その場合、上のキーは空でかまいません。</div>
                <div class="row wrap" style={{ gap: 8 }}><button class="btn sm ghost" onClick={() => setChatCfg({ engine: 'builtin', extOk: false })}>データの送信の許可を取り消す</button></div>
              </div>
            )}
            <div class="small sub" style={{ marginTop: 6 }}>いま使うエンジン：{ENGINE_NAME[c.engine]}。ブラウザ内AI・外部AIが使えないときは、自動で内蔵型が答えます（ゲームは止まりません）。</div>
          </div>
          <Row title="会話の履歴を保存" desc="この端末に、セーブ枠ごとに直近60件まで保存します（古い回答は要点だけ残します）。セーブデータには含めません"><Toggle checked={c.keep} onChange={(v) => { setChatCfg({ keep: v }); if (!v) clearChat(); }} label="会話の履歴を保存" /></Row>
          <Row title="会話の履歴を削除" desc={`いまのセーブ枠の会話：${msgs.value.length}件`}><button class="btn sm danger" disabled={!msgs.value.length} onClick={() => setAsk('clear')}>履歴を削除</button></Row>
          <Row title="AIの提案の実績" desc="チャットと担当アドバイザーの売買提案について、提案時の株価・実行した取引・その後の損益・成功率を確認できます"><a class="btn sm" href={hrefOf('/advisor/perf')}>実績を見る</a></Row>
        </>}
      </div>
      {ask === 'external' && (
        <Modal title="外部AIにデータを送ることを許可しますか？" onClose={() => setAsk(null)}>
          <div class="ac-confirm">
            <p>外部AIを使うと、次の内容がインターネット経由で外部のAIサービス（Anthropic の Claude API、または指定した接続先）に送られます。</p>
            <div class="ac-set-box"><ul>
              <li>あなたが入力した質問と、直近の会話</li>
              <li>AIが参照したゲーム内のデータ（資産・保有銘柄・会社の業績・世界経済・取引の記録など）</li>
            </ul></div>
            <p class="small sub">送るのはゲーム内の架空のデータだけです。セーブデータの全体・APIキー以外の端末の情報は送りません。内部の乱数や今後の出来事は、AIにも渡しません。許可はいつでも取り消せます。</p>
            <div class="ac-cf-btns"><button class="btn" onClick={() => setAsk(null)}>許可しない</button><button class="btn gold" onClick={() => { setChatCfg({ engine: 'external', extOk: true }); setAsk(null); }}>許可して外部AIを使う</button></div>
          </div>
        </Modal>
      )}
      {ask === 'local' && (
        <Modal title="ブラウザ内AIのモデルをダウンロードしますか？" onClose={() => setAsk(null)}>
          <div class="ac-confirm">
            <p>ブラウザ内AIは試験的な機能です。最初に使うとき、言語モデルのファイル（{tier.size}・{tier.name}）と実行用のプログラムを、配布元（esm.run・Hugging Face）からダウンロードします。</p>
            <div class="ac-set-box"><ul>
              <li>通信量が大きいので、Wi‑Fi での利用を勧めます</li>
              <li>WebGPU に対応していない端末では動きません：{webgpuOk() ? 'この端末は対応しています' : 'この端末・ブラウザは対応していません'}</li>
              <li>{tier.note}。読み込めないときは内蔵型が答えます</li>
              <li>読み込む前にゲームを保存するので、ページが落ちても進行は消えません</li>
              <li>会話の内容やゲームのデータは外部に送りません</li>
            </ul></div>
            <div class="ac-cf-btns"><button class="btn" onClick={() => setAsk(null)}>やめる</button><button class="btn gold" onClick={() => { setChatCfg({ engine: 'local', localOk: true }); setAsk(null); }}>許可して使う</button></div>
          </div>
        </Modal>
      )}
      {ask === 'clear' && (
        <Modal title="会話の履歴を消しますか？" onClose={() => setAsk(null)}>
          <div class="ac-confirm">
            <p>このセーブ枠の会話の履歴をすべて消します。売買の提案の成績（投資成績）は消えません。</p>
            <div class="ac-cf-btns"><button class="btn" onClick={() => setAsk(null)}>やめる</button><button class="btn danger" onClick={() => { clearChat(); setAsk(null); toast('会話の履歴を消しました', 'neu'); }}>履歴を消す</button></div>
          </div>
        </Modal>
      )}
    </section>
  );
}
