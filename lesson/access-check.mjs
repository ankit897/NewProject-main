#!/usr/bin/env node
/**
 * Class 6, Part B3: the confirmed-database access check, as an ordinary Firebase client.
 *
 *   npm run lesson:access                        rehearsal on the local emulators (prompts)
 *   npm run lesson:access -- --rehearsal-auto    rehearsal on the emulators with the practice
 *                                                identities and no prompts (used by tests)
 *   npm run lesson:access -- --live --project "<PROJECT_ID>" --database "<DB_URL>" --id "<PRACTICE_ID>"
 *                                                LIVE: a person at a terminal, after the target
 *                                                card matches and with the owner's permission
 *
 * Four rows, one synthetic bag, nothing else:
 *   1. owner UID   publishes the synthetic JPEG as “Practice crescent” → accepted, Available
 *   2. signed out  sets stock to Sold out                              → PERMISSION_DENIED, Available
 *   3. other UID   makes the same stock write                          → PERMISSION_DENIED, Available
 *   4. owner UID   makes the same stock write                          → accepted, Sold out
 *
 * Before each write it shows the actual project, database URL, practice ID, the session's
 * actual UID (or “signed out”) and the proposed change, and asks for confirmation. It stops
 * on any unexpected result. No Admin SDK, database secret, console write, CLI account
 * switch or user provisioning; credentials are typed privately and never printed.
 * It is never part of a build, CI job or “run all”.
 */
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const usage = `Usage:
  npm run lesson:access                       (rehearsal on the local emulators)
  npm run lesson:access -- --rehearsal-auto   (rehearsal, practice identities, no prompts)
  npm run lesson:access -- --live --project "<PROJECT_ID>" --database "<DB_URL>" --id "<PRACTICE_ID>"`;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const liveDatabase = /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.(?:firebaseio\.com|firebasedatabase\.app)\/?$/;
const liveProject = /^(?!demo-)[a-z][a-z0-9-]{4,28}[a-z0-9]$/;

const emulator = {
  projectId: 'demo-bag-showcase',
  apiKey: 'demo-bag-showcase-emulator-only',
  authUrl: 'http://127.0.0.1:9099',
  host: '127.0.0.1',
  port: 9000,
  namespace: 'demo-bag-showcase-default-rtdb',
  ownerUid: 'practice-owner-uid',
  otherUid: 'practice-other-uid',
  owner: { email: 'owner@practice.invalid', password: 'practice-owner-only' },
  other: { email: 'other@practice.invalid', password: 'practice-other-only' },
};

class Stop extends Error {
  constructor(message, code = 1) {
    super(message);
    this.code = code;
  }
}

/** Strict arguments: anything unexpected refuses before any connection exists. */
export function parseArguments(argv, environment = process.env, terminal = { stdin: process.stdin.isTTY, stdout: process.stdout.isTTY }) {
  const options = { live: false, auto: false, project: undefined, database: undefined, id: undefined, ownerUid: undefined };
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    const value = () => {
      const next = argv[++index];
      if (next === undefined || next.startsWith('--')) throw new Stop(`${argument} needs a value.\n${usage}`, 2);
      return next;
    };
    if (argument === '--live') options.live = true;
    else if (argument === '--rehearsal-auto') options.auto = true;
    else if (argument === '--project') options.project = value();
    else if (argument === '--database') options.database = value();
    else if (argument === '--id') options.id = value();
    else if (argument === '--owner-uid') options.ownerUid = value();
    else throw new Stop(`Unknown argument “${argument}”.\n${usage}`, 2);
  }
  if (options.id !== undefined && !uuid.test(options.id)) throw new Stop('--id must be the reserved, unused lowercase UUID <PRACTICE_ID>.', 2);
  if (!options.live) {
    if (options.project !== undefined || options.database !== undefined) {
      throw new Stop('--project and --database name a live target. Without --live this is a rehearsal on the local emulators only.', 2);
    }
    if (options.ownerUid !== undefined && !options.auto) throw new Stop('--owner-uid is only for the automated rehearsal.', 2);
    return options;
  }
  // Live: a person at a terminal, with every target named explicitly.
  if (options.auto || options.ownerUid !== undefined) throw new Stop('Live mode never runs unattended: remove --rehearsal-auto and --owner-uid.', 2);
  if (environment.CI) throw new Stop('Live mode refuses to run in CI or any automated job.', 2);
  if (!terminal.stdin || !terminal.stdout) throw new Stop('Live mode needs a person at an interactive terminal. Nothing was contacted.', 2);
  const missing = ['project', 'database', 'id'].filter(name => options[name] === undefined);
  if (missing.length > 0) throw new Stop(`Live mode needs ${missing.map(name => `--${name}`).join(', ')} from the matched target card.\n${usage}`, 2);
  if (!liveProject.test(options.project)) throw new Stop('--project must be the literal <PROJECT_ID> from the card, not a demo- project or placeholder.', 2);
  if (!liveDatabase.test(options.database)) throw new Stop('--database must be the exact https://… <DB_URL> from the card.', 2);
  options.database = options.database.replace(/\/$/, '');
  return options;
}

function ask(question, { hidden = false } = {}) {
  return new Promise(resolve => {
    const lines = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Echo nothing while a password is typed.
      lines._writeToOutput = text => { if (text.includes(question)) process.stdout.write(question); };
    }
    lines.question(question, answer => {
      lines.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

async function run(options) {
  const live = options.live;
  const label = live ? 'LIVE' : 'REHEARSAL ONLY (local emulators, demo-bag-showcase)';
  const say = text => console.log(live ? text : `[rehearsal] ${text}`);
  const projectId = live ? options.project : emulator.projectId;
  const databaseUrl = live ? options.database : `http://${emulator.host}:${emulator.port}?ns=${emulator.namespace}`;
  const id = options.id ?? (live ? undefined : crypto.randomUUID());
  const interactive = !options.auto;

  console.log(`\n${label}\nProject: ${projectId}\nDatabase: ${databaseUrl}\nPractice ID: ${id}\n`);
  let apiKey = emulator.apiKey;
  let ownerUid = options.ownerUid ?? emulator.ownerUid;
  let otherUid = emulator.otherUid;
  if (live) {
    if (await ask('Type the project ID again to confirm it matches the card: ') !== projectId) throw new Stop('The project does not match. Stop.');
    if (await ask('Type the database URL again to confirm it matches the card: ') !== databaseUrl) throw new Stop('The database URL does not match. Stop.');
    apiKey = await ask('Web API key for this project (public web-app setting): ');
    ownerUid = await ask('<OWNER_UID> from the card: ');
    otherUid = await ask('<OTHER_UID> from the card: ');
    if (!ownerUid || !otherUid || ownerUid === otherUid) throw new Stop('The card needs two different UIDs. Stop.');
  }

  // Only now load the client SDK and open connections.
  const { initializeApp, deleteApp } = await import('firebase/app');
  const { connectAuthEmulator, getAuth, inMemoryPersistence, setPersistence, signInWithEmailAndPassword } = await import('firebase/auth');
  const { connectDatabaseEmulator, getDatabase, ref, update, goOffline } = await import('firebase/database');

  const apps = [];
  async function client(name, credentials, expectedUid) {
    const app = initializeApp({ apiKey, projectId, databaseURL: live ? databaseUrl : databaseUrl, authDomain: `${projectId}.firebaseapp.com` }, name);
    apps.push(app);
    const auth = getAuth(app);
    await setPersistence(auth, inMemoryPersistence);
    const database = getDatabase(app);
    if (!live) {
      connectAuthEmulator(auth, emulator.authUrl, { disableWarnings: true });
      connectDatabaseEmulator(database, emulator.host, emulator.port);
    }
    let uid = 'signed out';
    if (credentials) {
      const email = credentials.email ?? await ask(`Email for ${name} (typed privately, not shown in logs): `);
      const password = credentials.password ?? await ask(`Password for ${name}: `, { hidden: true });
      try {
        uid = (await signInWithEmailAndPassword(auth, email, password)).user.uid;
      } catch (error) {
        throw new Stop(`Sign-in for ${name} failed (${error?.code ?? 'unknown error'}). Stop.`);
      }
      if (uid !== expectedUid) throw new Stop(`The ${name} session is UID ${uid}, not the card's ${expectedUid}. Stop before any write.`);
    }
    return { name, database, uid, close: () => goOffline(database) };
  }

  const ownerCredentials = live ? {} : emulator.owner;
  const otherCredentials = live ? {} : emulator.other;
  const owner = await client('owner', ownerCredentials, ownerUid);
  const visitor = await client('signed-out', null, 'signed out');
  const other = await client('other', otherCredentials, otherUid);

  const restUrl = path => (live ? `${databaseUrl}/${path}.json` : `http://${emulator.host}:${emulator.port}/${path}.json?ns=${emulator.namespace}`);
  async function freshStock() {
    // A signed-out read of the published practice bag: only the server can answer it.
    const response = await fetch(restUrl(`bags/${id}/stock`), { cache: 'no-store' });
    if (!response.ok) return `HTTP ${response.status}`;
    return response.json();
  }

  const jpeg = readFileSync(new URL('./seed-source/practice-crescent.jpg', import.meta.url));
  const rows = [
    { session: owner, change: 'publish the synthetic JPEG as “Practice crescent” (Available)', expect: 'accepted', stock: 'Available',
      write: { [`bags/${id}`]: { name: 'Practice crescent', stock: 'Available' }, [`photos/${id}`]: { jpegBase64: jpeg.toString('base64'), width: 640, height: 800 }, [`published/${id}`]: true } },
    { session: visitor, change: 'set stock to Sold out', expect: 'PERMISSION_DENIED', stock: 'Available', write: { [`bags/${id}/stock`]: 'Sold out' } },
    { session: other, change: 'set stock to Sold out', expect: 'PERMISSION_DENIED', stock: 'Available', write: { [`bags/${id}/stock`]: 'Sold out' } },
    { session: owner, change: 'set stock to Sold out', expect: 'accepted', stock: 'Sold out', write: { [`bags/${id}/stock`]: 'Sold out' } },
  ];

  const results = [];
  try {
    for (const [index, row] of rows.entries()) {
      say(`Row ${index + 1}: ${projectId} · ${databaseUrl} · ${id}`);
      say(`  Session UID: ${row.session.uid}`);
      say(`  Proposed change: ${row.change}`);
      say(`  Expected: ${row.expect}; fresh read ${row.stock}`);
      if (interactive) {
        const prompt = live ? '  Type “yes” only if the owner gave separate permission for this write on this target: ' : '  Type “yes” to send this rehearsal write: ';
        if (await ask(prompt) !== 'yes') throw new Stop(`No confirmation for row ${index + 1}. Stop; the remaining rows stay PENDING.`);
      }
      let server;
      try {
        await Promise.race([
          update(ref(row.session.database), row.write),
          new Promise((_resolve, reject) => setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'TIMEOUT' })), 15_000)),
        ]);
        server = 'accepted';
      } catch (error) {
        server = String(error?.code ?? 'error').toUpperCase().includes('PERMISSION_DENIED') ? 'PERMISSION_DENIED' : String(error?.code ?? 'error');
      }
      const stock = await freshStock();
      say(`  Server: ${server}; fresh read: ${stock}`);
      results.push({ row: index + 1, session: row.session.uid, server, stock });
      if (server !== row.expect || stock !== row.stock) throw new Stop(`Row ${index + 1} was unexpected (server ${server}, stock ${stock}). Stop.`);
    }
  } finally {
    for (const session of [owner, visitor, other]) session.close();
    await Promise.all(apps.map(app => deleteApp(app)));
  }
  console.log(JSON.stringify({ mode: live ? 'live' : 'rehearsal', projectId, practiceId: id, results }));
  say(live ? 'All four rows matched. Record each observed result on the card.' : 'All four rows matched. This is a local rehearsal result, not a live pass.');
}

const invokedDirectly = import.meta.url === new URL(process.argv[1] ?? '', 'file:').href;
if (invokedDirectly) {
  try {
    await run(parseArguments(process.argv.slice(2)));
    process.exit(0);
  } catch (error) {
    console.error(error instanceof Stop ? error.message : `Stopped: ${error?.message ?? error}`);
    process.exit(error instanceof Stop ? error.code : 1);
  }
}
