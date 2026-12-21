import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { POST as evalTokenPost } from '@/app/api/eval/token/route';
import { handleMcpHttp } from '@/lib/mcp/handler';

export interface EvalProfile {
  diet: string;
  allergens?: string[];
  city?: string;
  budget?: number;
}

/** Calls the real POST /api/eval/token route handler. */
export async function evalToken(profile: EvalProfile): Promise<{ token: string; profile: { user_id: string } }> {
  const response = await evalTokenPost(
    new Request('http://localhost/api/eval/token', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(profile),
    }),
  );
  if (response.status !== 201) throw new Error(`eval token failed: ${response.status} ${await response.text()}`);
  return response.json();
}

/** A real MCP client whose HTTP requests go straight into the /mcp route handler (bearer auth included). */
export async function mcpClient(token: string, mode: 'auto' | 'legacy' = 'auto'): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
    fetch: (url, init) => {
      const headers = new Headers(init?.headers);
      headers.set('authorization', `Bearer ${token}`);
      return handleMcpHttp(new Request(url, { ...init, headers }));
    },
  });
  const client = new Client(
    { name: 'twiggy-tests', version: '1.0.0' },
    mode === 'auto' ? { versionNegotiation: { mode: 'auto' } } : {},
  );
  await client.connect(transport);
  return client;
}

export interface ToolCallResult {
  isError?: boolean;
  structuredContent?: unknown;
  content?: Array<{ type: string; text?: string }>;
}

export async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<ToolCallResult> {
  return (await client.callTool({ name, arguments: args })) as ToolCallResult;
}

/** Returns structuredContent of a successful call, or throws with the tool's error text. */
export async function ok<T = any>(client: Client, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const result = await call(client, name, args);
  if (result.isError) throw new Error(`${name} failed: ${result.content?.[0]?.text}`);
  return result.structuredContent as T;
}

/** Calls a tool that is expected to fail and returns its error code and message. */
export async function fails(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<{ code: string; message: string; hint?: string; details?: any }> {
  const result = await call(client, name, args);
  if (!result.isError) throw new Error(`${name} unexpectedly succeeded: ${JSON.stringify(result.structuredContent)}`);
  return JSON.parse(result.content?.[0]?.text ?? '{}').error;
}
