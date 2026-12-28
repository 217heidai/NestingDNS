'use strict';
'require view';
'require form';
'require fs';
'require rpc';
'require ui';

var callServiceList = rpc.declare({
	object: 'service',
	method: 'list',
	params: [ 'name' ],
	expect: { '': {} }
});

function statusText(res) {
	try {
		var inst = res.nestingdns.instances;
		var names = Object.keys(inst);
		var running = names.filter(function(n) { return inst[n].running; });
		return _('Running') + ': ' + (running.length ? running.join(', ') : _('none')) +
			' (' + running.length + '/' + names.length + ')';
	} catch (e) {
		return _('Not running');
	}
}

return view.extend({
	render: function() {
		var m, s, o;

		m = new form.Map('nestingdns', _('NestingDNS'),
			_('AdGuard Home (:4053, panel :3000) -> MosDNS (:5053) -> SmartDNS (mainland :7053 / gfw :8053 / overseas :6053). ' +
			  'Point dnsmasq upstream to 127.0.0.1#4053, or hand clients this router as DNS. ' +
			  'Keep the stock adguardhome/mosdns/smartdns services disabled.'));

		s = m.section(form.NamedSection, 'main', 'nestingdns', _('Settings'));
		s.addremove = false;

		o = s.option(form.DummyValue, '_status', _('Status'));
		o.cfgvalue = function() { return _('Loading...'); };
		o.load = function() {
			return callServiceList('nestingdns').then(function(res) {
				var el = document.getElementById('nestingdns-status');
				if (el) el.textContent = statusText(res);
			});
		};
		o.renderWidget = function() {
			return E('span', { 'id': 'nestingdns-status' }, _('Loading...'));
		};

		o = s.option(form.Flag, 'enabled', _('Enable'));
		o.rmempty = false;

		o = s.option(form.Value, 'proxy_server', _('Proxy for gfw group'),
			_('e.g. socks5://127.0.0.1:1081, empty = direct. Applied to smartdns.conf on restart.'));
		o.rmempty = true;

		o = s.option(form.Value, 'schedule', _('Rule update schedule'),
			_('Cron expression, default daily 04:00. Takes effect after reinstalling the cron entry.'));
		o.rmempty = false;

		o = s.option(form.Button, '_update', _('Update split rules now'));
		o.inputtitle = _('Update');
		o.onclick = function() {
			return fs.exec('/usr/libexec/nestingdns-update').then(function() {
				ui.addNotification(null, E('p', _('Rule update finished.')));
			});
		};

		[ [ 'direct_custom', _('Custom direct domains') ],
		  [ 'proxy_custom', _('Custom proxy domains') ],
		  [ 'hosts', _('Custom hosts') ] ].forEach(function(item) {
			var path = '/etc/nestingdns/site/' + item[0] + '.txt';
			o = s.option(form.TextValue, '_' + item[0], item[1],
				_('One entry per line. Saved on Apply, effective after restart.'));
			o.rows = 6;
			o.cfgvalue = function() {
				return fs.read(path).catch(function() { return ''; });
			};
			o.write = function(section_id, value) {
				return fs.write(path, value || '');
			};
		});

		return m.render();
	}
});
