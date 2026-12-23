/**
 * Class 7: an offline, read-only MCP fixture over stdio. It advertises exactly one resource,
 * `bag-sample://lesson/card`, backed by the one sample file next to it. It registers no
 * tools or prompts, writes nothing, reads no other path, opens no network transport and
 * needs no credentials. The website never starts or contacts it.
 */
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

export const sampleUri = 'bag-sample://lesson/card';
// One fixed file, resolved from this module, never from a request.
const sampleFile = new URL('./sample/card.json', import.meta.url);

const server = new McpServer({ name: 'bag-showcase-lesson-sample', version: '0.0.0' });

server.registerResource(
  'lesson-card',
  sampleUri,
  { title: 'Practice card', description: 'One offline sample bag card for the lesson.', mimeType: 'application/json' },
  async uri => ({
    contents: [{ uri: uri.href, mimeType: 'application/json', text: readFileSync(sampleFile, 'utf8').trim() }],
  }),
);

await server.connect(new StdioServerTransport());
