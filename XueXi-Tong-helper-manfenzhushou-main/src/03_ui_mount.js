	var CHANNEL = "manfen:ui-ownership:1";
	var HOSTS_CHANGED = "manfen:ui-hosts-changed";
	var roles = ["settings", "task"];
	var self = _unsafeWindow;
	var top = self.top;
	var instance = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
	var hosts = new Map();
	var waiting = new Map();
	var candidates = new Map();
	var initialized = false;
	var suspended = false;
	var fallbackReady = self === top;
	var selectedRole;
	var fallbackTimer;
	var sweepTimer;
	var sequence = 0;
	function send(target, message, origin = "*") {
		target.postMessage({
			channel: CHANNEL,
			...message
		}, origin === "null" ? "*" : origin);
	}
	function render() {
		for (const [role, { host }] of hosts) {
			const visible = selectedRole === void 0 ? fallbackReady && (role === "task" || !host.ownerDocument.getElementById("manfen-task-root")) : role === selectedRole;
			host.style.setProperty("display", visible ? "block" : "none", "important");
		}
	}
	function notifyOwner(owner) {
		owner.dispatchEvent(new owner.defaultView.Event(HOSTS_CHANGED));
	}
	function frameDepths(root = self, depth = 0, result = new Map()) {
		result.set(root, depth);
		for (let index = 0; index < root.length; index++) frameDepths(root.frames[index], depth + 1, result);
		return result;
	}
	function elect(depths = frameDepths()) {
		let winner;
		for (const [source, candidate] of candidates) {
			if (!depths.has(source)) {
				candidates.delete(source);
				continue;
			}
			for (const role of candidate.roles) {
				const rank = roles.indexOf(role);
				const depth = depths.get(source);
				if (!winner || rank > winner.rank || rank === winner.rank && (depth < winner.depth || depth === winner.depth && candidate.order < winner.order)) winner = {
					source,
					role,
					rank,
					depth,
					order: candidate.order
				};
			}
		}
		for (const [source, candidate] of candidates) {
			const role = source === winner?.source ? winner.role : null;
			if (candidate.selectedRole === role) continue;
			candidate.selectedRole = role;
			if (source === self) {
				selectedRole = role;
				render();
			} else send(source, {
				type: "selection",
				instance: candidate.instance,
				role
			}, candidate.origin);
		}
	}
	function register(source, message, origin) {
		const depths = frameDepths();
		if (!depths.has(source)) return;
		const previous = candidates.get(source);
		candidates.set(source, {
			instance: message.instance,
			roles: message.roles,
			origin,
			order: previous?.order ?? sequence++
		});
		elect(depths);
	}
	function publish() {
		if (suspended) return;
		const message = {
			type: "register",
			instance,
			roles: [...hosts].filter(([, { host }]) => host.isConnected).map(([role]) => role)
		};
		if (self === top) register(self, message);
		else send(top, message);
	}
	function announce() {
		for (const frame of frameDepths().keys()) if (frame !== self) send(frame, { type: "ready" });
	}
	function onMessage(event) {
		const message = event.data;
		if (suspended || message?.channel !== CHANNEL) return;
		if (self === top) {
			if (typeof message.instance !== "string" || message.instance.length > 100) return;
			if (message.type === "register" && Array.isArray(message.roles) && message.roles.length <= roles.length && message.roles.every((role) => roles.includes(role))) register(event.source, message, event.origin);
			else if (message.type === "unregister") {
				for (const [source, candidate] of candidates) if (candidate.instance === message.instance && (source === event.source || event.source === null && candidate.origin === event.origin)) {
					candidates.delete(source);
					elect();
					break;
				}
			}
		} else if (event.source === top) {
			if (message.type === "ready") publish();
			else if (message.type === "selection" && message.instance === instance && (message.role === null || roles.includes(message.role))) {
				selectedRole = message.role;
				clearTimeout(fallbackTimer);
				render();
			}
		}
	}
	function onPageHide(event) {
		suspended = true;
		clearTimeout(fallbackTimer);
		clearInterval(sweepTimer);
		if (self === top) candidates.clear();
		else send(top, {
			type: "unregister",
			instance
		});
		for (const { host, dispose } of hosts.values()) {
			host.remove();
			notifyOwner(host.ownerDocument);
			if (!event.persisted) {
				host.ownerDocument.removeEventListener(HOSTS_CHANGED, render);
				dispose();
			}
		}
		if (!event.persisted) {
			hosts.clear();
			for (const [retry, owner] of waiting) owner.removeEventListener(HOSTS_CHANGED, retry);
			waiting.clear();
		}
	}
	function resume() {
		suspended = false;
		selectedRole = void 0;
		fallbackReady = self === top;
		if (self === top) {
			sweepTimer = self.setInterval(() => elect(), 1e3);
			announce();
		} else fallbackTimer = self.setTimeout(() => {
			fallbackReady = true;
			render();
		}, 300);
		for (const retry of waiting.keys()) retry();
		render();
		publish();
	}
	function prepareUiOwnership() {
		if (initialized) return;
		initialized = true;
		self.addEventListener("message", onMessage);
		self.addEventListener("pagehide", onPageHide);
		self.addEventListener("pageshow", (event) => {
			if (!event.persisted) return;
			for (const entry of hosts.values()) {
				if (entry.waitingForRestore) continue;
				entry.waitingForRestore = true;
				const { host } = entry;
				const owner = host.ownerDocument;
				whenUiHostAvailable(owner, host.id, () => {
					entry.waitingForRestore = false;
					(owner.body || owner.documentElement).append(host);
					notifyOwner(owner);
					publish();
				});
			}
			resume();
		});
		resume();
	}
	function whenUiHostAvailable(owner, id, attach) {
		const retry = () => {
			if (suspended || owner.getElementById(id)) return;
			waiting.delete(retry);
			owner.removeEventListener(HOSTS_CHANGED, retry);
			attach();
		};
		waiting.set(retry, owner);
		owner.addEventListener(HOSTS_CHANGED, retry);
		retry();
	}
	function registerUiHost(host, taskMode, dispose) {
		hosts.set(taskMode ? "task" : "settings", {
			host,
			dispose
		});
		host.ownerDocument.addEventListener(HOSTS_CHANGED, render);
		notifyOwner(host.ownerDocument);
		publish();
	}
	var panel_default = `:host{all:initial;--lightningcss-light:initial;--lightningcss-dark: ;color-scheme:light;--mf-accent:#16856c;--mf-accent-dark:#106850;--mf-ink:#213c35;--mf-muted:#738279;--mf-line:#e8eeeb;color:var(--mf-ink);text-align:left;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Microsoft YaHei,sans-serif;font-size:13px;font-weight:400;line-height:1.6}*,:before,:after{box-sizing:border-box}.mf-root{pointer-events:none}button,input{font:inherit}button{color:inherit;cursor:pointer}button,input,summary{-webkit-tap-highlight-color:transparent}button{background:0 0;border:0;margin:0}button:focus-visible{outline-offset:3px;outline:3px solid #93d6c4}input:focus-visible{outline-offset:3px;outline:3px solid #93d6c4}summary:focus-visible{outline-offset:3px;outline:3px solid #93d6c4}h1,h2,h3,p,pre{margin:0}svg{vertical-align:middle;flex-shrink:0}.mf-panel{width:min(356px,100vw - 24px);max-height:min(760px,100vh - 24px);pointer-events:auto;isolation:isolate;background:#fff;border:1px solid #d9e4def2;border-radius:16px;flex-direction:column;max-height:min(760px,100dvh - 24px);display:flex;position:fixed;overflow:hidden;box-shadow:0 16px 48px -14px #173e3230,0 3px 12px #173e320d}.mf-header{cursor:grab;touch-action:none;-webkit-user-select:none;user-select:none;background:linear-gradient(115deg,#f7fbf8,#fff 80%);flex-shrink:0;align-items:center;gap:9px;padding:15px 14px;display:flex}.is-dragging .mf-header{cursor:grabbing}.mf-brand{color:#fff;background:var(--mf-accent);border-radius:10px;flex-shrink:0;place-items:center;width:34px;height:34px;display:grid;box-shadow:0 3px 8px #16856c26}.mf-brand-text{flex:1;min-width:0}.mf-brand-text h1{letter-spacing:.3px;white-space:nowrap;align-items:center;gap:6px;font-size:15px;font-weight:700;display:flex}.mf-brand-text h1 span{color:#648375;border:1px solid #d8e7df;border-radius:4px;padding:0 5px;font-size:10px;font-weight:500}.mf-brand-text p{color:#6f8176;letter-spacing:.3px;text-overflow:ellipsis;white-space:nowrap;margin-top:2px;font-size:11px;overflow:hidden}.mf-window-actions{flex-shrink:0;align-items:center;gap:4px;display:flex}.mf-settings-button{min-height:30px;color:var(--mf-accent-dark);white-space:nowrap;background:#eaf6ef;border:1px solid #cce5d9;border-radius:8px;justify-content:center;align-items:center;gap:4px;padding:5px 7px;font-size:11px;font-weight:600;line-height:18px;transition:background .15s,border-color .15s;display:inline-flex}.mf-settings-button:hover,.mf-settings-button.is-active{background:#dcefe4;border-color:#add7c3}.mf-settings-button>svg{width:15px;height:15px}.mf-icon-button{color:#6e8277;border-radius:8px;place-items:center;width:28px;height:30px;transition:background .15s,color .15s;display:grid}.mf-icon-button:hover,.mf-icon-button.is-active{color:var(--mf-accent);background:#eaf5ef}.mf-tabs{border-bottom:1px solid var(--mf-line);flex-shrink:0;gap:22px;padding:0 16px;display:flex}.mf-tabs>button{color:#728078;white-space:nowrap;border-bottom:2px solid #0000;align-items:center;gap:5px;padding:9px 0 10px;font-size:12px;display:flex}.mf-tabs>button.is-active{border-bottom-color:var(--mf-accent);color:var(--mf-accent);font-weight:600}.mf-tab-count{font-variant-numeric:tabular-nums;background:#eff3f0;border-radius:5px;padding:0 5px;font-size:10px;line-height:16px}.mf-body{overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#cbdcd2 transparent;min-height:0;overflow-y:auto}.mf-task,.mf-logs,.mf-notice,.mf-settings{padding:16px}.mf-task-summary{align-items:center;gap:9px;display:flex}.mf-task-icon{color:var(--mf-accent);background:#eff6f1;border:1px solid #e6efe9;border-radius:10px;flex-shrink:0;place-items:center;width:40px;height:40px;display:grid}.mf-eyebrow{color:#72847a;letter-spacing:.8px;font-size:10px}.mf-task-summary h2{margin-top:1px;font-size:15px;font-weight:600}.mf-badge{color:var(--mf-accent);white-space:nowrap;background:#eef7f1;border-radius:20px;align-items:center;gap:5px;margin-left:auto;padding:3px 8px;font-size:10px;display:inline-flex}.mf-badge i,.mf-footer-status i{background:#48a681;border-radius:50%;flex-shrink:0;width:5px;height:5px}.mf-badge.is-waiting{color:#927e4c;background:#f8f4e9}.mf-badge.is-waiting i{background:#b49c5f}.mf-progress-row{color:#728078;justify-content:space-between;margin-top:16px;font-size:10px;display:flex}.mf-progress-row span:last-child{color:#5f8c78}.mf-progress{background:#edf3ee;border-radius:5px;height:5px;margin-top:6px;overflow:hidden}.mf-progress>span{border-radius:inherit;background:#399b7a;height:100%;transition:width .25s;display:block}.mf-question{border:1px solid #e3ebe5;border-radius:10px;margin-top:15px;padding:12px}.mf-question-heading{justify-content:space-between;align-items:center;gap:12px;display:flex}.mf-answer-status{color:#728078;font-size:10px}.mf-answer-status.primary{color:var(--mf-accent)}.mf-answer-status.danger{color:#c26b57}.mf-question h3{overflow-wrap:anywhere;margin-top:8px;font-size:13px;font-weight:500;line-height:1.75}.mf-answer{background:#f4f8f4;border-radius:7px;margin-top:11px;padding:9px 10px}.mf-answer pre{white-space:pre-wrap;overflow-wrap:anywhere;color:#39715b;margin-top:4px;font-family:inherit;font-size:12px}.mf-loading{color:#708274;align-items:center;gap:7px;margin-top:6px;font-size:11px;display:flex}.mf-loading>span{background:#91b69f;border-radius:50%;width:6px;height:6px}.mf-question-section,.mf-sources{margin-top:17px}.mf-section-heading{justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px;display:flex}.mf-section-heading h2,.mf-section-heading h3{font-size:12px;font-weight:600}.mf-section-heading>span{color:#748477;font-size:10px}.mf-auth-link{color:var(--mf-accent-dark);white-space:nowrap;background:#eef7f2;border-radius:5px;align-items:center;gap:4px;padding:3px 6px;font-size:11px;font-weight:500;line-height:18px;transition:background .15s;display:inline-flex}.mf-auth-link:hover{background:#dcefe4}.mf-question-grid{scrollbar-width:thin;grid-template-columns:repeat(8,minmax(0,1fr));gap:6px;max-height:120px;padding:2px;display:grid;overflow-y:auto}.mf-question-grid>button{color:#75867b;background:#f4f6f4;border:1px solid #e9ede8;border-radius:6px;height:28px;font-size:11px}.mf-question-grid>button.primary{color:#41816a;background:#edf6ef;border-color:#d9eadf}.mf-question-grid>button.danger{color:#bf8057;background:#fcf1ea;border-color:#f0e0d0}.mf-question-grid>button.is-current{background:var(--mf-accent);border-color:var(--mf-accent);color:#fff}.mf-question-grid>button:hover{box-shadow:0 0 0 2px #16856c24}.mf-sources details{border:1px solid var(--mf-line);border-radius:8px;margin-top:6px;padding:0 10px;overflow:hidden}.mf-sources summary{cursor:pointer;align-items:center;gap:5px;padding:8px 0;font-size:11px;list-style:none;display:flex}.mf-sources summary::-webkit-details-marker{display:none}.mf-sources summary>span{color:#768479;margin-left:auto;font-size:10px}.mf-sources details[open] summary>svg{transform:rotate(90deg)}.mf-source-answer{border-top:1px solid var(--mf-line);color:#68796d;overflow-wrap:anywhere;white-space:pre-wrap;padding:10px 0;font-size:11px;line-height:1.8}.mf-source-answer img{max-width:100%;height:auto}.mf-source-answer a{color:var(--mf-accent)}.mf-source-usage{color:#708175;gap:12px;padding-bottom:8px;font-size:10px;display:flex}.mf-help{color:#738376;margin-top:9px;font-size:10px;line-height:1.7}.mf-empty{text-align:center;color:#819487;padding:28px 12px 24px}.mf-empty-icon{color:#9bb4a3;background:#f7faf6;border:1px dashed #d4e4d8;border-radius:20px;place-items:center;width:60px;height:60px;margin:0 auto 14px;display:grid}.mf-empty h3{color:#587564;margin:12px 0 8px;font-size:13px;font-weight:500}.mf-empty p{color:#768777;max-width:235px;margin:auto;font-size:11px;line-height:1.9}.mf-panel-footer{border-top:1px solid var(--mf-line);background:#fbfcfa;flex-shrink:0;align-items:center;gap:15px;padding:9px 14px;display:flex}.mf-footer-status{color:#738578;overflow-wrap:anywhere;align-items:center;gap:6px;font-size:10px;display:flex}.mf-footer-status i{background:#99b4a0}.mf-version{color:#839287;white-space:nowrap;margin-left:auto;font-size:10px}.mf-logs ol{margin:0;padding:0;list-style:none}.mf-logs li{gap:9px;padding:0 0 16px;display:flex;position:relative}.mf-logs li:not(:last-child):before{content:"";background:#e8ede6;width:1px;position:absolute;top:13px;bottom:0;left:3px}.mf-log-dot{background:#b6c4b5;border-radius:50%;flex-shrink:0;width:7px;height:7px;margin-top:7px}.mf-logs .success .mf-log-dot{background:#61a17d}.mf-logs .error .mf-log-dot,.mf-logs .danger .mf-log-dot{background:#d59c84}.mf-logs time{color:#7b8b7b;font-variant-numeric:tabular-nums;font-size:10px}.mf-logs li p{color:#617363;overflow-wrap:anywhere;margin-top:3px;font-size:12px}.mf-notice h2{margin:10px 0 18px;font-size:15px;line-height:1.8}.mf-notice p{color:#71826d;margin:10px 0;font-size:12px;line-height:2}.mf-section-intro h2{font-size:15px;font-weight:600}.mf-section-intro p{color:#72826d;margin-top:4px;font-size:11px}.mf-segments{background:#f2f5ef;border-radius:9px;gap:4px;margin-top:16px;padding:4px;display:flex}.mf-segments button{color:#6f8168;border-radius:6px;flex:1;padding:6px 3px;font-size:11px}.mf-segments button.is-active{color:var(--mf-accent);background:#fff;box-shadow:0 1px 4px #233e2210}.mf-fields{padding-top:5px}.mf-field{padding-top:12px}.mf-fields-base{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:12px;display:grid}.mf-fields-base .mf-field{min-width:0}.mf-fields-base .mf-field-token{grid-column:1/-1}.mf-field-token+.mf-field-token{margin-top:1px}.mf-field-label label{font-size:12px;font-weight:500;display:block}.mf-field-label p{color:#77866f;margin-top:3px;font-size:10px;line-height:1.6}.mf-input{color:#3b5136;background:#fff;border:1px solid #dfe7da;border-radius:7px;width:100%;min-width:0;height:34px;margin-top:7px;padding:6px 9px;font-size:12px;transition:border-color .15s}.mf-input::placeholder{color:#899680}.mf-input:focus{border-color:var(--mf-accent);outline:none;box-shadow:0 0 0 3px #16856c14}.mf-input[aria-invalid=true]{border-color:#c97660}.mf-field-switch{border-bottom:1px solid #eff2eb;justify-content:space-between;align-items:center;gap:16px;padding:13px 0;display:flex}.mf-switch{-webkit-appearance:none;appearance:none;cursor:pointer;background:#d9e1d5;border-radius:20px;flex-shrink:0;width:34px;height:20px;margin:0;transition:background .15s;position:relative}.mf-switch:after{content:"";background:#fff;border-radius:50%;width:14px;height:14px;transition:transform .15s;position:absolute;top:3px;left:3px;box-shadow:0 1px 3px #0002}.mf-switch:checked{background:var(--mf-accent)}.mf-switch:checked:after{transform:translate(14px)}.mf-error{color:#ba604d;margin-top:5px;font-size:11px}.mf-autosave{border-top:1px solid var(--mf-line);color:#6f8067;align-items:center;gap:7px;margin-top:18px;padding-top:14px;font-size:11px;display:flex}.mf-autosave.is-saved{color:var(--mf-accent)}.mf-autosave.is-error{color:#ba604d}.mf-ai-debug{margin-top:18px;border:1px solid #e1ebe4;border-radius:12px;background:#f9fcfa;padding:12px}.mf-ai-debug-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.mf-ai-debug-head h3{font-size:12px;font-weight:600;color:#2f5c4b}.mf-ai-pill{display:inline-flex;align-items:center;gap:5px;border-radius:20px;background:#eef4ef;color:#6f8177;font-size:10px;padding:2px 8px;white-space:nowrap}.mf-ai-pill i{width:5px;height:5px;border-radius:50%;background:#9db3a6;flex-shrink:0}.mf-ai-pill.ok{background:#eaf6ef;color:#16856c}.mf-ai-pill.ok i{background:#16856c}.mf-ai-pill.error{background:#fdf0ec;color:#b45f49}.mf-ai-pill.error i{background:#c97660}.mf-ai-pill.loading{background:#f8f4e9;color:#927e4c}.mf-ai-pill.loading i{background:#b49c5f}.mf-ai-hint{color:#7d8d82;font-size:10px;line-height:1.7;margin-top:6px}.mf-ai-actions{display:flex;align-items:center;gap:8px;margin-top:9px;flex-wrap:wrap}.mf-ai-btn{border:1px solid #cfe3d7;background:#fff;color:#2f6b54;border-radius:7px;padding:5px 11px;font-size:11px;font-weight:500;transition:background .15s,border-color .15s;min-height:28px}.mf-ai-btn:hover{background:#eef7f2;border-color:#a9d2bd}.mf-ai-btn.is-primary{background:var(--mf-accent);border-color:var(--mf-accent);color:#fff}.mf-ai-btn.is-primary:hover{background:#12745d}.mf-ai-btn[disabled]{opacity:.6;cursor:progress}.mf-ai-latency{font-size:10px;color:#7d8d82;font-variant-numeric:tabular-nums}.mf-ai-latency.ok{color:#16856c}.mf-ai-latency.error{color:#b45f49}.mf-ai-result{margin-top:9px;border-top:1px dashed #e0ebe3;padding-top:8px}.mf-ai-result-line{font-size:11px;color:#4d6a5a;overflow-wrap:anywhere}.mf-ai-result.error .mf-ai-result-line{color:#b45f49}.mf-ai-meta{font-size:10px;color:#84938a;margin-top:3px;overflow-wrap:anywhere}.mf-ai-pre{white-space:pre-wrap;overflow-wrap:anywhere;font-family:inherit;font-size:11px;color:#3d6555;background:#f1f7f2;border-radius:6px;padding:6px 8px;margin-top:5px;max-height:120px;overflow:auto}.mf-ai-divider{border-top:1px solid #e6efe8;margin:12px 0 10px}.mf-ai-field{display:block;font-size:11px;color:#5d7365}.mf-ai-field>span{display:block;font-size:10px;color:#7d8d82;margin-bottom:4px}.mf-ai-textarea,.mf-ai-select{width:100%;border:1px solid #dfe7da;border-radius:7px;background:#fff;color:#3b5136;font-size:11px;padding:6px 8px;line-height:1.6}.mf-ai-textarea{resize:vertical;min-height:44px}.mf-ai-textarea:focus,.mf-ai-select:focus{border-color:var(--mf-accent);outline:none;box-shadow:0 0 0 3px #16856c14}.mf-ai-trial-row{display:flex;gap:8px;margin-top:8px;align-items:flex-start}.mf-ai-trial-row .mf-ai-field{width:96px;flex-shrink:0}.mf-ai-field-grow{flex:1;min-width:0}.mf-ai-raw{margin-top:6px}.mf-ai-raw summary{cursor:pointer;font-size:10px;color:#7d8d82}.mf-ai-raw pre{white-space:pre-wrap;overflow-wrap:anywhere;font-family:inherit;font-size:10px;color:#6b7d71;background:#f1f7f2;border-radius:6px;padding:6px 8px;margin-top:4px;max-height:120px;overflow:auto}.mf-launcher{cursor:grab;touch-action:none;-webkit-user-select:none;user-select:none;pointer-events:auto;text-align:left;background:#fff;border:1px solid #dce9df;border-radius:12px;align-items:center;gap:8px;width:max-content;max-width:calc(100vw - 24px);padding:9px 11px 9px 9px;font-size:12px;display:flex;position:fixed;box-shadow:0 5px 24px #153b2720}.mf-launcher.is-dragging{cursor:grabbing}.mf-launcher:hover{border-color:#b5d7c5;box-shadow:0 5px 26px #153b2730}.mf-launcher-icon{background:var(--mf-accent);color:#fff;border-radius:9px;place-items:center;width:32px;height:32px;display:grid}.mf-launcher small{color:#75876f;text-overflow:ellipsis;white-space:nowrap;margin-top:1px;font-size:10px;display:block;overflow:hidden}.mf-launcher>span:not(.mf-launcher-icon){min-width:0}.mf-launcher>svg{color:#81957a}@media (max-width:420px){.mf-task,.mf-settings,.mf-logs,.mf-notice{padding:14px}.mf-header{padding:14px 12px}.mf-tabs{gap:20px;padding:0 14px}.mf-question-grid{gap:5px}}@media (max-width:360px){.mf-header{gap:7px}.mf-brand-text h1 span{display:none}.mf-settings-button{padding-inline-start:6px;padding-inline-end:6px}}@media (prefers-reduced-motion:reduce){*,:before,:after{transition:none!important}}`;
	var SETTINGS_HOST = "manfen-settings-root";
	var TASK_HOST = "manfen-task-root";
	function uiDocument() {
		try {
			return _unsafeWindow.top.document;
		} catch {
			return document;
		}
	}
	function mount(taskMode) {
		prepareUiOwnership();
		const pinia$1 = (0, pinia.createPinia)();
		const app = (0, vue.createApp)(App, { taskMode }).use(pinia$1);
		const formStore = useformStore(pinia$1);
		const askStore = useAskStore(pinia$1);
		const owner = uiDocument();
		const id = taskMode ? TASK_HOST : SETTINGS_HOST;
		whenUiHostAvailable(owner, id, () => {
			const host = owner.createElement("div");
			host.id = id;
			host.style.cssText = "position:fixed!important;left:0!important;top:0!important;width:0!important;height:0!important;overflow:visible!important;pointer-events:none!important;z-index:2147483000!important;";
			const shadow = host.attachShadow({ mode: "open" });
			const style = owner.createElement("style");
			style.textContent = panel_default;
			const root = owner.createElement("div");
			root.className = "mf-root";
			shadow.append(style, root);
			(owner.body || owner.documentElement).append(host);
			app.mount(root);
			registerUiHost(host, taskMode, () => app.unmount());
		});
		return {
			app,
			formStore,
			askStore
		};
	}
	var mountSettingsApp = () => mount(false);
	var mountTaskApp = () => mount(true);
	function allowCopy() {
		(() => {
			document.body.oncopy = null, document.body.oncut = null, document.body.onpaste = null, document.body.onselectstart = null, document.body.ondragstart = null;
			const style = document.createElement("style");
			style.innerHTML = "\n       * {\n           -webkit-user-select: auto !important;\n           -moz-user-select: auto !important;\n           -o-user-select: auto !important;\n           user-select: auto !important;\n       }\n   ", document.head.appendChild(style);
		})();
	}
