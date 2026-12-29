'use strict';
'require view';
'require form';
'require fs';
'require rpc';
'require ui';
'require poll';

var callServiceList = rpc.declare({
	object: 'service',
	method: 'list',
	params: [ 'name' ],
	expect: { '': {} }
});

var NODES = [
	[ 'adguardhome', 'AdGuard Home', 'DNS :4053 · ' + _('panel') + ' :3000' ],
	[ 'mosdns', 'MosDNS', _('split') + ' :5053' ],
	[ 'smartdns', 'SmartDNS', _('mainland') + ' :7053 · gfw :8053 · ' + _('overseas') + ' :6053' ]
];
var LOGS = {
	adguardhome: '/var/log/nestingdns/adguardhome.log',
	mosdns: '/var/log/nestingdns/mosdns.log',
	smartdns: '/var/log/nestingdns/smartdns.log'
};

function nodeEl(name, title, ports) {
	return E('span', { 'style': 'display:inline-block;border:1px solid #8884;border-radius:8px;padding:6px 10px;margin:2px;vertical-align:top' }, [
		E('b', {}, [ E('span', { 'id': 'nd-dot-' + name, 'aria-label': title }, '● '), title ]),
		E('br'), E('small', {}, ports),
		E('br'), E('small', { 'id': 'nd-state-' + name }, _('Loading...'))
	]);
}

function refreshStatus() {
	if (document.hidden) return Promise.resolve();
	return callServiceList('nestingdns').then(function(res) {
		var inst = (res.nestingdns && res.nestingdns.instances) || {};
		var running = 0;
		NODES.forEach(function(n) {
			var i = inst[n[0]];
			var dot = document.getElementById('nd-dot-' + n[0]);
			var st = document.getElementById('nd-state-' + n[0]);
			if (!dot || !st) return;
			if (i && i.running) {
				running++;
				dot.style.color = '#22c55e';
				st.textContent = _('Running') + (i.pid ? ' · PID ' + i.pid : '');
			} else if (i) {
				dot.style.color = '#ef4444';
				st.textContent = _('Not running (exited abnormally?)');
			} else {
				dot.style.color = '#94a3b8';
				st.textContent = _('Not running');
			}
		});
		var kpi = document.getElementById('nd-kpi');
		if (kpi) kpi.textContent = _('Running') + ' ' + running + '/3 · ' +
			_('dnsmasq upstream') + ': 127.0.0.1#4053';
	}).catch(function() {
		var kpi = document.getElementById('nd-kpi');
		if (kpi) kpi.textContent = _('Failed to get status');
	});
}

function tailLog(path) {
	return fs.read(path).then(function(txt) {
		var lines = txt.split('\n').filter(function(l) { return l.length; });
		return lines.slice(-100).reverse().join('\n');
	}).catch(function(e) {
		return _('No log yet (service disabled, or tmpfs cleared on reboot)') +
			(e && e.message ? ' [' + e.message + ']' : '');
	});
}

return view.extend({
	render: function() {
		var m, s, o;

		m = new form.Map('nestingdns', _('NestingDNS'),
			_('AdGuard Home -> MosDNS -> SmartDNS split DNS. Point dnsmasq upstream to 127.0.0.1#4053, or hand clients this router as DNS. Keep the stock adguardhome/mosdns/smartdns services disabled.'));

		/* status strip, always visible */
		s = m.section(form.NamedSection, 'main', 'nestingdns');
		s.addremove = false;
		o = s.option(form.DummyValue, '_status');
		o.renderWidget = function() {
			var parts = [];
			NODES.forEach(function(n, idx) {
				if (idx) parts.push(E('span', { 'style': 'vertical-align:top;padding-top:14px;display:inline-block' }, ' → '));
				parts.push(nodeEl(n[0], n[1], n[2]));
			});
			return E('div', {}, [
				E('div', {}, parts),
				E('p', { 'id': 'nd-kpi' }, _('Loading...'))
			]);
		};

		s = m.section(form.NamedSection, 'main', 'nestingdns');
		s.addremove = false;
		s.tab('settings', _('Settings'));
		s.tab('rules', _('Custom rules'));
		s.tab('status', _('Status and logs'));

		/* settings tab */
		o = s.taboption('settings', form.Flag, 'enabled', _('Enable'),
			_('Turning off stops all three processes; revert the dnsmasq upstream first or LAN DNS breaks.'));
		o.rmempty = false;

		o = s.taboption('settings', form.Flag, 'takeover', _('Take over system DNS'),
			_('dnsmasq upstream becomes 127.0.0.1#4053; passwall DNS redirect/chinadns-ng is turned off and SmartDNS fills psw_chn/psw_gfw nftsets instead. Turning off restores the previous settings. Save & Apply restarts dnsmasq and passwall.'));
		o.rmempty = false;

		o = s.taboption('settings', form.Value, 'proxy_server', _('Proxy for gfw group'),
			_('e.g. socks5://127.0.0.1:1081, empty = direct. Applied to smartdns.conf on restart.'));
		o.rmempty = true;
		o.validate = function(section_id, value) {
			if (!value || /^socks5:\/\/[A-Za-z0-9._-]+:\d{1,5}$/.test(value)) return true;
			return _('Expected socks5://host:port or empty');
		};

		o = s.taboption('settings', form.Value, 'schedule', _('Rule update schedule'),
			_('Cron expression, default daily 04:00. Takes effect after reinstalling the cron entry.'));
		o.rmempty = false;
		o.validate = function(section_id, value) {
			if (/^(\S+\s+){4}\S+$/.test(value || '')) return true;
			return _('Expected a 5-field cron expression');
		};

		o = s.taboption('settings', form.Button, '_update', _('Update split rules now'),
			_('Downloads RoutingRules; on failure the old rules are kept.'));
		o.inputtitle = _('Update');
		o.onclick = function(ev) {
			var btn = ev.target;
			btn.disabled = true;
			btn.textContent = _('Updating...');
			return fs.exec('/usr/libexec/nestingdns-update').then(function(res) {
				ui.addNotification(null, E('p', res.code === 0 ?
					_('Rule update finished.') :
					_('Rule update failed: ') + (res.stderr || res.code)));
			}).catch(function(e) {
				ui.addNotification(null, E('p', _('Rule update failed: ') + e.message));
			}).finally(function() {
				btn.disabled = false;
				btn.textContent = _('Update');
			});
		};

		o = s.taboption('settings', form.DummyValue, '_warn');
		o.renderWidget = function() {
			return E('div', { 'class': 'alert-message warning' },
				_('Keep the stock adguardhome/mosdns/smartdns services disabled to avoid port conflicts.'));
		};

		/* custom rules tab */
		[ [ 'direct_custom', _('Custom direct domains') ],
		  [ 'proxy_custom', _('Custom proxy domains') ],
		  [ 'hosts', _('Custom hosts') ] ].forEach(function(item) {
			var path = '/etc/nestingdns/site/' + item[0] + '.txt';
			o = s.taboption('rules', form.TextValue, '_' + item[0], item[1],
				_('One entry per line, # for comments. Saved on Apply, effective after restart.'));
			o.rows = 6;
			o.cfgvalue = function() {
				return fs.read(path).catch(function() { return ''; });
			};
			o.write = function(section_id, value) {
				return fs.write(path, value || '');
			};
		});

		o = s.taboption('rules', form.Button, '_restart_rules', _('Restart service'),
			_('Apply custom rules now. DNS is briefly interrupted during restart.'));
		o.inputtitle = _('Restart');
		o.onclick = function() {
			return fs.exec('/etc/init.d/nestingdns', [ 'restart' ]).then(function() {
				ui.addNotification(null, E('p', _('Service restarted.')));
				return refreshStatus();
			});
		};

		/* status and logs tab */
		o = s.taboption('status', form.Button, '_panel', _('AdGuard Home panel'));
		o.inputtitle = _('Open panel');
		o.onclick = function() {
			window.open('http://' + window.location.hostname + ':3000', '_blank');
		};

		o = s.taboption('status', form.Value, '_trace_domain', _('Domain trace'),
			_('Search one domain across AdGuard querylog, MosDNS and SmartDNS audit logs. Correlation is by domain and time; cache hits have no downstream records.'));
		o.rmempty = true;
		o.write = function() {};
		o.remove = function() {};

		o = s.taboption('status', form.Button, '_trace', _('Trace'));
		o.inputtitle = _('Trace');
		o.onclick = function() {
			var input = document.querySelector('input[id$="-_trace_domain"]');
			var domain = input ? input.value.trim() : '';
			var out = document.getElementById('nd-trace-out');
			if (!/^[A-Za-z0-9._-]+$/.test(domain)) {
				ui.addNotification(null, E('p', _('Enter a valid domain first.')));
				return;
			}
			out.textContent = _('Searching...');
			return fs.exec('/usr/libexec/nestingdns-trace', [ domain ]).then(function(res) {
				out.textContent = res.stdout || _('No records found.');
			}).catch(function(e) {
				out.textContent = _('Trace failed: ') + e.message;
			});
		};

		o = s.taboption('status', form.DummyValue, '_trace_out');
		o.renderWidget = function() {
			return E('pre', { 'id': 'nd-trace-out', 'style': 'max-height:300px;overflow:auto;white-space:pre-wrap;word-break:break-all' }, '');
		};

		o = s.taboption('status', form.ListValue, '_log_app', _('Log'));
		o.value('mosdns', 'MosDNS');
		o.value('smartdns', 'SmartDNS');
		o.value('adguardhome', 'AdGuard Home');
		o.default = 'mosdns';
		o.rmempty = true;
		o.write = function() {};
		o.remove = function() {};
		o.onchange = function(ev, section_id, value) { loadLog(value); };

		o = s.taboption('status', form.Button, '_log_refresh', _('Refresh log'));
		o.inputtitle = _('Refresh');
		o.onclick = function() {
			var sel = document.querySelector('select[id$="-_log_app"]');
			return loadLog(sel ? sel.value : 'mosdns');
		};

		o = s.taboption('status', form.DummyValue, '_log_out');
		o.renderWidget = function() {
			return E('pre', { 'id': 'nd-log-out', 'style': 'max-height:400px;overflow:auto;white-space:pre-wrap;word-break:break-all' }, '');
		};

		function loadLog(app) {
			var out = document.getElementById('nd-log-out');
			if (!out) return Promise.resolve();
			out.textContent = _('Loading...');
			var p = tailLog(LOGS[app] || LOGS.mosdns);
			return p.then(function(txt) { out.textContent = txt; });
		}

		poll.add(refreshStatus, 5);
		return m.render().then(function(node) {
			refreshStatus();
			loadLog('mosdns');
			return node;
		});
	}
});
