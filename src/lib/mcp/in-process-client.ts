import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { AuthInfo } from '@modelcontextprotocol/server';
import { getMcpHandler } from './handler';

/**
 * Genie talks to the same MCP server that Claude, Cursor or the MCP Inspector use, over the
 * real protocol. The transport's fetch is wired straight into the handler, so there is no
 * network hop; the user comes from Genie's authenticated session instead of a bearer token.
 */
export async function connectInProcessMcp(userId: string): Promise<Client> {
  const authInfo: AuthInfo = {
    token: 'in-process',
    clientId: `genie:${userId}`,
    scopes: ['twiggy'],
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    extra: { userId, channel: 'genie' },
  };
  const transport = new StreamableHTTPClientTransport(new URL('http://twiggy.internal/mcp'), {
    fetch: (url, init) => getMcpHandler().fetch(new Request(url, init), { authInfo }),
  });
  const client = new Client({ name: 'genie', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
  await client.connect(transport);
  return client;
}
