import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { COMMENT_MARKER, evidenceMarkdown, parseScenarios, syntheticPng } from './lib.mjs';

const USAGE = `npm run evidence -- [--base <ref>] [--out <dir>] [--publish | --pr <number>]

Builds the base and HEAD commits as Release simulator apps, captures every scenario in
scripts/pr-evidence/scenarios.json on a dedicated simulator erased once per run, and writes an
As-is | To-be table to <out>/evidence.md. --publish (current branch's PR) or --pr pushes the
images to the \`pr-evidence\` branch and creates or updates the PR comment. See docs/pr-evidence.md.`;

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const BUNDLE_ID = 'com.jinjinstar.sprout';
const EVIDENCE_BRANCH = 'pr-evidence';
const CACHE = join(homedir(), 'Library/Caches/sprout-pr-evidence');

const run = (cmd, argv, opts = {}) =>
  execFileSync(cmd, argv, { encoding: 'utf8', cwd: root, stdio: ['ignore', 'pipe', 'inherit'], ...opts }).trim();
const git = (...argv) => run('git', argv);
const simctl = (...argv) => run('xcrun', ['simctl', ...argv]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (message) => console.error(`[evidence] ${message}`);

// Release builds embed the JS bundle, so no Metro or dev menu shows up. EXPO_NO_DOTENV keeps .env.local's OTA key
// out (no update check, no network) and without GOOGLE_SERVICES_PLIST the export falls back to the placeholder plist.
const buildEnv = { ...process.env, EXPO_NO_DOTENV: '1', CI: '1' };
delete buildEnv.GOOGLE_SERVICES_PLIST;

/** Builds a commit from a clean export (never the caller's checkout) and caches the .app by tree hash. */
function buildApp(commit) {
  const tree = git('rev-parse', `${commit}^{tree}`);
  const app = join(CACHE, `${tree}.app`);
  if (existsSync(app)) {
    log(`${commit.slice(0, 7)}: reusing ${app}`);
    return app;
  }
  mkdirSync(CACHE, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), 'sprout-evidence-'));
  log(`${commit.slice(0, 7)}: building in ${work} (kept on failure)`);
  git('archive', '--output', join(work, 'src.tar'), tree);
  run('tar', ['-xf', 'src.tar'], { cwd: work });
  const sh = (cmd, argv) => execFileSync(cmd, argv, { cwd: work, env: buildEnv, stdio: ['ignore', 'inherit', 'inherit'] });
  sh('npm', ['ci', '--prefer-offline', '--no-audit', '--no-fund']);
  sh('npx', ['expo', 'prebuild', '-p', 'ios', '--clean']);
  sh('xcodebuild', [
    '-workspace', 'ios/Sprout.xcworkspace', '-scheme', 'Sprout', '-configuration', 'Release',
    '-sdk', 'iphonesimulator', '-destination', 'generic/platform=iOS Simulator',
    '-derivedDataPath', 'build/dd', '-quiet', 'build',
  ]);
  if (!existsSync(app)) renameSync(join(work, 'build/dd/Build/Products/Release-iphonesimulator/Sprout.app'), app);
  rmSync(work, { recursive: true, force: true });
  return app;
}

/** A simulator owned by this tool, so captures never touch a device someone else is using. */
function evidenceDevice(config) {
  const name = `Sprout PR Evidence (${config.device}, ${config.runtime})`;
  const found = Object.values(JSON.parse(simctl('list', 'devices', '-j')).devices)
    .flat()
    .find((d) => d.name === name && d.isAvailable);
  if (found) return found.udid;
  const runtime = JSON.parse(simctl('list', 'runtimes', '-j')).runtimes.find(
    (r) => r.name === config.runtime && r.isAvailable,
  );
  if (!runtime) throw new Error(`${config.runtime} simulator runtime is not installed (Xcode > Settings > Components)`);
  return simctl('create', name, config.device, runtime.identifier);
}

const quiet = (...argv) => {
  try {
    run('xcrun', ['simctl', ...argv], { stdio: 'ignore' });
  } catch {
    /* already in the wanted state (shut down, not installed) */
  }
};

// A freshly erased device shows first-boot banners (e.g. "Apple Intelligence 준비 완료") for a while after boot.
const SETTLE_MS = 30_000;

/** Erases and boots once per run, fixes appearance and status bar, and seeds the shared synthetic photo library. */
async function prepareDevice(udid, config) {
  quiet('shutdown', udid);
  simctl('erase', udid);
  simctl('bootstatus', udid, '-b');
  simctl('ui', udid, 'appearance', config.appearance);
  simctl(
    'status_bar', udid, 'override', '--time', '9:41', '--dataNetwork', 'wifi', '--wifiMode', 'active',
    '--wifiBars', '3', '--cellularMode', 'active', '--cellularBars', '4', '--batteryState', 'charged',
    '--batteryLevel', '100',
  );
  if (config.photos) {
    // Synthetic images only: the repo is public and evidence must never carry anyone's real photos.
    const dir = mkdtempSync(join(tmpdir(), 'sprout-evidence-photos-'));
    const photos = Array.from({ length: config.photos }, (_, i) => {
      const file = join(dir, `synthetic-${i + 1}.png`);
      writeFileSync(file, syntheticPng(1024, 1024, i + 1));
      return file;
    });
    simctl('addmedia', udid, ...photos);
    rmSync(dir, { recursive: true, force: true });
  }
  await sleep(SETTLE_MS);
}

/** Captures one scenario on a fresh install of the app; returns the file names written under out/. */
async function capture(udid, app, scenario, config, out, prefix) {
  quiet('uninstall', udid, BUNDLE_ID);
  simctl('keychain', udid, 'reset');
  simctl('install', udid, app);
  simctl('privacy', udid, 'reset', 'all', BUNDLE_ID);
  if (scenario.grantPhotos) simctl('privacy', udid, 'grant', 'photos', BUNDLE_ID);

  const files = [`${prefix}.png`];
  const started = Date.now();
  const recorder =
    scenario.recordSeconds &&
    spawn('xcrun', ['simctl', 'io', udid, 'recordVideo', '--codec=h264', '--mask=black', '--force', join(out, `${prefix}.mp4`)], {
      stdio: 'ignore',
    });
  if (recorder) await sleep(1000);
  simctl('launch', udid, BUNDLE_ID, '-AppleLanguages', `(${config.language})`, '-AppleLocale', config.locale);
  if (scenario.url) {
    await sleep(scenario.waitMs ?? 3000);
    simctl('openurl', udid, scenario.url);
  }
  await sleep(scenario.waitMs ?? 3000);
  simctl('io', udid, 'screenshot', '--type=png', '--mask=black', join(out, files[0]));
  if (recorder) {
    await sleep(Math.max(0, started + scenario.recordSeconds * 1000 - Date.now()));
    recorder.kill('SIGINT');
    await once(recorder, 'exit');
    run('ffmpeg', [
      '-y', '-loglevel', 'error', '-i', join(out, `${prefix}.mp4`),
      '-vf', 'fps=10,scale=320:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse',
      join(out, `${prefix}.gif`),
    ]);
    rmSync(join(out, `${prefix}.mp4`));
    files.push(`${prefix}.gif`);
  }
  quiet('terminate', udid, BUNDLE_ID);
  return files;
}

/** Commits the files onto the orphan evidence branch with plumbing, so no checkout or worktree changes. */
function pushEvidence(out, files, pr, head) {
  const env = { ...process.env, GIT_INDEX_FILE: join(mkdtempSync(join(tmpdir(), 'sprout-evidence-index-')), 'index') };
  const remote = git('ls-remote', 'origin', `refs/heads/${EVIDENCE_BRANCH}`);
  const parent = remote && remote.split(/\s/)[0];
  if (parent) {
    git('fetch', '--quiet', 'origin', EVIDENCE_BRANCH);
    run('git', ['read-tree', parent], { env });
    run('git', ['rm', '-r', '--cached', '--quiet', '--ignore-unmatch', `pr-${pr}`], { env });
  }
  for (const file of files) {
    const blob = git('hash-object', '-w', join(out, file));
    run('git', ['update-index', '--add', '--cacheinfo', `100644,${blob},pr-${pr}/${file}`], { env });
  }
  const tree = run('git', ['write-tree'], { env });
  const commit = git('commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', `PR #${pr} evidence for ${head}`);
  git('push', '--quiet', 'origin', `${commit}:refs/heads/${EVIDENCE_BRANCH}`);
  return commit;
}

/** Edits this user's marker comment on the PR, or creates it. */
function upsertComment(repo, pr, body) {
  const me = run('gh', ['api', 'user', '--jq', '.login']);
  const [id] = run('gh', [
    'api', '--paginate', `repos/${repo}/issues/${pr}/comments`,
    '--jq', `.[] | select(.user.login == "${me}" and (.body | startswith("${COMMENT_MARKER}"))) | .id`,
  ]).split('\n').filter(Boolean);
  const [method, path] = id
    ? ['PATCH', `repos/${repo}/issues/comments/${id}`]
    : ['POST', `repos/${repo}/issues/${pr}/comments`];
  return run('gh', ['api', '-X', method, path, '-f', `body=${body}`, '--jq', '.html_url']);
}

async function main() {
  const { values: args } = parseArgs({
    options: {
      base: { type: 'string' },
      out: { type: 'string' },
      publish: { type: 'boolean' },
      pr: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (args.help) return console.log(USAGE);
  if (args.pr !== undefined && !/^\d+$/.test(args.pr)) throw new Error('--pr takes a PR number');

  const config = parseScenarios(readFileSync(join(here, 'scenarios.json'), 'utf8'));
  if (git('status', '--porcelain')) log('uncommitted changes are not captured: To-be is the HEAD commit');
  const head = git('rev-parse', 'HEAD');
  if (!args.base) git('fetch', '--quiet', 'origin', 'main');
  const base = git('rev-parse', `${args.base ?? git('merge-base', 'origin/main', 'HEAD')}^{commit}`);
  const out = args.out ?? join(CACHE, 'out', head.slice(0, 7));
  mkdirSync(out, { recursive: true });

  const apps = { asis: buildApp(base), tobe: buildApp(head) };
  const udid = evidenceDevice(config);
  await prepareDevice(udid, config);
  const sha = (file) => createHash('sha256').update(readFileSync(join(out, file))).digest('hex');
  const rows = [];
  for (const scenario of config.scenarios) {
    log(`capturing ${scenario.id}`);
    const asis = await capture(udid, apps.asis, scenario, config, out, `${scenario.id}-asis`);
    const tobe = await capture(udid, apps.tobe, scenario, config, out, `${scenario.id}-tobe`);
    rows.push({ scenario, asis, tobe, same: sha(asis[0]) === sha(tobe[0]) });
  }
  quiet('shutdown', udid);

  const short = { base: base.slice(0, 7), head: head.slice(0, 7) };
  writeFileSync(join(out, 'evidence.md'), evidenceMarkdown({ config, ...short, rows, media: (f) => f }));
  log(`wrote ${join(out, 'evidence.md')}`);
  if (!args.publish && args.pr === undefined) return;

  const pr = args.pr ?? run('gh', ['pr', 'view', '--json', 'number', '--jq', '.number']);
  const repo = run('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']);
  const commit = pushEvidence(out, rows.flatMap((r) => [...r.asis, ...r.tobe]), pr, head);
  const media = (f) => `https://raw.githubusercontent.com/${repo}/${commit}/pr-${pr}/${f}`;
  const body = evidenceMarkdown({ config, ...short, rows, media });
  writeFileSync(join(out, 'evidence.md'), body);
  console.log(upsertComment(repo, pr, body));
}

main().catch((error) => {
  console.error(`[evidence] ${error.message}`);
  process.exit(1);
});
