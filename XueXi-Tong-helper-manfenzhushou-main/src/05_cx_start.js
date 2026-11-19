	var Cx = class {
		constructor() {
			const { app, askStore } = mountTaskApp();
			this.app = app;
			this.askStore = askStore;
			this.ServerApi = new ServerApi();
			this.defaultConfig = getConfig();
		}
		innerbook() {}
		async audio(iframeWindow) {
			this.askStore.reset(), this.askStore.task.name = "视频音频";
			const audio = iframeWindow.document.getElementById("audio_html5_api");
			return audio.muted = true, audio.autoplay = true, audio.volume = 0, audio.play().then(function() {
				console.log("播放成功");
			}).catch(function(error) {
				"NotAllowedError" === error.name ? element_plus.ElMessageBox.alert("由于自动播放需要用户点击过浏览器，请确认即可", "温馨提示", {
					confirmButtonText: "确认",
					callback: () => {
						audio.play();
					}
				}) : console.error("视频播放失败，原因：", error);
			}), new Promise((resolve) => {
				const intervalId = setInterval(() => {
					audio.ended ? (clearInterval(intervalId), log("监听到音频已完成", "success"), resolve()) : audio.paused && audio.play();
				}, 1e3);
				audio.addEventListener("ended", function() {
					log("监听到音频已完成1", "success"), audio.pause(), clearInterval(intervalId), resolve();
				});
			});
		}
		async video(iframeWindow) {
			this.askStore.reset(), this.askStore.task.name = "视频", this.askStore.task.video.status = 1, await waitElementLoaded(iframeWindow, "#video_html5_api"), console.log("视频加载完成");
			const player = iframeWindow.videojs("video_html5_api"), playerButton = iframeWindow.document.querySelector(".vjs-big-play-button");
			player.muted(true), player.playbackRate(16), player.play(), await new Promise((resolve) => {
				const intervalId = setInterval(() => {
					"isUnFinishJob" in iframeWindow && iframeWindow.isUnFinishJob() ? player.paused() && playerButton?.click() : (clearInterval(intervalId), resolve());
				}, 1e3), pauseBase = player.pause;
				player.pause = function() {
					player.currentTime() >= player.duration() && (console.log("视频播放完成"), player.pause = pauseBase, resolve());
				}, player.on("ended", () => {
					console.log("视频播放完成1"), player.pause = pauseBase, player.pause(), clearInterval(intervalId), resolve();
				});
			}), console.log("任务点完成");
		}
		work(iframeWindow) {
			return new Promise(async (resolve) => {
				decode(iframeWindow);
				const Timu = iframeWindow.document.querySelectorAll(".TiMu");
				if (!Timu) return void resolve();
				let ques = [], succ = 0;
				for (let i = 0; i < Timu.length; i++) {
					let data = getQuestion("1", Timu[i]);
					console.log(data), ques.push(data);
				}
				this.askStore.reset(), this.askStore.count = ques.length, this.askStore.task.name = "章节测验";
				for (let i = 0; i < ques.length; i++) {
					await sleep(this.defaultConfig.answerInterval), this.askStore.insert(ques[i]), this.askStore.task.work.inx = i;
					let data = await getAnswers(ques[i], iframeWindow);
					this.askStore.get(i).allAnswer = data;
					let tmp = fillAnswer(data, ques[i], Timu[i], iframeWindow);
					tmp ? (this.askStore.get(i).status = "primary", this.askStore.get(i).answer = tmp, succ++) : (this.askStore.get(i).status = "danger", this.askStore.get(i).answer = "暂无答案"), this.askStore.get(i).dom = Timu[i];
					if (data.some((item) => item.ai && answerIsUsable(item))) this.askStore.log(`第 ${i + 1} 题由 DeepSeek AI 补答`, "success");
				}
				this.defaultConfig.autoSubmit ? (succ / ques.length < this.defaultConfig.minAccuracy ? (this.askStore.log("章节测验正确率不足，暂存", "error"), iframeWindow.alert = function(e) {
					console.log("alert 方法被阻止", e);
				}, iframeWindow.noSubmit()) : (iframeWindow.btnBlueSubmit(), await sleep(3), iframeWindow.submitCheckTimes(), this.askStore.log("章节测验已完成", "success")), this.askStore.task.status = `章节测验已完成，等待切换,正确率:${succ}/${ques.length}`, resolve()) : (this.askStore.log("已完成答题，未开启自动提交，等待手动提交中", "success"), this.askStore.task.status = `正在等待手动提交,正确率:${succ}/${ques.length}`);
			});
		}
		homework() {
			return new Promise(async (resolve) => {
				const Timu = _unsafeWindow.document.querySelectorAll(".questionLi");
				if (!Timu) return void resolve();
				let ques = [];
				for (let i = 0; i < Timu.length; i++) {
					let data = getQuestion("2", Timu[i]);
					ques.push(data);
				}
				this.askStore.reset(), this.askStore.count = ques.length, this.askStore.task.name = "作业";
				for (let i = 0; i < ques.length; i++) {
					await sleep(this.defaultConfig.answerInterval), this.askStore.insert(ques[i]), this.askStore.task.work.inx = i;
					let data = await getAnswers(ques[i]);
					this.askStore.get(i).allAnswer = data;
					let tmp = fillAnswer(data, ques[i], Timu[i], _unsafeWindow);
					tmp ? (this.askStore.get(i).status = "primary", this.askStore.get(i).answer = tmp) : (this.askStore.get(i).status = "danger", this.askStore.get(i).answer = "暂无答案"), this.askStore.get(i).dom = Timu[i];
					if (data.some((item) => item.ai && answerIsUsable(item))) this.askStore.log(`第 ${i + 1} 题由 DeepSeek AI 补答`, "success");
				}
			});
		}
		exam() {
			return new Promise(async (resolve) => {
				this.askStore.reset(), this.askStore.count = 1, this.askStore.task.name = "考试";
				let data = getQuestion("3", _unsafeWindow.document.body);
				this.askStore.insert(data), this.askStore.task.work.inx = 0;
				let data1 = await getAnswers(data);
				this.askStore.get(0).allAnswer = data1;
				let tmp = fillAnswer(data1, data, document.getElementsByClassName("mark_table")[0], _unsafeWindow);
				if (tmp ? (this.askStore.get(0).status = "primary", this.askStore.get(0).answer = tmp) : (this.askStore.get(0).status = "danger", this.askStore.get(0).answer = "暂无答案"), data1.some((item) => item.ai && answerIsUsable(item))) this.askStore.log("本题由 DeepSeek AI 补答", "success");
				if (this.defaultConfig.autoExam) {
					await sleep(this.defaultConfig.answerInterval);
					const nextButton = (0, jquery.default)(".nextDiv .jb_btn:contains(\"下一题\")");
					nextButton ? nextButton.click() : (this.askStore.log("已完成答题，请自行检查答案填写后自行提交", "success"), this.askStore.task.status = "已完成答题，请自行检查答案填写后自行提交");
				} else this.askStore.task.status = "未开启自动切换，等待手动切换";
			});
		}
		pdf(iframeWindow) {
			return new Promise(async (resolve) => {
				const contentWindow = iframeWindow.document.querySelector("#panView").contentWindow;
				contentWindow.scrollTo(0, contentWindow.document.body.scrollHeight), resolve();
			});
		}
		async s(iframeWindow) {
			const questionList = (0, jquery.default)(iframeWindow.document).find(".TiMu").map(function(index, element) {
				try {
					let questionHtml, questionText, questionType$1, questionAnswer, questionOption = [];
					switch (questionHtml = (0, jquery.default)(element).find(".Zy_TItle .clearfix"), questionText = removeHtml(questionHtml[0].innerHTML), questionType$1 = questionText.match(/^\【(.+?)\】/)[1], questionText = questionText.replace(questionText.match(/^\【(.+?)\】/)[0], ""), questionType$1) {
						case "单选题":
						case "多选题": return questionOption = (0, jquery.default)(element).find("ul>li").map(function(inx, item) {
							return removeHtml((0, jquery.default)(item).find("a").html());
						}).get(), null;
						case "判断题":
							if (removeHtml((0, jquery.default)(element).find(".Py_addpy:eq(0)").html() || ""), element.innerHTML.includes("正确答案")) questionAnswer = removeHtml((0, jquery.default)(element).find(".Py_answer.clearfix>span").html());
							else {
								const match = (0, jquery.default)(element).find(".Py_answer.clearfix").html().match(/^(.*?)(?=<i class="fr (dui|cuo)"><\/i>)/s);
								questionAnswer = removeHtml(match ? match[1] : "");
							}
							if (questionAnswer.includes("正确答案")) questionAnswer = questionAnswer.replace("正确答案：", "").trim();
							else if ((0, jquery.default)(element).find(".fr.dui").length > 0) questionAnswer = questionAnswer.replace("我的答案：", "").trim();
							else {
								if (!questionAnswer.replace("我的答案：", "").trim().includes("√") && !questionAnswer.replace("我的答案：", "").trim().includes("×")) return null;
								questionAnswer = "√" == questionAnswer.replace("我的答案：", "").trim() ? "×" : "√";
							}
							break;
						case "填空题":
							if (questionAnswer = (0, jquery.default)("span.font14", (0, jquery.default)(element)).map(function(inx, item) {
								return removeHtml((0, jquery.default)(item).html()).replace(/^第.空：/, "").trim();
							}).get(), 0 == questionAnswer.length) {
								if (questionAnswer = (0, jquery.default)(element).find(".Py_answer.clearfix>div>div[class='font14']"), !(questionAnswer.length = (0, jquery.default)(element).find(".Py_answer.clearfix>div>div[class='font14']>>.fr.dui").length)) return null;
								questionAnswer = questionAnswer.map(function(inx, item) {
									return removeHtml((0, jquery.default)(item).html()).replace(/^第.空：/, "").trim();
								}).get();
							}
							break;
						default: return null;
					}
					return {
						question: questionText,
						options: questionOption,
						type: questionType[questionType$1],
						answer: questionAnswer
					};
				} catch {
					return null;
				}
			}).get();
			await this.ServerApi.s(questionList, iframeWindow.location.href);
		}
	};
	async function start(formStore) {
		const _self = _unsafeWindow || window;
		const top = _self.top;
		const pathname = String(_self.location.pathname || "/").replace(/\/+$/, "") || "/";
		console.log(`%c[满分助手] 已注入 ${_self.location.href}`, "color:#16856c;font-weight:bold");
		switch (pathname) {
			case "/work/doHomeWorkNew":
			case "/mooc-ans/work/doHomeWorkNew":
			case "/mooc2-ans/work/doHomeWorkNew":
				location.href.includes("mooc2=1") && (location.href = location.href.replace(/&mooc2=1/g, ""));
				break;
			case "/mycourse/studentstudy":
			case "/mooc-ans/mycourse/studentstudy":
			case "/mooc2-ans/mycourse/studentstudy": {
				const storage = {
					get(key) {
						try {
							return sessionStorage.getItem(key);
						} catch {
							return null;
						}
					},
					set(key, value) {
						try {
							sessionStorage.setItem(key, value);
						} catch {}
					},
					remove(key) {
						try {
							sessionStorage.removeItem(key);
						} catch {}
					}
				};
				const pageUrl = new URL(_self.location.href);
				if (pageUrl.searchParams.get("mooc2") !== "1") {
					if (storage.get("manfen:mooc2-attempt")) {
						console.warn("[满分助手] 已尝试切换到新版章节，但地址仍未包含 mooc2=1，停止自动跳转以避免刷新循环", _self.location.href);
						element_plus.ElNotification({
							title: "满分助手",
							message: "当前章节页仍是旧版，自动答题可能无法运行，请手动切换到新版章节",
							type: "error"
						});
					} else {
						storage.set("manfen:mooc2-attempt", "1");
						pageUrl.searchParams.set("mooc2", "1");
						element_plus.ElNotification({
							title: "满分助手",
							message: "正在切换到新版章节页面…",
							type: "info"
						});
						_self.location.replace(pageUrl.toString());
						return;
					}
				} else storage.remove("manfen:mooc2-attempt");
				const cxModel = new Cx();
				cxModel.askStore.log("脚本初始化成功！", "success");
				const aiConfig = getConfig();
				if (aiConfig.aiEnable && aiConfig.aiKey) cxModel.askStore.log(`AI 答题已开启：${aiConfig.aiModel || DEFAULT_AI_MODEL}`, "success");
				let working = false;
				let lastHref = "";
				let retryAt = 0;
				let lastMissing = 0;
				const readHref = (frame) => {
					try {
						return frame.contentWindow.location.href || "";
					} catch {
						return frame.src || "";
					}
				};
				const parseInfo = (iframe) => {
					try {
						return JSON.parse(iframe.getAttribute("data") || "{}") || {};
					} catch {
						return {};
					}
				};
				const startWork = async () => {
					if (working) return false;
					working = true;
					try {
						const cardsIframe = _self.document.querySelector("#iframe");
						if (!cardsIframe) {
							cxModel.askStore.log("未找到课程内容 iframe（#iframe），请确认当前是章节学习页", "error");
							return false;
						}
						const loaded = await waitIframeLoaded(cardsIframe, 15e3);
						if (!loaded) cxModel.askStore.log("课程内容 iframe 加载超时，继续尝试读取", "info");
						const cardsWindow = cardsIframe.contentWindow;
						if (!cardsWindow) {
							cxModel.askStore.log("课程 iframe 无法访问（可能跨域），请刷新页面重试", "error");
							return false;
						}
						if (typeof top.scroll2Job === "function") {
							try {
								top.scroll2Job();
							} catch (error) {
								log(error, "error");
							}
						}
						const jobList = cardsWindow.document.querySelectorAll(".ans-job-icon");
						if (!jobList.length) cxModel.askStore.log("当前章节没有检测到任务点", "info");
						for (let i = 0; i < jobList.length; i++) {
							const item = jobList[i];
							const holder = item.parentElement;
							const iframe = holder ? holder.querySelector("iframe") : null;
							if (!iframe) {
								cxModel.askStore.log("任务点没有 iframe，已跳过", "info");
								continue;
							}
							const src = iframe.src || "";
							const info = parseInfo(iframe);
							if (holder.classList.contains("ans-job-finished")) {
								if (src.match(/\/ananas\/modules\/work\/index.html/)) {
									await waitIframeLoaded(iframe);
									const workIframe = iframe.contentWindow ? iframe.contentWindow.document.querySelector("iframe") : null;
									if (workIframe) await waitIframeLoaded(workIframe), cxModel.s(workIframe.contentWindow);
								}
								console.log(src, "已完成"), cxModel.askStore.log("已完成的任务点,跳过");
								continue;
							}
							cxModel.askStore.log(`正在完成任务:${info.name || info.title || src || "未知任务"}`);
							if (src.match(/\/ananas\/modules\/video\/index\.html/)) {
								if (!formStore.forminput.autoVideo) {
									cxModel.askStore.log("视频任务已跳过", "success");
									continue;
								}
								await cxModel.video(iframe.contentWindow), cxModel.askStore.log("视频任务已完成", "success");
							} else if (src.match(/\/ananas\/modules\/work\/index.html/)) {
								cxModel.askStore.log("即将开始做作业", "info");
								await waitIframeLoaded(iframe);
								const workIframe = iframe.contentWindow ? iframe.contentWindow.document.querySelector("iframe") : null;
								if (workIframe) await waitIframeLoaded(workIframe), await cxModel.work(workIframe.contentWindow), cxModel.askStore.log("作业任务已完成", "success");
								else cxModel.askStore.log("作业 iframe 尚未加载完成，稍后重试", "error");
							} else if (src.match(/\/ananas\/modules\/audio\/index\.html/)) {
								if (!formStore.forminput.autoVideo) {
									cxModel.askStore.log("音频任务已跳过", "success");
									continue;
								}
								await waitIframeLoaded(iframe), await cxModel.audio(iframe.contentWindow), cxModel.askStore.log("音频任务已完成", "success");
							} else if (src.match(/\/ananas\/modules\/pdf\/index\.html/)) {
								await waitIframeLoaded(iframe), await cxModel.pdf(iframe.contentWindow), cxModel.askStore.log("pdf任务已完成", "success");
							} else {
								console.log(src, "未知"), cxModel.askStore.log("未知任务跳过", "success");
							}
						}
						await sleep(formStore.forminput.interval);
						if (!formStore.forminput.autoJump) cxModel.askStore.msg("由于未开启自动切换,请手动切换");
						else {
							let next = null;
							try {
								next = top.document ? top.document.querySelector(".nextChapter") : null;
							} catch {}
							if (next) next.click();
							else cxModel.askStore.log("未找到下一章按钮，请手动切换章节", "info");
						}
						return true;
					} catch (error) {
						log(error, "error");
						cxModel.askStore.log(`任务执行出错：${error && error.message ? error.message : error}`, "error");
						return false;
					} finally {
						working = false;
					}
				};
				setInterval(async () => {
					if (working || Date.now() < retryAt) return;
					const cardsIframe = _self.document.querySelector("#iframe");
					if (!cardsIframe) {
						if (Date.now() - lastMissing > 1e4) {
							lastMissing = Date.now();
							cxModel.askStore.log("等待章节内容加载（未找到 #iframe）…", "info");
						}
						return;
					}
					const href = readHref(cardsIframe);
					if (!href || href === "about:blank" || href === lastHref) return;
					lastHref = href;
					cxModel.askStore.reset();
					const ok = await startWork();
					if (!ok) {
						lastHref = "";
						retryAt = Date.now() + 1e4;
						cxModel.askStore.log("任务未成功执行，10 秒后重试", "info");
					}
				}, 2e3);
				break;
			}
			case "/mooc2-ans/mycourse/stu":
			case "/mooc-ans/mycourse/stu":
			case "/mycourse/stu":
				element_plus.ElNotification({
					title: "Auto Ask",
					message: "此页面无任务，请自行进入章节页面",
					type: "error"
				});
				break;
			case "/work/selectWorkQuestionYiPiYue":
			case "/knowledge/cards": break;
			case "/mooc2/work/dowork":
			case "/mooc-ans/mooc2/work/dowork":
			case "/mooc2-ans/mooc2/work/dowork":
				const cxModel1 = new Cx();
				cxModel1.askStore.log("脚本初始化成功！", "success"), await cxModel1.homework();
				break;
			case "/exam-ans/exam/test/reVersionTestStartNew":
				const cxModel2 = new Cx();
				await cxModel2.exam(), cxModel2.askStore.log("脚本初始化成功！", "success");
		}
	}
	var marker = "data-manfen-initialized";
	if (!document.documentElement.hasAttribute(marker)) {
		document.documentElement.setAttribute(marker, "2.2.1");
		let formStore = null;
		try {
			formStore = mountSettingsApp().formStore;
			allowCopy();
		} catch (error) {
			console.error("[满分助手] 界面初始化失败", error);
		}
		try {
			await start(formStore || { forminput: getConfig() });
		} catch (error) {
			console.error("[满分助手] 启动失败", error);
		}
	}
})(Vue, Pinia, ElementPlus, $, md5);
