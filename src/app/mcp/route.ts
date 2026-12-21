import { handleMcpHttp, mcpPreflight } from '@/lib/mcp/handler';

// Twiggy MCP server: Streamable HTTP, stateless, one bearer token per user.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const POST = (request: Request) => handleMcpHttp(request);
export const GET = (request: Request) => handleMcpHttp(request);
export const DELETE = (request: Request) => handleMcpHttp(request);
export const OPTIONS = () => mcpPreflight();
