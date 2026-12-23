# Class 7 · Read one offline sample with MCP (developer only)

**Learning goal:** See how a Model Context Protocol client discovers and reads a resource, using a local fixture that cannot write anything or reach any service.

**Exercise:** In `lesson/mcp/`, a stdio server advertises one resource, `bag-sample://lesson/card`, backed by the read-only file `sample/card.json`. The client calls `resources/list`, then `resources/read` on that exact URI.

**Pass/fail check:** the client lists exactly `bag-sample://lesson/card` and reads `{"name":"Practice crescent","stock":"Available"}`. Any other URI is refused. The website build and every visitor and owner check still pass with this folder uninstalled or removed.

This class is for developers. The shop owner never installs or runs MCP, and the website never uses it.

## Steps

1. `cd lesson/mcp`, then `npm ci`. **Expect:** the MCP SDK installs into `lesson/mcp/node_modules/` only. The app's own `package.json` does not change.
2. `npm run client`. **Expect:**

   ```text
   resources/list: bag-sample://lesson/card
   resources/read bag-sample://lesson/card: {"name":"Practice crescent","stock":"Available"}
   ```

3. `npm test`. **Expect:** 5 passing checks. The server runs over stdio with an empty environment and its networking disabled. It offers no tools or prompts. Other URIs, file paths and look-alike URIs are refused.
4. Back in the project folder, delete `lesson/mcp/node_modules/` (or the whole `lesson/mcp/` folder in a scratch copy) and run `npm test`. **Expect:** every website check still passes. `src/mcp-independence.test.ts` and `tests/browser/release-privacy.spec.ts` confirm that the app has no MCP dependency or import and that `dist/` has no lesson code.

**Stop** if the client lists anything other than the one URI, or if a read of a different URI returns content.

Boundaries: no MCP tools, no writes, no arbitrary filesystem paths, no network transport, no production credentials, and no Firebase or Instagram connection.
