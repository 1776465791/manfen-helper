	var h = vue.h;
	var ICON_PATHS = {
		settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M9 3l-1 3-3 1-2 3 2 2-1 4 3 2 3-1 3 3 3-1 1-3 3-1 1-3-2-2 1-4-3-2-3 1-2-2Z",
		close: "m6 6 12 12M6 18 18 6",
		minus: "M5 12h14",
		arrow: "m10 7 5 5-5 5",
		check: "m5 12 4 4L19 6",
		book: "M4 4h6l2 2 2-2h6v15h-6l-2 2-2-2H4ZM12 6v15",
		clock: "M12 8v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
		play: "m9 6 10 6-10 6ZM4 5v14",
		grip: "M8 6h.01M16 6h.01M8 12h.01M16 12h.01M8 18h.01M16 18h.01",
		spark: "M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"
	};
	var Icon = {
		name: "Icon",
		props: {
			name: String,
			size: {
				type: Number,
				default: 18
			}
		},
		setup(__props) {
			return () => h("svg", {
				width: __props.size,
				height: __props.size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				"stroke-width": "1.7",
				"stroke-linecap": "round",
				"stroke-linejoin": "round",
				"aria-hidden": "true"
			}, [h("path", { d: ICON_PATHS[__props.name] || ICON_PATHS.book })]);
		}
	};
	var AI_DEBUG_TYPES = [
		{ value: "0", label: "单选题" },
		{ value: "1", label: "多选题" },
		{ value: "2", label: "填空题" },
		{ value: "3", label: "判断题" },
		{ value: "4", label: "简答题" },
		{ value: "5", label: "名词解释" },
		{ value: "6", label: "论述题" },
		{ value: "7", label: "计算题" }
	];
	var AiDebugPanel = {
		name: "AiDebugPanel",
		props: { draft: { type: Object, required: true } },
		setup(props) {
			const conn = (0, vue.reactive)({
				state: "idle",
				message: "还没有测试连接",
				latency: 0,
				reply: "",
				error: "",
				endpoint: "",
				usage: null
			});
			const trial = (0, vue.reactive)({
				question: "",
				type: "0",
				options: "",
				state: "idle",
				answer: "",
				raw: "",
				error: "",
				latency: 0
			});
			const keyState = (0, vue.computed)(() => {
				const key = String(props.draft.aiKey || "").trim();
				return key ? `已填写 · ${key.length} 位` : "未填写 Key";
			});
			const showOptions = (0, vue.computed)(() => trial.type === "0" || trial.type === "1");
			async function testConnection() {
				if (conn.state === "loading") return;
				conn.state = "loading";
				conn.message = "正在请求 AI 接口…";
				conn.error = "";
				conn.reply = "";
				conn.usage = null;
				const result = await aiTestConnection(Object.assign({}, props.draft));
				conn.latency = result.latency;
				conn.endpoint = result.endpoint;
				if (result.ok) {
					conn.state = "ok";
					conn.reply = result.reply;
					conn.usage = result.usage;
					conn.message = `连接成功 · ${result.model} · ${result.latency} ms`;
				} else {
					conn.state = "error";
					conn.error = result.error;
					conn.message = result.error;
				}
			}
			async function runTrial() {
				if (trial.state === "loading") return;
				const question = String(trial.question || "").trim();
				if (!question) {
					trial.state = "error";
					trial.error = "请先输入一道测试题目";
					return;
				}
				trial.state = "loading";
				trial.answer = "";
				trial.raw = "";
				trial.error = "";
				const options = String(trial.options || "").split("\n").map((line) => line.trim()).filter((line) => line.length > 0).map((line) => line.replace(/^[A-Ha-h][.、)．]\s*/, ""));
				const result = await aiAnswerQuestion(Object.assign({}, props.draft), {
					question,
					type: trial.type,
					options
				});
				trial.latency = result.latency || 0;
				trial.raw = result.raw || "";
				if (result.answer && result.answer.length) {
					trial.state = "ok";
					trial.answer = result.answer.join("\n");
				} else {
					trial.state = "error";
					trial.error = result.error || "AI 没有返回可用答案";
				}
			}
			return () => h("section", { class: "mf-ai-debug", "aria-label": "API Key 调试" }, [
				h("div", { class: "mf-ai-debug-head" }, [
					h("h3", null, "API Key 调试"),
					h("span", { class: ["mf-ai-pill", conn.state] }, [
						h("i", null, null),
						h("span", null, keyState.value)
					])
				]),
				h("p", { class: "mf-ai-hint" }, "先用「测试连接」确认 Key 可用，再用「试答」检查题型解析是否符合预期。修改上方字段会自动保存。"),
				h("div", { class: "mf-ai-actions" }, [
					h("button", {
						type: "button",
						class: "mf-ai-btn is-primary",
						disabled: conn.state === "loading",
						onClick: testConnection
					}, conn.state === "loading" ? "测试中…" : "测试连接"),
					h("span", { class: ["mf-ai-latency", conn.state] }, conn.state === "idle" ? "未测试" : conn.state === "loading" ? "请求中" : conn.latency ? `${conn.latency} ms` : "失败")
				]),
				conn.state === "idle" ? null : h("div", { class: ["mf-ai-result", conn.state] }, [
					h("p", { class: "mf-ai-result-line" }, conn.message),
					conn.endpoint ? h("p", { class: "mf-ai-meta" }, `接口：${conn.endpoint}`) : null,
					conn.usage ? h("p", { class: "mf-ai-meta" }, `Tokens：${conn.usage.total_tokens == null ? "-" : conn.usage.total_tokens}（prompt ${conn.usage.prompt_tokens == null ? "-" : conn.usage.prompt_tokens} / completion ${conn.usage.completion_tokens == null ? "-" : conn.usage.completion_tokens}）`) : null,
					conn.reply ? h("pre", { class: "mf-ai-pre" }, `返回：${conn.reply}`) : null
				]),
				h("div", { class: "mf-ai-divider" }),
				h("label", { class: "mf-ai-field" }, [
					h("span", null, "试答题目"),
					h("textarea", {
						class: "mf-ai-textarea",
						rows: 2,
						placeholder: "粘贴一道题目，验证 AI 的答案与解析",
						value: trial.question,
						onInput: (e) => trial.question = e.target.value
					})
				]),
				h("div", { class: "mf-ai-trial-row" }, [
					h("label", { class: "mf-ai-field" }, [
						h("span", null, "题型"),
						h("select", {
							class: "mf-ai-select",
							value: trial.type,
							onChange: (e) => trial.type = e.target.value
						}, AI_DEBUG_TYPES.map((item) => h("option", { value: item.value, selected: trial.type === item.value }, item.label)))
					]),
					showOptions.value ? h("label", { class: "mf-ai-field mf-ai-field-grow" }, [
						h("span", null, "选项（每行一个，可省略 A.）"),
						h("textarea", {
							class: "mf-ai-textarea",
							rows: 3,
							placeholder: "A. 选项一\nB. 选项二",
							value: trial.options,
							onInput: (e) => trial.options = e.target.value
						})
					]) : h("p", { class: "mf-ai-hint mf-ai-field-grow" }, "判断题只需输入题干；填空/简答按题干直接生成答案。")
				]),
				h("div", { class: "mf-ai-actions" }, [
					h("button", {
						type: "button",
						class: "mf-ai-btn",
						disabled: trial.state === "loading",
						onClick: runTrial
					}, trial.state === "loading" ? "试答中…" : "试答"),
					h("span", { class: ["mf-ai-latency", trial.state] }, trial.state === "idle" ? "" : trial.state === "loading" ? "请求中" : trial.latency ? `${trial.latency} ms` : "失败")
				]),
				trial.state === "idle" ? null : h("div", { class: ["mf-ai-result", trial.state] }, [
					trial.state === "error" ? h("p", { class: "mf-ai-result-line" }, trial.error) : h("div", null, [
						h("span", { class: "mf-eyebrow" }, "解析后的答案"),
						h("pre", { class: "mf-ai-pre" }, trial.answer || "（空）"),
						trial.raw && trial.raw !== trial.answer ? h("details", { class: "mf-ai-raw" }, [
							h("summary", null, "查看模型原始回复"),
							h("pre", null, trial.raw)
						]) : null
					])
				])
			]);
		}
	};
	var SettingsPanel = {
		name: "SettingsPanel",
		setup() {
			const formStore = useformStore();
			const { forminput, activeName } = (0, pinia.storeToRefs)(formStore);
			const draft = (0, vue.reactive)(Object.assign({}, forminput.value));
			const errors = (0, vue.ref)({});
			const hasSaved = (0, vue.ref)(false);
			const saveFailed = (0, vue.ref)(false);
			const hasErrors = (0, vue.computed)(() => Object.keys(errors.value).length > 0);
			const saveStatus = (0, vue.computed)(() => {
				if (saveFailed.value) return "自动保存失败，请继续编辑重试";
				if (hasErrors.value) return "标红项未保存，其他有效修改会自动保存";
				return hasSaved.value ? "已自动保存，刷新页面生效" : "修改后自动保存，刷新页面生效";
			});
			const isToken = (field) => field.name.endsWith("token") || field.secret === true;
			const displayGroups = userConfig.map((group) => Object.assign({}, group, {
				label: group.name === "base" ? "授权码 / 基础" : group.label.replace("配置", ""),
				config: group.name === "base" ? [...group.config.filter(isToken), ...group.config.filter((field) => !isToken(field))] : group.config
			}));
			const fieldLabel = (field) => isToken(field) && field.name.endsWith("token") ? field.label.replace("秘钥", "授权码（秘钥）") : field.label;
			const fieldPlaceholder = (field) => field.placeholder || (isToken(field) ? `粘贴${field.label.replace("秘钥", "")}授权码` : "");
			function autoSave() {
				const nextErrors = {};
				for (const [key, label] of [["interval", "间隔时间"], ["answerInterval", "答题间隔"]]) {
					const value = draft[key];
					if (value === "" || value == null) nextErrors[key] = `${label}不能为空`;
					else if (typeof value !== "number" || !Number.isFinite(value)) nextErrors[key] = `${label}必须为数字`;
					else if (value < 1) nextErrors[key] = `${label}必须大于等于1`;
				}
				errors.value = nextErrors;
				const nextConfig = Object.assign({}, forminput.value, draft);
				for (const key of Object.keys(nextErrors)) nextConfig[key] = forminput.value[key];
				if (!Object.keys(nextConfig).some((key) => !Object.is(nextConfig[key], forminput.value[key]))) {
					saveFailed.value = false;
					return;
				}
				try {
					formStore.saveConfig(nextConfig);
					Object.assign(forminput.value, nextConfig);
					hasSaved.value = true;
					saveFailed.value = false;
				} catch {
					saveFailed.value = true;
				}
			}
			(0, vue.watch)(draft, autoSave, { flush: "sync" });
			function renderField(field) {
				const id = `mf-${field.name}`;
				const value = draft[field.name];
				let control;
				if (field.type === "switch") {
					control = h("input", {
						id,
						class: "mf-switch",
						type: "checkbox",
						role: "switch",
						checked: !!value,
						"aria-describedby": `${id}-help`,
						onChange: (e) => draft[field.name] = e.target.checked
					});
				} else if (field.type === "number") {
					control = h("input", {
						id,
						class: "mf-input",
						type: "number",
						min: "1",
						step: "1",
						value,
						"aria-describedby": `${id}-help`,
						"aria-invalid": !!errors.value[field.name],
						onInput: (e) => draft[field.name] = e.target.value === "" ? "" : Number(e.target.value)
					});
				} else {
					control = h("input", {
						id,
						class: "mf-input",
						type: isToken(field) ? "password" : "text",
						placeholder: fieldPlaceholder(field),
						autocomplete: "off",
						value: value == null ? "" : value,
						"aria-describedby": `${id}-help`,
						onInput: (e) => draft[field.name] = e.target.value
					});
				}
				return h("div", {
					key: field.name,
					class: ["mf-field", {
						"mf-field-switch": field.type === "switch",
						"mf-field-token": isToken(field)
					}]
				}, [
					h("div", { class: "mf-field-label" }, [
						h("label", { for: id }, fieldLabel(field)),
						h("p", { id: `${id}-help` }, field.desc)
					]),
					control,
					errors.value[field.name] ? h("p", { class: "mf-error", role: "alert" }, errors.value[field.name]) : null
				]);
			}
			return () => h("form", {
				class: "mf-settings",
				onSubmit: (e) => e.preventDefault(),
				novalidate: ""
			}, [
				h("div", { class: "mf-section-intro" }, [
					h("h2", null, "授权码与设置"),
					h("p", null, "题库授权码与 AI Key 在下方填写，修改后自动保存。")
				]),
				h("nav", { class: "mf-segments", "aria-label": "配置分类" }, displayGroups.map((group) => h("button", {
					key: group.name,
					type: "button",
					class: { "is-active": activeName.value === group.name },
					"aria-pressed": activeName.value === group.name,
					onClick: () => activeName.value = group.name
				}, group.label))),
				...displayGroups.map((group) => h("div", {
					key: group.name,
					class: ["mf-fields", { "mf-fields-base": group.name === "base" }],
					style: { display: activeName.value === group.name ? "" : "none" }
				}, [
					...group.config.map(renderField),
					group.name === "ai" ? h(AiDebugPanel, { draft }) : null
				])),
				h("footer", {
					class: ["mf-autosave", {
						"is-error": hasErrors.value || saveFailed.value,
						"is-saved": hasSaved.value && !hasErrors.value && !saveFailed.value
					}],
					role: "status"
				}, [
					h(Icon, { name: hasSaved.value && !hasErrors.value && !saveFailed.value ? "check" : "clock", size: 14 }),
					h("span", null, saveStatus.value)
				])
			]);
		}
	};
	var TaskPanel = {
		name: "TaskPanel",
		emits: ["open-settings"],
		setup(__props, { emit }) {
			const store = useAskStore();
			const current = (0, vue.computed)(() => store.task.work.questionList[store.task.work.inx]);
			const answered = (0, vue.computed)(() => store.task.work.questionList.filter((item) => item.status === "primary").length);
			const completed = (0, vue.computed)(() => store.task.work.questionList.filter((item) => item.status).length);
			const percent = (0, vue.computed)(() => store.count ? Math.min(100, Math.round(completed.value / store.count * 100)) : 0);
			const answerText = (answer) => Array.isArray(answer) ? answer.join("\n") : String(answer || "");
			return () => h("div", { class: "mf-task" }, [
				h("div", { class: "mf-task-summary" }, [
					h("span", { class: "mf-task-icon" }, [h(Icon, { name: store.task.video.status ? "play" : "book", size: 20 })]),
					h("div", null, [
						h("span", { class: "mf-eyebrow" }, "当前任务"),
						h("h2", null, store.task.name === "暂未加载" ? "等待任务加载" : store.task.name)
					]),
					h("span", { class: ["mf-badge", { "is-waiting": store.task.name === "暂未加载" }] }, [
						h("i", null, null),
						store.task.name === "暂未加载" ? "等待中" : "进行中"
					])
				]),
				current.value ? h(vue.Fragment, null, [
					h("div", { class: "mf-progress-row" }, [
						h("span", null, `已处理 ${completed.value} / ${store.count} 题`),
						h("span", null, `已匹配 ${answered.value} 题`)
					]),
					h("div", {
						class: "mf-progress",
						role: "progressbar",
						"aria-label": "题目处理进度",
						"aria-valuenow": percent.value,
						"aria-valuemin": "0",
						"aria-valuemax": "100"
					}, [h("span", { style: { width: `${percent.value}%` } })]),
					h("article", { class: "mf-question" }, [
						h("div", { class: "mf-question-heading" }, [
							h("span", { class: "mf-eyebrow" }, `第 ${store.task.work.inx + 1} 题`),
							h("span", { class: ["mf-answer-status", current.value.status] }, current.value.status === "primary" ? "已匹配答案" : current.value.status === "danger" ? "暂无答案" : "正在检索")
						]),
						h("h3", null, current.value.question),
						h("div", { class: "mf-answer" }, [
							h("span", { class: "mf-eyebrow" }, "参考答案"),
							current.value.answer ? h("pre", null, answerText(current.value.answer)) : h("div", { class: "mf-loading" }, [h("span", null, null), "正在检索题库，请稍候…"])
						])
					]),
					store.task.name !== "考试" ? h("section", { class: "mf-question-section", "aria-label": "题号导航" }, [
						h("div", { class: "mf-section-heading" }, [
							h("h3", null, "题号导航"),
							h("span", null, "点击定位到题目")
						]),
						h("div", { class: "mf-question-grid" }, store.task.work.questionList.map((question, index) => h("button", {
							key: index,
							type: "button",
							class: [question.status, { "is-current": store.task.work.inx === index }],
							"aria-label": `查看第 ${index + 1} 题`,
							"aria-current": store.task.work.inx === index ? "true" : void 0,
							onClick: () => store.select(index)
						}, String(index + 1))))
					]) : null,
					current.value.allAnswer ? h("section", { class: "mf-sources" }, [
						h("div", { class: "mf-section-heading" }, [
							h("h3", null, "题库 / AI 返回"),
							h("button", {
								type: "button",
								class: "mf-auth-link",
								onClick: () => emit("open-settings")
							}, ["填写授权码", h(Icon, { name: "arrow", size: 12 })])
						]),
						...current.value.allAnswer.map((source, index) => h("details", { key: index, open: index === 0 }, [
							h("summary", null, [
								source.form,
								h("span", null, source.answer?.length ? "查看结果" : "暂无答案"),
								h(Icon, { name: "arrow", size: 14 })
							]),
							h("div", { class: "mf-source-answer", innerHTML: answerText(source.answer) || "暂无答案" }),
							source.error ? h("div", { class: "mf-source-usage" }, [h("span", null, `原因：${source.error}`)]) : null,
							source.num != null ? h("div", { class: "mf-source-usage" }, [
								h("span", null, `已用 ${source.usenum}`),
								h("span", null, `剩余 ${source.num}`)
							]) : null
						])),
						h("p", { class: "mf-help" }, `${current.value.allAnswer.length} 个来源 · 授权码与 AI Key 自动保存，刷新页面生效。`)
					]) : null
				]) : h("div", { class: "mf-empty" }, [
					h("div", { class: "mf-empty-icon" }, [h(Icon, { name: store.task.video.status ? "play" : "clock", size: 30 })]),
					h("h3", null, store.task.video.status ? "正在完成视频任务" : "准备就绪，等待任务"),
					h("p", null, store.task.video.status ? "视频运行状态可在日志中查看。" : "进入章节、作业或考试页面后，任务进度会显示在这里。")
				])
			]);
		}
	};
	var App = {
		name: "App",
		props: { taskMode: Boolean },
		setup(__props) {
			const props = __props;
			const askStore = useAskStore();
			const { task, dialogVisible } = (0, pinia.storeToRefs)(askStore);
			const { dialogV, activeName } = (0, pinia.storeToRefs)(useformStore());
			const activeTab = (0, vue.ref)("task");
			const panel = (0, vue.ref)(null);
			const launcher = (0, vue.ref)(null);
			const visible = (0, vue.computed)(() => dialogV.value || props.taskMode && dialogVisible.value);
			const { position, dragging, startDrag, moveDrag, endDrag, consumeDragClick } = useFloatingPanel(panel, launcher, visible);
			const tabs = [
				{ id: "task", label: "运行状态" },
				{ id: "logs", label: "运行日志" },
				{ id: "notice", label: "公告" }
			];
			function closePanel() {
				dialogV.value = false;
				dialogVisible.value = false;
			}
			function openPanel(event) {
				if (consumeDragClick(event)) {
					event.preventDefault();
					event.stopPropagation();
					return;
				}
				props.taskMode ? dialogVisible.value = true : openSettings();
			}
			function openSettings() {
				activeName.value = "base";
				dialogV.value = true;
			}
			function toggleSettings() {
				dialogV.value ? dialogV.value = false : openSettings();
			}
			const dragHandlers = {
				onPointerdown: startDrag,
				onPointermove: moveDrag,
				onPointerup: endDrag,
				onPointercancel: endDrag,
				onLostpointercapture: endDrag
			};
			function renderLogs() {
				return h("section", { class: "mf-logs", "aria-label": "运行日志" }, [
					h("div", { class: "mf-section-heading" }, [
						h("h2", null, "运行记录"),
						h("span", null, `${task.value.log.length} 条`)
					]),
					!task.value.log.length ? h("div", { class: "mf-empty" }, [
						h(Icon, { name: "clock", size: 28 }),
						h("h3", null, "还没有运行记录"),
						h("p", null, "任务开始后，日志会出现在这里。")
					]) : h("ol", null, task.value.log.map((entry, index) => h("li", { key: index, class: entry.type }, [
						h("span", { class: "mf-log-dot" }),
						h("div", null, [h("time", null, entry.time), h("p", null, entry.msg)])
					])))
				]);
			}
			function renderNotice() {
				return h("section", { class: "mf-notice" }, [
					h("span", { class: "mf-eyebrow" }, "使用公告"),
					h("h2", null, "本脚本仅用于学习交流，请24h内删除"),
					h("p", null, "禁止用于各种非法用途，否则后果自负。"),
					h("p", null, "本脚本题库接口均来源于网络以及用户反馈添加，不对题库准确率以及可用性负责，请自行判断、评估是否使用。AI 答案由大模型生成，同样需要你自己核对。")
				]);
			}
			return () => h(vue.Fragment, null, [
				h("section", Object.assign({
					ref: panel,
					class: ["mf-panel", { "is-dragging": dragging.value }],
					style: Object.assign({}, position.value, visible.value ? {} : { display: "none" }),
					"aria-label": "满分助手",
					onKeydown: (event) => {
						if (event.key === "Escape") closePanel();
					}
				}, {}, {}), [
					h("header", Object.assign({ class: "mf-header" }, dragHandlers), [
						h("span", { class: "mf-brand" }, [h(Icon, { name: "check", size: 22 })]),
						h("div", { class: "mf-brand-text" }, [
							h("h1", null, ["满分助手", h("span", null, "学习通")]),
							h("p", null, dialogV.value ? "授权码与学习偏好" : "学习进度，一目了然")
						]),
						h("div", { class: "mf-window-actions" }, [
							props.taskMode ? h("button", {
								type: "button",
								class: ["mf-settings-button", { "is-active": dialogV.value }],
								"aria-label": dialogV.value ? "返回任务" : "设置 / 授权码",
								title: dialogV.value ? "返回任务" : "设置 / 授权码",
								onClick: toggleSettings
							}, [h(Icon, { name: dialogV.value ? "book" : "settings", size: 14 }), h("span", null, dialogV.value ? "返回任务" : "设置 / 授权码")]) : null,
							h("button", {
								type: "button",
								class: "mf-icon-button",
								"aria-label": "收起面板",
								title: "收起面板",
								onClick: closePanel
							}, [h(Icon, { name: "minus" })])
						])
					]),
					!dialogV.value && props.taskMode ? h("nav", { class: "mf-tabs", "aria-label": "助手内容" }, tabs.map((tab) => h("button", {
						key: tab.id,
						type: "button",
						class: { "is-active": activeTab.value === tab.id },
						"aria-pressed": activeTab.value === tab.id,
						onClick: () => activeTab.value = tab.id
					}, [tab.label, tab.id === "logs" && task.value.log.length ? h("span", { class: "mf-tab-count" }, String(task.value.log.length)) : null]))) : null,
					h("div", { class: "mf-body" }, [
						dialogV.value ? h(SettingsPanel) : props.taskMode ? (activeTab.value === "task" ? h(TaskPanel, { onOpenSettings: openSettings }) : activeTab.value === "logs" ? renderLogs() : renderNotice()) : null
					]),
					h("footer", { class: "mf-panel-footer" }, [
						h("span", { class: "mf-footer-status" }, [
							h("i", null, null),
							props.taskMode && task.value.status ? task.value.status : "面板外可正常点击与滚动"
						]),
						h("span", { class: "mf-version" }, "v2.2.1")
					])
				]),
				!visible.value ? h("button", Object.assign({
					key: "launcher",
					ref: launcher,
					class: ["mf-launcher", { "is-dragging": dragging.value }],
					style: position.value,
					type: "button",
					"aria-label": props.taskMode ? "展开满分助手" : "设置 / 授权码",
					title: props.taskMode ? "拖动调整位置，点击展开" : "拖动调整位置，点击打开设置",
					onClick: openPanel
				}, dragHandlers), [
					h("span", { class: "mf-launcher-icon" }, [h(Icon, { name: "check", size: 22 })]),
					h("span", null, [
						"满分助手",
						h("small", null, props.taskMode ? (task.value.name !== "暂未加载" ? task.value.name : "点击展开") : "设置 / 授权码")
					]),
					h(Icon, { name: "arrow", size: 16 })
				]) : null
			]);
		}
	};
