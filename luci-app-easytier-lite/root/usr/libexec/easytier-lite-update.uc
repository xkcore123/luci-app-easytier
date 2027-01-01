'use strict';

// Run only on request, outside rpcd. The browser supplies no command, URL or path.
const fs = require('fs');
const uci = require('uci');
const statePath = '/var/run/easytier-lite.json';
const lock = fs.open('/var/run/easytier-lite.lock', 'a');
if (!lock || !lock.lock('xn'))
	exit(1);

const db = uci.cursor();
const core = db.get('easytier_lite', 'main', 'easytierbin') || '/usr/bin/easytier-core';
const dir = fs.dirname(core);
const cli = dir + '/easytier-cli';
const init = '/etc/init.d/easytier-lite';
const config = '/etc/easytier-lite/config.toml';
const channel = ARGV[0] || 'stable';
const digest = ARGV[1] || '';
const state = { path: core, channel };
const MiB = 1048576;
let work, stage;

function report(phase) {
	state.phase = phase;
	let data = sprintf('%J', state);
	if (fs.writefile(statePath + '.tmp', data) != length(data) || !fs.rename(statePath + '.tmp', statePath))
		die('storage');
}

function run(args, output, timeout) {
	return system(['/bin/sh', '-c', 'exec "$@" >"$0" 2>/dev/null', output || '/dev/null', ...args], timeout || 10000) == 0;
}

function architecture() {
	let pipe = fs.popen('uname -m');
	let arch = trim(pipe.read('all'));
	pipe.close();
	if (arch in ['aarch64', 'x86_64', 'loongarch64', 'riscv64', 'ppc64le'])
		return arch;
	if (arch == 'arm64')
		return 'aarch64';
	if (match(arch, /^armv[78]l$/))
		return 'armv7';
	if (match(arch, /^armv[56]l$/))
		return 'arm';
	if (arch in ['mips', 'mipsel'])
		return ord(fs.readfile('/bin/busybox', 6), 5) == 1 ? 'mipsel' : 'mips';
	die('arch');
}

function version(path) {
	let output = work + '/version';
	if (!run([path, '--version'], output))
		die('binary');
	let parts = match(trim(fs.readfile(output, 256)), /^easytier-(core|cli) ([0-9]+\.[0-9]+\.[0-9]+)([-+][a-zA-Z0-9.+_-]+)?$/);
	if (!parts)
		die('binary');
	return parts[2];
}

function newer(candidate, installed) {
	let a = split(candidate, '.');
	let b = split(installed, '.');
	for (let i = 0; i < 3; i++) {
		if (int(a[i]) != int(b[i]))
			return int(a[i]) > int(b[i]);
	}
	return false;
}

function fetch(url, target, size, seconds) {
	return system(['/usr/bin/curl', '-q', '-fsL', '--proto', '=https', '--proto-redir', '=https',
		'--connect-timeout', '8', '--max-time', '' + seconds, '--max-filesize', '' + size,
		'--speed-limit', '16384', '--speed-time', '25',
		'-A', 'EasyTier-Lite', '-o', target, url], (seconds + 2) * 1000) == 0;
}

function release() {
	let path = work + '/release';
	let api = 'https://api.github.com/repos/EasyTier/EasyTier/releases';
	let preview = channel == 'prerelease';
	let data;
	// EasyTier also publishes a rolling nightly under the same version number.
	// Only numbered releases have a comparable version and a matching archive.
	for (let page = 1; page <= 4 && !data; page++) {
		let url = preview ? api + '?per_page=5&page=' + page : api + '/latest';
		if (!fetch(url, path, MiB, 20))
			die('github');
		let items = json(fs.readfile(path, MiB));
		for (let item in (preview ? items : [items])) {
			if (item.draft === false && item.prerelease === preview && match(item.tag_name || '', /^v[0-9]+\.[0-9]+\.[0-9]+$/)) {
				data = item;
				break;
			}
		}
		if (!preview || length(items) < 5)
			break;
	}
	if (!data)
		die(preview ? 'nopreview' : 'release');
	let tag = data.tag_name;
	let name = 'easytier-linux-' + state.arch + '-' + tag + '.zip';
	for (let asset in data.assets) {
		if (asset.name != name)
			continue;
		if (!match(asset.digest || '', /^sha256:[a-f0-9]{64}$/) || asset.size <= 0 || asset.size > 64 * MiB)
			die('release');
		state.latest = substr(tag, 1);
		state.digest = substr(asset.digest, 7);
		state.size = asset.size;
		return 'https://github.com/EasyTier/EasyTier/releases/download/' + tag + '/' + name;
	}
	die('arch');
}

function freeSpace(path) {
	let stat = fs.statvfs(path);
	return stat.bavail * stat.frsize;
}

function prepare(url) {
	let memory = match(fs.readfile('/proc/meminfo'), /MemAvailable:\s+(\d+)/);
	if (!memory || int(memory[1]) * 1024 < state.size + 16 * MiB || freeSpace(work) < state.size + 2 * MiB)
		die('memory');
	let zip = work + '/package.zip';
	state.archive = zip;
	report('download');
	if (!fetch(url, zip, state.size, 600)) {
		// Only the public archive can use a mirror. Its digest always comes from GitHub.
		fs.unlink(zip);
		report('mirror');
		if (!fetch('https://ghproxy.net/' + url, zip, state.size, 600))
			die('download');
	}
	delete state.archive;
	if (fs.stat(zip)?.size != state.size)
		die('checksum');
	report('verify');
	let sums = work + '/sums';
	if (!fs.writefile(sums, state.digest + '  ' + zip + '\n') || !run(['sha256sum', '-c', sums]))
		die('checksum');

	// Stream only the two named members to the target filesystem, never unzip the web bundle.
	let prefix = 'easytier-linux-' + state.arch + '/';
	let list = work + '/list';
	if (!run(['unzip', '-l', zip, prefix + 'easytier-core', prefix + 'easytier-cli'], list))
		die('archive');
	let sizes = {};
	for (let line in split(fs.readfile(list, 4096), '\n')) {
		let row = match(line, /^\s*(\d+)\s+.*\/(easytier-core|easytier-cli)\s*$/);
		if (row)
			sizes[row[2]] = int(row[1]);
	}
	if (!sizes['easytier-core'] || !sizes['easytier-cli'])
		die('archive');
	let needed = sizes['easytier-core'] + sizes['easytier-cli'];
	if (fs.statvfs(dir).fsid == fs.statvfs(work).fsid && int(memory[1]) * 1024 < state.size + needed + 16 * MiB)
		die('memory');
	if (freeSpace(dir) < needed + 2 * MiB)
		die('storage');
	stage = fs.mkdtemp(dir + '/.etn-XXXXXX');
	if (!stage)
		die('storage');
	for (let name in ['easytier-core', 'easytier-cli']) {
		let path = stage + '/' + name;
		if (!run(['unzip', '-p', zip, prefix + name], path, 30000) || fs.stat(path)?.size != sizes[name] || !fs.chmod(path, 0755))
			die('archive');
	}
	fs.unlink(zip);
	if (version(stage + '/easytier-core') != state.latest || version(stage + '/easytier-cli') != state.latest)
		die('binary');
}

function running() {
	for (let file in fs.glob('/proc/[0-9]*/exe'))
		if (fs.readlink(file) == core)
			return true;
	return false;
}

function restart(checkRpc) {
	if (!run([init, 'restart'], null, 40000))
		return false;
	for (let i = 0; i < 12; i++) {
		sleep(1000);
		if (running() && (!checkRpc || run([cli, '-o', 'json', 'node'], null, 2000))) {
			sleep(1500);
			return running();
		}
	}
	return false;
}

function install() {
	// Another LuCI page may have changed UCI while the download was in progress.
	let latest = uci.cursor();
	let path = latest.get('easytier_lite', 'main', 'easytierbin') || '/usr/bin/easytier-core';
	if (path != core || fs.realpath(core) != core || fs.realpath(cli) != cli || version(core) != state.current)
		die('changed');
	if (!run([stage + '/easytier-core', '--check-config', '-c', config]))
		die('invalid');
	let active = running();
	let checkRpc = active && run([cli, '-o', 'json', 'node'], null, 3000);
	if (active && (!fs.access(init, 'x') || latest.get('easytier_lite', 'main', 'enabled') != '1' ||
		!run([init, 'running']) || fs.access('/etc/rc.d/S99easytier-next') || fs.access('/etc/rc.d/S99easytier')))
		die('service');
	report('install');
	if (!run(['ln', core, stage + '/old-core']) || !run(['ln', cli, stage + '/old-cli']))
		die('storage');
	if (!fs.rename(stage + '/easytier-cli', cli))
		die('storage');
	let replaced = fs.rename(stage + '/easytier-core', core);
	if (!replaced || (active && !restart(checkRpc))) {
		let cliRestored = fs.rename(stage + '/old-cli', cli);
		let coreRestored = !replaced || fs.rename(stage + '/old-core', core);
		if (!cliRestored || !coreRestored || (replaced && !restart(checkRpc)))
			die('rollback');
		die('restored');
	}
	state.current = state.latest;
	state.inode = fs.stat(core).inode;
	state.restarted = active;
}

function update() {
	if (!(channel in ['stable', 'prerelease']))
		die('channel');
	work = fs.mkdtemp('/tmp/etn-update-XXXXXX');
	if (!work)
		die('storage');
	if (fs.basename(core) != 'easytier-core' || fs.realpath(core) != core || fs.realpath(cli) != cli ||
		fs.stat(core)?.type != 'file' || fs.stat(cli)?.type != 'file' || (fs.stat(dir).mode & 0022))
		die('path');
	state.arch = architecture();
	state.current = version(core);
	state.inode = fs.stat(core).inode;
	report('checking');
	let url = release();
	if (!newer(state.latest, state.current))
		return 'current';
	if (!digest)
		return 'available';
	if (digest !== state.digest)
		die('changed');
	prepare(url);
	install();
	return 'installed';
}

let result;
try {
	result = update();
}
catch (e) {
	state.failure = match(e.message, /^[a-z]+$/) ? e.message : 'failed';
	result = 'error';
}
for (let path in [work, stage]) {
	if (!path || (path == stage && state.failure == 'rollback'))
		continue;
	for (let name in fs.lsdir(path))
		fs.unlink(path + '/' + name);
	fs.rmdir(path);
}
delete state.archive;
report(result);
