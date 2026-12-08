// v26.3 ゲーム内チャットの外部AIから MCP サーバーを使う：許可・オンのサーバーだけ・送る内容・回答の注記
import { describe, it, expect, vi } from 'vitest';
import { buildMcp, checkMcpUrl, apiName, MCP_BETA } from '../src/ui/chat/mcp';

vi.stubGlobal('navigator', { onLine: true });
vi.mock('../src/ui/store', () => ({ game: { advisor: { chat: () => ({ blocks: [{ t: 'text', text: '内蔵型の回答' }], actions: [], chips: [], topic: 'x', mem: { turns: 0 } }) } } }));
const calls: Record<string, unknown>[] = [];
vi.mock('@anthropic-ai/sdk', () => {
  class A {
    beta = { messages: { create: async (p: Record<string, unknown>) => { calls.push(p); return { stop_reason: 'end_turn', content: [
      { type: 'mcp_tool_use', id: 'm1', name: 'search', server_name: 'mcp_s1', input: { q: '金利' } },
      { type: 'mcp_tool_result', tool_use_id: 'm1', content: [{ type: 'text', text: '結果' }] },
      { type: 'text', text: '一般的には、金利が上がると借入の負担が増えます。' },
    ] }; } } };
    static APIError = class extends Error {}; static BadRequestError = class extends Error {}; static AuthenticationError = class extends Error {}; static PermissionDeniedError = class extends Error {}; static NotFoundError = class extends Error {}; static RateLimitError = class extends Error {}; static APIConnectionError = class extends Error {};
  }
  return { default: A };
});

const srv = (o: Partial<{ id: string; label: string; url: string; on: boolean; tools: string }> = {}) => ({ id: 's1', label: 'ニュース検索', url: 'https://mcp.example.com/mcp', on: true, ...o });

describe('MCP の設定', () => {
  it('外部AIの許可とMCPの許可の両方がないと使わない', () => {
    expect(buildMcp({ extOk: true, mcpOk: false, mcp: [srv()] })).toBeNull();
    expect(buildMcp({ extOk: false, mcpOk: true, mcp: [srv()] })).toBeNull();
    expect(buildMcp({ extOk: true, mcpOk: true, mcp: [srv({ on: false })] })).toBeNull();
  });
  it('オンのサーバーだけ・トークンは端末から・道具の絞り込み', () => {
    const r = buildMcp({ extOk: true, mcpOk: true, mcp: [srv({ tools: 'search, fetch' }), srv({ id: 's2', on: false })] }, (id) => (id === 's1' ? 'tok' : ''))!;
    expect(r.servers).toEqual([{ type: 'url', url: 'https://mcp.example.com/mcp', name: 'mcp_s1', authorization_token: 'tok' }]);
    expect(r.toolsets).toEqual([{ type: 'mcp_toolset', mcp_server_name: 'mcp_s1', default_config: { enabled: false }, configs: { search: { enabled: true }, fetch: { enabled: true } } }]);
    expect(r.label.mcp_s1).toBe('ニュース検索');
  });
  it('URL は https のインターネット上のものだけ', () => {
    expect(checkMcpUrl('https://mcp.example.com/sse')).toBeNull();
    expect(checkMcpUrl('http://mcp.example.com')).toContain('https');
    expect(checkMcpUrl('https://localhost:3000')).toBeTruthy();
    expect(checkMcpUrl('https://user:pw@mcp.example.com')).toBeTruthy();
    expect(checkMcpUrl('なにか')).toBeTruthy();
    expect(apiName(srv({ id: 'a b/c' }))).toBe('mcp_abc');
  });
});

describe('外部AIのリクエスト', async () => {
  const E = await import('../src/ui/chat/engines');
  const req = { text: '金利が上がるとどうなる？', route: '/', level: 'normal', detail: 'normal' } as never;
  const base = { on: true, dock: true, auto: true, level: 'normal', detail: 'normal', engine: 'external', keep: true, extOk: true, extBase: 'https://relay.example.com' } as const;

  it('MCPがオンのときだけ、ベータとサーバーと道具の組を送り、使った道具を注記する', async () => {
    calls.length = 0;
    const out = await E.runEngine(req, { ...base, mcpOk: true, mcp: [srv()] } as never, [], new AbortController().signal, () => undefined);
    const p = calls[0] as { betas: string[]; mcp_servers: unknown[]; tools: { type?: string }[]; system: { text: string }[] };
    expect(p.betas).toContain(MCP_BETA);
    expect(p.mcp_servers).toHaveLength(1);
    expect(p.tools.filter((t) => t.type === 'mcp_toolset')).toHaveLength(1);
    expect(p.system[0].text).toContain('MCPの道具で、送信・投稿');
    expect(out.engine).toBe('external');
    expect(JSON.stringify(out.blocks)).toContain('ニュース検索の「search」');
    expect(out.actions).toEqual([]);
  });
  it('MCPの許可がなければ、MCPの部分を送らない', async () => {
    calls.length = 0;
    await E.runEngine(req, { ...base, mcpOk: false, mcp: [srv()] } as never, [], new AbortController().signal, () => undefined);
    const p = calls[0] as { betas: string[]; mcp_servers?: unknown; tools: { type?: string }[] };
    expect(p.betas).not.toContain(MCP_BETA);
    expect(p.mcp_servers).toBeUndefined();
    expect(p.tools.some((t) => t.type === 'mcp_toolset')).toBe(false);
  });
});
