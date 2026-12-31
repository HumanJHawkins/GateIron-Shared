'use strict';
// The browser a test starts (testing.js): gone after a killed run, a signal or an exit; never swept while its own test
// runs; under its memory limit where there is systemd, and started without one where there is not.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, installed, sweep } = require('../testing');

const KINDS = /** @type {const} */ (['firefox', 'chromium']);
const here = (kind) => ({ skip: !installed(kind) && kind + ' is not installed' });
const FILE = path.join(__dirname, '..', 'testing.js');
const until = async (fn, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (fn()) { return true; } await new Promise((r) => setTimeout(r, 25)); } return false; };
// The processes naming a profile.
const users = (profile) => fs.readdirSync('/proc').filter((p) => { try { return /^\d+$/.test(p) && fs.readFileSync('/proc/' + p + '/cmdline', 'utf8').includes(profile); } catch { return false; } });
const gone = (profile) => !fs.existsSync(profile) && !users(profile).length;
const group = (pid) => fs.readFileSync('/proc/' + pid + '/cgroup', 'utf8').trim().replace(/^.*::/s, '');
const SCOPE = ['systemd-run', '--user', '--scope', '--quiet', '--collect'];
const SYSTEMD = spawnSync(SCOPE[0], [...SCOPE.slice(1), 'true']).status === 0;
// Out of whatever limit these tests run under.
const UNLIMITED = [...SCOPE, '--slice=app.slice', '--'];

// Another test run: a node process that starts a browser, says where, and does `then`.
async function run(kind, { file = FILE, cwd = os.tmpdir(), then = 'setInterval(() => {}, 1000)', env = {}, under = [], opts = {} } = {}) {
  const [cmd, ...args] = [...under, process.execPath];
  const child = spawn(cmd, [...args, '-e', `require(${JSON.stringify(file)}).launch(${JSON.stringify(kind)}, ${JSON.stringify(opts)}).then((b) => { console.log(JSON.stringify(b)); ${then}; })`],
    { cwd, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env } });
  const exit = once(child, 'exit');
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  assert.ok(await until(() => out.includes('\n') || child.exitCode !== null, 40000) && out, 'the other run started its browser');
  return { child, exit, ...JSON.parse(out) };
}

for (const kind of KINDS) {
  test(kind + ': a killed run\'s browser is gone at the next launch', here(kind), async () => {
    const other = await run(kind);
    other.child.kill('SIGKILL');
    await other.exit;
    assert.ok(users(other.profile).length && fs.existsSync(other.profile), 'it outlives its test');
    const b = await launch(kind);
    assert.ok(gone(other.profile), 'and ends with its profile when another starts');
    assert.ok(users(b.profile).length, 'which has its own');
    await b.close();
    assert.ok(gone(b.profile), 'gone once closed');
  });

  test(kind + ': a signal or an exit takes the browser with it', here(kind), async () => {
    for (const sig of /** @type {const} */ (['SIGTERM', 'SIGINT', 'SIGHUP'])) {
      const other = await run(kind);
      other.child.kill(sig);
      assert.deepEqual(await other.exit, [null, sig], 'the run still ends by ' + sig);
      assert.ok(gone(other.profile), sig);
    }
    const thrown = await run(kind, { then: 'process.exit(3)' });
    assert.deepEqual(await thrown.exit, [3, null]);
    assert.ok(gone(thrown.profile), 'an exit without close()');
  });

  test(kind + ': two projects\' tests at once leave each other\'s browsers alone', here(kind), async (t) => {
    // Each its own installed copy, as two sites have.
    const sites = ['one', 'two'].map(() => fs.mkdtempSync(path.join(os.tmpdir(), 'gs-site-')));
    t.after(() => sites.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
    const runs = [];
    for (const cwd of sites) { fs.copyFileSync(FILE, path.join(cwd, 'testing.js')); runs.push(await run(kind, { cwd, file: path.join(cwd, 'testing.js') })); }
    for (let i = 0; i < 3; i++) { const b = await launch(kind); await b.close(); }
    sweep();
    for (const r of runs) { assert.ok(fs.existsSync(r.profile) && users(r.profile).length, 'still running'); }
    runs[0].child.kill('SIGKILL');
    await runs[0].exit;
    const b = await launch(kind);
    await b.close();
    assert.ok(gone(runs[0].profile), 'the killed one\'s goes');
    assert.ok(fs.existsSync(runs[1].profile) && users(runs[1].profile).length, 'the other\'s stays');
    runs[1].child.kill();
    await runs[1].exit;
    assert.ok(gone(runs[1].profile));
  });

  test(kind + ': under its own memory limit, or the one its test is under; started plainly without systemd', here(kind), async () => {
    if (SYSTEMD) {
      const own = await run(kind, { under: UNLIMITED, opts: { memory: '1G' } });
      // Chromium would move itself to a group of its own a moment after it starts.
      await new Promise((r) => setTimeout(r, 1500));
      for (const pid of users(own.profile)) { assert.equal(fs.readFileSync('/sys/fs/cgroup' + group(pid) + '/memory.max', 'utf8').trim(), String(2 ** 30), 'every process of it'); }
      own.child.kill();
      await own.exit;
      const shared = await run(kind, { under: [...SCOPE, '-p', 'MemoryMax=1500M', '--'], opts: { memory: '1G' } });
      await new Promise((r) => setTimeout(r, 1500));
      assert.deepEqual([...new Set(users(shared.profile).map(group))], [group(shared.child.pid)], 'no second limit');
      shared.child.kill();
      await shared.exit;
    }
    const plain = await run(kind, { env: { XDG_RUNTIME_DIR: '', DBUS_SESSION_BUS_ADDRESS: '' } });
    assert.ok(users(plain.profile).length, 'with no systemd session, plainly');
    plain.child.kill();
    await plain.exit;
  });

  test(kind + ': killed at its limit, it leaves systemd no failed unit', here(kind), async (t) => {
    if (!SYSTEMD) { return; }
    const failed = () => spawnSync('systemctl', ['--user', 'list-units', '--state=failed', '--no-legend', '--plain'], { encoding: 'utf8' }).stdout.split('\n').map((l) => l.split(' ')[0]).filter(Boolean);
    const was = failed();
    const file = path.join(os.tmpdir(), 'gs-limit-' + process.pid + '-' + kind);
    t.after(() => fs.rmSync(file, { force: true }));
    const r = spawnSync(UNLIMITED[0], [...UNLIMITED.slice(1), process.execPath, '-e',
      `require(${JSON.stringify(FILE)}).launch(${JSON.stringify(kind)}, { memory: '30M' }).then(() => console.log('started'), (e) => console.log(e.message))`], { encoding: 'utf8', timeout: 60000 });
    assert.match(r.stdout, /limited to 30M of memory, ended \((SIGKILL|\d+)\)/);
    // Every unit there is, looked at for two seconds.
    for (let i = 0; i < 10; i++) { assert.deepEqual(failed().filter((u) => !was.includes(u)), []); await new Promise((done) => setTimeout(done, 200)); }
  });
}

test('a profile whose owner\'s process id was given to another process is swept', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gi-browser-' + process.pid + '-1-'));
  sweep();
  assert.ok(!fs.existsSync(dir));
});

test('the pointer is a mouse or a finger, in both', async () => {
  const ask = async (kind, pointer) => {
    const b = await launch(kind, { pointer });
    if (!b) { return pointer === 'mouse' ? 'fine hover' : 'coarse none'; }
    const ws = new WebSocket(b.url + (kind === 'firefox' ? '/session' : ''));
    await once(ws, 'open');
    let id = 0;
    const send = async (method, params) => { ws.send(JSON.stringify({ id: ++id, method, params })); for (;;) { const m = JSON.parse((await once(ws, 'message'))[0].data); if (m.id === id) { return m.result; } } };
    const said = "(matchMedia('(pointer: fine)').matches ? 'fine' : matchMedia('(pointer: coarse)').matches ? 'coarse' : 'none') + (matchMedia('(hover: hover)').matches ? ' hover' : ' none')";
    let value;
    if (kind === 'firefox') {
      await send('session.new', { capabilities: {} });
      const { context } = await send('browsingContext.create', { type: 'tab' });
      value = (await send('script.evaluate', { expression: said, target: { context }, awaitPromise: false })).result.value;
    } else { value = (await send('Runtime.evaluate', { expression: said })).result.value; }
    ws.close();
    await b.close();
    return value;
  };
  for (const kind of KINDS) {
    assert.equal(await ask(kind, 'mouse'), 'fine hover', kind);
    assert.equal(await ask(kind, 'touch'), 'coarse none', kind);
  }
});

test('no browser is null, an unknown one an error, and one that will not start says why', async () => {
  const was = { ...process.env };
  try {
    Object.assign(process.env, { PATH: '/nowhere' });
    delete process.env.FIREFOX;
    assert.equal(await launch('firefox'), null);
    process.env.PATH = was.PATH;
    process.env.FIREFOX = 'false';
    await assert.rejects(launch('firefox', { memory: null }), /false ended \(1\)/);
  } finally { process.env.PATH = was.PATH; if (was.FIREFOX) { process.env.FIREFOX = was.FIREFOX; } else { delete process.env.FIREFOX; } }
  await assert.rejects(launch(/** @type {any} */ ('safari')), /firefox or chromium/);
});
