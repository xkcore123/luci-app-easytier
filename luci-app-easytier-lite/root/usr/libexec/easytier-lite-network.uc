'use strict';

// Read the core's normalized configuration once after procd starts it.
const fs = require('fs');
const bus = require('ubus').connect();
const db = require('uci').cursor();
const opts = db.get_all('easytier_lite', 'main');
const core = opts.easytierbin || '/usr/bin/easytier-core';
const proto = { tcp: 'tcp', udp: 'udp', ws: 'tcp', wss: 'tcp', wg: 'udp', quic: 'udp' };

function ownPid() {
	let info = bus.call('service', 'list', { name: 'easytier-lite' });
	let instance = info?.['easytier-lite']?.instances?.core;
	return instance?.running ? instance.pid : null;
}

function runtimeConfig() {
	let file = fs.mkstemp();
	if (!file)
		return null;
	let target = '/proc/' + fs.readlink('/proc/self') + '/fd/' + file.fileno();
	let cli = fs.dirname(core) + '/easytier-cli';
	let rc = system(['/bin/sh', '-c', 'ulimit -f 256 && exec "$1" -o json node config >"$0" 2>/dev/null', target, cli], 3000);
	let config;
	try {
		if (!rc)
			config = json(file.read(131072));
	}
	catch (e) { config = null; }
	file.close();
	return type(config) == 'string' ? config : null;
}

function ensure(pkg, section, kind, values) {
	let existing = db.get_all(pkg, section);
	if (existing && existing['.type'] != kind)
		die('Unexpected section type');
	if (!existing && !db.set(pkg, section, kind))
		die('Cannot create section');
	for (let key, value in values)
		if (existing?.[key] !== value && !db.set(pkg, section, key, value))
			die('Cannot set option');
}

function removeRule(section) {
	if (db.get('firewall', section) && !db.delete('firewall', section))
		die('Cannot remove rule');
}

function listeners(config) {
	// The core prints multiple listeners on separate lines with a trailing comma.
	// Match the complete array, so IPv6 brackets and other TOML fields stay separate.
	let row = match(config, /(^|\n)listeners = \[([^\n]*|\n([ \t]+"[^\n]*",\n)*)\](\n|$)/);
	if (!row)
		return;
	let urls;
	try { urls = json('[' + rtrim(trim(row[2]), ',') + ']'); }
	catch (e) { return; }
	let ports = {};
	for (let entry in urls) {
		if (type(entry) != 'string')
			return;
		let part = match(entry, /^([a-z0-9]+):\/\/(0\.0\.0\.0|\[::\]):([0-9]+)([/?#]|$)/);
		if (!part || !(part[1] in proto) || int(part[3]) < 1 || int(part[3]) > 65535)
			continue;
		ports[part[1]] ??= [];
		if (!(part[3] in ports[part[1]]))
			push(ports[part[1]], part[3]);
	}
	for (let scheme, transport in proto) {
		let name = 'easytier_' + scheme;
		if (!ports[scheme])
			removeRule(name);
		else
			ensure('firewall', name, 'rule', { name, src: 'wan', proto: transport,
				dest_port: join(' ', ports[scheme]), target: 'ACCEPT', enabled: '1' });
	}
	removeRule('easytier_tcp_udp');
}

function sync(config) {
	if (length(db.changes('network')) || length(db.changes('firewall')))
		die('Pending UCI changes');
	let dev = match(config, /(^|\n)dev_name = "([a-zA-Z0-9_.-]{1,15})"/);
	let tun = dev && !match(config, /(^|\n)no_tun = true/);
	if (opts.auto_config_interface == '1' && tun) {
		let iface = db.get_all('network', 'EasyTier');
		if (!iface || iface.proto == 'none')
			ensure('network', 'EasyTier', 'interface', { proto: 'none', device: dev[2], ifname: dev[2] });
	}
	if (opts.auto_config_firewall == '1') {
		listeners(config);
		if (tun && db.get('network', 'EasyTier')) {
			if (!db.get('firewall', 'easytierzone'))
				ensure('firewall', 'easytierzone', 'zone', { name: 'EasyTier', network: 'EasyTier',
					input: 'ACCEPT', output: 'ACCEPT', forward: 'ACCEPT', mtu_fix: '1' });
			let flags = split(opts.et_forward || '', /\s+/);
			for (let entry in [
				['etfwlan', 'easytierfwlan', 'EasyTier', 'lan'], ['etfwwan', 'easytierfwwan', 'EasyTier', 'wan'],
				['lanfwet', 'lanfweasytier', 'lan', 'EasyTier'], ['wanfwet', 'wanfweasytier', 'wan', 'EasyTier']
			]) {
				if (entry[0] in flags)
					ensure('firewall', entry[1], 'forwarding', { src: entry[2], dest: entry[3] });
				else
					removeRule(entry[1]);
			}
		}
	}
	for (let pkg in ['network', 'firewall']) {
		if (!length(db.changes(pkg)))
			continue;
		if (!db.commit(pkg) || system(['/etc/init.d/' + pkg, 'reload'], 15000))
			die('Cannot apply ' + pkg);
	}
}

if (opts.auto_config_interface != '1' && opts.auto_config_firewall != '1')
	exit(0);
for (let i = 0; i < 8; i++) {
	sleep(1000);
	let pid = ownPid();
	if (!pid)
		continue;
	let config = runtimeConfig();
	if (!config || pid != ownPid())
		continue;
	try { sync(config); }
	catch (e) {
		system(['logger', '-t', 'easytier-lite', 'Network sync failed. Check pending UCI changes or network settings.']);
		exit(1);
	}
	exit(0);
}
system(['logger', '-t', 'easytier-lite', 'No local RPC response, skipped network setup']);
exit(1);
