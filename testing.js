'use strict';
// A headless browser for a site's tests: started, capped, and gone afterwards (docs/testing.md). What a test does in the
// page is the site's own driver's, which connects to `url`.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const START_MS = 30000;
const PREFIX = 'gi-browser-';

const BROWSERS = {
  firefox: { env: 'FIREFOX', names: ['firefox'] },
  chromium: { env: 'TEST_BROWSER', names: ['brave', 'brave-browser', 'google-chrome', 'chromium', 'chromium-browser'] },
};
// Headless reports no pointer at all. Blink's PointerType is none 1, coarse 2, fine 4 and its HoverType none 1, hover 2;
// Firefox's pointer capabilities are coarse 1, fine 2, hover 4.
const POINTERS = {
  mouse: { blink: '--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2', gecko: 6 },
  touch: { blink: '--blink-settings=primaryPointerType=2,availablePointerTypes=2,primaryHoverType=1,availableHoverTypes=1', gecko: 1 },
};

const onPath = (name) => (process.env.PATH || '').split(path.delimiter).map((d) => path.join(d, name)).find((f) => {
  try { fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; }
}) || null;
/** The browser's program, FIREFOX or TEST_BROWSER naming another; null when there is none. @param {'firefox' | 'chromium'} kind */
function installed(kind) {
  const b = BROWSERS[kind];
  if (!b) { throw new Error('gateiron-shared/testing: a browser is firefox or chromium, not ' + kind); }
  return process.env[b.env] || b.names.map(onPath).find(Boolean) || null;
}

// WHOSE A PROFILE IS: its folder's name holds the process that made it, by id and start time, since ids are used again.
// Without /proc there is no start time (0), and nothing is swept.
function startOf(pid) {
  try { return fs.readFileSync('/proc/' + pid + '/stat', 'utf8').replace(/^.*\) /s, '').split(' ')[19]; } catch { return null; }
}
const OWNED = new RegExp('^' + PREFIX + '(\\d+)-(\\d+)-');

// Ends every process naming a profile, and removes it.
function clear(profiles) {
  let pids = [];
  try { pids = fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x)); } catch { /* no /proc */ }
  for (const pid of pids) {
    let args;
    try { args = fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8'); } catch { continue; }
    if (profiles.some((p) => args.includes(p))) { try { process.kill(Number(pid), 'SIGKILL'); } catch { /* gone */ } }
  }
  // What they were writing may land once more. Another person's stays.
  for (const p of profiles) { try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } catch { /* not ours */ } }
}
/** Ends the browsers, and removes the profiles, of every test process that is gone, whichever project's it was. */
function sweep() {
  if (!startOf(process.pid)) { return; }
  const stale = fs.readdirSync(os.tmpdir()).filter((d) => { const m = OWNED.exec(d); return m && startOf(m[1]) !== m[2]; });
  if (stale.length) { clear(stale.map((d) => path.join(os.tmpdir(), d))); }
}

// This process's own, ended with it: when it exits, and on a signal, which then does what it would have done.
const live = new Set();
const tidy = () => { if (live.size) { clear([...live]); live.clear(); } };
let hooked = false;
function hook() {
  if (hooked) { return; }
  hooked = true;
  process.on('exit', tidy);
  for (const sig of /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP'])) {
    process.once(sig, () => { tidy(); if (!process.listenerCount(sig)) { process.kill(process.pid, sig); } });
  }
}

// A scope of its own, in the slice this process is in. At its limit the kernel ends one process, a page's as a rule, and
// systemd leaves it at that: ending the scope as failed would put a notice on a KDE desktop.
const scope = (memory) => ['--user', '--scope', '--quiet', '--collect', '--slice-inherit', '-p', 'MemoryMax=' + memory, '-p', 'MemorySwapMax=0', '-p', 'OOMPolicy=continue', '--'];
// Whether this process is under a limit already, its own or one of the groups it is in: the browser then shares that.
function limited() {
  let group;
  try { group = /^0::(.*)$/m.exec(fs.readFileSync('/proc/self/cgroup', 'utf8'))[1]; } catch { return false; }
  for (; ; group = path.dirname(group)) {
    try { if (fs.readFileSync(path.join('/sys/fs/cgroup', group, 'memory.max'), 'utf8').trim() !== 'max') { return true; } } catch { /* the root has none */ }
    if (group === '/') { return false; }
  }
}
let caps;
// A GitHub runner has systemd-run and no session for it.
const canCap = () => (caps ??= !limited() && spawnSync('systemd-run', [...scope('64M'), 'true'], { stdio: 'ignore', timeout: 5000 }).status === 0);

/**
 * A headless browser with a profile of its own, on a port it picks; null when it is not installed, and the test skips.
 * `url` is the WebSocket to drive it by: Firefox's WebDriver BiDi address (add /session), or the DevTools address of
 * Chromium's first page.
 * @param {'firefox' | 'chromium'} kind
 * @param {{ pointer?: 'mouse' | 'touch', memory?: string | null, args?: string[], prefs?: Record<string, unknown> }} [opts]
 *   memory: its limit, as systemd writes one, null for none, where the test has none already; args: more of its own; prefs: Firefox's preferences.
 * @returns {Promise<{ url: string, pid: number, profile: string, close: () => Promise<void> } | null>}
 */
async function launch(kind, { pointer, memory = '2G', args = [], prefs = {} } = {}) {
  const bin = installed(kind);
  if (!bin) { return null; }
  if (pointer && !POINTERS[pointer]) { throw new Error('gateiron-shared/testing: a pointer is mouse or touch, not ' + pointer); }
  sweep();
  hook();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX + process.pid + '-' + (startOf(process.pid) || 0) + '-'));
  live.add(profile);
  const TMPDIR = path.join(profile, 'tmp');
  fs.mkdirSync(TMPDIR);
  let own;
  if (kind === 'firefox') {
    const has = pointer && POINTERS[pointer].gecko;
    const all = { ...(has && { 'ui.primaryPointerCapabilities': has, 'ui.allPointerCapabilities': has }), ...prefs };
    fs.writeFileSync(path.join(profile, 'user.js'), Object.entries(all).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});\n`).join(''));
    own = ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port=0', ...args];
  } else {
    own = ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--disable-component-update', '--disable-extensions',
      ...(pointer ? [POINTERS[pointer].blink] : []), ...args, 'about:blank'];
  }
  const capped = memory && canCap();
  // No session bus for the browser: over it Chromium has systemd move it to a scope of its own, out of its limit and the
  // tests', and the desktop shows it.
  const alone = ['env', 'DBUS_SESSION_BUS_ADDRESS=disabled:', 'TMPDIR=' + TMPDIR, bin, ...own];
  const [cmd, ...rest] = capped ? ['systemd-run', ...scope(memory), ...alone] : alone;
  const proc = spawn(cmd, rest, { stdio: ['ignore', 'ignore', 'pipe'] });
  let said = '';
  proc.stderr.on('data', (d) => { said = (said + d).slice(-4000); });
  let ended = '';
  const exited = new Promise((r) => {
    proc.once('exit', (code, sig) => { ended = 'ended (' + (sig || code) + ')'; r(true); });
    proc.once('error', (e) => { ended = e.message; r(true); });
  });
  const close = async () => {
    proc.kill();
    if (!ended) { await Promise.race([exited, wait(5000)]); }
    if (live.delete(profile)) { clear([profile]); }
  };
  const ready = kind === 'firefox'
    ? async () => (/WebDriver BiDi listening on (ws:\/\/\S+)/.exec(said) || [])[1]
    : async () => {
      // Written by the browser once it listens: a port chosen here could be another browser's by then.
      const port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      return (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl;
    };
  let url;
  for (const end = Date.now() + START_MS; !url && !ended && Date.now() < end; await wait(50)) { url = await ready().catch(() => null); }
  if (!url) {
    const why = ended || 'did not answer in ' + START_MS / 1000 + ' s';
    await close();
    throw new Error(bin + (capped ? ', limited to ' + memory + ' of memory,' : '') + ' ' + why + ': ' + said.trim().slice(-800));
  }
  return { url, pid: proc.pid, profile, close };
}

module.exports = { launch, installed, sweep };
