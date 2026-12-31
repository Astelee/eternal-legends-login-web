// Test the real carregarJogo() from web/index.html against a local game
// server (worktree, with the autostart + asset-CORS change). Verifies the
// loader parsing, the streaming download and the real byte progress.
// Run: node test-carregar-jogo.mjs [game-server-root]
// Defaults to the login-skip worktree server.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
const gameRoot = process.argv[2]
  || path.resolve(here, '../wartune-ultra/worktree-login-skip');

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function waitForHealth(baseUrl, child, getOutput) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited early: ${getOutput()}`);
    try {
      const r = await fetch(`${baseUrl}/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`server did not become healthy: ${getOutput()}`);
}

// Extract the real carregarJogo source from web/index.html and run it.
const html = fs.readFileSync(path.join(here, 'web/index.html'), 'utf8');
const start = html.indexOf('async function carregarJogo(');
const end = html.indexOf('async function telaCarregamento(', start);
if (start < 0 || end < 0 || end <= start) throw new Error('carregarJogo not found in web/index.html');
const source = html.slice(start, end);
const ctx = vm.createContext({ fetch, console, Number, Math, Set, Error });
vm.runInContext(source + '\ncarregarJogo;', ctx);
const carregarJogo = ctx.carregarJogo;
if (typeof carregarJogo !== 'function') throw new Error('carregarJogo did not evaluate to a function');

const config = JSON.parse(fs.readFileSync(path.join(here, 'web/config.json'), 'utf8'));
const tamanhos = config.recursos_jogo || {};
const manifestTotal = Object.values(tamanhos).reduce((s, v) => s + v, 0);
console.log(`manifest: ${Object.keys(tamanhos).length} files, ${manifestTotal} bytes`);

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wartune-login-jogo-'));
const port = await freePort();
const adminPort = await freePort();
const baseUrl = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, [path.join(gameRoot, 'server/index.js')], {
  cwd: gameRoot,
  env: {
    ...process.env,
    WARTUNE_DATA_DIR: path.join(tempRoot, 'data'),
    WARTUNE_LOG_DIR: path.join(tempRoot, 'logs'),
    WARTUNE_HOST: '127.0.0.1',
    WARTUNE_PORT: String(port),
    WARTUNE_ADMIN_PORT: String(adminPort),
    CLIENT_PROTOCOL_VERSION: '4.2.0.0',
    CLIENT_ASSET_VERSION: '4.2.1.0',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
child.stdout.setEncoding('utf8').on('data', (c) => { output += c; });
child.stderr.setEncoding('utf8').on('data', (c) => { output += c; });
const childExited = new Promise((r) => child.once('exit', r));

let failures = 0;
function check(cond, msg) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!cond) failures++;
}

try {
  await waitForHealth(baseUrl, child, () => output);

  // The loader URL list (what the client actually loads) must parse to the
  // same files the manifest covers.
  const loader = await (await fetch(`${baseUrl}/index.js`)).text();
  const re = /["']((?:libs|js)\/[^"'\s]+\.js(?:\?[^"'\s]*)?)["']/g;
  const parsed = new Set();
  let m;
  while ((m = re.exec(loader))) {
    if (m[1].includes('/beta/') || m[1].includes('bundle_beta')) continue;
    parsed.add(m[1].split('?')[0]);
  }
  console.log(`loader lists ${parsed.size} release entry scripts`);
  for (const p of parsed) check(p in tamanhos, `manifest covers ${p}`);
  for (const p of Object.keys(tamanhos)) check(parsed.has(p), `loader lists manifest file ${p}`);

  // Run the real download with progress.
  const seen = [];
  const t0 = Date.now();
  await carregarJogo(baseUrl, tamanhos, (p) => seen.push(p));
  const ms = Date.now() - t0;
  console.log(`downloaded in ${ms} ms, ${seen.length} progress callbacks`);
  check(seen.length > 5, 'progress updated multiple times (streaming, not one jump)');
  check(Math.abs(seen[seen.length - 1] - 100) < 0.001, 'progress ends at 100%');
  check(seen.every((v, i) => i === 0 || v >= seen[i - 1] - 0.001), 'progress never goes backwards');
  const firstHundred = seen.findIndex((v) => v >= 100);
  check(firstHundred >= seen.length - 2, 'progress reaches 100 only at the end');
  const mid = seen.find((v) => v >= 50);
  check(mid !== undefined && mid < 100, 'progress passes through 50% (real bytes, not a jump)');
} finally {
  if (child.exitCode === null) {
    child.kill('SIGTERM');
    await Promise.race([childExited, new Promise((r) => setTimeout(r, 2500))]);
  }
  if (child.exitCode === null) child.kill('SIGKILL');
  await childExited;
  fs.rmSync(tempRoot, { recursive: true, force: true });
}

if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log('ALL CHECKS PASSED');
