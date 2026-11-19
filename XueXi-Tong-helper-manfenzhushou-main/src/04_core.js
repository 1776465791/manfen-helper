	var questionType = {
		"单选题": "0",
		"多选题": "1",
		"填空题": "2",
		"判断题": "3",
		"简答题": "4",
		"名词解释": "5",
		"论述题": "6",
		"计算题": "7"
	};
	var removeHtml = (html) => null == html ? "" : html.replace(/<((?!img|sub|sup|br)[^>]+)>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").replace(/<br\s*\/?>/g, "\n").replace(/<img.*?src="(.*?)".*?>/g, "<img src=\"$1\"/>").trim();
	var cl = (str) => str.replace(/^【.*?】\s*/, "").replace(/\s*（\d+\.\d+分）$/, "");
	var getQuestion = (type, html) => {
		let questionHtml, questionText, questionTypeId, optionHtml, tokenHtml, workType, optionText, index;
		switch (type) {
			case "1": return workType = "zj", questionHtml = Array.from(html.querySelectorAll(".clearfix .fontLabel")), questionText = cl(removeHtml(questionHtml[0].innerHTML)), questionTypeId = html.querySelectorAll("input[name^=answertype]")[0].value, optionHtml = Array.from(html.querySelectorAll("ul")[0].querySelectorAll("li .after")), tokenHtml = html.innerHTML, optionText = [], optionHtml.forEach(function(item) {
				optionText.push(removeHtml(item.innerHTML));
			}), {
				question: questionText,
				options: optionText,
				type: questionTypeId,
				questionData: tokenHtml,
				workType
			};
			case "2":
				workType = "zy", questionHtml = Array.from(html.querySelectorAll(".mark_name")), index = questionHtml[0].innerHTML.indexOf("</span>"), questionText = cl(removeHtml(questionHtml[0].innerHTML.substring(index + 7))), questionHtml[0].getElementsByTagName("span")[0].innerHTML.replace("(", "").replace(")", "").split(",")[0], questionTypeId = html.querySelectorAll("input[name^=answertype]")[0].value, optionHtml = Array.from(html.querySelectorAll(".answer_p")), tokenHtml = html.innerHTML, optionText = [];
				for (let i = 0; i < optionHtml.length; i++) optionText.push(removeHtml(optionHtml[i].innerHTML));
				return {
					question: questionText,
					options: optionText,
					type: questionTypeId,
					questionData: tokenHtml,
					workType
				};
			case "3":
				workType = "ks", questionHtml = Array.from(document.getElementsByClassName("mark_name colorDeep")), index = questionHtml[0].innerHTML.indexOf("</span>"), questionText = cl(removeHtml(questionHtml[0].innerHTML.substring(index + 7))), questionHtml[0].getElementsByTagName("span")[0].innerHTML.replace("(", "").replace(")", "").split(",")[0], questionTypeId = document.querySelectorAll("input[name^=type]")[1].value, optionHtml = Array.from(document.getElementsByClassName("answer_p")), tokenHtml = document.getElementsByClassName("mark_table")[0].innerHTML, optionText = [];
				for (let i = 0; i < optionHtml.length; i++) optionText.push(removeHtml(optionHtml[i].innerHTML));
				return {
					question: questionText,
					options: optionText,
					type: questionTypeId,
					questionData: tokenHtml,
					workType
				};
		}
	};
	var defaultConfig = getConfig();
	var ServerApi = class {
		constructor(window2 = _unsafeWindow) {
			__publicField(this, "api1", "http://api.tikuhai.com");
			__publicField(this, "api2", "http://cx.icodef.com/wyn-nb?v=4");
			__publicField(this, "api3", "https://tk.enncy.cn/query");
			__publicField(this, "api4", "https://api.muketool.com/cx/v2/query");
			__publicField(this, "windowz", _unsafeWindow);
			this.windowz = window2;
		}
		async defaultRequest(url, method, data = {}, headers = {}, type = false) {
			var _a;
			return type && (headers = {
				"Content-Type": "POST" == method ? "application/json" : "text/plain",
				Referer: this.windowz.location.href,
				v: _GM_info.script.version,
				key: defaultConfig.thtoken || "",
				uid: _unsafeWindow.uid || ((_a = _unsafeWindow == null ? void 0 : _unsafeWindow.getCookie) == null ? void 0 : _a.call(_unsafeWindow, "_uid")) || "",
				...headers
			}), new Promise((resolve, reject) => {
				_GM_xmlhttpRequest({
					method,
					url,
					data: JSON.stringify(data),
					headers,
					timeout: 1e4,
					onload: (res) => {
						resolve(res);
					},
					ontimeout: () => {
						reject("timeout");
					},
					onerror: (err) => {
						reject(err);
					}
				});
			});
		}
		async getAnswer(questionData) {
			return defaultConfig = getConfig(), new Promise((resolve) => {
				questionData = {
					key: defaultConfig.thtoken || "",
					...questionData
				}, this.defaultRequest(`${this.api1}/search`, "POST", questionData, {}, true).then((res) => {
					const data = JSON.parse(res.responseText);
					-1 === data.code && (this.s2(data.data), resolve({
						form: "题库海",
						answer: data.msg || ""
					})), resolve({
						form: "题库海",
						answer: data.data.answer || data.msg || "",
						num: data.data.num || "",
						usenum: data.data.usenum || ""
					});
				}).catch((e) => {
					resolve({
						form: "题库海",
						answer: ""
					});
				});
			});
		}
		async getAnswer2(questionData) {
			let ip = Array.from({ length: 4 }, () => Math.floor(255 * Math.random())).join(".");
			return new Promise((resolve) => {
				let ques = { question: questionData.question };
				this.defaultRequest(this.api2, "POST", ques, {
					"Content-Type": "application/json",
					Authorization: defaultConfig.yztoken,
					"X-Forwarded-For": ip,
					"X-Real-IP": ip
				}).then((response) => {
					const res = JSON.parse(response.responseText);
					let answer = "";
					if (1 === res.code) {
						let data = res.data.replace(/javascript:void\(0\);/g, "").trim().replace(/\n/g, "");
						data.includes("叛逆") || data.includes("公众号") || data.includes("李恒雅") || data.includes("一之") || (answer = data.split("#"));
					}
					resolve({
						form: "一之题库",
						answer
					});
				}).catch(() => {
					resolve({
						form: "一之题库",
						answer: ""
					});
				});
			});
		}
		async getAnswer3(questionData) {
			return new Promise((resolve) => {
				const ques = {
					token: defaultConfig.enncytoken,
					title: questionData.question
				};
				this.defaultRequest(this.api3, "POST", ques).then((response) => {
					const res = JSON.parse(response.responseText);
					resolve({
						form: "言溪题库",
						answer: 1 === res.code ? res.data.answer : ""
					});
				}).catch(() => {
					resolve({
						form: "言溪题库",
						answer: ""
					});
				});
			});
		}
		async getAnswer4(questionData) {
			return new Promise((resolve) => {
				const ques = {
					question: questionData.question,
					type: parseInt(questionData.type)
				};
				this.defaultRequest(this.api4, "POST", ques, { "Content-Type": "application/json" }).then((response) => {
					const res = JSON.parse(response.responseText);
					resolve({
						form: "free4",
						answer: 1 === res.code ? res.data.split("#") : ""
					});
				}).catch(() => {
					resolve({
						form: "free4",
						answer: ""
					});
				});
			});
		}
		async getAnswerAI(questionData) {
			const config = getConfig();
			if (!config.aiEnable) return {
				form: "DeepSeek AI",
				answer: "",
				error: "未开启 AI 答题"
			};
			if (!String(config.aiKey || "").trim()) return {
				form: "DeepSeek AI",
				answer: "",
				error: "未填写 DeepSeek API Key"
			};
			log(`AI 正在作答：${AI_TYPE_NAMES[questionData.type] || "题目"}`);
			const result = await aiAnswerQuestion(config, questionData);
			if (result.answer && result.answer.length) log(`AI 返回答案（${result.latency || 0} ms）：${result.answer.join(" / ")}`, "success");
			else log(`AI 未能作答：${result.error || "空答案"}`, "error");
			return {
				form: "DeepSeek AI",
				answer: result.answer && result.answer.length ? result.answer : "",
				error: result.error || "",
				ai: true
			};
		}
		async s(questionList, url) {
			return new Promise(async (resolve) => {
				const ques = {
					questionList,
					url
				};
				await this.defaultRequest(`${this.api1}/save1`, "POST", ques, { "Content-Type": "application/json" }).then((response) => {
					resolve();
				}).catch((e) => {
					resolve();
				});
			});
		}
		async s2(data) {
			data.url && this.defaultRequest(data.url, "GET", null, {}).then(async (response) => {
				const html = response.responseText;
				let document1, questionList, questionListHtml;
				document1 = new DOMParser().parseFromString(html, "text/html"), questionList = document1.getElementsByClassName("Py-mian1"), questionListHtml = [];
				for (let i = 0; i < questionList.length; i++) try {
					if (0 === i) continue;
					let questionTitle = removeHtml(questionList[i].getElementsByClassName("Py-m1-title")[0].innerHTML), questionType$1 = questionTitle.match(/\[(.*?)\]/)[1];
					if ("单选题" === questionType$1 || "多选题" === questionType$1) {
						questionTitle = questionTitle.replace(/[0-9]{1,3}.\s/gi, "").replace(/(^\s*)|(\s*$)/g, "").replace(/^【.*?】\s*/, "").replace(/\[(.*?)\]\s*/, "").replace(/\s*（\d+\.\d+分）$/, "");
						let optionHtml = (0, jquery.default)(questionList[i]).find("ul.answerList li.clearfix"), optionText = [];
						optionHtml.each(function(index, item) {
							let abcd = String.fromCharCode(65 + index) + ".", optionTemp = removeHtml(item.innerHTML);
							0 == optionTemp.indexOf(abcd) && (optionTemp = optionTemp.replace(abcd, "").trim()), optionText.push(optionTemp);
						}), questionListHtml.push({
							question: questionTitle,
							type: questionType[questionType$1],
							options: optionText,
							questionData: questionList[i].innerHTML
						});
					}
				} catch (e) {
					continue;
				}
				let postData = {
					questionList: questionListHtml,
					url: data.url
				};
				await this.defaultRequest(data.url1, "POST", postData, {}, true).then().catch();
			}).catch();
		}
	};
___TYPR_PLACEHOLDER___
	var decode = (iframeWindow) => {
		try {
			decodeInner(iframeWindow);
		} catch (error) {
			console.warn("[满分助手] 字体解密失败，已跳过", error);
		}
	};
	var decodeInner = (iframeWindow) => {
		var _a;
		const styleElements = iframeWindow.document.querySelectorAll("style");
		let tipElement = null;
		if (styleElements.forEach((styleElement) => {
			var _a2;
			-1 !== ((_a2 = styleElement.textContent) == null ? void 0 : _a2.indexOf("font-cxsecret")) && (tipElement = styleElement);
		}), !tipElement) return;
		const fontMatch = (_a = tipElement.textContent) == null ? void 0 : _a.match(/base64,([\w\W]+?)'/);
		if (!fontMatch) return;
		const fontData = ((base64) => {
			const decodedData = atob(base64), array = new Uint8Array(decodedData.length);
			for (let i = 0; i < decodedData.length; i++) array[i] = decodedData.charCodeAt(i);
			return array;
		})(fontMatch[1]), font = typr_default.parse(fontData), table = JSON.parse(_GM_getResourceText("ttf"));
		let text = {};
		for (let i = 19968; i < 40870; i++) {
			let t = typr_default.U.codeToGlyph(font, i);
			t && (t = typr_default.U.glyphToPath(font, t), t = (0, blueimp_md5.default)(JSON.stringify(t)).slice(24), text[i] = table[t]);
		}
		iframeWindow.document.querySelectorAll(".font-cxsecret").forEach((fontElement) => {
			let html = fontElement.innerHTML;
			Object.keys(text).forEach((key) => {
				const regex = new RegExp(String.fromCharCode(key), "g");
				html = html.replace(regex, String.fromCharCode(text[key]));
			}), fontElement.innerHTML = html, fontElement.classList.remove("font-cxsecret");
		});
	};
	var answerIsUsable = (item) => {
		if (!item) return false;
		const answer = item.answer;
		if (Array.isArray(answer)) return answer.some((part) => String(part == null ? "" : part).trim().length > 0);
		return String(answer == null ? "" : answer).trim().length > 0;
	};
	var getAnswers = async (questionData, windowz = _unsafeWindow) => {
		let server = new ServerApi(windowz);
		const config = getConfig();
		let list = await Promise.all([
			server.getAnswer(questionData),
			server.getAnswer2(questionData),
			server.getAnswer4(questionData)
		]);
		if (!config.aiEnable || !String(config.aiKey || "").trim()) return list;
		if (config.aiFirst) {
			const ai = await server.getAnswerAI(questionData);
			return [ai, ...list];
		}
		if (!list.some(answerIsUsable)) {
			const ai = await server.getAnswerAI(questionData);
			list.push(ai);
		}
		return list;
	};
	var fillAnswer = (answer, questionData, html, iframeWindow) => {
		answer = answer.filter((item) => item.answer.length > 0), console.log(answer);
		for (let i = 0; i < answer.length; i++) {
			if ("string" == typeof answer[i].answer) {
				if (-1 !== answer[i].answer.indexOf("付费题库") || -1 !== answer[i].answer.indexOf("暂无答案") || "略" == answer[i].answer) continue;
				answer[i].answer = [answer[i].answer];
			}
			let tmp = setAnswer(answer[i].answer, questionData, html, iframeWindow);
			if (tmp) return tmp;
		}
		return false;
	};
	var setAnswer = (answer, questionData, html, iframeWindow) => {
		switch (questionData.type) {
			case "0":
			case "1":
				const matchArr = matchAnswer(answer, questionData.options);
				matchArr.length > 0 && clearCurrent(html, iframeWindow);
				for (var i = 0; i < matchArr.length; i++) console.log((0, jquery.default)(html).find("li").eq(matchArr[i]), matchArr[i]), (0, jquery.default)(html).find("ul:eq(0) li :radio,:checkbox,textarea").eq(matchArr[i]).click(), (0, jquery.default)(html).find(".answerBg").eq(matchArr[i]).click(), (0, jquery.default)(html).find("li").eq(matchArr[i]).click();
				return matchArr.length > 0 && answer;
			case "3": return clearCurrent(html, iframeWindow), answer instanceof Array && (answer = answer[0]), (0, jquery.default)(html).find("ul:eq(0) li :radio,:checkbox,textarea").each(function() {
				"true" == (0, jquery.default)(this).val() ? answer.match(/(^|,)(True|true|正确|是|对|√|T|ri)(,|$)/) && (0, jquery.default)(this).click() : answer.match(/(^|,)(False|false|错误|否|错|×|F|wr)(,|$)/) && (0, jquery.default)(this).click();
			}), (0, jquery.default)(html).find(".answerBg").each(function() {
				"true" == (0, jquery.default)(this).find(".num_option").attr("data") ? answer.match(/(^|,)(True|true|正确|是|对|√|T|ri)(,|$)/) && (0, jquery.default)(this).click() : answer.match(/(^|,)(False|false|错误|否|错|×|F|wr)(,|$)/) && (0, jquery.default)(this).click();
			}), !!((0, jquery.default)(html).find("ul:eq(0) li :radio,:checkbox,textarea").is(":checked") || (0, jquery.default)(html).find(".check_answer").length > 0 || (0, jquery.default)(html).find(".check_answer_dx").length > 0) && answer;
			case "2":
			case "9":
			case "4":
			case "5":
			case "6":
			case "7": {
				const editors = (0, jquery.default)(html).find("textarea");
				if (editors.length === 1 && answer.length > 1) answer = [answer.join("\n")];
				return editors.length == answer.length && (clearCurrent(html, iframeWindow), (0, jquery.default)(html).find("textarea").each(function(index) {
					iframeWindow.UE.getEditor((0, jquery.default)(this).attr("name")).ready(function() {
						this.setContent(answer[index].replace(/第.空:/g, ""));
					});
				}), answer);
			}
			default: return false;
		}
	};
	var matchAnswer = (answer, options) => {
		answer = ((answer2) => {
			if (answer2 instanceof Array) {
				answer2 = answer2.filter(function(item) {
					return null !== item;
				});
				for (let i2 = 0; i2 < answer2.length; i2++) answer2[i2] = removeHtml(answer2[i2]);
			} else "string" == typeof answer2 && (answer2 = cl(answer2));
			return answer2;
		})(answer);
		for (var matchArr = [], i = 0; i < answer.length; i++) for (var j = 0; j < options.length; j++) answer[i] == options[j] && matchArr.push(j);
		return matchArr;
	};
	var clearCurrent = (item, iframeWindow) => {
		(0, jquery.default)(item).find(".answerBg, .textDIV, .eidtDiv").each(function() {
			((0, jquery.default)(this).find(".check_answer").length || (0, jquery.default)(this).find(".check_answer_dx").length) && (0, jquery.default)(this).click();
		}), (0, jquery.default)(item).find("textarea").each(function() {
			iframeWindow.UE.getEditor((0, jquery.default)(this).attr("name")).ready(function() {
				this.setContent("");
			});
		}), (0, jquery.default)(item).find(":radio, :checkbox").prop("checked", false), (0, jquery.default)(item).find("textarea").each(function() {
			iframeWindow.UE.getEditor((0, jquery.default)(this).attr("name")).ready(function() {
				this.setContent("");
			});
		});
	};
