import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/**
 * Class 7, task 9.2: the website never needs the MCP lesson. Its dependencies, sources,
 * tests and build inputs stay apart from `lesson/mcp/`, so every visitor and owner suite
 * runs with that folder uninstalled or removed.
 */
function files(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(?:ts|tsx|mjs|js|json|html)$/.test(entry.name))
    .map(entry => join(entry.parentPath, entry.name));
}

it('keeps MCP out of the app’s dependencies and lockfile', () => {
  const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as Record<string, Record<string, string> | undefined>;
  const declared = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
  expect(declared.filter(name => /modelcontextprotocol|mcp/i.test(name))).toEqual([]);
  // The Firebase CLI (a dev tool) brings its own copy; nothing the site ships depends on it.
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, { dev?: boolean }> };
  const mcpPackages = Object.entries(lock.packages).filter(([path]) => path.includes('@modelcontextprotocol'));
  expect(mcpPackages.filter(([, entry]) => entry.dev !== true).map(([path]) => path)).toEqual([]);
  expect(Object.values(manifest.scripts ?? {}).filter(command => command.includes('lesson/mcp'))).toEqual([]);
});

it('never imports the lesson from app code, practice inputs or the app’s test suites', () => {
  const self = join('src', 'mcp-independence.test.ts');
  for (const file of [...files('src'), ...files('practice'), ...files('tests'), 'index.html', 'vite.config.ts'].filter(file => file !== self)) {
    const text = readFileSync(file, 'utf8');
    expect(text, file).not.toMatch(/lesson\/mcp|bag-sample:\/\/|@modelcontextprotocol/);
  }
  const vitestConfig = readFileSync('vitest.config.ts', 'utf8');
  expect(vitestConfig).not.toContain('lesson/mcp');
  expect(vitestConfig).toContain("'lesson/*.test.ts'");
});
