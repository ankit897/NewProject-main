/**
 * Rebuilds `lesson/seed/` (Class 6, Part A). Run it with `npm run lesson:make-seed`, which
 * starts the loopback emulators for `demo-bag-showcase`, runs this script and exports the
 * result on exit. Only practice identities and one synthetic bag go in; nothing here can
 * reach a live project.
 *
 * The emulator admin access below (`Authorization: Bearer owner`) is local setup only.
 */
import { readFileSync } from 'node:fs';

const projectId = 'demo-bag-showcase';
const namespace = 'demo-bag-showcase-default-rtdb';
const auth = 'http://127.0.0.1:9099';
const database = 'http://127.0.0.1:9000';
const admin = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

/** The stable practice ID for the seeded bag. Never reuse it for a real listing. */
export const practiceId = 'a1c7e0d2-5b3f-4e6a-8c9d-0f1e2d3c4b5a';

const users = [
  { localId: 'practice-owner-uid', email: 'owner@practice.invalid', password: 'practice-owner-only' },
  { localId: 'practice-other-uid', email: 'other@practice.invalid', password: 'practice-other-only' },
];

async function ok(response, action) {
  if (!response.ok) throw new Error(`${action} failed with HTTP ${response.status}: ${await response.text()}`);
}

for (const user of users) {
  await ok(await fetch(`${auth}/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts`, {
    method: 'POST', headers: admin, body: JSON.stringify(user),
  }), `Creating ${user.email}`);
}

const jpeg = readFileSync(new URL('./practice-crescent.jpg', import.meta.url));
const tree = {
  bags: { [practiceId]: { name: 'Practice crescent', stock: 'Available' } },
  photos: { [practiceId]: { jpegBase64: jpeg.toString('base64'), width: 640, height: 800 } },
  published: { [practiceId]: true },
};
await ok(await fetch(`${database}/.json?ns=${namespace}`, { method: 'PUT', headers: admin, body: JSON.stringify(tree) }), 'Writing the practice bag');
console.log(`Seeded one practice bag ${practiceId} and two practice identities.`);
