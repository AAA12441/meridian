// v26.3 外部AIが使う MCP サーバーの設定（登録・オンオフ・削除・送信の許可）
import { useState } from 'preact/hooks';
import { Modal, Toggle } from '../components/common';
import { toast } from '../store';
import type { McpServerCfg } from '../../engine/types';
import { chatCfg, setChatCfg } from './store';
import { MCP_MAX, checkMcpUrl, getMcpToken, setMcpToken, toolList } from './mcp';

export function McpSettings() {
  const c = chatCfg();
  const list = c.mcp ?? [];
  const [label, setLabel] = useState(''), [url, setUrl] = useState(''), [tok, setTok] = useState(''), [tools, setTools] = useState('');
  const [askOk, setAskOk] = useState(false);
  const urlErr = url.trim() ? checkMcpUrl(url) : null;
  const put = (xs: McpServerCfg[]) => setChatCfg({ mcp: xs });
  const add = () => {
    if (urlErr || !url.trim()) return;
    const id = Date.now().toString(36);
    put([...list, { id, label: label.trim() || new URL(url.trim()).hostname, url: url.trim(), on: true, ...(toolList(tools).length ? { tools: toolList(tools).join(', ') } : {}) }]);
    if (tok.trim()) setMcpToken(id, tok);
    setLabel(''); setUrl(''); setTok(''); setTools('');
    toast('MCPサーバーを登録しました', 'pos');
  };
  const del = (s: McpServerCfg) => { put(list.filter((x) => x.id !== s.id)); setMcpToken(s.id, ''); toast(`${s.label}を削除しました`, 'neu'); };
  return (
    <div class="ac-set-box" data-mcp>
      <div><b>MCPサーバー（任意・試験的）</b><span class="ac-set-tag">ベータ</span></div>
      <div>外部AIが、あなたが登録したMCPサーバーの道具（検索・ニュース・資料の参照など）も使えるようにします。接続は Anthropic のAPIが行います。MCPの道具はゲームを操作できません（売買などは、これまでどおり確認画面からだけ）。</div>
      <div class="row between wrap" style={{ gap: 8 }}>
        <span>MCPサーバーを使う</span>
        <Toggle checked={!!c.mcpOk} onChange={(v) => { if (v) setAskOk(true); else setChatCfg({ mcpOk: false }); }} label="MCPサーバーを使う" />
      </div>
      {list.length > 0 && (
        <ul class="ac-mcp-list">
          {list.map((s) => (
            <li data-mcp-item>
              <div class="ac-mcp-m"><b>{s.label}</b><span class="small sub">{s.url}</span><span class="tiny sub">{s.tools ? `使う道具：${s.tools}` : '使う道具：すべて'}{getMcpToken(s.id) ? '・認証トークンあり' : ''}{checkMcpUrl(s.url) ? `・${checkMcpUrl(s.url)}` : ''}</span></div>
              <Toggle checked={s.on} onChange={(v) => put(list.map((x) => (x.id === s.id ? { ...x, on: v } : x)))} label={`${s.label}を使う`} />
              <button class="btn sm ghost" onClick={() => del(s)} data-mcp-del>削除</button>
            </li>
          ))}
        </ul>
      )}
      {list.length < MCP_MAX ? (
        <div class="ac-mcp-add">
          <input class="ac-set-in" placeholder="名前（例：ニュース検索）" value={label} onInput={(e) => setLabel(e.currentTarget.value)} aria-label="MCPサーバーの名前" />
          <input class="ac-set-in" type="url" inputMode="url" placeholder="https://… のURL" value={url} onInput={(e) => setUrl(e.currentTarget.value)} aria-label="MCPサーバーのURL" data-mcp-url />
          <input class="ac-set-in" type="password" autocomplete="off" spellcheck={false} placeholder="認証トークン（必要なときだけ）" value={tok} onInput={(e) => setTok(e.currentTarget.value)} aria-label="認証トークン" />
          <input class="ac-set-in" placeholder="使う道具の名前（空欄＝すべて）" value={tools} onInput={(e) => setTools(e.currentTarget.value)} aria-label="使う道具の名前" />
          {urlErr && <div class="small down" data-mcp-err>{urlErr}</div>}
          <div><button class="btn sm" disabled={!url.trim() || !!urlErr} onClick={add} data-mcp-add>登録する</button></div>
        </div>
      ) : <div class="small sub">登録できるのは{MCP_MAX}件までです。</div>}
      <div class="small sub">認証トークンはAPIキーと同じく、この端末のブラウザの中だけに保存します（セーブデータ・書き出し・クラウド保存には入りません）。読み取りだけの道具に絞ることを勧めます。外部AIを使うときだけ働き、内蔵型・ブラウザ内AIでは使いません。</div>
      {askOk && (
        <Modal title="MCPサーバーを使いますか？" onClose={() => setAskOk(false)}>
          <div class="ac-confirm">
            <p>オンにすると、外部AIが必要と判断したときに、登録したMCPサーバーへ問い合わせます（接続するのは Anthropic のAPIです）。</p>
            <div class="ac-set-box"><ul>
              <li>MCPサーバーに渡るのは、AIが作った問い合わせ（検索語など）です。質問の内容が含まれることがあります。ゲームの資産などの数字は渡さないようAIに指示していますが、完全には保証できません</li>
              <li>MCPサーバーの運営者が、その問い合わせを見ることができます。信頼できるサーバーだけを登録してください</li>
              <li>書き込み・送信・購入などができる道具は、「使う道具の名前」で外すことを勧めます</li>
              <li>MCPの道具はゲームを操作できません。利用料・制限はサーバーの提供元によります</li>
            </ul></div>
            <div class="ac-cf-btns"><button class="btn" onClick={() => setAskOk(false)}>やめる</button><button class="btn gold" onClick={() => { setChatCfg({ mcpOk: true }); setAskOk(false); }} data-mcp-ok>許可して使う</button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
