/**
 * Class 7: the lesson client. It starts `server.mjs` over stdio, lists its resources, then
 * reads the one exact URI and prints the result. Run with `npm run client` in this folder.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

export const sampleUri = 'bag-sample://lesson/card';

/**
 * Opens a client on a fresh server process with an empty environment: no secrets to pass on.
 * `offline` preloads `offline.mjs`, which disables networking inside the server process.
 */
export async function openLessonClient({ offline = false } = {}) {
  const server = new URL('./server.mjs', import.meta.url).pathname;
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: offline ? ['--import', new URL('./offline.mjs', import.meta.url).href, server] : [server],
    env: {},
    stderr: 'pipe',
  });
  const client = new Client({ name: 'bag-showcase-lesson-client', version: '0.0.0' });
  await client.connect(transport);
  return client;
}

if (import.meta.url === new URL(process.argv[1] ?? '', 'file:').href) {
  const client = await openLessonClient();
  try {
    const { resources } = await client.listResources();
    console.log('resources/list:', resources.map(resource => resource.uri).join(', '));
    const { contents } = await client.readResource({ uri: sampleUri });
    console.log(`resources/read ${sampleUri}:`, contents[0]?.text);
  } finally {
    await client.close();
  }
}
