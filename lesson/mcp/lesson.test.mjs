/**
 * Class 7, task 9.2: the offline resource checks. Run with `npm test` in this folder.
 * The server starts with an empty environment (no secrets), over stdio only, with its
 * networking disabled by `offline.mjs`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { openLessonClient, sampleUri } from './client.mjs';

let client;
before(async () => { client = await openLessonClient({ offline: true }); });
after(async () => { await client?.close(); });

test('lists exactly the one sample resource', async () => {
  const { resources } = await client.listResources();
  assert.deepEqual(resources.map(resource => resource.uri), [sampleUri]);
});

test('reads the exact sample', async () => {
  const { contents } = await client.readResource({ uri: sampleUri });
  assert.equal(contents.length, 1);
  assert.equal(contents[0].text, '{"name":"Practice crescent","stock":"Available"}');
  assert.deepEqual(JSON.parse(contents[0].text), { name: 'Practice crescent', stock: 'Available' });
});

test('refuses any other URI, including file paths and look-alikes', async () => {
  for (const uri of ['bag-sample://lesson/other', 'bag-sample://lesson/card/../secret', 'file:///etc/passwd', 'bag-sample://lesson/card?x=1', 'https://example.com/card']) {
    await assert.rejects(client.readResource({ uri }), `${uri} must be refused`);
  }
});

test('offers no tools, prompts or write capability', async () => {
  const capabilities = client.getServerCapabilities();
  assert.equal(capabilities.tools, undefined);
  assert.equal(capabilities.prompts, undefined);
  await assert.rejects(client.listTools());
  await assert.rejects(client.callTool({ name: 'write', arguments: {} }));
});

test('the server has no network transport, filesystem write or credential use', () => {
  const source = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /node:(?:http|https|net|dgram|tls)|fetch\(|StreamableHTTP|SSEServer|writeFile|appendFile|process\.env|firebase|instagram/i);
  assert.match(source, /StdioServerTransport/);
});
