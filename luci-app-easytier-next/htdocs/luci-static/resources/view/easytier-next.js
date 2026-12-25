'use strict';
'require view';
'require rpc';

const object = 'luci.easytier-next';
const calls = {};
for (const [name, params] of Object.entries({
	status: [], node: ['refresh'], peers: ['refresh'], config: [],
	check: ['text'], save: ['text', 'original']
})) {
	calls[name] = rpc.declare({ object, method: name, params, reject: true, nobatch: true });
}

const errors = {
	offline: _('EasyTier 核心未运行。'), cli: _('找不到可执行的 easytier-cli。'),
	core: _('找不到可执行的 easytier-core。'),
	failed: _('查询失败，请检查 EasyTier 的本机 RPC 端口和服务日志。'),
	timeout: _('EasyTier 操作超时，请重试。'), format: _('EasyTier 返回了无法识别的数据。'),
	limit: _('数据超出大小限制。TOML 最多支持 32 KiB。'),
	mode: _('当前运行模式不使用本地 TOML 配置。'),
	file: _('无法读取或写入 TOML 配置文件。'), empty: _('请输入有效的 TOML 内容。'),
	busy: _('正在处理另一项配置操作，请稍后重试。'),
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
	catch (_) {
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

function tunnelTable(links) {
	return E('div', { class: 'etn-table-scroll' }, E('table', { class: 'table etn-table' }, [
		E('thead', {}, E('tr', { class: 'tr' }, [
			_('协议'), _('地址族'), _('方向'), _('延迟'), _('接收'), _('发送')
		].map(label => E('th', { class: 'th', scope: 'col' }, text(label))))),
		E('tbody', {}, links.map(link => E('tr', { class: 'tr' }, [
			valueOrDash(link.protocol), valueOrDash(link.family),
			link.outbound ? _('主动拨出') : _('被动接入'),
			link.latency_us > 0 ? (link.latency_us / 1000).toFixed(1) + ' ms' : dash,
			bytes(link.rx), bytes(link.tx)
		].map(value => E('td', { class: 'td' }, text(value))))))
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
		const tabs = E('nav', { class: 'etn-tabs', 'aria-label': 'EasyTier Next' });
		this.root.append(
			E('link', { rel: 'stylesheet', href: L.resource('easytier-next.css') }),
			E('h2', {}, 'EasyTier Next'), tabs
		);
		for (const [name, title] of [['overview', _('运行概览')], ['peers', _('网络节点')], ['config', _('TOML 配置')]]) {
			if (name === 'config' && L.hasViewPermission() === false)
				continue;
			this.tabs[name] = button(title, 'etn-tab', () => this.activate(name));
			this.tabs[name].setAttribute('aria-controls', 'etn-' + name);
			tabs.append(this.tabs[name]);
			this.sections[name] = E('section', { id: 'etn-' + name });
			this.root.append(this.sections[name]);
		}
		this.renderOverview();
		this.renderPeers();
		if (this.sections.config)
			this.renderConfig();
		this.visibility = () => {
			if (!document.hidden && this.active === 'config' && this.original === null)
				this.loadConfig();
			this.schedule();
		};
		this.pause = () => clearTimeout(this.timer);
		this.dispose = () => {
			clearTimeout(this.timer);
			document.removeEventListener('visibilitychange', this.visibility);
			window.removeEventListener('pagehide', this.pause);
			window.removeEventListener('pageshow', this.resume);
			window.removeEventListener('beforeunload', this.warnUnsaved);
		};
		this.resume = () => this.schedule();
		this.warnUnsaved = event => {
			if (this.isDirty()) {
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
		if (name === 'config' && this.original === null && !document.hidden)
			this.loadConfig();
		this.schedule();
	},

	schedule() {
		clearTimeout(this.timer);
		if (document.hidden || this.active === 'config')
			return;
		const name = this.active;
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
			this.inflight[key] = run().finally(() => {
				delete this.inflight[key];
				this.fetched[key] = performance.now();
			});
		}
		return this.inflight[key];
	},

	renderOverview() {
		const fields = [
			['state', _('服务状态')], ['version', _('核心版本')],
			['hostname', _('节点名称')], ['address', _('虚拟 IPv4')],
			['uptime', _('运行时间')], ['memory', _('核心内存')],
			['cpu', _('核心 CPU')], ['tun', _('TUN 接口')],
			['rx', _('TUN 接收')], ['tx', _('TUN 发送')]
		];
		this.statusMessage = message();
		this.nodeMessage = message();
		this.sections.overview.append(E('dl', { class: 'etn-metrics' }, fields.map(([key, label]) => {
			this.fields[key] = E('dd', {}, text(key === 'state' ? _('读取中…') : dash));
			return metric(label, this.fields[key]);
		})), this.statusMessage, this.nodeMessage);
	},

	setFields(values) {
		for (const [key, value] of Object.entries(values)) {
			if (this.fields[key].textContent !== value)
				this.fields[key].textContent = value;
		}
	},

	refreshStatus() {
		return this.query('status', async () => {
			try {
				const data = await request('status');
				const prev = this.sample;
				this.sample = data;
				showMessage(this.statusMessage, '');
				if (prev?.pid !== data.pid || prev?.running !== data.running) {
					this.setFields({ version: dash, hostname: dash, address: dash });
					delete this.fetched.node;
					delete this.fetched.peers;
					showMessage(this.nodeMessage, '');
				}
				if (!data.running) {
					this.setFields({ state: _('未运行'), uptime: dash, memory: dash, cpu: dash, tun: dash, rx: dash, tx: dash });
					return;
				}
				const elapsed = prev?.pid === data.pid ? data.timestamp - prev.timestamp : 0;
				const rate = key => elapsed > 0 && prev.tun === data.tun && data[key] >= prev[key]
					? bytes((data[key] - prev[key]) * 1000 / elapsed) + '/s' : dash;
				const cpu = elapsed > 0 && data.cpu_ms >= prev.cpu_ms
					? ((data.cpu_ms - prev.cpu_ms) * 100 / elapsed).toFixed(1) + '%' : dash;
				this.setFields({
					state: _('运行中'), uptime: duration(Math.max(0, data.seconds)),
					memory: data.rss_kib ? bytes(data.rss_kib * 1024) : dash, cpu,
					tun: valueOrDash(data.tun), rx: rate('rx'), tx: rate('tx')
				});
				if (this.active === 'overview' && !document.hidden &&
					performance.now() - (this.fetched.node ?? -Infinity) >= 60000)
					this.refreshNode(data.pid);
			}
			catch (error) {
				this.sample = null;
				showMessage(this.statusMessage, error.message, true);
				this.setFields({ state: _('读取失败'), version: dash, hostname: dash, address: dash,
					uptime: dash, memory: dash, cpu: dash, tun: dash, rx: dash, tx: dash });
			}
		});
	},

	refreshNode(pid) {
		return this.query('node', async () => {
			try {
				const data = await request('node', false);
				if (this.sample?.pid === pid) {
					this.setFields({ version: valueOrDash(data.version), hostname: valueOrDash(data.hostname),
						address: valueOrDash(data.ipv4) });
					showMessage(this.nodeMessage, '');
				}
			}
			catch (error) {
				if (this.sample?.pid === pid)
					showMessage(this.nodeMessage, error.message, true);
			}
		});
	},

	renderPeers() {
		this.peerMessage = message();
		this.peerList = E('div', { class: 'etn-peer-list' });
		this.peerButton = button(_('刷新节点'), '', () => this.refreshPeers(true));
		this.sections.peers.append(E('div', { class: 'etn-toolbar' }, [this.peerButton, this.peerMessage]), this.peerList);
	},

	refreshPeers(force) {
		return this.query('peers', async () => {
			this.peerButton.disabled = true;
			if (!this.fetched.peers || force)
				showMessage(this.peerMessage, _('正在查询节点…'));
			try {
				const result = await request('peers', force);
				this.updatePeers(result.peers);
				showMessage(this.peerMessage, result.peers.length
					? _('节点数') + ' ' + result.peers.length : _('当前没有已知节点。'));
			}
			catch (error) {
				const suffix = this.peerList.childElementCount ? ' ' + _('下方为上一次读取的结果。') : '';
				showMessage(this.peerMessage, error.message + suffix, true);
			}
			finally {
				this.peerButton.disabled = false;
			}
		});
	},

	updatePeers(peers) {
		const previous = new Map(Array.from(this.peerList.children, item => [item.dataset.id, item]));
		const names = new Map(peers.map(peer => [peer.id, peer.hostname || peer.ipv4 || peer.id]));
		for (const peer of peers) {
			const id = String(peer.id);
			const item = previous.get(id) || E('details', { class: 'etn-peer', 'data-id': id }, [E('summary'), E('div')]);
			const [title, body] = item.children;
			const hop = names.get(peer.next) ?? peer.next;
			const route = peer.cost === 1 ? _('直连') : peer.cost > 1
				? _('经节点 %s 转发').replace('%s', hop ?? dash) : _('路径未知');
			const protocols = Array.from(new Set(peer.links.map(link => [link.protocol, link.family].filter(Boolean).join(' ')))).filter(Boolean);
			title.replaceChildren(E('span', { class: 'etn-peer-name' }, text(names.get(peer.id))),
				E('span', { class: 'etn-address' }, text(valueOrDash(peer.ipv4))),
				E('span', { class: 'etn-route' }, text(route)),
				E('span', { class: 'etn-link-summary' }, text(protocols.join(' · ') || dash)));
			const renderDetails = () => body.replaceChildren(E('dl', { class: 'etn-peer-meta' }, [
				metric(_('核心版本'), E('dd', {}, text(valueOrDash(peer.version)))),
				metric(_('共享网段'), E('dd', {}, text(peer.subnets.join(', ') || dash)))
			]), peer.links.length ? tunnelTable(peer.links) : E('p', {}, _('无直连隧道。')));
			if (item.open)
				renderDetails();
			item.ontoggle = () => {
				if (item.open && !body.firstChild)
					renderDetails();
				else if (!item.open)
					body.replaceChildren();
			};
			if (!item.parentNode)
				this.peerList.append(item);
			previous.delete(id);
		}
		for (const stale of previous.values())
			stale.remove();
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
		this.sections.config.append(E('label', { for: 'etn-toml', class: 'etn-config-label' }, '/etc/easytier/config.toml'),
			this.editor, E('div', { class: 'etn-toolbar' }, [this.reloadButton, this.checkButton, this.saveButton]),
			this.configMessage, E('p', { class: 'etn-note' }, _('保存后需重启 EasyTier 服务才能加载新配置。')));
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
		if (dirty)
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
