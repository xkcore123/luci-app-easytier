'use strict';
'require view';
'require rpc';

const object = 'luci.easytier-lite';
const calls = {};
for (const [name, params] of Object.entries({
	status: [], node: ['refresh'], peers: ['refresh'], config: [],
	acl: ['refresh'], aclPolicy: ['refresh'], aclStats: ['refresh'],
	control: ['action'], saveStartup: ['original', 'enabled', 'autoInterface', 'autoFirewall', 'forward'],
	check: ['text'], save: ['text', 'original'],
	updateStatus: [], checkUpdate: ['channel'], installUpdate: ['channel', 'digest']
})) {
	calls[name] = rpc.declare({ object, method: name, params, reject: true, nobatch: true });
}

const errors = {
	offline: _('EasyTier 核心未运行。'), cli: _('找不到可执行的 easytier-cli。'),
	core: _('找不到可执行的 easytier-core。'),
	failed: _('查询失败，请检查 EasyTier 的本机 RPC 端口和服务日志。'),
	timeout: _('EasyTier 操作超时，请重试。'), format: _('EasyTier 返回了无法识别的数据。'),
	limit: _('数据超出大小限制。TOML 最多支持 32 KiB。'),
	settingsChanged: _('启动设置已变化，请刷新页面后重试。'), settings: _('请检查 Lite 的启动设置。'),
	service: _('服务操作失败，请检查 TOML 配置和系统日志。'), disabled: _('请先勾选启用 Lite 服务并保存。'),
	serviceTimeout: _('等待服务响应超时，请先核对当前运行状态和系统日志。'),
	channel: _('升级渠道无效。'), external: _('请先在运行概览中切换到 Lite 服务。'),
	file: _('无法读取或写入 TOML 配置文件。'), empty: _('请输入有效的 TOML 内容。'),
	busy: _('正在处理配置或升级，请稍后重试。'),
	changed: _('版本或程序已变化，请重新检查更新。'),
	worker: _('无法启动升级任务，请检查面板安装是否完整。'),
	conflict: _('磁盘上的配置已被修改。请先复制当前草稿，再重新读取。'),
	invalid: _('EasyTier 核心校验失败，请检查 TOML 的语法和配置项。')
};

const statusInterval = 4000;
const peerInterval = 20000;
const dash = '—';
const text = value => document.createTextNode(String(value ?? dash));
const valueOrDash = value => value || dash;

async function request(name, ...args) {
	let data;
	try {
		data = await calls[name](...args);
	}
	catch {
		throw new Error(_('LuCI 请求失败，请刷新页面或重新登录。'));
	}
	if (data.error)
		throw new Error(errors[data.error] || _('EasyTier 操作失败。'));
	return data;
}

function button(label, className, action) {
	return E('button', { type: 'button', class: 'btn cbi-button ' + className, click: action }, text(label));
}

function message() {
	return E('p', { class: 'etn-message', role: 'status', 'aria-live': 'polite' });
}

function showMessage(el, value, error = false) {
	if (el.textContent !== value)
		el.textContent = value;
	el.classList.toggle('etn-error', error);
}

function bytes(value) {
	if (!Number.isFinite(value))
		return dash;
	const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
	let i = 0;
	while (value >= 1024 && i < units.length - 1) {
		value /= 1024;
		i++;
	}
	return (i === 0 ? Math.round(value) : value.toFixed(1)) + ' ' + units[i];
}

function duration(seconds) {
	const parts = [];
	for (const [divisor, unit] of [[86400, _('天')], [3600, _('小时')], [60, _('分钟')]]) {
		const n = Math.floor(seconds / divisor);
		if (n || parts.length)
			parts.push(n + ' ' + unit);
		seconds %= divisor;
	}
	return (parts.length ? parts : [seconds + ' ' + _('秒')]).join(' ');
}

function metric(label, field) {
	return E('div', { class: 'etn-metric' }, [E('dt', {}, text(label)), field]);
}

function netmask(address) {
	const bits = address?.split('/')[1];
	const prefix = Number(bits);
	if (!bits || !Number.isInteger(prefix) || prefix < 0 || prefix > 32)
		return dash;
	const mask = prefix === 0 ? 0 : 0xffffffff << (32 - prefix);
	return [24, 16, 8, 0].map(shift => (mask >>> shift) & 255).join('.');
}

function setText(node, value) {
	if (node.textContent !== value) node.textContent = value;
}

function setAddress(node, value) {
	if (node.textContent === value) return;
	// Break between IPv6 groups without adding whitespace to the copied address.
	const parts = value.split(/(:+)(?=[0-9a-f])/i);
	node.replaceChildren(...parts.flatMap(part => part.startsWith(':') ? [part, E('wbr')] : [part]));
}

function updatedAt(seconds) {
	if (!seconds) return '';
	const date = new Date(seconds * 1000);
	const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(n => String(n).padStart(2, '0'));
	return _('更新于 ') + time.join(':');
}

function shortVersion(version) {
	return version?.replace(/-[a-f0-9]{7,40}-[0-9]{8}$/i, '') || dash;
}

function protocols(links, includePort = false) {
	const groups = new Map();
	for (const link of links) {
		const name = link.protocol.toUpperCase() + (includePort ? ' ' + link.port : '');
		if (!groups.has(name)) groups.set(name, new Set());
		if (link.family) groups.get(name).add(link.family);
	}
	return Array.from(groups, ([name, families]) => {
		const family = families.has('IPv4') && families.has('IPv6') ? _('双栈') : [...families].join('/');
		return [name, family].filter(Boolean).join(' ');
	}).join(' · ');
}

function natTypes(node) {
	return [node?.tcpNat && 'TCP ' + node.tcpNat, node?.udpNat && 'UDP ' + node.udpNat]
		.filter(Boolean).join(' · ') || dash;
}

const authLabels = {
	None: _('未认证'), EncryptedUnauthenticated: _('已加密，身份未验证'),
	PeerVerified: _('对端身份已验证'), NetworkSecretConfirmed: _('网络密钥已验证')
};

function authSummary(links) {
	const levels = new Set(links.map(link => link.auth));
	if (!levels.size) return dash;
	return Array.from(levels, level => authLabels[level] || level || _('未知')).join(' · ');
}

function peerAddress(peer, title) {
	const addresses = new Set([peer.ipv4, peer.ipv6].filter(Boolean));
	if (peer.hostname?.toLowerCase() === 'localhost') {
		for (const link of peer.links) {
			// RPC has already removed userinfo, paths and query parameters.
			if (link.connector) addresses.add(link.connector.replace(/^.*?:\/\//, '').replace(/:[0-9]+$/, ''));
		}
	}
	addresses.delete(title);
	return [...addresses].join('\n');
}

const forwarding = {
	etfwlan: 'EasyTier → LAN', etfwwan: 'EasyTier → WAN',
	lanfwet: 'LAN → EasyTier', wanfwet: 'WAN → EasyTier'
};

function dataTable(className, columns, rows = []) {
	return E('div', { class: 'etn-table-scroll' }, E('table', { class: 'etn-table ' + className }, [
		E('thead', {}, E('tr', {}, columns.map(label => E('th', { scope: 'col' }, text(label))))),
		E('tbody', {}, rows.map(row => E('tr', {}, row.map(value => E('td', {}, value instanceof Node ? value : text(value))))))
	]));
}

function updateTunnels(body, links) {
	let table = body.querySelector('tbody');
	if (!links.length) {
		if (table || !body.lastChild) body.replaceChildren(E('p', {}, _('无直连隧道。')));
		return;
	}
	if (!table) {
		body.replaceChildren(dataTable('etn-tunnels', [
			_('隧道'), _('方向'), _('连接器地址'), _('延迟'), _('丢包率'), _('接收'), _('发送')
		]));
		table = body.querySelector('tbody');
	}
	while (table.rows.length > links.length) table.deleteRow(-1);
	for (const [i, link] of links.entries()) {
		const values = [
			[link.protocol.toUpperCase(), link.family].filter(Boolean).join(' ') || dash,
			link.outbound ? _('主动拨出') : _('被动接入'), valueOrDash(link.connector),
			link.latency_us > 0 ? (link.latency_us / 1000).toFixed(1) + ' ms' : dash,
			Number.isFinite(link.loss) ? (link.loss * 100).toFixed(1) + '%' : dash,
			bytes(link.rx), bytes(link.tx)
		];
		let row = table.rows[i];
		if (!row) {
			row = table.insertRow();
			for (const value of values) row.insertCell().textContent = value;
			row.cells[4].dataset.label = _('丢包');
		}
		else {
			values.forEach((value, col) => setText(row.cells[col], value));
		}
		row.cells[2].classList.toggle('etn-empty', !link.connector);
	}
}

const aclDirections = { Inbound: _('入站'), Forward: _('转发'), Outbound: _('出站') };
const aclActions = { Allow: _('放行'), Drop: _('丢弃'), Reject: _('拒绝'), Noop: _('不处理') };

function aclConditions(rule) {
	const parts = [];
	if (rule.protocol && rule.protocol !== 'Any') parts.push(rule.protocol);
	for (const [field, label] of [
		['source_groups', _('源组')], ['source_ips', _('源地址')], ['source_ports', _('源端口')],
		['destination_groups', _('目标组')], ['destination_ips', _('目标地址')], ['ports', _('目标端口')]
	]) {
		if (rule[field]?.length) parts.push(label + ' ' + rule[field].join(', '));
	}
	return parts.join(' · ') || _('任意');
}

function aclTable(chains, rules) {
	// acl stats has no chain identifier. Never infer direction from row order.
	const directions = new Map();
	for (const chain of chains) {
		if (!chain.enabled) continue;
		for (const name of chain.names || [])
			directions.set(name, directions.has(name) ? dash : aclDirections[chain.kind]);
	}
	return dataTable('etn-acl-rules', [
		_('方向'), _('规则'), _('动作'), _('匹配条件'), _('命中'), _('流量')
	], rules.map(rule => [
		directions.get(rule.name) || dash,
		E('span', {}, [text(rule.name || _('未命名')), E('small', { class: 'etn-secondary' },
			text(_('优先级 ') + rule.priority + ' · ' + (rule.stateful ? _('有状态') : _('无状态'))))]),
		E('span', { class: 'etn-action', 'data-action': rule.action }, text(aclActions[rule.action] || rule.action)),
		aclConditions(rule), rule.packets + _(' 包'), bytes(Number(rule.bytes))
	]));
}

return view.extend({
	handleSave: null,
	handleSaveApply: null,
	handleReset: null,

	render() {
		this.active = 'overview';
		this.fields = {};
		this.tabs = {};
		this.sections = {};
		this.original = null;
		this.configBusy = false;
		this.inflight = {};
		this.fetched = {};
		this.sample = null;
		this.root = E('div', { class: 'etn' });
		const tabs = E('nav', { class: 'etn-tabs', 'aria-label': 'easytier-lite' });
		this.root.append(
			E('link', { rel: 'stylesheet', href: L.resource('easytier-lite.css') }),
			E('h2', {}, 'easytier-lite'), tabs
		);
		const pages = [['overview', _('运行概览')], ['peers', _('网络节点')]];
		if (L.hasViewPermission() !== false)
			pages.push(['config', _('TOML 配置')], ['upgrade', _('核心升级')]);
		for (const [name, title] of pages) {
			this.tabs[name] = button(title, 'etn-tab', () => this.activate(name));
			this.tabs[name].setAttribute('aria-controls', 'etn-' + name);
			tabs.append(this.tabs[name]);
			this.sections[name] = E('section', { id: 'etn-' + name });
			this.root.append(this.sections[name]);
		}
		this.renderOverview();
		this.visibility = () => this.schedule(true);
		this.pause = () => clearTimeout(this.timer);
		this.dispose = () => {
			clearTimeout(this.timer);
			document.removeEventListener('visibilitychange', this.visibility);
			window.removeEventListener('pagehide', this.pause);
			window.removeEventListener('pageshow', this.resume);
			window.removeEventListener('beforeunload', this.warnUnsaved);
		};
		this.resume = () => this.schedule(true);
		this.warnUnsaved = event => {
			if (this.isDirty() || this.startupDirty) {
				event.preventDefault();
				event.returnValue = '';
			}
		};
		document.addEventListener('visibilitychange', this.visibility);
		// pagehide also fires when entering the back-forward cache.
		window.addEventListener('pagehide', this.pause);
		window.addEventListener('pageshow', this.resume);
		this.activate('overview');
		return this.root;
	},

	activate(name) {
		this.active = name;
		for (const [key, tab] of Object.entries(this.tabs)) {
			tab.setAttribute('aria-pressed', key === name ? 'true' : 'false');
			this.sections[key].hidden = key !== name;
		}
		if (name === 'peers' && !this.peerList)
			this.renderPeers();
		if (name === 'config' && !this.editor)
			this.renderConfig();
		if (name === 'upgrade' && !this.updateMessage)
			this.renderUpgrade();
		this.schedule(true);
	},

	schedule(entering = false) {
		clearTimeout(this.timer);
		if (document.hidden)
			return;
		const name = this.active;
		if (name === 'config') {
			if (this.original === null)
				this.loadConfig();
			return;
		}
		if (name === 'upgrade') {
			if (entering)
				this.updateCore('updateStatus');
			else if (this.updating)
				this.timer = setTimeout(() => this.updateCore('updateStatus'), 1500);
			return;
		}
		const key = name === 'overview' ? 'status' : 'peers';
		const interval = name === 'overview' ? statusInterval : peerInterval;
		const delay = Math.max(0, (this.fetched[key] ?? -Infinity) + interval - performance.now());
		this.timer = setTimeout(async () => {
			if (!this.root.isConnected) {
				this.dispose();
				return;
			}
			if (document.hidden || this.active !== name)
				return;
			await (name === 'overview' ? this.refreshStatus() : this.refreshPeers(false));
			if (this.active === name)
				this.schedule();
		}, delay);
	},

	query(key, run) {
		if (!this.inflight[key]) {
			const isCurrent = () => this.inflight[key] === pending;
			const pending = run(isCurrent).finally(() => {
				if (!isCurrent()) return;
				delete this.inflight[key];
				this.fetched[key] = performance.now();
			});
			this.inflight[key] = pending;
		}
		return this.inflight[key];
	},

	metrics(fields, className) {
		return E('dl', { class: className }, fields.map(([key, label, secondary]) => {
			this.fields[key] = E('dd', {}, text(key === 'state' ? _('读取中…') : dash));
			const item = metric(label, this.fields[key]);
			if (secondary) {
				this.fields[secondary] = E('dd', { class: 'etn-secondary' });
				item.append(this.fields[secondary]);
			}
			return item;
		}));
	},

	summary(title, key) {
		this.fields[key] = E('small');
		return E('summary', {}, [E('span', {}, text(title)), this.fields[key]]);
	},

	renderOverview() {
		this.main = this.metrics([
			['state', _('服务状态')], ['uptime', _('运行时间')],
			['hostname', _('本机节点')], ['version', _('核心版本')],
			['address', _('虚拟 IPv4')], ['ipv6', _('TUN IPv6'), 'ipv6Scope'],
			['tun', _('TUN 接口')], ['mtu', _('MTU')],
			['cpu', _('核心 CPU')], ['memory', _('核心内存')],
			['rx', _('↓ TUN 接收'), 'totalRx'], ['tx', _('↑ TUN 发送'), 'totalTx']
		], 'etn-metrics');
		this.fields.state.className = 'etn-state';
		const network = E('details', { class: 'etn-details' }, [
			this.summary(_('网络详情'), 'networkSummary'),
			this.metrics([
				['netmask', _('IPv4 子网掩码')], ['subnets', _('共享网段')],
				['public4', _('出口 IPv4')], ['public6', _('出口 IPv6')],
				['listeners', _('监听端口')], ['nat', _('IPv4 NAT 类型')],
				['build', _('核心完整版本')]
			], 'etn-rows')
		]);
		for (const key of ['public4', 'public6'])
			this.fields[key].parentNode.title = _('EasyTier 通过 STUN 探测到的公网出口地址');
		this.aclBody = E('div');
		this.aclMessage = message();
		this.aclButton = button(_('刷新 ACL'), '', () => this.loadAcl(true));
		this.acl = E('details', { class: 'etn-details' }, [
			this.summary(_('访问控制（ACL）'), 'aclSummary'),
			E('div', { class: 'etn-toolbar' }, [this.aclButton, this.aclMessage]), this.aclBody
		]);
		this.acl.ontoggle = () => { if (this.acl.open) this.loadAcl(); };
		this.renderStartup();
		this.statusMessage = message();
		this.nodeMessage = message();
		this.sections.overview.append(this.main, this.statusMessage, this.nodeMessage, network, this.startup, this.acl);
	},

	setFields(values) {
		for (const [key, value] of Object.entries(values)) setText(this.fields[key], value);
	},

	loadAcl(refresh = false) {
		const pid = this.sample?.pid;
		if (!pid) return showMessage(this.aclMessage, errors.offline);
		if (!refresh && performance.now() < this.aclValidUntil) return;
		return this.query('acl', () => this.readAcl(pid, refresh));
	},

	async readAcl(pid, refresh) {
		this.aclValidUntil = 0;
		this.aclButton.disabled = true;
		showMessage(this.aclMessage, _('读取中…'));
		const queries = this.sections.config ? ['aclPolicy', 'aclStats'] : ['acl'];
		const [policy, stats] = await Promise.allSettled(queries.map(name => request(name, refresh)));
		if (this.sample?.pid !== pid) return;
		this.aclButton.disabled = false;
		this.aclBody.replaceChildren();
		const chains = policy.value?.chains || [];
		const enabled = chains.filter(chain => chain.enabled);
		const count = enabled.reduce((total, chain) => total + chain.rules, 0);
		let summary = chains.length ? _('已停用') : _('未配置');
		if (enabled.length) summary = _('已启用 · ') + count + _(' 条规则');
		setText(this.fields.aclSummary, policy.status === 'rejected' ? _('读取失败') : summary);
		if (policy.status === 'rejected')
			this.aclBody.append(E('p', { class: 'etn-error' }, text(policy.reason.message)));
		else if (!chains.length)
			this.aclBody.append(E('p', {}, _('当前核心未配置 ACL 链。')));
		else {
			this.aclBody.append(E('dl', { class: 'etn-rows' }, chains.map(chain => {
				const action = aclActions[chain.policy] || valueOrDash(chain.policy);
				const label = chain.enabled ? _('默认') + action : _('已停用');
				return metric(aclDirections[chain.kind] || dash, E('dd', {}, text(label + ' · ' + chain.rules + _(' 条规则'))));
			})));
		}
		if (policy.status === 'fulfilled' && (!stats || stats.status === 'fulfilled'))
			this.aclValidUntil = performance.now() + 15000;
		if (!stats) return showMessage(this.aclMessage, updatedAt(policy.value?.updated));
		if (stats.status === 'rejected')
			return showMessage(this.aclMessage, _('命中统计暂不可用。') + stats.reason.message, true);
		const { allowed, dropped, noop, tracked, rules } = stats.value;
		const counts = [_('放行 %s 包').replace('%s', allowed), _('丢弃 %s 包').replace('%s', dropped)];
		if (Number(noop)) counts.push(_('未处理 %s 包').replace('%s', noop));
		counts.push(_('连接跟踪 %s 条').replace('%s', tracked));
		counts.push(updatedAt(stats.value.updated));
		showMessage(this.aclMessage, counts.filter(Boolean).join(' · '));
		if (rules.length) this.aclBody.append(aclTable(chains, rules));
	},

	renderStartup() {
		this.startup = E('details', { class: 'etn-details', hidden: true }, [
			this.summary(_('服务与防火墙'), 'startupSummary')
		]);
		this.options = {};
		const group = entries => E('div', { class: 'etn-options' }, Object.entries(entries).map(([key, label]) => {
			const input = this.options[key] = E('input', { type: 'checkbox', change: () => this.updateControls() });
			return E('label', {}, [input, text(label)]);
		}));
		this.startup.append(group({ enabled: _('启用 Lite 服务'), autoInterface: _('自动配置接口'),
			autoFirewall: _('自动配置防火墙') }), group(forwarding));
		this.startupMessage = message();
		this.saveOptions = button(_('保存设置'), 'cbi-button-save', () => this.manage('save'));
		this.serviceButton = button('', '', () => this.manage(this.action));
		this.stopButton = button(_('停止服务'), '', () => this.manage('stop'));
		if (this.sections.config) {
			this.startup.append(E('p', { class: 'etn-note' }, _('设置在 Lite 启动时生效。关闭自动配置后保留已有规则。')),
				E('div', { class: 'etn-toolbar' }, [this.saveOptions, this.serviceButton, this.stopButton]), this.startupMessage);
		}
	},

	startupValues() {
		const { enabled, autoInterface, autoFirewall } = this.options;
		return [enabled.checked, autoInterface.checked, autoFirewall.checked,
			Object.keys(forwarding).filter(key => this.options[key].checked)];
	},

	updateControls() {
		const [enabled, autoInterface, autoFirewall, flags] = this.startupValues();
		this.startupDirty = this.startupKey !== [+enabled, +autoInterface, +autoFirewall, ...flags].join(':');
		for (const [key, input] of Object.entries(this.options))
			input.disabled = !this.sections.config || !!this.managing || (key in forwarding && !autoFirewall);
		this.saveOptions.disabled = !this.startupDirty || !!this.managing;
		this.serviceButton.disabled = !enabled || this.startupDirty || !!this.managing;
		this.stopButton.disabled = !!this.managing;
		this.watchDraft();
	},

	updateStartup(settings) {
		this.startup.hidden = !settings;
		if (!settings) return;
		const boot = settings.enabled && settings.liteBoot && !settings.legacyBoot;
		const automatic = [settings.autoInterface && _('接口'), settings.autoFirewall && _('防火墙')].filter(Boolean);
		const label = automatic.length ? _('自动配置') + automatic.join('、') : _('手动配置');
		setText(this.fields.startupSummary, (boot ? _('开机自启') : _('未自启')) + ' · ' + label);
		if (!this.startupDirty) {
			for (const [key, input] of Object.entries(this.options))
				input.checked = key in forwarding ? settings.forward.includes(key) : settings[key];
			this.startupKey = [+settings.enabled, +settings.autoInterface, +settings.autoFirewall, ...settings.forward].join(':');
		}
		const managed = this.sample?.managed;
		const takeover = !managed && (this.sample?.running || settings.legacyBoot);
		this.action = takeover ? 'takeover' : managed ? 'restart' : 'start';
		setText(this.serviceButton, takeover ? _('切换到 Lite') : managed ? _('重启服务') : _('启动服务'));
		this.stopButton.hidden = !managed;
		this.updateControls();
	},

	async manage(action) {
		if (this.managing) return;
		if (action !== 'save') {
			if (this.isDirty()) return showMessage(this.startupMessage, _('请先保存或放弃 TOML 草稿。'), true);
			const prompt = action === 'takeover' ? _('停用原服务和它的开机自启，使用 Lite 的 TOML 启动并接管自启？连接会短暂中断。')
				: action === 'stop' ? _('停止 Lite 服务？连接将中断。') : _('重启 Lite 服务？连接会短暂中断。');
			if (action !== 'start' && !window.confirm(prompt)) return;
		}
		this.managing = true;
		this.updateControls();
		showMessage(this.startupMessage, _('处理中…'));
		try {
			if (action === 'save') {
				const result = await request('saveStartup', this.startupKey, ...this.startupValues());
				this.startupDirty = false;
				this.updateStartup(result.startup);
				showMessage(this.startupMessage, _('已保存，下次启动 Lite 时生效。'));
			}
			else {
				await request('control', action);
				await this.refreshStatus();
				showMessage(this.startupMessage, _('操作已提交，请核对服务状态。'));
			}
		}
		catch (error) {
			if (action !== 'save') await this.refreshStatus();
			showMessage(this.startupMessage, error.message, true);
		}
		finally {
			this.managing = false;
			this.updateControls();
		}
	},

	updateIPv4() {
		const address = this.sample?.tunInfo?.ipv4 || this.nodeInfo?.ipv4;
		this.setFields({ address: valueOrDash(address), netmask: netmask(address) });
	},

	updateNode(node) {
		this.nodeInfo = node;
		this.updateIPv4();
		setAddress(this.fields.public6, node?.public6?.join('\n') || dash);
		const listeners = node?.listeners || [];
		const relay = node?.relayDisabled == null ? '' : node.relayDisabled ? _('禁止代转发') : _('允许代转发');
		this.setFields({
			networkSummary: [protocols(listeners), relay].filter(Boolean).join(' · '),
			version: shortVersion(node?.version), build: valueOrDash(node?.version),
			hostname: [node?.hostname, node?.id != null ? 'ID ' + node.id : ''].filter(Boolean).join(' · ') || dash,
			subnets: node?.subnets?.join(', ') || dash, nat: natTypes(node),
			public4: node?.public4?.join('\n') || dash,
			listeners: protocols(listeners, true) || dash
		});
	},

	resetAcl() {
		delete this.inflight.acl;
		this.aclValidUntil = 0;
		this.aclBody.replaceChildren();
		setText(this.fields.aclSummary, '');
		this.aclButton.disabled = !this.sample?.running;
	},

	clearStatus(state, error = false) {
		this.nodeInfo = null;
		for (const field of Object.values(this.fields)) {
			setText(field, field.matches('small, .etn-secondary') ? '' : dash);
		}
		this.fields.state.dataset.status = error ? 'error' : 'stopped';
		setText(this.fields.state, state);
		this.main.classList.remove('etn-long-address');
		showMessage(this.nodeMessage, '');
		this.resetAcl();
		showMessage(this.aclMessage, state, error);
		this.startup.hidden = true;
	},

	refreshStatus() {
		return this.query('status', async () => {
			try {
				const data = await request('status');
				const prev = this.sample;
				this.sample = data;
				showMessage(this.statusMessage, '');
				if (prev?.pid !== data.pid || prev?.running !== data.running) {
					this.updateNode(null);
					delete this.inflight.node;
					delete this.fetched.node;
					this.resetPeers();
					if (data.running) {
						this.resetAcl();
						if (this.acl.open) this.loadAcl();
					}
					showMessage(this.nodeMessage, '');
				}
				if (!data.running) {
					this.clearStatus(_('未运行'));
					this.updateStartup(data.startup);
					return;
				}
				this.updateStartup(data.startup);
				const info = data.tunInfo;
				const tunState = info ? ' · ' + (info.up ? _('已启用') : _('已停用')) : '';
				const elapsed = prev?.pid === data.pid ? data.timestamp - prev.timestamp : 0;
				const rate = key => elapsed > 0 && prev.tun === data.tun && data[key] >= prev[key]
					? bytes((data[key] - prev[key]) * 1000 / elapsed) + '/s' : dash;
				const cpu = elapsed > 0 && data.cpu_ms >= prev.cpu_ms
					? ((data.cpu_ms - prev.cpu_ms) * 100 / elapsed).toFixed(1) + '%' : dash;
				const ipv6 = info?.ipv6 || [];
				const local = info?.linkLocal || [];
				const primary = ipv6.length ? ipv6 : local;
				const scope = ipv6.length ? local.map(ip => _('链路本地') + ' · ' + ip).join('\n')
					: local.length ? _('链路本地') : '';
				this.main.classList.toggle('etn-long-address', primary.length > 0);
				setAddress(this.fields.ipv6, primary.join('\n') || dash);
				setAddress(this.fields.ipv6Scope, scope);
				this.updateIPv4();
				if (this.fields.state.dataset.status !== 'running') this.fields.state.dataset.status = 'running';
				this.setFields({
					state: data.managed ? _('运行中 · Lite') : _('运行中 · 外部服务'), uptime: duration(Math.max(0, data.seconds)),
					memory: data.rss_kib ? bytes(data.rss_kib * 1024) : dash, cpu,
					tun: valueOrDash(data.tun) + tunState, mtu: info?.mtu ? String(info.mtu) : dash,
					rx: rate('rx'), tx: rate('tx'),
					totalRx: data.rx == null ? '' : _('累计 ') + bytes(data.rx),
					totalTx: data.tx == null ? '' : _('累计 ') + bytes(data.tx)
				});
				if (this.active === 'overview' && !document.hidden &&
					performance.now() - (this.fetched.node ?? -Infinity) >= (this.nodeInfo ? 60000 : 10000))
					this.refreshNode(data.pid);
			}
			catch (error) {
				this.sample = null;
				showMessage(this.statusMessage, error.message, true);
				this.clearStatus(_('读取失败'), true);
			}
		});
	},

	refreshNode(pid) {
		return this.query('node', async () => {
			try {
				const data = await request('node', false);
				if (this.sample?.pid === pid) {
					this.updateNode(data);
					showMessage(this.nodeMessage, '');
				}
			}
			catch (error) {
				if (this.sample?.pid === pid) {
					this.updateNode(null);
					showMessage(this.nodeMessage, error.message, true);
				}
			}
		});
	},

	renderPeers() {
		this.peerMessage = message();
		this.peerList = E('div', { class: 'etn-peer-list' });
		this.peerTime = E('small', { class: 'etn-updated' });
		this.peerButton = button(_('刷新节点'), '', () => this.refreshPeers(true));
		this.sections.peers.append(E('div', { class: 'etn-toolbar' }, [this.peerButton, this.peerMessage, this.peerTime]), this.peerList);
	},

	resetPeers() {
		delete this.inflight.peers;
		delete this.fetched.peers;
		if (!this.peerList) return;
		this.peerList.replaceChildren();
		this.peerButton.disabled = false;
		setText(this.peerTime, '');
		showMessage(this.peerMessage, '');
		if (this.active === 'peers') this.schedule();
	},

	refreshPeers(force) {
		return this.query('peers', async isCurrent => {
			this.peerButton.disabled = true;
			if (!this.fetched.peers || force)
				showMessage(this.peerMessage, _('正在查询节点…'));
			try {
				const result = await request('peers', force);
				if (!isCurrent()) return;
				this.updatePeers(result.peers);
				setText(this.peerTime, updatedAt(result.updated));
				showMessage(this.peerMessage, result.peers.length
					? _('节点数') + ' ' + result.peers.length : _('当前没有已知节点。'));
			}
			catch (error) {
				if (!isCurrent()) return;
				const suffix = this.peerList.childElementCount ? ' ' + _('下方为上一次读取的结果。') : '';
				showMessage(this.peerMessage, error.message + suffix, true);
			}
			finally {
				if (isCurrent()) this.peerButton.disabled = false;
			}
		});
	},

	createPeer(id) {
		const title = E('summary', {}, [
			E('span', { class: 'etn-identity' }, [E('strong'), E('small', { class: 'etn-address' })]),
			E('span', { class: 'etn-route' }), E('span', { class: 'etn-link-summary' }),
			E('span', { class: 'etn-latency' })
		]);
		const body = E('div');
		const item = E('details', { class: 'etn-peer', 'data-id': id }, [title, body]);
		item.ontoggle = () => {
			if (item.open) this.updatePeerDetails(body, item.peer);
			else body.replaceChildren();
		};
		return item;
	},

	updatePeerDetails(body, peer) {
		if (!body.firstChild) {
			const labels = [_('节点 ID'), _('核心版本'), _('共享网段'), _('IPv4 NAT 类型'), _('安全认证')];
			body.append(E('dl', { class: 'etn-peer-meta' }, labels.map(label => metric(label, E('dd')))), E('div'));
		}
		const values = [String(peer.id), valueOrDash(peer.version), peer.subnets.join(', ') || dash,
			natTypes(peer), authSummary(peer.links)];
		body.firstChild.querySelectorAll('dd').forEach((field, i) => setText(field, values[i]));
		updateTunnels(body.lastChild, peer.links);
	},

	updatePeers(peers) {
		const previous = new Map(Array.from(this.peerList.children, item => [item.dataset.id, item]));
		const names = new Map(peers.map(peer => [peer.id, peer.hostname || peer.ipv4 || peer.ipv6 || String(peer.id)]));
		for (const peer of peers) {
			const id = String(peer.id);
			const item = previous.get(id) || this.createPeer(id);
			item.peer = peer;
			const [title, body] = item.children;
			const [identity, route, links, latency] = title.children;
			const hop = names.get(peer.next) ?? peer.next;
			const path = peer.cost === 1 ? _('直连') : peer.cost > 1
				? _('经 %s 转发').replace('%s', hop ?? dash) : _('路径未知');
			const name = names.get(peer.id);
			setAddress(identity.firstChild, name);
			setAddress(identity.lastChild, peerAddress(peer, name));
			setText(route, path);
			route.classList.toggle('etn-direct', peer.cost === 1);
			const count = peer.links.length;
			setText(links, count ? [protocols(peer.links), count + _(' 条')].filter(Boolean).join(' · ') : _('无直连隧道'));
			setText(latency, _('路径延迟 ') + (peer.latency > 0 ? peer.latency + ' ms' : dash));
			if (item.open) this.updatePeerDetails(body, peer);
			if (!item.parentNode) this.peerList.append(item);
			previous.delete(id);
		}
		for (const stale of previous.values()) stale.remove();
	},

	renderUpgrade() {
		this.updateMessage = message();
		this.channel = E('select', { 'aria-label': _('升级渠道'), change: () => {
			this.release = null;
			this.installUpdate.remove();
			this.updateFields.latest.textContent = _('尚未检查');
			showMessage(this.updateMessage, '');
		} }, [E('option', { value: 'stable' }, _('稳定版')), E('option', { value: 'prerelease' }, _('预发布版（Pre-release）'))]);
		this.checkUpdate = button(_('检查更新'), '', () => this.updateCore('checkUpdate'));
		this.installUpdate = button(_('下载并安装'), 'cbi-button-save', () => {
			if (this.isDirty()) {
				showMessage(this.updateMessage, _('请先保存或放弃 TOML 草稿。'), true);
				return;
			}
			const label = this.channel.selectedOptions[0].textContent + ' ' + this.release.latest;
			if (window.confirm(_('安装 EasyTier %s 的 Core 和 CLI？正在运行的服务将重启，连接会短暂中断。').replace('%s', label)))
				this.updateCore('installUpdate', this.release.digest);
		});
		this.updateToolbar = E('div', { class: 'etn-toolbar' }, [this.channel, this.checkUpdate]);
		this.updateFields = {};
		const rows = [['current', _('本机核心')], ['latest', _('渠道版本')], ['path', _('程序路径')],
			['free', _('可用空间')], ['sizes', _('程序大小')], ['arch', _('架构')]];
		this.sections.upgrade.append(E('dl', { class: 'etn-rows' }, rows.map(([key, label]) => {
			this.updateFields[key] = E('dd', {}, text(dash));
			return metric(label, this.updateFields[key]);
		})), this.updateToolbar, this.updateMessage,
			E('p', { class: 'etn-note' }, _('预发布版只检查带版本号的发布。直连下载失败时尝试 ghproxy.net，安装前核对 GitHub 的 SHA-256。')));
	},

	async updateCore(action, digest) {
		if (this.updatePending || !this.root.isConnected)
			return;
		clearTimeout(this.timer);
		this.updatePending = true;
		this.channel.disabled = true;
		this.checkUpdate.disabled = true;
		this.installUpdate.disabled = true;
		const phases = {
			checking: _('正在检查所选渠道…'), current: _('当前渠道没有更高版本。'),
			download: _('正在下载官方程序包…'), mirror: _('正在通过镜像下载…'),
			verify: _('正在校验程序包和配置…'), install: _('正在替换程序并检查服务…'),
			installed: _('升级完成。')
		};
		try {
			const data = action === 'updateStatus' ? await request(action) : await request(action, this.channel.value, digest);
			this.updating = data.busy;
			if (data.busy && data.channel) this.channel.value = data.channel;
			const selected = (data.channel || 'stable') === this.channel.value;
			this.release = data;
			if (data.path) {
				const arch = [data.systemArch && _('系统 ') + data.systemArch, data.arch && _('核心包 ') + data.arch];
				const values = {
					current: data.current || this.fields.version.textContent,
					latest: selected && data.latest || _('尚未检查'), path: data.path, free: bytes(data.free),
					sizes: 'Core ' + bytes(data.coreSize) + ' · CLI ' + bytes(data.cliSize), arch: arch.filter(Boolean).join(' · ') || dash
				};
				for (const [key, value] of Object.entries(values)) {
					if (this.updateFields[key].textContent !== value)
						this.updateFields[key].textContent = value;
				}
			}
			if (!selected && !data.busy) {
				this.installUpdate.remove();
				showMessage(this.updateMessage, '');
				return;
			}
			if (!data.busy && data.phase === 'available')
				this.updateToolbar.append(this.installUpdate);
			else
				this.installUpdate.remove();
			if (data.phase === 'error') {
				const failures = {
					nopreview: _('最近 20 个发布中没有带版本号的预发布版。'),
					github: _('无法访问 GitHub 版本接口，请稍后重试。'),
					release: _('官方版本或校验信息不完整。'), arch: _('官方未提供匹配的架构包。'),
					path: _('请检查 Core 和 CLI 的文件路径及目录权限。'),
					memory: _('可用内存或临时空间不足。'), storage: _('安装目录空间不足或无法写入。'),
					download: _('程序包下载失败，请重试。'), checksum: _('程序包大小或 SHA-256 校验失败。'),
					archive: _('提取 Core 和 CLI 失败，请检查 unzip 和存储空间。'),
					binary: _('程序无法运行或版本不匹配。'), service: _('请检查 EasyTier 启动脚本和服务状态。'),
					restored: _('安装失败，已恢复原版本。'), rollback: _('恢复异常，请检查服务和程序目录。'),
					interrupted: _('升级任务中断，请核对版本后重试。')
				};
				throw new Error(failures[data.failure] || (data.failure !== 'failed' && errors[data.failure]) || _('升级任务失败，请重试。'));
			}
			if (data.phase === 'installed') {
				delete this.fetched.status;
				delete this.fetched.node;
			}
			const status = data.phase === 'available' ? _('发现新版本，下载大小为 %s。').replace('%s', bytes(data.size))
				: phases[data.phase] || (data.busy ? phases.checking : '');
			const progress = data.size && data.downloaded != null
				? ' ' + bytes(data.downloaded) + ' / ' + bytes(data.size) : '';
			showMessage(this.updateMessage, status + progress);
		}
		catch (error) {
			this.updating = false;
			this.installUpdate.remove();
			showMessage(this.updateMessage, error.message, true);
		}
		finally {
			this.updatePending = false;
			this.channel.disabled = this.updating;
			this.checkUpdate.disabled = this.updating;
			this.installUpdate.disabled = this.updating;
			if (this.active === 'upgrade')
				this.schedule();
		}
	},

	renderConfig() {
		this.configMessage = message();
		this.editor = E('textarea', {
			class: 'etn-editor', id: 'etn-toml', rows: 20, spellcheck: 'false',
			autocapitalize: 'off', autocomplete: 'off', disabled: true,
			input: () => this.updateEditor()
		});
		this.reloadButton = button(_('从磁盘读取'), '', () => this.loadConfig());
		this.checkButton = button(_('校验'), '', () => this.editConfig('check'));
		this.saveButton = button(_('保存到磁盘'), 'cbi-button-save', () => this.editConfig('save'));
		this.sections.config.append(E('label', { for: 'etn-toml', class: 'etn-config-label' }, '/etc/easytier-lite/config.toml'),
			this.editor, E('div', { class: 'etn-toolbar' }, [this.reloadButton, this.checkButton, this.saveButton]),
			this.configMessage, E('p', { class: 'etn-note' }, _('保存后在运行概览中启动或重启 Lite 服务以加载配置。')));
		this.updateEditor();
	},

	isDirty() {
		return this.original !== null && this.editor.value !== this.original.replace(/\r\n?/g, '\n');
	},

	updateEditor() {
		this.editor.disabled = this.original === null;
		this.editor.readOnly = this.configBusy;
		this.reloadButton.disabled = this.configBusy;
		this.checkButton.disabled = this.original === null || this.configBusy;
		const dirty = this.isDirty();
		this.saveButton.disabled = !dirty || this.configBusy;
		this.watchDraft();
	},

	watchDraft() {
		if (this.isDirty() || this.startupDirty)
			window.addEventListener('beforeunload', this.warnUnsaved);
		else
			window.removeEventListener('beforeunload', this.warnUnsaved);
	},

	async loadConfig() {
		if (this.configBusy || (this.isDirty() && !window.confirm(_('放弃本页修改并重新读取磁盘配置？'))))
			return;
		this.configBusy = true;
		this.updateEditor();
		showMessage(this.configMessage, _('正在读取配置…'));
		try {
			const data = await request('config');
			this.editor.value = this.original = data.text;
			showMessage(this.configMessage, '');
		}
		catch (error) {
			showMessage(this.configMessage, error.message, true);
		}
		finally {
			this.configBusy = false;
			this.updateEditor();
		}
	},

	async editConfig(action) {
		if (this.original === null || this.configBusy || (action === 'save' && !this.isDirty()))
			return;
		this.configBusy = true;
		this.updateEditor();
		showMessage(this.configMessage, _('正在使用 EasyTier 核心校验…'));
		const draft = /\r\n/.test(this.original) ? this.editor.value.replace(/\n/g, '\r\n') : this.editor.value;
		try {
			const encoder = new TextEncoder();
			const params = action === 'save' ? [draft, this.original] : [draft];
			if (encoder.encode(draft).length > 32768 || encoder.encode(JSON.stringify(params)).length > 64512)
				throw new Error(_('配置内容超出 LuCI 的请求大小限制。'));
			if (action === 'save') {
				await request('save', draft, this.original);
				this.original = draft;
				showMessage(this.configMessage, _('配置已保存。'));
			}
			else {
				await request('check', draft);
				showMessage(this.configMessage, _('配置校验通过。'));
			}
		}
		catch (error) {
			showMessage(this.configMessage, error.message, true);
		}
		finally {
			this.configBusy = false;
			this.updateEditor();
		}
	}
});
