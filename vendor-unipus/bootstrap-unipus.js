
/* ===== GM_* shim for UnipusAI-Helper ===== */
(function () {
  if (window.__GM_SHIM_READY__) return;
  window.__GM_SHIM_READY__ = true;
  var NS = "unipus:";
  var CFG_COOKIE = "unipus_cfg";

  function cookieDomain() {
    var h = location.hostname;
    if (!h || /^[\d.]+$/.test(h) || h === "localhost") return "";
    var parts = h.split(".");
    if (parts.length < 2) return "";
    return "; domain=." + parts.slice(-2).join(".");
  }

  /* 存储：localStorage 为主。
   * 但 uai.unipus.cn / ucloud.unipus.cn / ucontent.unipus.cn 是不同 origin，
   * localStorage 各存一份 —— 用户在 uai 填的 API 配置，进 ucloud 课程页就"未配置"。
   * 所以把上游真实配置键 unipus.config.v1 额外同步到 .unipus.cn 的 cookie。 */
  var SYNC_KEYS = { "unipus.config.v1": 1 };
  function readCookie(key) {
    try {
      var m = document.cookie.match(new RegExp("(?:^|; )" + CFG_COOKIE + "_" + encodeURIComponent(key) + "=([^;]*)"));
      if (!m) return null;
      return JSON.parse(decodeURIComponent(m[1]));
    } catch (e) { return null; }
  }
  function writeCookie(key, val) {
    try {
      var name = CFG_COOKIE + "_" + encodeURIComponent(key);
      document.cookie = name + "=; path=/; max-age=0";
      document.cookie = name + "=" + encodeURIComponent(JSON.stringify(val)) +
        "; path=/; max-age=31536000" + cookieDomain() + "; SameSite=Lax";
    } catch (e) {}
  }

  var store = {
    get: function (k, d) {
      if (SYNC_KEYS[k]) {
        var c = readCookie(k);
        if (c !== null) return c;
      }
      try {
        var v = localStorage.getItem(NS + k);
        if (v === null) return d;
        var parsed = JSON.parse(v);
        if (SYNC_KEYS[k]) writeCookie(k, parsed);
        return parsed;
      } catch (e) { return d; }
    },
    set: function (k, v) {
      try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) {}
      if (SYNC_KEYS[k]) writeCookie(k, v);
    },
    del: function (k) {
      try { localStorage.removeItem(NS + k); } catch (e) {}
      if (SYNC_KEYS[k]) writeCookie(k, null);
    },
    list: function () {
      var out = [];
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf(NS) === 0) out.push(k.slice(NS.length));
        }
      } catch (e) {}
      return out;
    }
  };

  window.unsafeWindow = window;
  window.GM_info = {
    script: { name: "UnipusAI-Helper", version: "0.2.0", namespace: "https://github.com/YSJohnson/UnipusAI-Helper" },
    scriptHandler: "GM-shim", version: "0.2.0"
  };
  /* 预置：只补 base_url / model，api_key 留给用户自己填。
   * 上游判断"已配置"的条件是 base_url + api_key + model 三者都非空。 */
  try {
    var CFG = store.get("unipus.config.v1", null);
    if (!CFG || typeof CFG !== "object") CFG = {};
    var changed = false;
    if (!String(CFG.base_url || "").trim()) { CFG.base_url = "https://dashscope.aliyuncs.com/compatible-mode/v1"; changed = true; }
    if (!String(CFG.model || "").trim()) { CFG.model = "deepseek-v4.1-flash"; changed = true; }
    if (changed) {
      store.set("unipus.config.v1", CFG);
      console.log("[U校园] 已预置接口地址与模型，只需在面板填 API Key");
    }
  } catch (e) {}

  window.GM_getValue = function (k, d) { return store.get(k, d); };
  window.GM_setValue = function (k, v) { store.set(k, v); };
  window.GM_deleteValue = function (k) { store.del(k); };
  window.GM_listValues = function () { return store.list(); };

  var styles = [];
  window.GM_addStyle = function (css) {
    styles.push(css);
    function mount() {
      var s = document.createElement("style");
      s.textContent = css;
      (document.head || document.documentElement).appendChild(s);
    }
    if (document.head || document.documentElement) mount();
    else document.addEventListener("DOMContentLoaded", mount, { once: true });
    return true;
  };
  window.GM_getResourceText = function () { return ""; };
  window.GM_getResourceURL = function () { return "data:text/plain;base64,"; };

  /* 油猴的菜单命令：没有浏览器菜单，映射成控制台调用 + 首次摘要 */
  var menuCmds = [];
  var menuSeq = 0;
  window.GM_registerMenuCommand = function (caption, fn) {
    var id = "menucmd-" + (++menuSeq);
    menuCmds.push({ id: id, caption: caption, fn: fn });
    try {
      window.__unipusMenu = window.__unipusMenu || {};
      window.__unipusMenu[caption] = fn;
      if (menuCmds.length === 1) {
        console.log("[U校园] 可用菜单命令已挂到 window.__unipusMenu，例如 __unipusMenu['" + caption + "]()");
      }
    } catch (e) {}
    return id;
  };
  window.GM_unregisterMenuCommand = function (id) {
    menuCmds = menuCmds.filter(function (m) { return m.id !== id; });
  };

  /* 跨域：profile 启动时带 --disable-web-security，fetch 可直连各模型服务商 */
  window.GM_xmlhttpRequest = function (d) {
    d = d || {};
    var ctrl = new AbortController();
    var timer = d.timeout ? setTimeout(function () { ctrl.abort(); }, d.timeout) : null;
    var headers = d.headers || {};
    var init = { method: (d.method || "GET").toUpperCase(), headers: headers, signal: ctrl.signal };
    if (d.data !== undefined && init.method !== "GET") init.body = d.data;
    fetch(d.url, init)
      .then(function (r) {
        return r.text().then(function (txt) {
          if (timer) clearTimeout(timer);
          var resp = {
            status: r.status, statusText: r.statusText, readyState: 4, finalUrl: r.url,
            responseHeaders: Array.from(r.headers.entries()).map(function (e) { return e[0] + ": " + e[1]; }).join("\r\n")
          };
          if ((d.responseType || "text") === "json") {
            try { resp.response = JSON.parse(txt); } catch (e) { resp.response = txt; }
          } else { resp.response = txt; resp.responseText = txt; }
          if (d.onload) d.onload(resp);
        });
      })
      .catch(function (e) {
        if (timer) clearTimeout(timer);
        if (d.onerror) d.onerror({ error: String(e), status: 0, readyState: 4 });
        else if (d.ontimeout) d.ontimeout(e);
      });
    return { abort: function () { ctrl.abort(); } };
  };
})();

/* ===== UnipusAI-Helper userscript ===== */
// ==UserScript==
// @name         UnipusAI-Helper (U校园 AI 版全功能助手)
// @namespace    https://github.com/YSJohnson/UnipusAI-Helper
// @version      0.2.0
// @description  轻量级 U 校园 AI 版油猴/脚本猫自动化学习助手：支持双代播放器(course-v2/v3)、官方答案接口、OpenAI 兼容大模型、全题型自动作答、虚拟麦克风口语注入、目标正确率控分与磨砂悬浮工作台。
// @author       YSJohnson
// @license      AGPL-3.0-or-later
// @homepageURL  https://github.com/YSJohnson/UnipusAI-Helper
// @supportURL   https://github.com/YSJohnson/UnipusAI-Helper/issues
// @downloadURL  https://github.com/YSJohnson/UnipusAI-Helper/releases/latest/download/unipus-ai-helper.user.js
// @updateURL    https://github.com/YSJohnson/UnipusAI-Helper/releases/latest/download/unipus-ai-helper.user.js
// @match        https://ucloud.unipus.cn/*
// @match        https://ucontent.unipus.cn/*
// @match        https://uai.unipus.cn/*
// @match        https://ipub.unipus.cn/*
// @match        https://ipublish.unipus.cn/*
// @match        https://*.unipus.cn/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @connect      unipus.cn
// @connect      ucontent.cdn.unipus.cn
// @connect      api.deepseek.com
// @connect      api.openai.com
// @connect      openrouter.ai
// @connect      generativelanguage.googleapis.com
// @connect      dashscope.aliyuncs.com
// @connect      ark.cn-beijing.volces.com
// @connect      api.siliconflow.cn
// @connect      api.groq.com
// @connect      asr.tencentcloudapi.com
// @connect      127.0.0.1
// @connect      localhost
// @connect      *
// ==/UserScript==

"use strict";(()=>{function fa(s){let e=String(s??"").replace(/\s+/g,"");if(e.length%2!==0||/[^0-9a-fA-F]/.test(e))throw new Error("Invalid hex string");let t=new Uint8Array(e.length/2);for(let n=0;n<t.length;n+=1)t[n]=parseInt(e.slice(n*2,n*2+2),16);return t}var On="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",od=(()=>{let s={};for(let e=0;e<On.length;e+=1)s[On[e]]=e;return s["-"]=62,s._=63,s})();function lr(s){let e="";for(let t=0;t<s.length;t+=3){let n=s[t],r=t+1<s.length?s[t+1]:0,i=t+2<s.length?s[t+2]:0;e+=On[n>>2],e+=On[(n&3)<<4|r>>4],e+=t+1<s.length?On[(r&15)<<2|i>>6]:"=",e+=t+2<s.length?On[i&63]:"="}return e}function os(s){return lr(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"")}function ga(s){let e=String(s??"").replace(/\s+/g,""),t=0,n=0,r=[];for(let i of e){if(i==="=")break;let o=od[i];if(o===void 0)throw new Error("Invalid base64 string");t=t<<6|o,n+=6,n>=8&&(n-=8,r.push(t>>n&255))}return new Uint8Array(r)}var ad=new Uint32Array([1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298]);function gt(s,e){return s>>>e|s<<32-e}function xi(s){let e=ArrayBuffer.isView(s)?new Uint8Array(s.buffer,s.byteOffset,s.byteLength):new Uint8Array(s),t=e.length*8,n=e.length+9+63>>>6<<6>>>0,r=new Uint8Array(n);r.set(e),r[e.length]=128;let i=new DataView(r.buffer);i.setUint32(n-8,Math.floor(t/4294967296),!1),i.setUint32(n-4,t>>>0,!1);let o=1779033703,a=3144134277,l=1013904242,u=2773480762,c=1359893119,d=2600822924,p=528734635,h=1541459225,f=new Uint32Array(64);for(let _=0;_<n;_+=64){for(let O=0;O<16;O+=1)f[O]=i.getUint32(_+O*4,!1);for(let O=16;O<64;O+=1){let S=gt(f[O-15],7)^gt(f[O-15],18)^f[O-15]>>>3,C=gt(f[O-2],17)^gt(f[O-2],19)^f[O-2]>>>10;f[O]=f[O-16]+S+f[O-7]+C>>>0}let b=o,x=a,y=l,w=u,v=c,k=d,E=p,I=h;for(let O=0;O<64;O+=1){let S=gt(v,6)^gt(v,11)^gt(v,25),C=v&k^~v&E,T=I+S+C+ad[O]+f[O]>>>0,L=gt(b,2)^gt(b,13)^gt(b,22),P=b&x^b&y^x&y,A=L+P>>>0;I=E,E=k,k=v,v=w+T>>>0,w=y,y=x,x=b,b=T+A>>>0}o=o+b>>>0,a=a+x>>>0,l=l+y>>>0,u=u+w>>>0,c=c+v>>>0,d=d+k>>>0,p=p+E>>>0,h=h+I>>>0}let g=new Uint8Array(32),m=new DataView(g.buffer);return[o,a,l,u,c,d,p,h].forEach((_,b)=>{m.setUint32(b*4,_,!1)}),g}function ma(s,e){let n=ArrayBuffer.isView(s)?new Uint8Array(s.buffer,s.byteOffset,s.byteLength):new Uint8Array(s);n.length>64&&(n=xi(n));let r=new Uint8Array(64);r.set(n);let i=new Uint8Array(64),o=new Uint8Array(64);for(let c=0;c<64;c+=1)i[c]=r[c]^54,o[c]=r[c]^92;let a=new Uint8Array(64+e.length);a.set(i),a.set(e,64);let l=xi(a),u=new Uint8Array(64+l.length);return u.set(o),u.set(l,64),xi(u)}function Nn(s){return new TextEncoder().encode(String(s??""))}var Dn=new Uint8Array([99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22]),ld=(()=>{let s=new Uint8Array(256);for(let e=0;e<256;e+=1)s[Dn[e]]=e;return s})();function _a(s){return(s<<1^(s&128?27:0))&255}function fe(s,e){let t=s,n=e,r=0;for(;n>0;)n&1&&(r^=t),t=_a(t),n>>=1;return r&255}function ba(s){if(s.length!==16)throw new Error(`AES-128 key must be 16 bytes, got ${s.length}`);let e=10,t=new Uint8Array(16*(e+1));t.set(s);let n=1;for(let r=1;r<=e;r+=1){let i=r*16,o=t[i-4],a=t[i-3],l=t[i-2],u=t[i-1],c=o;o=Dn[a]^n,a=Dn[l],l=Dn[u],u=Dn[c],n=_a(n),t[i]=t[i-16]^o,t[i+1]=t[i-15]^a,t[i+2]=t[i-14]^l,t[i+3]=t[i-13]^u;for(let d=4;d<16;d+=1)t[i+d]=t[i+d-16]^t[i+d-4]}return t}function is(s,e,t){let n=t*16;for(let r=0;r<16;r+=1)s[r]^=e[n+r]}function ud(s){for(let e=0;e<16;e+=1)s[e]=Dn[s[e]]}function cd(s){for(let e=0;e<16;e+=1)s[e]=ld[s[e]]}function dd(s){for(let e=1;e<4;e+=1){let t=[0,0,0,0];for(let n=0;n<4;n+=1)t[n]=s[e+4*n];for(let n=0;n<4;n+=1)s[e+4*n]=t[(n+e)%4]}}function pd(s){for(let e=1;e<4;e+=1){let t=[0,0,0,0];for(let n=0;n<4;n+=1)t[n]=s[e+4*n];for(let n=0;n<4;n+=1)s[e+4*((n+e)%4)]=t[n]}}function hd(s){for(let e=0;e<4;e+=1){let t=4*e,n=s[t],r=s[t+1],i=s[t+2],o=s[t+3];s[t]=fe(n,2)^fe(r,3)^i^o,s[t+1]=n^fe(r,2)^fe(i,3)^o,s[t+2]=n^r^fe(i,2)^fe(o,3),s[t+3]=fe(n,3)^r^i^fe(o,2)}}function fd(s){for(let e=0;e<4;e+=1){let t=4*e,n=s[t],r=s[t+1],i=s[t+2],o=s[t+3];s[t]=fe(n,14)^fe(r,11)^fe(i,13)^fe(o,9),s[t+1]=fe(n,9)^fe(r,14)^fe(i,11)^fe(o,13),s[t+2]=fe(n,13)^fe(r,9)^fe(i,14)^fe(o,11),s[t+3]=fe(n,11)^fe(r,13)^fe(i,9)^fe(o,14)}}function gd(s,e){let t=new Uint8Array(s);is(t,e,0);for(let n=1;n<=10;n+=1)ud(t),dd(t),n!==10&&hd(t),is(t,e,n);return t}function md(s,e){let t=new Uint8Array(s);is(t,e,10);for(let n=9;n>=0;n-=1)pd(t),cd(t),is(t,e,n),n!==0&&fd(t);return t}function ya(s,e){if(!ArrayBuffer.isView(e)||e.byteLength!==16)throw new Error(`AES-128 key must be 16 bytes, got ${e?.byteLength??e?.length??0}`);if(!ArrayBuffer.isView(s)||s.byteLength===0||s.byteLength%16!==0)throw new Error("AES-128-ECB data length must be a positive multiple of 16 bytes")}function wa(s,e){ya(s,e);let t=ba(e),n=new Uint8Array(s.length);for(let r=0;r<s.length;r+=16)n.set(gd(s.subarray(r,r+16),t),r);return n}function Si(s,e){ya(s,e);let t=ba(e),n=new Uint8Array(s.length);for(let r=0;r<s.length;r+=16)n.set(md(s.subarray(r,r+16),t),r);return n}var ki=class extends Error{status;body;constructor(e,t,n){super(n??`HTTP ${e}: ${t.slice(0,300)}`),this.name="GmHttpError",this.status=e,this.body=t}};function _d(){return typeof GM_xmlhttpRequest=="function"}function as(){return typeof GM_getValue=="function"&&typeof GM_setValue=="function"&&typeof GM_deleteValue=="function"}var ur=new Map;function bd(s,e){return ur.has(s)?ur.get(s):e}function yd(s){if(s!==void 0)try{return JSON.parse(JSON.stringify(s))}catch{return s}}var wd={getValue(s,e){if(as())try{return GM_getValue(s,e)}catch{return e}return bd(s,e)},setValue(s,e){if(as()){GM_setValue(s,e);return}ur.set(s,yd(e))},deleteValue(s){if(as()){GM_deleteValue(s);return}ur.delete(s)},listValues(){if(as())try{return GM_listValues()??[]}catch{return[]}return[...ur.keys()]},registerMenuCommand(s,e){if(typeof GM_registerMenuCommand=="function")try{return GM_registerMenuCommand(s,e)}catch{return}},request(s){return _d()?GM_xmlhttpRequest(s):vd(s)},pageWindow(){return typeof unsafeWindow<"u"&&unsafeWindow?unsafeWindow:typeof window<"u"?window:null}},xd=null;function Ot(){return xd??wd}function Ze(s,e){try{return Ot().getValue(s,e)}catch{return e}}function Xe(s,e){Ot().setValue(s,e)}function xa(s){Ot().deleteValue(s)}function on(s,e){try{return Ot().registerMenuCommand(s,e)}catch{return}}function Pe(){try{return Ot().pageWindow()}catch{return typeof window<"u"?window:null}}function Sd(s){return Ot().request(s)}function qe(s){return new Promise((e,t)=>{try{Sd({...s,onload:n=>{let r=n.response,i=typeof n.responseText=="string"?n.responseText:typeof r=="string"?r:r==null?"":kd(r);e({status:Number(n.status)||0,statusText:n.statusText??"",text:i,response:r,finalUrl:n.finalUrl,headers:n.responseHeaders})},onerror:n=>{let r=(n&&typeof n=="object"&&"error"in n?String(n.error??""):"")||"network error";t(new Error(`GM request failed: ${r}`))},ontimeout:()=>t(new Error("GM request timeout")),onabort:()=>t(new Error("GM request aborted"))})}catch(n){t(n instanceof Error?n:new Error(String(n)))}})}async function Sa(s,e={}){let t=await qe({method:"GET",url:s,headers:e.headers,timeout:e.timeout,responseType:"arraybuffer"});if(t.status<200||t.status>=300)throw new ki(t.status,t.text);let n=t.response;if(ArrayBuffer.isView(n))return n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength);if(n&&Object.prototype.toString.call(n)==="[object ArrayBuffer]")return n;if(typeof n=="string")return new TextEncoder().encode(n).buffer;throw new Error("GM response is not binary")}function kd(s){try{return JSON.stringify(s)}catch{return String(s)}}function vd(s){let e=new AbortController,t=null;s.timeout&&s.timeout>0&&(t=setTimeout(()=>e.abort(),s.timeout));let n=(s.method??"GET").toUpperCase(),r={method:n,headers:s.headers,body:n==="GET"||n==="HEAD"?void 0:s.data,signal:e.signal};return(async()=>{try{let i=await fetch(s.url,r),o=s.responseType??"text",a,l="";o==="arraybuffer"?(a=await i.arrayBuffer(),l=""):o==="blob"?(a=await i.blob(),l=""):(l=await i.text(),a=l);let u={status:i.status,statusText:i.statusText,readyState:4,finalUrl:i.url,response:a,responseText:l};s.onload?.(u)}catch(i){e.signal.aborted?s.ontimeout?.({status:0,statusText:"timeout",readyState:4}):s.onerror?.({status:0,statusText:"error",readyState:4,error:i instanceof Error?i.message:String(i)})}finally{t!==null&&clearTimeout(t)}})(),{abort(){t!==null&&clearTimeout(t),e.abort()}}}var Td=/^[0-9a-fA-F]{32}$/,xt="0".repeat(32),ls="jwt",vi="__token",Ti="PORTAL_STATE_PERSISTENT",Ed=["rt","jwt","rtExpire","jwtExpire"];function wt(s){return!!s&&typeof s=="object"&&!Array.isArray(s)}function Ei(s){try{return decodeURIComponent(s)}catch{return s}}function us(s,e){if(!s)return null;try{let t=s.getItem(e);if(!t)return null;let n=JSON.parse(t);return wt(n)?n:null}catch{return null}}function ka(s,e,t){if(s)try{s.setItem(e,JSON.stringify(t))}catch{}}function va(s){try{return s?.localStorage??null}catch{return null}}function Ad(s){let e=wt(s)?s:null,t=e!==null?"":String(s??"").trim();for(let n=0;n<2&&!(e!==null||!t);n+=1){let r;try{r=JSON.parse(t)}catch{if(t.length>=2&&t[0]===t[t.length-1]&&['"',"'"].includes(t[0])){t=t.slice(1,-1).trim();continue}break}if(typeof r=="string")t=r.trim();else if(wt(r))e=r;else break}if(e!==null){let n=wt(e.tokenInfo)?e.tokenInfo:{},r=e.jwt||e.Authorization;return!r&&n.jwt&&(r=n.jwt),typeof r=="string"&&r.toLowerCase().startsWith("bearer ")&&(r=r.slice(7).trim()),typeof r!="string"||r.split(".").length!==3?[null,null]:[Ed.every(o=>o in e)?JSON.stringify(e):null,r]}return t.toLowerCase().startsWith("bearer ")&&(t=t.slice(7).trim()),t.split(".").length===3&&t.split(".").every(Boolean)?[null,t]:[null,null]}function Ta(s){if(!s)return"";let e=s.Authorization;if(typeof e=="string"&&e)return e;let n=(wt(s.tokenInfo)?s.tokenInfo:{}).jwt;return typeof n=="string"?n:""}function Ea(s){return s&&typeof s.jwt=="string"?s.jwt:""}function Aa(s,e){try{let t=s?.document?.cookie??"";for(let n of t.split(";")){let r=n.indexOf("=");if(r<0||n.slice(0,r).trim()!==e)continue;let i=n.slice(r+1).trim();return i=Ei(i),i.length>=2&&i[0]===i[i.length-1]&&['"',"'"].includes(i[0])&&(i=i.slice(1,-1)),i}}catch{return""}return""}function Dt(s){let e=s===void 0?Pe():s,t=va(e),n=us(t,vi),r=us(t,Ti);return Ea(n)||Ta(r)||Aa(e,ls)}function Ca(s,e){let t=s===void 0?Pe():s,n=va(t),[r,i]=Ad(e),o=us(n,vi),a=us(n,Ti)??{},l=Aa(t,ls),u=Ea(o),c=Ta(a),d=u||c||l||"",p=d||i||"",h=u?"legacy":c?"portal":l?"cookie":i?"configured":"none";if(!d&&r)try{let f=JSON.parse(r);wt(f)&&(o=f,typeof f.jwt=="string"&&(p=f.jwt||p),h="configured-legacy",ka(n,vi,f))}catch{}if(p){if(!c){let f=wt(a.tokenInfo)?{...a.tokenInfo}:{};a.Authorization=p,f.jwt=p,a.tokenInfo=f,ka(n,Ti,a)}if(!l)try{t?.document&&(t.document.cookie=`${ls}=${p}; domain=.unipus.cn; path=/; Secure; SameSite=None`)}catch{}}return{jwt:p,source:h,hasLegacy:!!(o&&typeof o.jwt=="string"&&o.jwt),hasPortal:!!(a.Authorization||wt(a.tokenInfo)&&a.tokenInfo.jwt)}}function Cd(s){let e=String(s??"").split(".");if(e.length<2||!e[1])return null;try{let t=ga(e[1]),n=new TextDecoder("utf-8",{fatal:!0}).decode(t),r=JSON.parse(n);return wt(r)?r:null}catch{return null}}function Nt(s){let e=Ei(String(s??"").trim());if(e.toLowerCase().startsWith("bearer ")&&(e=e.slice(7).trim()),e.split(".").length<2)return null;let n=Cd(e);if(!n)return null;for(let r of["openId","open_id","openid","openID"]){let i=n[r];if(at(i))return String(i).trim()}return null}function Ma(s){let e=String(s!==void 0?s?.cookie??"":typeof document<"u"?document.cookie:"");if(!e)return null;for(let t of e.split(";")){let n=t.indexOf("=");if(n<0||t.slice(0,n).trim()!==ls)continue;let r=Ei(t.slice(n+1).trim());return Nt(r)}return null}function at(s){return typeof s=="string"&&Td.test(s.trim())}function Ia(s){let e=String(s??"").trim();return at(e)?e:xt}function Ra(s){let e=String(s??"");return e?e.length>4?`${e.slice(0,4)}…`:"…":"(空)"}var Pa="0123456789abcdef";function Md(s){return s>=48&&s<=57||s>=65&&s<=90||s>=97&&s<=122||s===95||s===46||s===45||s===126}function cs(s,e){let t=String(s??""),n=new Set;for(let o of e){let a=o.codePointAt(0);a!==void 0&&a<128&&n.add(a)}let r=new TextEncoder().encode(t),i="";for(let o of r)o<128&&(Md(o)||n.has(o))?i+=String.fromCharCode(o):i+=`%${Pa[o>>4&15].toUpperCase()}${Pa[o&15].toUpperCase()}`;return i}function St(s){return s<0?Math.ceil(s):Math.floor(s)}function De(s,e,t){return!Number.isFinite(s)||s<e?e:s>t?t:s}function Id(s,e){let t=s.toFixed(e),n=t.indexOf(".");return n<0?"":t.slice(n+1)}function _e(s,e=0){let t=Number(s);if(!Number.isFinite(t))return t;let n=Number.isFinite(e)?Math.trunc(e):0;if(n<0){let p=Math.pow(10,-n),h=_e(t/p,0)*p;return Object.is(h,-0)?0:h}if(t===0)return 0;let r=t<0?-1:1,i=Math.abs(t),o=Math.pow(10,n),a=i*o;if(!Number.isFinite(a))return t;let l=Math.floor(a),u=a-l,c;if(u===.5){let p=Id(i,n+25),h=p.charAt(n),f=p.slice(n+1);h==="5"&&/^0*$/.test(f)?c=l%2===0?l:l+1:h>"5"||h==="5"&&/[1-9]/.test(f)?c=l+1:c=l}else u>.5?c=l+1:c=l;let d=r*c/o;return Object.is(d,-0)?0:d}function Da(s){let e=Number(s);if(!Number.isFinite(e)||Number.isInteger(e))return String(e);let t=Number(e.toPrecision(6));return Number.isInteger(t),String(t)}function Je(s,e=!0){if(s==null)return e;if(typeof s=="boolean")return s;if(typeof s=="number")return s!==0;if(typeof s=="bigint")return s!==BigInt(0);let t=String(s).trim().toLowerCase();return t===""||t==="none"||t==="null"?e:!["0","false","no","off","disabled","disable"].includes(t)}function Ai(s){return String(s??"").replace(/\s+/g," ").trim()}var Rd=/[a-z][a-z0-9+.-]*:\/\/[^\s'"<>()]+/gi,Pd=/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;function Ce(s,e=[]){let t=String(s??"");for(let n of e){let r=String(n??"");r.length>=6&&(t=t.split(r).join("<redacted>"))}return t=t.replace(Rd,n=>{try{let r=new URL(n),i=r.protocol.replace(/:$/,"")||"https",o=r.hostname||"<host>",a=r.pathname||"";a.length>64&&(a=`${a.slice(0,61)}...`);let l=r.search?"?<redacted>":"";return`${i}://${o}${a}${l}`}catch{return"<redacted-url>"}}),t=t.replace(Pd,"<redacted-jwt>"),t}function La(s){let e=s.reason;if(e!==void 0)return e;try{return new DOMException("Aborted","AbortError")}catch{return new Error("Aborted")}}function oe(s,e){let t=Math.max(0,Number(s)||0);return new Promise((n,r)=>{if(e?.aborted){r(La(e));return}let i=null,o=()=>{i!==null&&clearTimeout(i),i=null,e?.removeEventListener("abort",a)},a=()=>{o(),r(La(e))};i=setTimeout(()=>{o(),n()},t),e?.addEventListener("abort",a,{once:!0})})}function $n(s){let e=new TextEncoder().encode(String(s??""));return Ld(Dd(e))}function Ld(s){let e="";for(let t of s)e+=t.toString(16).padStart(2,"0");return e}var Oa=[7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21],Od=(()=>{let s=new Uint32Array(64);for(let e=0;e<64;e+=1)s[e]=Math.floor(Math.abs(Math.sin(e+1))*4294967296)>>>0;return s})();function Dd(s){let e=s.length*8,t=((s.length+8>>>6)+1)*64,n=new Uint8Array(t);n.set(s),n[s.length]=128;let r=new DataView(n.buffer);r.setUint32(t-8,e>>>0,!0),r.setUint32(t-4,Math.floor(e/4294967296),!0);let i=1732584193,o=4023233417,a=2562383102,l=271733878,u=new Uint32Array(16);for(let p=0;p<t;p+=64){for(let _=0;_<16;_+=1)u[_]=r.getUint32(p+_*4,!0);let h=i,f=o,g=a,m=l;for(let _=0;_<64;_+=1){let b,x;_<16?(b=f&g|~f&m,x=_):_<32?(b=m&f|~m&g,x=(5*_+1)%16):_<48?(b=f^g^m,x=(3*_+5)%16):(b=g^(f|~m),x=7*_%16);let y=h+b+Od[_]+u[x]>>>0,w=(y<<Oa[_]|y>>>32-Oa[_])>>>0;h=m,m=g,g=f,f=f+w>>>0}i=i+h>>>0,o=o+f>>>0,a=a+g>>>0,l=l+m>>>0}let c=new Uint8Array(16),d=new DataView(c.buffer);return d.setUint32(0,i,!0),d.setUint32(4,o,!0),d.setUint32(8,a,!0),d.setUint32(12,l,!0),c}function tt(s){return s||(typeof window<"u"?window:null)}function ee(s,e){if(s)return s;let t=tt(e);return t?t.document:null}var Ci="audio, video, script, style, noscript, template";function Nd(s){try{if(typeof s.querySelector=="function"&&s.querySelector(Ci)){let e=s.cloneNode(!0);for(let t of e.querySelectorAll(Ci))t.remove();return e.textContent??""}}catch{}return s.textContent??""}function Q(s){if(!s||s.matches?.(Ci))return"";let e=s.innerText;return typeof e=="string"&&e?e:Nd(s)}function R(s){return String(s??"").replace(/\s+/g," ").trim()}var Na=new WeakMap;function Ne(s){let e=tt(s);if(!e)return!1;if(Na.get(e)===!0)return!0;let t=NaN;try{t=Number(e.innerWidth)}catch{t=NaN}if(Number.isFinite(t)&&t===0)return!1;let n=!1;try{let r=e.document,i=r.createElement("div");i.style.cssText="position:absolute;left:0;top:0;width:10px;height:10px;visibility:hidden;",(r.body??r.documentElement).appendChild(i),n=i.getBoundingClientRect().width>0,i.remove()}catch{n=!1}return n&&Na.set(e,!0),n}function $d(s,e){try{return e&&typeof e.getComputedStyle=="function"?e.getComputedStyle(s):s.ownerDocument?.defaultView?.getComputedStyle(s)??null}catch{return null}}function F(s,e){if(!s||!s.isConnected||s.hidden===!0||s.hasAttribute("hidden"))return!1;let n=tt(e??s.ownerDocument?.defaultView),r=s,i=0;for(;r&&i<=3;){let o=$d(r,n);if(o){let a=String(o.display??""),l=String(o.visibility??"");if(a==="none"||l==="hidden"||l==="collapse")return!1}r=r.parentElement,i+=1}if(n&&Ne(n))try{return s.getClientRects().length>0}catch{return!1}return!0}function ds(s){try{let e=s.getBoundingClientRect();return{x:e.left+e.width/2,y:e.top+e.height/2}}catch{return{x:0,y:0}}}function an(s,e,t,n){let r=e&&typeof e.MouseEvent=="function"?e.MouseEvent:typeof MouseEvent=="function"?MouseEvent:null,i;try{if(!r)throw new Error("no MouseEvent");i=new r(t,{bubbles:!0,cancelable:!0,composed:!0,view:e,clientX:n.x,clientY:n.y,button:0,buttons:t.endsWith("down")?1:0})}catch{let a=(s.ownerDocument??(e?e.document:null))?.defaultView?.Event??(typeof Event=="function"?Event:null);if(!a)return!1;i=new a(t,{bubbles:!0,cancelable:!0})}try{return s.dispatchEvent(i),!0}catch{return!1}}function U(s,e){if(!s)return!1;let t=tt(e??s.ownerDocument?.defaultView);try{s.scrollIntoView?.({block:"center",inline:"center"})}catch{}let n=ds(s);for(let r of["pointerdown","mousedown","pointerup","mouseup"])an(s,t,r,n);try{return s.click?.(),!0}catch{return!1}}function se(s,e){if(!s)return!1;let t=tt(e??s.ownerDocument?.defaultView),n=ds(s);for(let r of["pointerdown","mousedown","pointerup","mouseup","click"])an(s,t,r,n);return!0}function et(s,e,t,n={}){let r=e??s.ownerDocument?.defaultView??null;try{let i=r&&typeof r.Event=="function"?r.Event:typeof Event=="function"?Event:null;return i?(s.dispatchEvent(new i(t,{bubbles:!0,cancelable:!0,...n})),!0):!1}catch{return!1}}function $a(s,e,t){let n=e??s.ownerDocument?.defaultView??null;try{let r=n&&typeof n.InputEvent=="function"?n.InputEvent:typeof InputEvent=="function"?InputEvent:null;return r?(s.dispatchEvent(new r("input",{bubbles:!0,cancelable:!0,inputType:t?"insertText":"deleteContentBackward",data:t||null})),!0):et(s,e,"input")}catch{return et(s,e,"input")}}function Bd(s,e,t){if(!s)return"";let n=tt(t??s.ownerDocument?.defaultView),r=String(e??"");try{s.focus?.({preventScroll:!0})}catch{try{s.focus?.()}catch{}}if(!(s.tagName==="INPUT"||s.tagName==="TEXTAREA")){try{s.textContent=r}catch{}return $a(s,n,r),et(s,n,"compositionend"),et(s,n,"change"),et(s,n,"blur"),String(s.textContent??"")}let o=s.value,a=Object.getPrototypeOf(s),l;for(let c=0;a&&c<4&&(l=Object.getOwnPropertyDescriptor(a,"value"),!l);c+=1)a=Object.getPrototypeOf(a);try{l&&typeof l.set=="function"?l.set.call(s,r):s.value=r}catch{try{s.value=r}catch{}}let u=s._valueTracker;if(u&&typeof u.setValue=="function")try{u.setValue(o===r?r?"":" ":o)}catch{}$a(s,n,r);try{let c=n?.KeyboardEvent??KeyboardEvent;s.dispatchEvent(new c("keydown",{bubbles:!0,cancelable:!0,key:"a"})),s.dispatchEvent(new c("keyup",{bubbles:!0,cancelable:!0,key:"a"}))}catch{et(s,n,"keydown"),et(s,n,"keyup")}return et(s,n,"compositionend"),et(s,n,"change"),et(s,n,"blur"),s.value}function $t(s,e,t,n=3){if(!s)return!1;let r=String(e??"").trim(),i=Math.max(1,Math.trunc(n));for(let o=0;o<i;o+=1)if(Bd(s,e,t).trim()===r)return!0;return s.value.trim()===r}async function Ha(s,e,t={}){if(!s||!e)return!1;let n=tt(t.win??s.ownerDocument?.defaultView),r=t.from??ds(s),i=t.to??ds(e),o=Math.max(1,Math.trunc(t.steps??8)),a=t.usePointer!==!1,l=Math.max(0,Math.trunc(t.delayMs??0)),u=s.ownerDocument??n?.document??null,c=(d,p,h)=>{a&&an(d,n,`pointer${p}`,h),an(d,n,`mouse${p}`,h)};c(s,"down",r);for(let d=1;d<=o;d+=1){if(t.signal?.aborted)return!1;let p=d/o,h={x:r.x+(i.x-r.x)*p,y:r.y+(i.y-r.y)*p};if(u&&(a&&an(u,n,"pointermove",h),an(u,n,"mousemove",h)),l>0)try{await oe(l,t.signal)}catch{return!1}}return c(e,"up",i),an(e,n,"click",i),!0}function Fd(s){let e=[];for(let t=0;t<s.length;t+=1){let n=s.charCodeAt(t);e.push(n<=255?n:63)}return e}function Ud(s,e=82){let t=String(s??"").replace(/\s+/g," ").trim().split(" ").filter(i=>i.length>0),n=[],r="";for(let i of t)r?r.length+1+i.length<=e?r+=` ${i}`:(n.push(r),r=i):r=i;return r&&n.push(r),n}function Ve(s){let e=[];for(let t=0;t<s.length;t+=1)e.push(s.charCodeAt(t)&255);return e}function Hd(s){let e=Ud(s,82).slice(0,24);e.length||(e=["My voice answer"]);let t=["BT","/F1 12 Tf","72 760 Td","16 TL"];for(let l of e){let u=l.replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)");t.push(`(${u}) Tj`),t.push("T*")}t.push("ET");let n=Fd(t.join(`
`)),r=[Ve("<< /Type /Catalog /Pages 2 0 R >>"),Ve("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),Ve("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>"),Ve("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"),[...Ve(`<< /Length ${n.length} >>
stream
`),...n,...Ve(`
endstream`)]],i=[...Ve(`%PDF-1.4
`)],o=[0];r.forEach((l,u)=>{o.push(i.length),i.push(...Ve(`${u+1} 0 obj
`)),i.push(...l),i.push(...Ve(`
endobj
`))});let a=i.length;i.push(...Ve(`xref
0 ${r.length+1}
`)),i.push(...Ve(`0000000000 65535 f 
`));for(let l of o.slice(1))i.push(...Ve(`${String(l).padStart(10,"0")} 00000 n 
`));return i.push(...Ve(`trailer
<< /Size ${r.length+1} /Root 1 0 R >>
startxref
${a}
%%EOF
`)),new Uint8Array(i)}function qa(s,e,t=`unipus_my_voice_${Date.now()}.pdf`){if(!s)return!1;let n=tt(s.ownerDocument?.defaultView),r=Hd(e),i=n&&typeof n.File=="function"?n.File:typeof File=="function"?File:null;if(!i)return!1;let o;try{let u=r.buffer.slice(r.byteOffset,r.byteOffset+r.byteLength);o=new i([u],t,{type:"application/pdf"})}catch{return!1}let a=!1,l=n&&typeof n.DataTransfer=="function"?n.DataTransfer:typeof DataTransfer=="function"?DataTransfer:null;if(l)try{let u=new l;u.items.add(o),s.files=u.files,a=!0}catch{a=!1}if(!a)try{Object.defineProperty(s,"files",{configurable:!0,value:[o]}),a=!0}catch{a=!1}return a?(et(s,n,"input"),et(s,n,"change"),!0):!1}var Ba="https://ucontent.unipus.cn/",Fa=4;function qd(s){return s instanceof Uint8Array?s:ArrayBuffer.isView(s)?new Uint8Array(s.buffer,s.byteOffset,s.byteLength):new Uint8Array(s)}function Vd(s,e){let t=String(e??"").split(";")[0].trim().toLowerCase();if(t.startsWith("image/"))return t;if(s.length>=8){if(s[0]===137&&s[1]===80&&s[2]===78&&s[3]===71)return"image/png";if(s[0]===255&&s[1]===216)return"image/jpeg";if(s[0]===71&&s[1]===73&&s[2]===70)return"image/gif";if(s[0]===82&&s[1]===73&&s[2]===70&&s[3]===70&&s[8]===87&&s[9]===69&&s[10]===66&&s[11]===80)return"image/webp"}return"image/png"}async function Wd(s,e){let t=await qe({method:"GET",url:s,headers:e,responseType:"arraybuffer",timeout:2e4});if(t.status<200||t.status>=300)throw new Error(`HTTP ${t.status}`);let n=t.response;if(ArrayBuffer.isView(n))return{bytes:new Uint8Array(n.buffer,n.byteOffset,n.byteLength),contentType:t.headers};if(Object.prototype.toString.call(n)==="[object ArrayBuffer]")return{bytes:new Uint8Array(n),contentType:t.headers};if(typeof n=="string")return{bytes:new TextEncoder().encode(n),contentType:t.headers};throw new Error("image response is not binary")}function Gd(s){if(!s)return;let e=/content-type\s*:\s*([^\r\n;]+)/i.exec(s);return e?e[1].trim():void 0}async function Va(s,e){let t=[],n=new Set;for(let i of s??[]){if(!i||typeof i.querySelectorAll!="function")continue;let o=i.querySelectorAll("img[src], img[data-src]");for(let a of o){let u=(a.getAttribute("data-src")??a.getAttribute("src")??"").trim();if(!(!u||n.has(u))&&(n.add(u),t.push(u),t.length>=Fa))break}if(t.length>=Fa)break}let r=[];for(let i of t){if(i.startsWith("data:image/")){r.push(i);continue}try{let o=e?await e(i,{Referer:Ba}):await Wd(i,{Referer:Ba}),a=qd(o.bytes),l=Vd(a,Gd(o.contentType)??o.contentType);r.push(`data:${l};base64,${lr(a)}`)}catch{}}return r}var zd='nav, header, script, style, [class*="slider-menu"], [class*="pc-menu"], [class*="break-crumb"], [class*="breadcrumb"], [class*="pc-header"]';function Wa(s,e){if(!s.body)return"";let t=s.defaultView?.NodeFilter??(typeof NodeFilter<"u"?NodeFilter:null);if(!t)return R(s.body.textContent??"");let n=s.createTreeWalker(s.body,t.SHOW_TEXT),r=[],i=n.nextNode();for(;i;){let o=i.parentElement;if(o&&F(o,e)&&!o.closest(zd)){let a=(i.nodeValue??"").trim();a&&r.push(a)}i=n.nextNode()}return R(r.join(" "))}function We(s){let e=ee(s);if(!e)return null;let t=Wa(e),n=t.match(/(?:最终得分|本次得分|得分|成绩|分数|总分)\s*[:：]?\s*(\d{1,3}(?:\.\d+)?)(?:\s*分)?(?![\u4e00-\u9fffA-Za-z0-9.])/)??t.match(/(?<![\d.])(\d{1,3}(?:\.\d+)?)\s*分(?![\u4e00-\u9fffA-Za-z0-9])/);if(n){let o=Number.parseFloat(n[1]);return Number.isFinite(o)&&o>=0&&o<=100?_e(o,1):null}let r=[];for(let o of e.querySelectorAll(".score_layout")){if(!F(o))continue;let a=R(Q(o)).match(/(\d{1,3}(?:\.\d+)?)/);a&&r.push(Number.parseFloat(a[1]))}if(!r.length)return null;let i=r[0];return r.length>1&&(i=Math.round(r.reduce((o,a)=>o+a,0)/r.length*10)/10),!Number.isFinite(i)||i<0||i>100?null:_e(i,1)}function ln(s){let e=ee(s);if(!e)return null;let t=Wa(e),n=t.match(/提交平均分\s*[:：]?\s*(\d{1,3}(?:\.\d+)?)/);if(n){let i=Number.parseFloat(n[1]);if(Number.isFinite(i)&&i>=0&&i<=100)return _e(i,1)}let r=t.match(/客观题正确\s*[（(]?\s*(\d+)\s*\/\s*(\d+)/);if(r){let i=Number(r[1]),o=Number(r[2]);if(Number.isFinite(i)&&Number.isFinite(o)&&o>0)return _e(Math.min(100,i/o*100),1)}return null}function Bn(s){let e=ee(s);if(!e)return"";let r=[...e.querySelectorAll('[class*="analysis"], [class*="answer-detail"], [class*="correct-answer"], .answer-content')].filter(i=>F(i)).map(i=>Q(i)).join(`
`).match(/(正确答案|参考答案|答案解析|整题解析)[\s\S]{0,1500}/);return r?r[0].slice(0,1500).trim():""}var Ua='.editor-content, [class*="q-answer-and-analysis"]',jd='[class*="q-answer-and-analysis"], [class*="answersBlockView"], [class*="analysis"], [class*="answer-detail"], [class*="correct-answer"], .answer-content';function Qd(s,e,t){let n=s.ownerDocument,r=n?.defaultView?.NodeFilter??(typeof NodeFilter<"u"?NodeFilter:null);if(!n||!r)return R(Q(s));let i=n.createTreeWalker(s,r.SHOW_TEXT),o=[],a=i.nextNode();for(;a;){let l=a.parentElement;if(l&&F(l,t)&&!l.closest(e)){let u=(a.nodeValue??"").trim();u&&o.push(u)}a=i.nextNode()}return R(o.join(" "))}function Kd(s){let e=s.match(/(-?\d{1,3}(?:\.\d+)?)/);if(!e)return null;let t=Number.parseFloat(e[1]);return!Number.isFinite(t)||t<0||t>100?null:_e(t,1)}function Mi(s){if(!s)return null;let e=[...s.querySelectorAll('[class*="scoreTotal"]')].filter(o=>!o.closest(Ua)),t=[...e.filter(o=>F(o)),...e.filter(o=>!F(o))];for(let o of t){let a=Kd(R(Q(o)));if(a!==null)return a}let r=Qd(s,Ua).match(/(?:最终得分|本次得分|得分|成绩|分数|总分)\s*[:：]?\s*(\d{1,3}(?:\.\d+)?)(?:\s*分)?(?![\u4e00-\u9fffA-Za-z0-9.])/);if(!r)return null;let i=Number.parseFloat(r[1]);return!Number.isFinite(i)||i<0||i>100?null:_e(i,1)}function Ga(s){let e=[];for(let t of s){let n=Mi(t);n!==null&&e.push(n)}return e.length?e.length===1?e[0]:_e(e.reduce((t,n)=>t+n,0)/e.length,1):null}function za(s){let e=[];for(let t of s)for(let n of t.querySelectorAll(jd)){if(!F(n))continue;let r=R(Q(n));if(!r)continue;let i=n.matches('[class*="q-answer-and-analysis"], [class*="answersBlockView"]'),o=r.match(i?/(正确答案|参考答案|答案解析|整题解析|答案)[\s\S]{0,1500}/:/(正确答案|参考答案|答案解析|整题解析)[\s\S]{0,1500}/),a=(o?o[0]:i?r:"").trim();!a||e.includes(a)||e.push(a)}return e.join(`
`).slice(0,1500).trim()}async function ja(s,e,t=100,n){let r=Math.max(0,Number(e)||0),i=Math.max(1,Math.trunc(t||100)),o=Date.now();for(;;){if(n?.aborted)throw new Error("等待条件已停止");let a;try{a=await s()}catch(l){if(n?.aborted)throw l;a=!1}if(a)return a;if(Date.now()-o>=r)throw new Error(`等待条件超时（${r}ms）`);try{await oe(i,n)}catch{throw new Error("等待条件已停止")}}}var Yd=new Set(["visibilitychange","webkitvisibilitychange"]),Zd=new Set(["blur"]),Xd=/(?:submit|grade\/content)(?:[/?#]|$)/i;function Bt(s){return s??Pe()??tt(null)}function ps(s,e,t){if(s)try{Object.defineProperty(s,e,{configurable:!0,get:()=>t})}catch{}}function Ka(s){let e=Bt(s);if(!e)return null;if(e.__unipusOpenCapture&&e.__unipusOpenCaptureInstalled)return e.__unipusOpenCapture;let t={active:!1,urls:[],redirectSameTab:!0},n=e,r=typeof n.open=="function"?n.open.bind(e):null,i=a=>{let l=a;try{l=new URL(a,e.location?.href??"").href}catch{l=a}try{e.location.assign(l);return}catch{}try{e.location.href=l}catch{}},o=function(l,u,c){let d=String(l??"").trim();if(!t.active||!d||d==="about:blank")return r?r(l,u,c):null;if(t.urls.push(d),t.active=!1,!t.redirectSameTab&&r){let p=null;try{p=r(l,u,c)}catch{p=null}if(p)return p}return i(d),null};try{n.open=o}catch{return null}return e.__unipusOpenCapture=t,e.__unipusOpenCaptureInstalled=!0,t}async function hs(s,e){let t=Ka(s??null);t&&(t.urls.length=0,t.active=!0);try{return await e(t)}finally{t&&(t.active=!1)}}function Jd(s){let e=Bt(s);if(!e)return null;if(e.__unipusBgGuardInstalled&&e.__ucBgGuard)return e.__ucBgGuard;let t={installed:!0,rafFallbackActive:!1,allowEvents:!1};e.__ucBgGuard=t,e.__unipusBgGuardInstalled=!0;let n=e.document;ps(n,"hidden",!1),ps(n,"webkitHidden",!1),ps(n,"visibilityState","visible"),ps(n,"webkitVisibilityState","visible");try{Object.defineProperty(n,"hasFocus",{configurable:!0,writable:!0,value:()=>!0})}catch{try{n.hasFocus=()=>!0}catch{}}let r=w=>{if(typeof w.addEventListener!="function")return;let v=w.addEventListener.bind(w),k=typeof w.removeEventListener=="function"?w.removeEventListener.bind(w):null,E=new Map,I=(S,C)=>{let T=E.get(S);T||(T=new Map,E.set(S,T));let L=T.get(C);if(L)return L;let P=A=>{!t.allowEvents&&A.isTrusted&&A.target===e||(typeof C=="function"?C.call(w,A):C&&typeof C.handleEvent=="function"&&C.handleEvent(A))};return T.set(C,P),P},O=function(C,T,L){let P=String(C??"").toLowerCase();if(!(Yd.has(P)&&!t.allowEvents&&!(typeof L=="object"&&L!==null&&L.unipusInternal))){if(T&&Zd.has(P)&&!t.allowEvents){v(C,I(P,T),L);return}v(C,T,L)}};try{Object.defineProperty(w,"addEventListener",{configurable:!0,writable:!0,value:O}),k&&Object.defineProperty(w,"removeEventListener",{configurable:!0,writable:!0,value:function(C,T,L){let P=String(C??"").toLowerCase(),A=T?E.get(P)?.get(T):void 0;k(C,A??T,L)}})}catch{try{w.addEventListener=O}catch{}}};r(e),r(n);let i=e.setTimeout.bind(e),o=e.clearTimeout.bind(e),a=typeof e.requestAnimationFrame=="function"?e.requestAnimationFrame.bind(e):null,l=typeof e.cancelAnimationFrame=="function"?e.cancelAnimationFrame.bind(e):null,u=()=>typeof e.performance?.now=="function"?e.performance.now():Date.now(),c=new Map,d=1,p=!1,h=0,f=null,g=null,m=(w,v,k)=>{let E=c.get(w);if(E){if(c.delete(w),E.rafId!==null&&l)try{l(E.rafId)}catch{}if(E.timerId!==null)try{o(E.timerId)}catch{}typeof v=="function"&&v(k)}},_=()=>{if(!a||p)return;let w=Date.now();if(w-h<2e3)return;h=w,p=!0;let v=!1;g=i(()=>{if(!v){if(v=!0,p=!1,g=null,f!==null&&l)try{l(f)}catch{}f=null}},50),f=a(()=>{if(!v){if(v=!0,g!==null){try{o(g)}catch{}g=null}p=!1,f=null,t.rafFallbackActive=!1}})},b=w=>{let v=d;d+=1;let k={rafId:null,timerId:null};return c.set(v,k),t.rafFallbackActive||!a?(a&&_(),k.timerId=i(()=>m(v,w,u()),16),v):(k.timerId=i(()=>{t.rafFallbackActive=!0,h=Date.now(),m(v,w,u())},80),k.rafId=a(E=>m(v,w,E)),v)},x=w=>{let v=c.get(w);if(v){if(c.delete(w),v.rafId!==null&&l)try{l(v.rafId)}catch{}if(v.timerId!==null)try{o(v.timerId)}catch{}}};try{Object.defineProperty(e,"requestAnimationFrame",{configurable:!0,writable:!0,value:b}),Object.defineProperty(e,"cancelAnimationFrame",{configurable:!0,writable:!0,value:x})}catch{try{e.requestAnimationFrame=b,e.cancelAnimationFrame=x}catch{}}let y=w=>{let v=e,k=v[w];if(typeof k!="function"||k.__ucBgWrapped)return;let E=function(...O){let S=new k(...O);try{if(S&&typeof S.addEventListener=="function"&&typeof S.resume=="function"){let C=0;S.addEventListener("statechange",()=>{if(S.state==="suspended"){let T=Date.now();if(T-C>=200){C=T;try{let L=S.resume();L&&typeof L.catch=="function"&&L.catch(()=>{})}catch{}}}})}}catch{}return S};E.prototype=k.prototype;try{Object.setPrototypeOf(E,k)}catch{}E.__ucBgWrapped=!0,v[w]=E};return y("AudioContext"),y("webkitAudioContext"),t}function Le(s,e){let t=Bt(s)??Bt(Pe());t?.__ucBgGuard&&(t.__ucBgGuard.allowEvents=!!e)}function ep(s){if(!s||typeof s!="object")return null;let e=s;return typeof e.duration!="number"||typeof e.getChannelData!="function"?null:e}function dr(s){let e=Bt(s);if(!e)return null;if(e.__ucRec)return e.__ucRec;let t=e.navigator,n=t.mediaDevices;if(!n){let f={};try{Object.defineProperty(t,"mediaDevices",{configurable:!0,value:f})}catch{try{t.mediaDevices=f}catch{return null}}n=t.mediaDevices??f}let r=typeof n.getUserMedia=="function"?n.getUserMedia.bind(n):null,i=typeof n.getDisplayMedia=="function"?n.getDisplayMedia.bind(n):null,o=globalThis.exportFunction,a=f=>{if(typeof o!="function")return f;try{return o(f,e)}catch{return f}},l=(f,g)=>{if(typeof o=="function")try{o(g,n,{defineAs:f});return}catch(m){try{console.warn(`[UnipusAI-Helper] exportFunction(${f}) 失败，回退直接赋值:`,m instanceof Error?m.message:String(m))}catch{}}try{n[f]=g}catch{}},u=async f=>{let g=f instanceof Uint8Array?f:new Uint8Array(f),m=c.ctxOf(),_=e.Uint8Array??Uint8Array,b=new _(g.byteLength);b.set(g);let x=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);return await new Promise((y,w)=>{let v=!1,k=setTimeout(()=>{v||(v=!0,w(new Error("音频解码超时")))},15e3),E=O=>{v||(v=!0,clearTimeout(k),y(O))},I=O=>{v||(v=!0,clearTimeout(k),w(O))};try{let O=m.decodeAudioData(x);if(O&&typeof O.then=="function"){O.then(E,I);return}}catch{}try{let O=a(E),S=a(I),C=m.decodeAudioData(x,O,S);C&&typeof C.then=="function"&&C.then(E,I)}catch(O){I(O)}})},c={armed:!1,buf:null,ctx:null,pad:.8,calls:0,dur:0,srcDur:0,maxDur:0,rolePlayQueue:[],ctxOf(){if(c.ctx){try{c.ctx.resume()}catch{}return c.ctx}let f=e,g=f.AudioContext??f.webkitAudioContext;if(typeof g!="function")throw new Error("AudioContext 不可用");let m=new g;c.ctx=m;try{m.resume()}catch{}return m},stream(){let f=c.ctxOf(),g=c.rolePlayQueue.length>0?c.rolePlayQueue.shift()??null:c.buf;if(!g)return f.createMediaStreamDestination().stream;let m=Number(c.pad)||0,_=g.sampleRate,b=g.length,x=c.maxDur>0?Math.round(c.maxDur*_):0;x>0&&b>x&&(b=x);let y=Math.round(m*_),w=b+y,v=Math.max(1,g.numberOfChannels||1),k=f.createBuffer(v,Math.max(1,w),_),E=Math.min(Math.round(.25*_),Math.floor(b/4));for(let S=0;S<v;S+=1){let C=g.getChannelData(Math.min(S,g.numberOfChannels-1)),T=k.getChannelData(S);T.set(C.subarray(0,b),y);for(let L=0;L<E;L+=1)T[w-1-L]*=L/E}let I=f.createBufferSource();I.buffer=k;let O=f.createMediaStreamDestination();return I.connect(O),I.start(),c.calls+=1,c.dur=k.duration,O.stream},async loadAudioBytes(f,g=.8,m=0){let _=typeof g=="number"?g:.8,b=typeof m=="number"?m:0;c.pad=_,c.maxDur=b;let x=f instanceof Uint8Array?f:new Uint8Array(f);if(!x.byteLength)return{ok:!0,dur:c.dur,srcDur:c.srcDur,pad:_,maxDur:b,reused:!0};try{let y=await u(x);c.buf=y,c.srcDur=y.duration;let w=b>0?Math.min(y.duration,b):y.duration;return c.dur=w+_,{ok:!0,dur:c.dur,srcDur:c.srcDur,sr:y.sampleRate,pad:_,maxDur:b}}catch(y){return{ok:!1,error:y instanceof Error?y.message:String(y)}}},async decodeAudioBytes(f){try{let g=f instanceof Uint8Array?f:new Uint8Array(f);return g.byteLength?await u(g):null}catch{return null}},arm(f){return c.armed=!!f,c.getState()},pushRolePlayBuffers(f){for(let g of f??[]){let m=ep(g);m&&c.rolePlayQueue.push(m)}return c.getState()},clearRolePlayQueue(){return c.rolePlayQueue.length=0,c.getState()},getState(){return{armed:c.armed,hasBuffer:!!c.buf,calls:c.calls,dur:c.dur,srcDur:c.srcDur,pad:c.pad,maxDur:c.maxDur,queued:c.rolePlayQueue.length}}},d=e.Promise??Promise;return l("getUserMedia",function(...g){if(c.armed&&(c.buf||c.rolePlayQueue.length>0))try{return d.resolve(c.stream())}catch(m){return d.reject(m)}return r?r(...g):d.reject(new Error("getUserMedia is not available"))}),l("getDisplayMedia",function(...g){if(c.armed)try{return d.resolve(c.ctxOf().createMediaStreamDestination().stream)}catch(m){return d.reject(m)}return i?i(...g):d.reject(new Error("getDisplayMedia is not available"))}),e.__ucRec=c,c}function Qa(s,e,t,n){let r=String(e??""),i=String(n??"");if(t>=400){s.lastError=`HTTP ${t}`,s.gradingPending=!1,s.submitSucceeded=!1;return}if(/\/submit(?:[/?#]|$)/i.test(r))try{let o=JSON.parse(i),a=Number(o.code);if(o.code!==void 0&&Number.isFinite(a)){let l=a===0||a===200&&o.success!==!1;(a===600001||a===600002)&&(s.rateLimitCode=a),s.gradingPending=!1,s.submitSucceeded=l,s.lastError=l?"":`提交失败（${a}）：${String(o.msg??o.message??"平台拒绝提交").slice(0,160)}`;return}if(o.success===!0){s.gradingPending=!1,s.submitSucceeded=!0,s.lastError="";return}}catch{}if(/icorrectId/i.test(i)||/\\?"GradeStatus\\?"\s*:\s*0/.test(i)){s.gradingPending=!0;return}if(/\\?"GradeStatus\\?"\s*:\s*1/.test(i)){s.gradingPending=!1;return}/\/grade\/content/i.test(r)&&/"code"\s*:\s*10/.test(i)&&(s.gradingPending=!0)}function tp(s){let e=Bt(s);if(!e)return null;if(e.__unipusSubmitMonitor)return e.__unipusSubmitMonitor.reset(),e.__unipusSubmitMonitor;let t=0,n={reqCount:0,inFlight:0,gradingPending:!1,submitSucceeded:!1,lastError:"",reset(){t+=1,n.rateLimitCode=void 0,n.reqCount=0,n.inFlight=0,n.gradingPending=!1,n.submitSucceeded=!1,n.lastError=""}};e.__unipusSubmitMonitor=n;let r=o=>Xd.test(String(o??""));if(typeof e.fetch=="function"){let o=e.fetch,a=function(...u){let c=u[0],d=String(c&&typeof c=="object"&&"url"in c?c.url:c??"");if(!r(d))return o.apply(this,u);n.reqCount+=1,n.inFlight+=1;let p=t,h=()=>{p===t&&(n.inFlight=Math.max(0,n.inFlight-1))};return o.apply(this,u).then(f=>{try{f.clone().text().then(g=>{p===t&&Qa(n,d,f.status,g)}).catch(()=>{}).finally(h)}catch{h()}return f},f=>{throw h(),p===t&&(n.lastError=String(f?.message??f??"fetch error").slice(0,80)),f})};try{e.fetch=a}catch{}}let i=e.XMLHttpRequest;if(i&&i.prototype){let o=i.prototype,a=o.open,l=o.send;o.open=function(c,d,p,h,f){return this.__unipusHookUrl=String(d??""),a.call(this,c,d,p??!0,h,f)},o.send=function(c){let d=this.__unipusHookUrl??"";if(r(d)){n.reqCount+=1,n.inFlight+=1;let p=t;this.addEventListener("loadend",()=>{if(p!==t)return;n.inFlight=Math.max(0,n.inFlight-1);let h="";try{h=typeof this.responseText=="string"?this.responseText:""}catch{h=""}Qa(n,d,this.status,h)})}return l.call(this,c??null)},e.__unipusSubmitHookInstalled=!0}return n.reset(),n}var np=new Set(["我知道了","知道了","确定"]);function un(s){return Q(s).replace(/\s+/g,"")}function cr(s,e){if(!F(s,e))return!1;try{return s.click(),!0}catch{return!1}}function rp(s,e){let t=0,n=s.querySelectorAll('.ipublish-modal, [role="dialog"], [class*="modal"], [class*="dialog"]');for(let r of n){if(!F(r,e)||!un(r).includes("单元学习规则"))continue;let i=r.querySelectorAll('button, [role="button"], [class*="btn"], a, span, div');for(let o of i)if(F(o,e)&&!o.disabled&&np.has(un(o))){cr(o,e)&&(t+=1);break}if(t)break}return t}var sp=".ant-modal-confirm-btns .ant-btn-primary",ip=/提交|交卷|重做|重新作答|重新答题|放弃|离开|确定要|字数不足|未作答|没有作答/,op=/提交成功|已提交|本次提交得分不计入|得分不计入学习成绩/,Ya=/由于你长时间未操作\s*，?\s*请点确定继续使用|长时间未操作.*确定|学习时长已暂停/,ap=/学习|浏览|播放|停留|继续使用|规则/,lp=/^(我知道了|确定|确认|继续学习)$/,up='.ant-modal, [role="dialog"], .know-box, .session-dialog',cp='button, [role="button"], .iKnow, a.btn, .btn, a',dp='.ant-spin-spinning, .el-loading-mask, [class*="loading-mask"]';function Ri(s){let e=s.closest('.ant-modal-confirm, .ant-modal, [role="dialog"], .know-box, .session-dialog');if(!e)return!1;let t=un(e);return op.test(t)&&!/重新|重做|放弃|离开/.test(t)?!1:ip.test(t)}function Pi(s){let e=s??(typeof document<"u"?document:null);if(!e)return 0;let t=e.defaultView??null;for(let n of e.querySelectorAll('button, [role="button"], a.btn, .btn, a')){if(!F(n,t)||un(n)!=="确定"||Ri(n))continue;let r=n.parentElement;for(;r&&r!==e.body;){if(Ya.test(un(r))&&F(r,t)){if(cr(n,t))return 1;break}r=r.parentElement}}for(let n of[".know-box .iKnow",sp,".system-info-cloud-ok-button"])for(let r of e.querySelectorAll(n))if(F(r,t)&&!Ri(r)&&cr(r,t))return 1;return rp(e,t)?1:0}var Ii=!1;function pp(s,e){for(let t of s.querySelectorAll(cp))if(lp.test(un(t))&&F(t,e))return t;return null}function hp(s,e){try{e&&(s.muted=!0)}catch{}if(!(!s.paused||s.ended))try{let t=s.play();t&&typeof t.catch=="function"&&t.catch(()=>{try{s.muted=!0;let n=s.play();n&&typeof n.catch=="function"&&n.catch(()=>{})}catch{}})}catch{try{s.muted=!0}catch{}}}function fp(s){try{let e=s.defaultView??null,t=s.body;if(!t)return;try{let o=e?.MouseEvent??(typeof MouseEvent<"u"?MouseEvent:null);o?t.dispatchEvent(new o("mousemove",{bubbles:!0,clientX:120,clientY:160})):t.dispatchEvent(new Event("mousemove",{bubbles:!0}))}catch{t.dispatchEvent(new Event("mousemove",{bubbles:!0}))}let n=s.scrollingElement??s.documentElement,r=Number(n?.scrollHeight??0),i=Number(e?.innerHeight??0);r>i+4&&e&&typeof e.scrollBy=="function"&&(Ii=!Ii,e.scrollBy(0,Ii?48:-48))}catch{}}function Li(s,e={}){if(!s?.body||s.readyState==="loading")return"waiting";let t=s.defaultView??null;for(let n of s.querySelectorAll(dp))if(F(n,t))return"waiting";for(let n of s.querySelectorAll(up)){if(!F(n,t))continue;let r=un(n),i=pp(n,t),o=Ri(i??n);if(i&&Ya.test(r)&&!o){cr(i,t);continue}if(o)return"confirm";i&&ap.test(r)&&cr(i,t)}for(let n of s.querySelectorAll("video, audio")){let r=n,i=n.tagName==="AUDIO"&&!!(r.currentSrc||r.src||n.querySelector("source[src]"));if(!(!F(n,t)&&!i)){hp(r,e.muteMedia===!0);break}}return e.keepAlive===!0&&fp(s),"ready"}function gp(s,e=1500){let t=Bt(s);if(!t)return()=>{};let n=t.__unipusPopupWatcherStop;if(typeof n=="function")return n;let r=Math.max(100,Math.trunc(e||1500)),i=!1,o=()=>{let c=[],d=h=>{if(h)try{let f=h.document;f&&!c.includes(f)&&c.push(f)}catch{}};d(t);let p=[];try{p=Array.from(t.frames??[])}catch{p=[]}for(let h of p)d(h);return c},a=()=>{if(!i)for(let c of o())try{if(Pi(c)>0)break}catch{}};a();let l=setInterval(a,r),u=()=>{i||(i=!0,clearInterval(l),t.__unipusPopupWatcherStop===u&&(t.__unipusPopupWatcherStop=null))};return t.__unipusPopupWatcherStop=u,u}function Za(s){let e=Bt(s);if(!e)return{installed:!1,win:null,stop:()=>{}};if(e.__unipusBootstrapped)return{installed:!1,win:e,stop:()=>e?.__unipusBootstrapStop?.()};Jd(e),dr(e),Ka(e),tp(e);let t=gp(e),n=()=>{t(),e&&(e.__unipusBootstrapStop=void 0)};return e.__unipusBootstrapStop=n,e.__unipusBootstrapped=!0,{installed:!0,win:e,stop:n}}function K(s){if(!s||typeof s!="object")return"";let e=s.q_type;if(!e)return"";if(typeof e=="string")return e;if(typeof e=="object"&&e!==null){let t=e.name;if(typeof t=="string")return t}return String(e)}function me(s){if(!s)return 0;if(typeof s.answer_count=="number"&&Number.isFinite(s.answer_count))return Math.trunc(s.answer_count);let e=typeof s.blank_count=="number"?s.blank_count:0;return e?Math.trunc(e):Array.isArray(s.inputs)?s.inputs.length:0}function fs(s){let e=s?.banked_options??[];return e.length?e.filter(n=>{let r=String(n??"").trim();return r.includes(" ")||r.length>15}).length/e.length>.3:!1}var gs=new Set(["choice","true_false","fill","dropdown","sorting","link_match","text"]);var nt="(?:My voice文字作答|简答题|选词/选择填空|填空题|答案|选词填空|翻译|Answer)",cn="(?:空\\s*)?\\d+\\s*(?:\\.(?!\\d)|:(?!\\d)|[、：\\)\\]])|Blank\\s*\\d+\\s*(?:\\.(?!\\d)|:(?!\\d)|[、：\\)\\]])",Xa=/[（(]\s*([\u4e00-\u9fa5][^（）()]{0,40}?)\s*[）)]/g,mp=/[\u4e00-\u9fa5]/,_p=/expressions?\s+given\s+below|fill\s+in\s+the\s+blanks\s+with\s+the\s+expressions/i,bp=/change\s+the\s+form/i,yp=/each\s+expression|expressions?\s+can\s+be\s+used/i,Oi=["【短语变形填空】请输出按句子语法变形后的完整表达，不要照抄词库原形。","1. 不规则动词整体变化：dig up→dug up、take up→took up、come to the rescue→came to the rescue。","2. 空格若缺助动词或 be 动词，要一并写进空里：will get away from、are equipped with（be 随主语变位）。","3. take ... for granted 的 ... 要换成句子需要的宾语；put one's feet up 的 one's 要按主语换成 their / his / her。","4. 词库里每个表达恰好用一次：不要重复、不要漏用；先通读全部句子做全局分配，再逐空给答案。","5. 每个空可以包含多个单词，答案里不要带括号注释、词形解释或其它说明。","6. 只有空位在句首时首字母才大写：At the heart of / Early on / In the course of；句中一律保持小写：distinguish / come up with / wrestled with / rather than / refrain from。平台大小写也计分。"],wp=new Set(["a","an","the","and","or","of","to","in","on","at","for","with","by","as","is","are","was","were","be","been","being","that","this","these","those","it","its","their","his","her","our","your","my","from","into","about","than","then","so","but","if","when","while","can","will","would","should","could","may","might","must","have","has","had","do","does","did","not","no","more","most","very","also","such","which","who","whom","whose","there","here","we","you","they","he","she","i","per","all","any","some","each","every","both","other","same","own"]);function nl(s){return`(?:(?:空\\s*)?${s}\\s*(?:\\.(?!\\d)|:(?!\\d)|[、：\\)\\]])|Blank\\s*${s}\\s*(?:\\.(?!\\d)|:(?!\\d)|[、：\\)\\]]))`}var xp=["para","paragraph","section","chapter","line","fig","figure","table","page","step","unit","column","appendix","exhibit"],Ft=`(?<!\\b(?:${xp.map(s=>s.split("").map(e=>`[${e.toLowerCase()}${e.toUpperCase()}]`).join("")).join("|")})\\.?\\s)`;function rl(s){let e=new RegExp(`(?<!^)(?<![$\\w])\\s+${Ft}((?:${nt}\\s*[：:]\\s*)?(?:${cn}))`,"gi");return String(s??"").trim().replace(e,`
$1`)}function Fn(s){let e=String(s??"").trim();return e=e.replace(new RegExp(`^${nt}\\s*[：:]\\s*`,"i"),""),e=e.replace(new RegExp(`^(?:${cn})\\s*`,"i"),""),e=e.replace(new RegExp(`\\s*${nt}\\s*[：:]\\s*$`,"i"),""),e.trim()}function Ge(s,e){let t=rl(s),n=`(?:${nt}\\s*[：:]\\s*${Ft})?`,r=nl(e),i=`(?<![$\\w])(?:${nt}\\s*[：:]\\s*)?${Ft}(?:${cn})`,a=new RegExp(`(?<![$\\w])${Ft}${n}${r}\\s*(.+?)(?=\\s*${i}\\s*|$)`,"s").exec(t);if(a)return Fn(a[1]);let l=t.split(`
`).map(d=>d.trim()).filter(Boolean),u=new RegExp(`^(?:${nt}\\s*[：:]\\s*)?(?:${cn})\\s*`,"i"),c=new RegExp(`^(?:${nt}\\s*[：:]\\s*)?${r}`,"i");for(let d of l){let p=d.replace(u,"").trim();if(p&&!/^\d/.test(p)&&c.test(d))return Fn(p)}return""}function Sp(s,e){let t=String(s??"").trim().replace(new RegExp(`^${nt}\\s*[：:]\\s*`,"i"),""),n=(c,d=!1)=>{if(!c.length)return[];let p=new Map,h=0;for(let g=1;g<=e;g+=1){let m=c.find(_=>_.number===g&&_.start>=h);if(!m)return[];p.set(g,m),h=m.end}if(d&&![...p.values()].some(g=>g.unambiguous))return[];let f=[];for(let g=1;g<=e;g+=1){let _=p.get(g).end,b=g<e?p.get(g+1).start:t.length,x=t.slice(_,b).trim().replace(/[\s,，;；]+$/,"");if(!x)return[];f.push(x)}return f},r=new RegExp(`(?<![\\d.])(?:(?:空|Blank)\\s*)?${Ft}(\\d{1,2})\\s*(?:\\.(?!\\d)|\\.(?=\\d+\\.\\d)|:(?!\\d)|[、：)\\]])`,"gi"),i=[],o;for(;(o=r.exec(t))!==null;)i.push({number:Number(o[1]),start:o.index,end:o.index+o[0].length,unambiguous:!0});let a=n(i);if(a.length)return a;let l=/^[ \t]*(?:(?:空|Blank)\s*)?(\d{1,2})\s*(?:\.(?!\d)|\.(?=\d)|:(?!\d)|[、：)\]])/gim,u=[];for(;(o=l.exec(t))!==null;){let c=o.index+o[0].length,d=t.slice(c),p=o[0].trimEnd().endsWith(".")&&/^\d/.test(d)&&!/^\d+\.\d/.test(d);u.push({number:Number(o[1]),start:o.index,end:c,unambiguous:!p})}return n(u,!0)}function $e(s,e){let t=new Array(Math.max(0,e)).fill("");if(e<=0)return t;let n=rl(s);n=n.replace(new RegExp(`^${nt}\\s*[：:]\\s*`,"i"),"").trim();let r=Sp(n,e);if(r.length)return r;let i=`(?:${nt}\\s*[：:]\\s*)?`,o=`(?<![$\\w])(?:${nt}\\s*[：:]\\s*)?${Ft}(?:${cn})`,a=!1;for(let d=1;d<=e;d+=1){let p=nl(d),f=new RegExp(`${i}${Ft}${p}\\s*(.*?)(?=\\s*${o}\\s*|$)`,"s").exec(n);f&&(t[d-1]=Fn(f[1]).replace(/\n/g," "),a=!0)}if(a)return t;let l=n.split(`
`).map(d=>d.trim()).filter(Boolean),u=new RegExp(`^(?:${nt}\\s*[：:]\\s*)?(?:${cn})\\s*`,"i"),c=[];for(let d of l){let p=d.replace(u,"").trim();p&&!/^\d+$/.test(p)&&c.push(Fn(p))}return c.slice(0,e).forEach((d,p)=>{t[p]=d}),t}var Ja=/(?:^|[\s,;，；])(?:空\s*)?(\d{1,2})\s*(?:\.(?!\d)|\.(?=\d+\.\d)|:(?!\d)|[、：)）])/g;function el(s,e){let t=0,n=s.length;for(;t<n&&e.includes(s[t]);)t+=1;for(;n>t&&e.includes(s[n-1]);)n-=1;return s.slice(t,n)}function pr(s){let e=new Map,t=String(s??"");if(!t.trim())return e;let n=[],r;for(Ja.lastIndex=0;(r=Ja.exec(t))!==null;)n.push({number:Number(r[1]),start:r.index,end:r.index+r[0].length});for(let i=0;i<n.length;i+=1){let o=i+1<n.length?n[i+1].start:t.length,a=el(t.slice(n[i].end,o).trim()," .,;，。；");a&&!e.has(n[i].number)&&e.set(n[i].number,a)}if(!e.size)for(let i of t.split(/\r?\n/)){let o=el(i.replace(/^\s*(?:空\s*)?\d{1,2}\s*(?:\.(?!\d)|:(?!\d)|[、：)）])\s*/,"").trim()," .,;，。；");o&&e.set(e.size+1,o)}return e}function Ut(s,e){let t=String(s??"").replace(/^\s*(?:单选题|多选题)\s*[：:]\s*/,"");if(t=Fn(t).replace(/[.。]+$/g,"").toUpperCase(),!/^[A-Z][A-Z\s,，、/;&+]*$/.test(t))return[];let n=[...new Set(t.match(/[A-Z]/g)??[])],r=new Set(e.map(i=>String(i).toUpperCase()));return kp(n,r)?n:[]}function kp(s,e){return s.every(t=>e.has(t))}function hr(s,e){let t=String(s??"").trim();if(!t)return[];let n=Ai(t.toLowerCase()),r=[];for(let i of e.options??[]){let o=String(i.text??"").trim().toLowerCase();if(o.length<6)continue;o=Ai(o);let a=o.slice(0,40);a&&n.includes(a)&&r.push(String(i.letter).toUpperCase())}return[...new Set(r)]}function Un(s,e){let t=e.filter(Boolean).map(u=>String(u).toUpperCase()),n=new Set(t);if(!t.length)return[];let r=String(s??"").toUpperCase(),i=/^\s*\d+\s*[.、:：)\]]\s*([A-Z][A-Z\s,，、;；>→-]*)\s*$/.exec(r);i&&(r=i[1]);let o=[...r.matchAll(/\d+\s*[.、)\]]\s*([A-Z])\b/g)].map(u=>u[1]),a=o.length?o:[...r.matchAll(/\b([A-Z])\b/g)].map(u=>u[1]);if(a.length<t.length)for(let u of r.matchAll(/[A-Z]+/g)){let c=[...u[0]].filter(d=>n.has(d));if(c.length>=t.length){a=c;break}}let l=[];for(let u of a){let c=u.toUpperCase();n.has(c)&&!l.includes(c)&&l.push(c)}return l.length===t.length?l:[]}function sl(s,e,t){let n=String(s??""),r=new Set((t.length?t:[..."ABCDEFGH"]).map(u=>String(u).toUpperCase()).filter(u=>u.trim())),i=new Map,o=/(?:^|[\s,;，；、])(\d{1,2})\s*[.、:：)）=\-]\s*([A-Za-z])(?=$|[\s,.;:：，；、)）\]\n（(])/g;for(let u of n.matchAll(o)){let c=Number(u[1])-1,d=u[2],p=d.toUpperCase();if(c<0||c>=e||!r.has(p))continue;let h=n.slice((u.index??0)+u[0].length,(u.index??0)+u[0].length+24);d==="a"&&/^[ \t]+[a-z]{2,}/.test(h)||i.has(c)||i.set(c,p)}if(i.size)return Array.from({length:e},(u,c)=>i.get(c)??"");let a=[];for(let u of n.split(/\r?\n/)){let c=u.trim().replace(/^(?:答案|参考答案|Answer|Answers|Result)\s*[：:]\s*/i,"").trim();if(c){if(/^[A-Z]{2,}$/.test(c)&&[...c].every(d=>r.has(d))){a.push(...c);continue}if(/^[a-z]{2,}$/.test(c)&&c.length===e&&[...c].every(d=>r.has(d.toUpperCase()))){a.push(...c.toUpperCase());continue}if(!/[A-Za-z]{2,}/.test(c))for(let d of c.matchAll(/(?<![A-Za-z])([A-Za-z])(?![A-Za-z])/g)){let p=d[1].toUpperCase();r.has(p)&&a.push(p)}}}let l=a.length>=e?a.slice(0,e):a;return l.length?l:[]}function ms(s,e,t){let n=String(s??"").toUpperCase(),r=new Set(t.map(l=>String(l).toUpperCase())),i=new Map,o=/(?:^|[\s,;，；])(\d{1,2})\s*[.、:：)）=\-]?\s*([A-Z])(?![A-Z])/g;for(let l of n.matchAll(o)){let u=Number(l[1])-1,c=l[2];u>=0&&u<e&&r.has(c)&&!i.has(u)&&i.set(u,c)}return i.size?Array.from({length:e},(l,u)=>i.get(u)??""):[...n.matchAll(/(?<![A-Z])([A-Z])(?![A-Z])/g)].map(l=>l[1]).filter(l=>r.has(l)).concat(new Array(e).fill("")).slice(0,e)}function Hn(s,e,t){let n=[],r=new Set;for(let i of String(s??"").matchAll(/(\d+)\s*[.\-:：)）]?\s*([A-Za-z])/g)){let o=Number(i[1])-1,a=i[2].toUpperCase().charCodeAt(0)-65;o>=0&&o<e&&a>=0&&a<t&&(r.has(o)||(r.add(o),n.push([o,i[2].toUpperCase()])))}return n}function dn(s,e){let t=String(s??""),n=Ge(t,e);if(n)return n;if(new RegExp(`${Ft}(?:${cn})`,"i").test(t))return"";let r=t.split(`
`).map(i=>i.trim()).filter(Boolean);return e>=1&&e<=r.length?r[e-1]:""}function rt(s){let e=String(s??"").trim();return e=e.replace(/^(My voice文字作答|简答题|答案|Answer)[：:]\s*/i,""),e=e.replace(/^\d+\s*(?:\.(?!\d)|[、)\]])\s*/,""),e.trim()}function il(s,e){let t=String(s??"").replace(/\s+/g," ").trim();if(t.length<=e)return t;let n=t.slice(0,e).replace(/\s+$/,""),r=Math.max(n.lastIndexOf("."),n.lastIndexOf("!"),n.lastIndexOf("?"));return r>=e*.6?n.slice(0,r+1):n}function pn(s,e){let t=String(e??"").trim(),n=String(s??"").trim();return!t||!n?t:t.length>n.length&&t.slice(0,n.length).toLowerCase()===n.toLowerCase()?t.slice(n.length).replace(/^\s+/,""):t}function qn(s){let e=String(s??"").trim();return!e||e.length>5||wp.has(e.toLowerCase())?!1:/^[A-Za-z][A-Za-z'\-]*$/.test(e)}function tl(s){return Xa.lastIndex=0,[...String(s??"").matchAll(Xa)].map(e=>e[1].trim()).filter(Boolean)}function Di(s){let t=(s?.inputs??[]).length;if(t<=0)return[];let n=[];for(let i of(s?.banked_blanks??[]).slice(0,t)){let o=`${String(i.right_context??"")} ${String(i.context??"")}`,a=tl(o);n.push(a[0]??"")}if(n.length===t&&n.every(Boolean))return n;let r=tl(s?.text??"");return r.length===t?r:[]}function hn(s){let e=`${s?.directions??""}
${s?.text??""}`;return _p.test(e)?!0:bp.test(e)&&yp.test(e)}function Ni(s,e,t,n=!0){if(!s||!e?.length)return null;let r=s.toLowerCase().trim();if(!r)return null;let i=e.filter(o=>typeof o=="string"&&o.trim()!=="");if(!i.length)return null;for(let o of i)if(o.toLowerCase().trim()===r)return n?o:s;if(t){for(let o of i){let a=o.toLowerCase().trim();if(a.includes("...")||a.includes("…")||a.includes("_")){let l=a.split(/\.\.\.|…|_/).map(u=>u.trim()).filter(Boolean);for(let u of l)if(u.length>=2&&(r.startsWith(u.slice(0,3))||u.startsWith(r.slice(0,3))))return s;continue}if(r.length>=4&&a.includes(r)){if(!n)continue;return o}if(a&&r.includes(a))return s}return null}for(let o of i){let a=o.toLowerCase().trim();if(!(a.length<2)){if(r.startsWith(a.slice(0,3))){let l=a.slice(0,-1);if([`${a}s`,`${a}es`,`${a}d`,`${a}ed`,`${a}ing`,`${l}ies`,`${l}ied`,`${l}ing`,`${a}${a.slice(-1)}ed`,`${a}${a.slice(-1)}ing`].includes(r))return s}if(r.length>=2&&a.startsWith(r.slice(0,3))&&[`${r}s`,`${r}es`,`${r}d`,`${r}ed`,`${r}ing`].includes(a))return o}}return null}var vp={go:"going",have:"having",get:"getting",meet:"meeting",visit:"visiting",watch:"watching",see:"seeing",start:"starting"};function Tp(s){let e=s.trim().toLowerCase();return/\b(?:i'm|we're|you're|they're|he's|she's|is|are|am)\s*$/.test(e)}function Ep(s){let e=/^([A-Za-z]+)\b(.*)$/.exec(s.trim());if(!e)return s;let t=e[1],n=e[2],r=t.toLowerCase();if(r.endsWith("ing"))return s;let i=vp[r];return i?(/^[A-Z]/.test(t)?i.charAt(0).toUpperCase()+i.slice(1):i)+n:s}function ol(s,e){let t=Fn(e).replace(/\s+/g," ").trim(),n=String(s?.left_context??"").toLowerCase(),r=String(s?.right_context??"").toLowerCase(),i=/\b(to|for|at|in|on)\s*$/.exec(n);if(i&&(t=t.replace(new RegExp(`^${i[1]}\\s+`,"i"),"").trim()),(r.startsWith("at ")||r.startsWith("at the "))&&(t=t.replace(/\s+at\s+.+$/i,"").trim()),(r.startsWith("in ")||r.startsWith("in the "))&&(t=t.replace(/\s+in\s+.+$/i,"").trim()),t.split(/\s+/).filter(Boolean).length>8)for(let o of["at","in","to","and"]){let a=new RegExp(`\\s+${o}\\s+`,"i").exec(t);if(a){t=t.slice(0,a.index).trim();break}}return Tp(n)&&(t=Ep(t)),t}function Ht(s){let e=String(s??"").trim();return e=e.replace(/^```[a-zA-Z]*\s*|\s*```$/g,"").trim(),e=e.replace(/^(口语稿|参考答案|Answer|Script)\s*[:：]\s*/i,""),e=e.replace(/[*_`#>]+/g," "),e.replace(/\s+/g," ").trim()}function al(s,e=""){let t=String(s??""),n=String(e??""),r=/into\s+english|(?:翻?译[成为]|汉译|中译)英[文语]?/i.test(n),i=/into\s+chinese|(?:翻?译[成为]|英译)[中汉][文语]?/i.test(n);return r&&!i?"en":i&&!r?"zh":/(?:翻?译[成为]|汉译|中译)英[文语]?/.test(t)?"en":/(?:翻?译[成为]|英译)[中汉][文语]?/.test(t)?"zh":/translat|翻译/i.test(n)?mp.test(t)?"generic":"zh":""}function $i(s,e){return e.map((t,n)=>{let r=`(${n+1})`,i=String(s??"").indexOf(r);if(i<0)return t;let o=i===0;if(!o){let a=String(s??"").slice(0,i).replace(/\s+$/,"");o=!a||".!?;:。！？；：".includes(a[a.length-1])}return o&&t&&/^\p{L}$/u.test(t[0])?t[0].toUpperCase()+t.slice(1):t})}var Ap=new Set(["SINGLE_CHOICE","LISTENING_CHOICE","VIDEO_CHOICE","VOCABULARY_TEST","MULTIPLE_CHOICE","TRUE_FALSE","SORTING","MATCHING","PARAGRAPH_MATCH","LINK_MATCH","DROPDOWN_SELECT","BANKED_CLOZE","FILL_IN","LISTENING_FILL_IN"]),Cp=/^\s*(\d+(?:\.\d+)?)\s*%?\s*(?:[-~–—]\s*(\d+(?:\.\d+)?)\s*%?)?\s*$/,Hi=class{next(){return Math.random()}pick(e){return e[Math.floor(this.next()*e.length)]}sampleRange(e,t){let n=Array.from({length:Math.max(0,e)},(i,o)=>o),r=De(St(t),0,n.length);for(let i=0;i<r;i+=1){let o=i+Math.floor(this.next()*(n.length-i));[n[i],n[o]]=[n[o],n[i]]}return n.slice(0,r)}},qi=new Hi;function fn(s){let e=_e(s,2);return Number.isInteger(e)?String(St(e)):Da(e)}function mn(s){if(s==null)return[100,100,"100"];if(typeof s=="string"&&!s.trim())return[100,100,"100"];if(typeof s=="boolean")throw new Error("目标正确率必须是 0–100 的数值或区间（如 85 或 80-90）");if(typeof s=="number"){if(!Number.isFinite(s)||s<0||s>100)throw new Error("目标正确率必须是 0–100 之间的数值");let l=_e(s,2);return[l,l,fn(l)]}let e=String(s).trim(),t=Cp.exec(e);if(!t)throw new Error("目标正确率必须是 0–100 的数值或区间（如 85 或 80-90）");let n=Number(t[1]),r=t[2]!==void 0?Number(t[2]):n;if(!Number.isFinite(n)||!Number.isFinite(r))throw new Error("目标正确率必须是 0–100 之间的数值");if(!(n>=0&&n<=r&&r<=100))throw new Error("目标正确率区间需满足 0 ≤ 下限 ≤ 上限 ≤ 100");let i=_e(n,2),o=_e(r,2),a=i===o?fn(i):`${fn(i)}-${fn(o)}`;return[i,o,a]}function _s(s,e,t){if(t.isRecordOrSubjective)return Number(t.recordScoreThreshold);let[n,r]=e;if(n>=100&&r>=100)return Number(s);let i=t.tolerance??10;return Math.min(Number(s),Math.max(0,n-i))}var Mp=/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\x00-\x08\x0b\x0c\x0e-\x1f\x7f]+/g;function _n(s){let e=String(s??"").replace(Mp,"").trim();if(!e)return"";let t=[...e.matchAll(/(?:^|\n)\s*(?:答案|Answer)\s*[：:]\s*(.+)/gi)];t.length&&(e=t[t.length-1][1].trim());let n=e.replace(/^(?:[\(\（]\s*\d+\s*[\)\）]|\d+\s*[.、:：)）\]])\s*/,"").trim(),r=n.replace(/\s+/g,""),i=n.toUpperCase(),o=/^(TRUE|FALSE|T|F)(?=$|[\s,.;:：，。、!！)）\]（(—\-])/.exec(i);if(o)return o[1]==="TRUE"||o[1]==="T"?"T":"F";if(/^(?:不|非|并非|未|没|没有|不是)\s*(?:完全)?\s*(?:正确|对|是|真)/.test(r)||/^(?:错误|错|否|×|不对|假)(?=$|[，。、；：,.;:!?！？)）\]（(—\-])/.test(r))return"F";if(/^(?:正确|对|是|√|真)(?=$|[，。、；：,.;:!?！？)）\]（(—\-])/.test(r))return"T";if(/(?:不|非|并非|未|没|没有|不是)\s*(?:完全)?\s*(?:正确|对|是|真)/.test(r)||r.includes("错误")||["错","否","×","不对","假","不是"].includes(r.replace(/[。.]+$/,""))||/\b(?:NOT\s*[-_]?\s*(?:TRUE|T)|ISN['’]?T\s+TRUE|UNTRUE|INCORRECT|FALSE)\b/.test(i))return"F";if(r.includes("正确")||["对","是","√","真"].includes(r.replace(/[。.]+$/,"")))return"T";let a=i.replace(/^[\d\s.、):：\]]+/,""),l=/(?<![A-Z])(TRUE|FALSE|T|F)(?![A-Z])/.exec(a);return l?l[1]==="TRUE"||l[1]==="T"?"T":"F":""}function Bi(s){return(s.options??[]).map((e,t)=>String(e.letter||String.fromCharCode(65+t)).toUpperCase())}function Fi(s){return s.map((e,t)=>e?`${t+1}.${e}`:"").filter(Boolean).join(" ")}function Ip(s,e,t){return ms(s,e,t)}function Rp(s,e){if(!e||!String(e).trim())return null;let t=K(s);if(!Ap.has(t)||s.is_evaluation)return null;if(["SINGLE_CHOICE","LISTENING_CHOICE","VIDEO_CHOICE","VOCABULARY_TEST"].includes(t)){let n=Bi(s);if(n.length<2)return null;let r=Ut(e,n);return r.length!==1?null:{kind:"single_choice",valid:n,current:r[0],perturbable:[0]}}if(t==="TRUE_FALSE"){let n=_n(e);return n!=="T"&&n!=="F"?null:{kind:"true_false",current:n,perturbable:[0]}}if(t==="MULTIPLE_CHOICE"){let n=Bi(s);if(n.length<2)return null;let r=Ut(e,n);return r.length?{kind:"multiple_choice",valid:n,current:r,perturbable:[0]}:null}if(t==="SORTING"){let n=Bi(s),r=Un(e,n);return r.length<2?null:{kind:"sorting",order:r,perturbable:[0]}}if(t==="MATCHING"||t==="PARAGRAPH_MATCH"){let n=s.inputs??[],r=s.banked_blanks??[],i=n.length||r.length;if(i<=0)return null;let o;if(t==="MATCHING"?(o=(s.options??[]).map(l=>String(l.letter??"").toUpperCase()).filter(Boolean),o.length||(o=(s.banked_options??[]).map(l=>String(l).toUpperCase())),o.length||(o=[..."ABCDEF"])):(o=(s.banked_options??[]).map(l=>String(l).toUpperCase()),o.length||(o=[..."ABCDEFGHIJKLMNO"])),o.length<2)return null;let a=Ip(e,i,o);return a.some(Boolean)?{kind:"letter_blanks",pool:o,values:a,perturbable:a.map((l,u)=>l?u:-1).filter(l=>l>=0)}:null}if(t==="LINK_MATCH"){let n=(s.link_items??[]).filter(a=>!!a&&typeof a=="object"),r=n.filter(a=>a.side==="right"),i=n.filter(a=>a.side==="left");if(r.length<1||i.length<2)return null;let o=Hn(e,r.length,i.length);return o.length?{kind:"link_match",pairs:o,option_count:i.length,perturbable:o.map((a,l)=>l)}:null}if(t==="DROPDOWN_SELECT"){let n=s.banked_blanks??[],r=n.length||me(s);if(r<=0)return null;let i=$e(e,r);if(i.length!==r||!i.some(Boolean))return null;let o=(s.banked_options??[]).map(u=>String(u).trim()).filter(Boolean),a=[],l=[];for(let u=0;u<r;u+=1){let c=n[u],d=c&&typeof c=="object"&&Array.isArray(c.options)?c.options.map(f=>String(f).trim()).filter(Boolean):[],p=d.length?d:o;a.push(p);let h=i[u].trim();h&&p.some(f=>f.toLowerCase()!==h.toLowerCase())&&l.push(u)}return l.length?{kind:"dropdown",values:i,pools:a,perturbable:l}:null}if(["BANKED_CLOZE","FILL_IN","LISTENING_FILL_IN"].includes(t)){let n=s.banked_blanks??[],r=t==="BANKED_CLOZE"&&n.length?n.length:me(s)||n.length;if(r<=0)return null;let i=$e(e,r);if(i.length!==r||!i.some(Boolean))return null;let o=Array.from({length:r},(u,c)=>{let d=n[c];return d&&typeof d=="object"?String(d.hint??"").trim():""}),a=(s.banked_options??[]).map(u=>String(u).trim()).filter(Boolean),l=i.map((u,c)=>u.trim()?c:-1).filter(u=>u>=0);return l.length?{kind:"text_blanks",values:i,hints:o,pool:a,perturbable:l}:null}return null}var gn=class s{low;high;rng;_debt=0;_log;constructor(e=100,t=100,n=qi,r=()=>{}){this.low=Number(e),this.high=Number(t),this.rng=n,this._log=r}static fromConfigValue(e,t){let[n,r]=mn(e);return new s(n,r,t??qi)}get enabled(){return this.low<100||this.high<100}get targetRange(){return[this.low,this.high]}get label(){return this.low===this.high?`${fn(this.low)}%`:`${fn(this.low)}–${fn(this.high)}%`}get debt(){return this._debt}reset(){this._debt=0}planWrongIndices(e,t={}){let n=St(e);if(!this.enabled||n<=0)return[new Set,1];let r=(this.low+(this.high-this.low)*this.rng.next())/100,i;if(t.enforceSubmitFloor){let a=St(_e(n*(1-r)));if(this.low>=60){let l=Math.floor(n*2/5);i=De(a,0,l)}else i=De(a,0,n)}else{let a=n*(1-r)+this._debt;i=De(St(_e(a)),0,n),this._debt=De(a-i,-1,1)}return[i>0?new Set(this.rng.sampleRange(n,i)):new Set,r]}applyToBlankList(e,t={}){let n=[...e];if(!this.enabled||!n.length)return[n,0];let r=n.map((d,p)=>String(d??"").trim()?p:-1).filter(d=>d>=0);if(!r.length)return[n,0];let[i,o]=this.planWrongIndices(r.length,{enforceSubmitFloor:t.enforceSubmitFloor});if(!i.size)return[n,0];let a=new Set([...i].map(d=>r[d])),l=(t.bankedOptions??[]).map(d=>String(d).trim()).filter(Boolean),u=[...n],c=0;for(let d of[...a].sort((p,h)=>p-h)){let p=t.hints&&d<t.hints.length?t.hints[d]:"",h=this.pickWrongBlankValue(u,d,p,l);h&&h.toLowerCase()!==n[d].trim().toLowerCase()&&(n[d]=h,c+=1)}return c&&this._log(`    正确率控制：目标 ${this.label}（抽样 ${Math.round(o*100)}%），本批 ${r.length} 空，刻意错答 ${c} 空`),[n,c]}applyToItems(e,t={}){let n=e.map(([,d])=>d);if(!this.enabled||!e.length)return[n,0];let r=[],i=[];e.forEach(([d,p],h)=>{let f=Rp(d,p);if(r.push(f),!!f)for(let g of f.perturbable)i.push({item_index:h,sub_index:g})});let o=i.length;if(o===0)return[n,0];let[a,l]=this.planWrongIndices(o,{enforceSubmitFloor:t.enforceSubmitFloor});if(!a.size)return[n,0];let u=new Map;for(let d of[...a].sort((p,h)=>p-h)){let p=i[d];if(!p)continue;let h=u.get(p.item_index)??[];h.push(p.sub_index),u.set(p.item_index,h)}let c=0;for(let[d,p]of u){let h=r[d];if(!h)continue;let[f,g]=this.applyItemPerturbation(h,p,{enforceSubmitFloor:!!t.enforceSubmitFloor,totalUnits:o,alreadyChanged:c});g>0&&f&&(n[d]=f,c+=g)}return c&&this._log(`    正确率控制：目标 ${this.label}（抽样 ${Math.round(l*100)}%），共 ${o} 项客观小题，刻意错答 ${c} 项`),[n,c]}applyItemPerturbation(e,t,n){switch(e.kind){case"single_choice":{let r=e.valid.filter(i=>i!==e.current);return r.length?[this.rng.pick(r),1]:["",0]}case"true_false":return[e.current==="T"?"F":"T",1];case"multiple_choice":{let r=[...e.current],i=e.valid.filter(l=>!r.includes(l)),o=[];if(r.length>=2){let l=this.rng.pick(r);o.push(r.filter(u=>u!==l))}if(i.length){let l=this.rng.pick(i);o.push([...r,l]),r.length===1&&o.push([l])}return o.length?[[...this.rng.pick(o)].sort().join(""),1]:["",0]}case"sorting":{let r=[...e.order],i=Math.min(r.length-2,Math.floor(this.rng.next()*(r.length-1)));return[r[i],r[i+1]]=[r[i+1],r[i]],[r.join(" "),1]}case"letter_blanks":{let r=[...e.values],i=0;for(let o of t){let a=e.pool.filter(l=>l!==r[o]);a.length&&(r[o]=this.rng.pick(a),i+=1)}return[Fi(r),i]}case"link_match":{let r=e.pairs.map(([u,c])=>[u,c]),i=Array.from({length:e.option_count},(u,c)=>String.fromCharCode(65+c)),o=new Set(r.map(([,u])=>u)),a=i.filter(u=>!o.has(u)),l=[...t];if(l.length>=2){let u=l.map(d=>r[d][1]),c=[...u.slice(1),u[0]];return l.forEach((d,p)=>{r[d]=[r[d][0],c[p]]}),[Ui(r),l.length]}if(l.length===1){let u=l[0];if(a.length)return r[u]=[r[u][0],this.rng.pick(a)],[Ui(r),1];if(r.length>=2){let c=n.enforceSubmitFloor&&this.low>=60?Math.floor(n.totalUnits*2/5):n.totalUnits;if(n.alreadyChanged+2<=c){let d=r.map((_,b)=>b).filter(_=>_!==u),p=this.rng.pick(d),[h,f]=r[u],[g,m]=r[p];return r[u]=[h,m],r[p]=[g,f],[Ui(r),2]}}}return["",0]}case"dropdown":{let r=[...e.values],i=0;for(let o of t){let a=e.pools[o].filter(l=>l.toLowerCase()!==r[o].trim().toLowerCase());a.length&&(r[o]=this.rng.pick(a),i+=1)}return[Fi(r),i]}case"text_blanks":{let r=[...e.values],i=[...r],o=0;for(let a of t){let l=this.pickWrongBlankValue(r,a,e.hints[a],e.pool);l&&l.toLowerCase()!==i[a].trim().toLowerCase()&&(i[a]=l,o+=1)}return[Fi(i),o]}default:return["",0]}}pickWrongBlankValue(e,t,n,r){return Pp(e,t,n,r,this.rng)}};function Pp(s,e,t,n,r=qi){let i=String(s[e]??"").trim();if(!i)return i;let o=String(t??"").trim().toLowerCase(),a=/\d/.test(i)&&!/[A-Za-z]/.test(i),l=d=>{let p=String(d??"").trim();if(!p||p.toLowerCase()===i.toLowerCase())return!1;let h=/\d/.test(p)&&!/[A-Za-z]/.test(p);return a!==h?!1:o?p.length>o.length&&p.toLowerCase().startsWith(o):!0},u=n.filter(l);if(u.length)return r.pick(u);let c=s.map((d,p)=>({value:String(d??"").trim(),position:p})).filter(({value:d,position:p})=>p!==e&&l(d)).map(({value:d})=>d);return c.length?r.pick(c):Lp(i,t,r)}function Ui(s){return s.map(([,e],t)=>`${t+1}.${e}`).join(" ")}function Lp(s,e,t){let n=String(s??"").trim();if(!n)return n;let r=String(e??"").trim(),i="",o=n;r&&n.length>r.length&&n.slice(0,r.length).toLowerCase()===r.toLowerCase()&&(i=n.slice(0,r.length),o=n.slice(r.length));let a=/\d+/.exec(o);if(a&&!/[A-Za-z]/.test(o)){let c=String(Number.parseInt(a[0],10)+1);return i+o.slice(0,a.index)+c+o.slice(a.index+a[0].length)}let l=[...o.matchAll(/[A-Za-z]+/g)];if(l.length){let c=l[0];for(let h of l)h[0].length>c[0].length&&(c=h);let d=c[0],p=Op(d,t);if(p.toLowerCase()!==d.toLowerCase())return i+o.slice(0,c.index)+p+o.slice(c.index+d.length)}let u=o.toLowerCase().endsWith("s")?"e":"s";return i+o+u}function Op(s,e){let t=String(s??"");if(t.length>=4){let n=[];for(let r=1;r<t.length-2;r+=1)t[r].toLowerCase()!==t[r+1].toLowerCase()&&n.push(r);if(n.length){let r=e.pick(n);return t.slice(0,r)+t[r+1]+t[r]+t.slice(r+2)}}if(t.length>=2){let n={a:"e",e:"a",i:"o",o:"i",u:"a"};for(let r=t.length-1;r>=0;r-=1){let i=t[r].toLowerCase();if(i in n){let o=n[i];return t[r]===t[r].toUpperCase()&&t[r]!==t[r].toLowerCase()&&(o=o.toUpperCase()),t.slice(0,r)+o+t.slice(r+1)}}return t[t.length-1].toLowerCase()!=="s"?t+(t===t.toUpperCase()?"S":"s"):t.slice(0,-1)}return t.toLowerCase()!=="e"?"e":"a"}var Dp=["off","follow_aloud","all"];function ys(s){if(s==null)return"off";if(typeof s=="boolean")return s?"all":"off";let e=String(s).trim().toLowerCase();if(!e)return"off";if(Dp.includes(e))return e;throw new Error("skip_record_mode 必须是 off、follow_aloud 或 all")}function Np(s){let e=K(s);return e==="RECORD"||e==="ORAL_ALOUD"}function bs(s){return s&&typeof s=="object"?s:{}}function $p(s){let e=s?.record_items;return Array.isArray(e)?e:[]}function Bp(s){let e=K(s);if(e==="ORAL_ALOUD")return!0;if(e!=="RECORD")return!1;let t=$p(s);if(t.length===0)return!1;let n=bs(t[0]);if(n.vocab||n.role_play)return!0;if(s?.speaking_intent)return s.speaking_intent==="read";let r=String(n.group_type??"").trim();if(r==="vocabulary_group")return!0;if(r==="oral_personal_state_group")return t.some(o=>String(bs(o).url??"").trim()!=="");let i=s?.needs_speech_script;return typeof i=="boolean"?!i:!t.some(o=>!String(bs(o).url??"").trim()&&!String(bs(o).text??"").trim())}function bn(s,e){let t=ys(e);return t==="off"||!Np(s)?!1:t==="all"?!0:Bp(s)}function ll(s,e){let t=ys(e);return t==="off"?!1:t==="all"||String(s??"").trim()==="vocabulary_group"?!0:null}var cl="unipus.config.v1",q={api_key:"",base_url:"",model:"",max_tokens:32768,temperature:.3,record_score_threshold:70,score_threshold:80,target_accuracy:"100",skip_record_mode:"off",token_full:"",debug_mode:!1,screenshot:!1,answer_api_enabled:!0,answer_api_cache:!0,answer_api_host:"",answer_api_secret:"",answer_api_open_id:"",answer_api_timeout:30,stt_enabled:!1,stt_engine:"openai",stt_base_url:"",stt_api_key:"",stt_model:"whisper-1",stt_tencent_app_id:"",stt_tencent_secret_id:"",stt_tencent_secret_key:"",stt_tencent_engine_type:"16k_en",tts_engine:"off",tts_base_url:"",tts_api_key:"",tts_model:"tts-1",tts_voice:"alloy",tts_custom_url:"",auto_submit:!0,video_playback_rate:2,exclude_ungraded:!1,vocab_record_enabled:!0},Fp=["openai","tencent"],Up=["openai","custom","off"];function Hp(s){return s&&typeof s=="object"&&!Array.isArray(s)?s:{}}function be(s,e){return s==null?e:String(s).trim()}function ws(s,e){if(s==null||s==="")return e;let t=Number(s);return Number.isFinite(t)?t:e}function ul(s,e,t){if(s==null||s==="")return e;let n=Number(s);if(!Number.isFinite(n)||n<0||n>100)throw new Error(`${t} 必须是 0–100 之间的分数`);return n}function ze(s){let e=Hp(s),t=mn(e.target_accuracy??q.target_accuracy)[2],n=ys(e.skip_record_mode??q.skip_record_mode),r=be(e.stt_engine,q.stt_engine).toLowerCase(),i=Fp.includes(r)?r:q.stt_engine,o=be(e.tts_engine,q.tts_engine).toLowerCase(),a=Up.includes(o)?o:q.tts_engine,l=ws(e.answer_api_timeout,q.answer_api_timeout),u=Math.min(120,Math.max(5,l||q.answer_api_timeout)),c=ws(e.max_tokens,q.max_tokens),d=c>0?Math.trunc(c):q.max_tokens,p=ws(e.video_playback_rate,q.video_playback_rate),h=Math.min(4,Math.max(.25,p>0?p:q.video_playback_rate));return{api_key:be(e.api_key,q.api_key),base_url:be(e.base_url,q.base_url),model:be(e.model,q.model),max_tokens:d,temperature:Math.min(2,Math.max(0,ws(e.temperature,q.temperature))),record_score_threshold:ul(e.record_score_threshold,q.record_score_threshold,"record_score_threshold"),score_threshold:ul(e.score_threshold,q.score_threshold,"score_threshold"),target_accuracy:t,skip_record_mode:n,token_full:be(e.token_full,q.token_full),debug_mode:Je(e.debug_mode??q.debug_mode,q.debug_mode),screenshot:Je(e.screenshot??q.screenshot,q.screenshot),answer_api_enabled:Je(e.answer_api_enabled??q.answer_api_enabled,q.answer_api_enabled),answer_api_cache:Je(e.answer_api_cache??q.answer_api_cache,q.answer_api_cache),answer_api_host:be(e.answer_api_host,q.answer_api_host),answer_api_secret:be(e.answer_api_secret,q.answer_api_secret),answer_api_open_id:be(e.answer_api_open_id,q.answer_api_open_id),answer_api_timeout:u,stt_enabled:Je(e.stt_enabled??q.stt_enabled,q.stt_enabled),stt_engine:i,stt_base_url:be(e.stt_base_url,q.stt_base_url),stt_api_key:be(e.stt_api_key,q.stt_api_key),stt_model:be(e.stt_model,q.stt_model),stt_tencent_app_id:be(e.stt_tencent_app_id,q.stt_tencent_app_id),stt_tencent_secret_id:be(e.stt_tencent_secret_id,q.stt_tencent_secret_id),stt_tencent_secret_key:be(e.stt_tencent_secret_key,q.stt_tencent_secret_key),stt_tencent_engine_type:be(e.stt_tencent_engine_type,q.stt_tencent_engine_type)||q.stt_tencent_engine_type,tts_engine:a,tts_base_url:be(e.tts_base_url,q.tts_base_url),tts_api_key:be(e.tts_api_key,q.tts_api_key),tts_model:be(e.tts_model,q.tts_model),tts_voice:be(e.tts_voice,q.tts_voice),tts_custom_url:be(e.tts_custom_url,q.tts_custom_url),auto_submit:Je(e.auto_submit??q.auto_submit,q.auto_submit),video_playback_rate:h,exclude_ungraded:Je(e.exclude_ungraded??q.exclude_ungraded,q.exclude_ungraded),vocab_record_enabled:Je(e.vocab_record_enabled??q.vocab_record_enabled,q.vocab_record_enabled)}}function Vi(s=q){return{...s}}function fr(){let s=Ze(cl,null);if(s==null)return Vi();if(typeof s=="string")try{return ze(JSON.parse(s))}catch{return Vi()}try{return ze(s)}catch{return Vi()}}function Wi(s){let e=ze(s);return Xe(cl,e),e}function lt(s){return s?!!(String(s.base_url??"").trim()&&String(s.api_key??"").trim()&&String(s.model??"").trim()):!1}var vs="a824b379f126b8b7aa5e33dee83fb0a05aa7462c",qp="c4f772063dcfa98e9c50",Ki="https://ucontent.unipus.cn",Vp="1a2b3c4d",dl="unipus.",pl=.8,hl=[1,3],Wp=500;var Gp=8*3600*1e3;var zp=/^[0-9a-f]{12,}$/i,jp=/^[a-zA-Z]\d+[a-zA-Z0-9_-]*$/,Qp=/^course-[A-Za-z0-9:._+-]{1,180}$/,Kp=/^[A-Za-z0-9_-]{2,128}$/,Yp=/^[a-z0-9.-]+$/,Zp=/[\x00-\x1f\x7f]/,Xp={0:"成功",2:"该任务没有答案记录（taskId 可能取成了祖先节点）",100100:"用户不存在（openId 不是 32 位十六进制）",100200:"请求参数无效（openId 为空）"},ut=class extends Error{constructor(e){super(e),this.name="AnswerApiError"}},gr=class extends ut{constructor(e){super(e),this.name="AnswerApiDependencyError"}};function bl(s=xt,e={}){let t=e.secret??vs;if(!t)throw new ut("答案接口签名密钥为空");let n=e.now??Date.now()/1e3,r=e.expiresMs===void 0?31536e6:Math.trunc(e.expiresMs),i={typ:"JWT",alg:"HS256"},o={open_id:Ia(s),iss:e.issuer??qp,name:"",email:"",administrator:!1,exp:Math.trunc(n*1e3)+r,aud:"edx.unipus.cn"},a=`${os(Nn(JSON.stringify(i)))}.${os(Nn(JSON.stringify(o)))}`,l=ma(Nn(t),Nn(a));return`${a}.${os(l)}`}function yn(s){if(typeof s!="string")return!1;let e=s.trim();return!!e&&!e.includes("..")&&Qp.test(e)}function Ss(s){if(typeof s!="string")return!1;let e=s.trim();return!!e&&!e.includes("..")&&Kp.test(e)}function Jp(s){try{return decodeURIComponent(s)}catch{return s}}function fl(s){let e=String(s??"").trim();if(!e)throw new Error("播放器地址为空");let t;try{t=new URL(e)}catch{t=new URL(e,"https://ucontent.unipus.cn/")}let i=Jp(t.hash.replace(/^#/,"")).split("?")[0].split(/[/?#]/).filter(Boolean),o=i.find(l=>yn(l))??"";if(!o)for(let l of["courseInstanceId","course_instance_id","courseId"]){for(let u of t.searchParams.getAll(l)){let c=String(u??"").trim();if(yn(c)){o=c;break}}if(o)break}if(!o)throw new Error("地址里找不到课程实例 id（course-…）");let a=i.filter(l=>zp.test(l)&&Ss(l));if(a.length)return[o,a[a.length-1]];if(i.includes("courseware")){let u=i.slice(i.indexOf("courseware")+1).filter(c=>jp.test(c)&&Ss(c));if(u.length)return[o,u[u.length-1]]}throw new Error("地址里找不到 taskId（12 位以上的 hex 段）")}function yl(s){let e=s.split(".");return e.length!==4?!1:e.every(t=>/^(?:0|[1-9]\d{0,2})$/.test(t)&&Number(t)<=255)}function gl(s){if(!s.includes(":")||!/^[0-9a-f:.]+$/i.test(s))return!1;let e=s;if(/(?:^|:)(?:\d{1,3}\.){3}\d{1,3}$/.test(e)){let r=e.lastIndexOf(":");if(!yl(e.slice(r+1)))return!1;e=`${e.slice(0,r+1)}0`}if(!/^[0-9a-f:]+$/i.test(e))return!1;let t=e.includes("::");if(t&&e.indexOf("::")!==e.lastIndexOf("::"))return!1;let n=e.split(":").filter(Boolean);return n.some(r=>r.length>4)?!1:t?n.length<=7:n.length===8}function Wn(s,e={}){if(typeof s!="string")throw new Error("答案接口地址必须是字符串");let t=s.trim();if(!t)throw new Error("答案接口地址为空");if(Zp.test(t)||/\s/.test(t))throw new Error("答案接口地址包含非法控制或空白字符");let n=/^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(?:\?[^#]*)?(?:#.*)?$/.exec(t);if(!n)throw new Error("答案接口仅允许使用 https:// 协议");if(n[1].toLowerCase()!=="https")throw new Error("答案接口仅允许使用 https:// 协议");let r=n[2],i=n[3];if(r.includes("@"))throw new Error("答案接口地址不允许包含内嵌凭据");if(t.includes("?")||t.includes("#"))throw new Error("答案接口基地址不允许包含查询串或片段");if(i!==""&&i!=="/")throw new Error("答案接口基地址不允许包含自定义路径");let o="",a=null;if(r.startsWith("[")){let p=r.indexOf("]");if(p<0)throw new Error("答案接口主机名包含非法字符");o=r.slice(1,p);let h=r.slice(p+1);if(h){if(!h.startsWith(":"))throw new Error("答案接口主机名包含非法字符");a=h.slice(1)}if(!gl(o))throw new Error("答案接口主机名包含非法字符")}else{let p=r.lastIndexOf(":");p>=0?(o=r.slice(0,p),a=r.slice(p+1)):o=r}if(!o)throw new Error("答案接口地址缺少主机名");let u=null;if(a!==null&&a!==""){if(!/^\d+$/.test(a))throw new Error("答案接口端口无效");if(u=Number(a),u<1||u>65535)throw new Error("答案接口端口超出合法范围")}let c=yl(o)||gl(o);if(c&&e.restrictToUnipus)throw new Error("答案接口不允许直接指向 IP 地址");let d;if(c)d=o.includes(":")?`[${o.toLowerCase()}]`:o.toLowerCase();else{let p;try{p=new URL(t)}catch{throw new Error("答案接口主机名 IDNA 编码无效")}if(d=String(p.hostname??"").replace(/\.+$/,"").toLowerCase(),!d||d.includes("..")||!Yp.test(d))throw new Error("答案接口主机名包含非法字符")}if(e.restrictToUnipus&&!(d==="unipus.cn"||d.endsWith(".unipus.cn")))throw new Error(`答案接口仅允许访问 *.unipus.cn 域名，已拒绝：${d}`);return u===null?`https://${d}`:`https://${d}:${u}`}function eh(s,e){if(typeof s!="string"||!s.startsWith(dl))throw new ut("答案密文格式不正确（缺少 unipus. 前缀）");let t=Nn(Vp+String(e??""));if(t.length!==16)throw new ut(`AES 密钥长度异常（${t.length} 字节）`);let n;try{n=fa(s.slice(dl.length))}catch{throw new ut("答案密文不是合法 hex")}if(n.length===0||n.length%16!==0)throw new ut("答案密文长度不是 AES 分组（16 字节）的整数倍");let r;try{r=Si(n,t)}catch{throw new ut("答案密文 AES 解密失败")}let i=r.length;for(;i>0&&r[i-1]===0;)i-=1;let o=r.subarray(0,i),a;try{let l=new TextDecoder("utf-8",{fatal:!0}).decode(o);a=JSON.parse(l)}catch{throw new ut("答案明文不是合法 JSON（k 可能已轮换）")}if(!Array.isArray(a))throw new ut("答案明文不是数组");return a.filter(he)}function he(s){return!!s&&typeof s=="object"&&!Array.isArray(s)}var th=new Set(["root","paragraph","base-paragraph","heading","quote","listitem","code","table","tablerow"]);function xs(s){if(!he(s))return"";let e=String(s.type??"").toLowerCase();if(e==="linebreak")return`
`;if(e==="tab")return"	";let t=Array.isArray(s.children)?s.children:null;if(!t)return typeof s.text=="string"?s.text:"";if(e==="tablerow")return t.map(r=>xs(r).trim()).filter(Boolean).join(" | ");let n=t.some(r=>he(r)&&th.has(String(r.type??"").toLowerCase()));if(e==="root"||n){let r=[];for(let i of t){let o=xs(i).trim();o&&r.push(o)}return r.join(`
`)}return t.map(r=>xs(r)).join("")}function nh(s){let e=String(s??"").trim();if(!e.startsWith("{")||!e.endsWith("}")||!e.includes('"root"'))return null;let t;try{t=JSON.parse(e)}catch{return null}return!he(t)||!he(t.root)||!Array.isArray(t.root.children)?null:xs(t.root).replace(/\r\n?/g,`
`).replace(/[ \t]+\n/g,`
`).replace(/\n{3,}/g,`

`).trim()}function Gi(s){if(s==null)return"";let e=String(s).trim();if(!e)return"";let t=nh(e);return t!==null?t:e}function mr(s){if(!he(s))return null;let e=s.answer,t;if(typeof e=="string")try{let i=JSON.parse(e||"{}");t=(he(i),i)}catch{return null}else he(e)?t=e:t={};if(!he(t))return null;let n=t.children;if(n==null)return[];if(!Array.isArray(n))return null;let r=[];for(let i of n){if(!he(i))return null;let o=i.answers;if(o==null)r.push([]);else if(typeof o=="string"){let a=Gi(o);r.push(a?[a]:[])}else if(Array.isArray(o)){let a=o.map(l=>Gi(l)).filter(Boolean);r.push(a)}else{let a=Gi(o);r.push(a?[a]:[])}}return r}function ji(s){let e=[];for(let t of s??[]){let n=mr(t);if(n!==null)for(let r of n)e.push(r.length?r[0]:null)}return e}function Yi(s){return!s||!s.length?!1:s.every(e=>e.length>0)}function Ts(s){if(!s||s.length<2||s.length%2!==0)return!1;for(let e=0;e<s.length;e+=2){let t=s[e];if(!t||!t.length)return!1;let n=String(t[0]??"").trim().toUpperCase();if(!/^(?:T|F|TRUE|FALSE|正确|错误|对|错)$/.test(n))return!1}return!0}function wl(){return async s=>{let e=await qe({method:"GET",url:s.url,headers:s.headers,timeout:Math.max(1,Math.round(s.timeout*1e3)),responseType:"text",anonymous:!0});return{status:e.status,text:e.text,finalUrl:e.finalUrl}}}function ml(s){try{return decodeURIComponent(s.pathname)}catch{return s.pathname}}function xl(s,e){let t=null,n=null;try{t=new URL(s)}catch{t=null}try{n=new URL(e)}catch{n=null}return!t||!n?e.trim()!==s.trim():t.origin!==n.origin?!0:ml(t)!==ml(n)}async function zi(s,e,t=xt,n={}){let r=String(s??"").trim(),i=String(e??"").trim();if(!r||!i)return{ok:!1,code:-1,message:"课程实例或任务节点为空"};if(!yn(r)||!Ss(i))return{ok:!1,code:-1,message:"课程实例或任务节点格式非法"};let o;try{o=Wn(n.host??Ki)}catch(x){return{ok:!1,code:-1,message:x instanceof Error?x.message:String(x)}}let a=n.secret??vs,l;try{l=bl(t,{secret:a})}catch(x){return{ok:!1,code:-1,message:x instanceof Error?x.message:String(x)}}let u=o+"/course/api/v3/answer/"+cs(r,":-_.+")+"/"+cs(i,"-_")+"/default",c={"x-annotator-auth-token":l,Accept:"application/json"},d=n.transport??wl(),p=n.sleep??(x=>oe(x*1e3)),h=n.log??(()=>{}),f=n.retries??2,g=n.timeout??30,m=Math.max(0,Math.trunc(f))+1,_=[a,String(t??""),l],b="";for(let x=0;x<m;x+=1){let y=null;try{y=await d({url:u,method:"GET",headers:c,timeout:g})}catch(w){let v=w instanceof Error?w.name:"Error",k=w instanceof Error?w.message:String(w);b=Ce(`${v}: ${k}`,_)}if(y){let w=Number(y.status)||0;if(w>=300&&w<400)return{ok:!1,code:w,http_status:w,message:`HTTP ${w}（答案接口拒绝重定向）`};if(y.finalUrl&&xl(u,y.finalUrl))return{ok:!1,code:302,http_status:302,message:"HTTP 302（答案接口拒绝重定向）"};if(w===200){let v;try{v=y.json?y.json():JSON.parse(y.text)}catch{return{ok:!1,code:200,message:"响应不是 JSON"}}if(!he(v))return{ok:!1,code:200,message:"响应结构异常"};let k=v.code;if(k!==0){let I=typeof v.message=="string"&&v.message||(typeof k=="number"?Xp[k]:void 0)||"未知错误";return{ok:!1,code:typeof k=="number"?k:-1,message:I}}let E=String(v.k||"");try{let I=eh(String(v.data||""),E);return{ok:!0,code:0,k:E,publish_version:v.publish_version,items:I,flat:ji(I)}}catch(I){return I instanceof gr?{ok:!1,code:0,message:I.message,k:E,missing_dependency:!0}:{ok:!1,code:0,message:I instanceof Error?I.message:String(I),k:E}}}if(b=`HTTP ${w}`,w>=300&&w<400)return{ok:!1,code:w,http_status:w,message:`HTTP ${w}（答案接口拒绝重定向）`};if([400,401,403,404].includes(w))return{ok:!1,code:w,http_status:w,message:`HTTP ${w}（签名、iss 或任务标识不正确）`};if(w<500)return{ok:!1,code:w,http_status:w,message:`HTTP ${w}`}}if(x<m-1){let w=hl[Math.min(x,hl.length-1)];h(`    答案接口请求失败（${b}），${w.toFixed(0)}s 后重试`),await p(w)}}return{ok:!1,code:-1,message:`请求失败：${b}`}}var Vn=new Map;function rh(s){let e=String(s.tab_type??s.tabType??"").trim().toLowerCase();return!!(e==="task"||e==="ut"||String(s.role??"").trim().toLowerCase()==="group"&&e&&!["text","video","audio","image"].includes(e))}function sh(s){let e=new Map,t=new Map,n=new Map,r=s;if(typeof r=="string")try{r=JSON.parse(r)}catch{return{byExternalNodeId:e,externalNodeIdByNode:t,taskChildrenByParent:n}}let i=(o,a)=>{if(Array.isArray(o)){o.forEach(h=>i(h,a));return}if(!he(o))return;let l=String(o.url??o.id??"").trim(),u=Ss(l)?l:"",c=String(o.externalNodeId??o.external_node_id??"").trim(),d=rh(o);if(u&&a&&d){let h=n.get(a)??[];h.includes(u)||h.push(u),n.set(a,h)}u&&c&&(t.has(u)||t.set(u,c),(d||!e.has(c))&&e.set(c,u));let p=u||a;if(Array.isArray(o.children))for(let h of o.children)i(h,p);if(Array.isArray(o.units))for(let h of o.units)i(h,p)};return i(r,""),{byExternalNodeId:e,externalNodeIdByNode:t,taskChildrenByParent:n}}async function ih(s,e=xt,t={}){let n=String(s??"").trim();if(!n||!yn(n))return null;if(!t.transport&&Vn.has(n))return Vn.get(n)??null;let r=f=>(t.transport||Vn.set(n,f),f),i,o;try{let f=String(t.host??"").trim()||Ki,g=String(t.secret??"").trim()||vs,m=String(e??"").trim()||xt;i=Wn(f),o=bl(m,{secret:g})}catch{return r(null)}let a=i+"/course/api/course/"+cs(n,":-_.+")+"/default",l=t.transport??wl(),u=t.timeout??30,c;try{c=await l({url:a,method:"GET",headers:{"x-annotator-auth-token":o,Accept:"application/json"},timeout:u})}catch{return r(null)}if((Number(c.status)||0)!==200||c.finalUrl&&xl(a,c.finalUrl))return r(null);let p;try{p=c.json?c.json():JSON.parse(c.text)}catch{return r(null)}if(!he(p)||p.code!==0)return r(null);let h=sh(p.course??p);return!h.byExternalNodeId.size&&!h.taskChildrenByParent.size?r(null):r(h)}function _l(s){let e=s===void 0?Date.now():Number(s)*1e3;return new Date(e+Gp).toISOString().slice(0,10).replace(/-/g,"")}function oh(s){if(!/^\d{8}$/.test(s))return!1;let e=Number(s.slice(0,4)),t=Number(s.slice(4,6)),n=Number(s.slice(6,8)),r=new Date(Date.UTC(e,t-1,n));return r.setUTCFullYear(e),r.getUTCFullYear()===e&&r.getUTCMonth()===t-1&&r.getUTCDate()===n}function Qi(s,e){return`${s}|${e}`}var wn=class s{static VERSION=1;enabled;storageKey;_maxEntries;_storage;_now;constructor(e={}){this.enabled=e.enabled??!0,this._maxEntries=Math.max(1,Math.trunc(e.maxEntries??Wp)),this.storageKey=e.storageKey??"unipus.answerCache.v1",this._now=e.now??(()=>Date.now()),this._storage=e.storage??{get:(t,n)=>Ze(t,n),set:(t,n)=>Xe(t,n)}}get version(){return s.VERSION}_read(){if(!this.enabled)return{};let e;try{e=this._storage.get(this.storageKey,null)}catch{return{}}if(typeof e=="string")try{e=JSON.parse(e)}catch{return{}}if(!he(e))return{};if(e.version!==s.VERSION)return{};let t=e.entries;return he(t)?t:{}}_write(e){if(this.enabled)try{this._storage.set(this.storageKey,{version:s.VERSION,entries:e})}catch{}}get(e,t,n={}){let r=n.k||_l(n.moment),i=this._read()[Qi(e,t)];if(!he(i)||String(i.k??"")!==r)return null;let o=i.items;return!Array.isArray(o)||!o.length?null:i}put(e,t,n){if(!this.enabled)return;let r=String(n.k??""),i=_l(n.moment),o=this._read(),a={};for(let[u,c]of Object.entries(o)){if(!he(c))continue;let d=String(c.k??"");oh(d)&&d<i||(a[u]=c)}a[Qi(e,t)]={k:r,publish_version:n.publish_version,ts:Math.trunc(this._now()/1e3),items:[...n.items]};let l=a;if(Object.keys(a).length>this._maxEntries){let u=Object.entries(a).sort((c,d)=>{let p=he(c[1])?Number(c[1].ts??0):0,h=he(d[1])?Number(d[1].ts??0):0;return p-h});l=Object.fromEntries(u.slice(-this._maxEntries))}this._write(l)}clear(){return this.enabled?(this._write({}),!0):!1}};function ah(s){if(!s||typeof s!="object")return"";try{let e=s,t=e.current_url??e.currentUrl;return typeof t=="string"?t:""}catch{return""}}var xn=class{enabled;secret;host;timeout;cache;log;stats={requests:0,cache_hits:0,used:0,fallback:0};instance="";node="";taskUrl="";k="";publishVersion=null;items=[];flat=[];openId="";openIdSource="";active=!1;abandoned=!1;reason;_cursor=0;_lastRequest=0;_aesChecked=!1;_disabledReason="";_configuredOpenId;_providedOpenId;_transport;_sleep;_clock;_readOpenId;_document;_win;_courseIndexCache=new Map;constructor(e=null,t={}){let n=e??{};this.enabled=Je(n.answer_api_enabled,!0),this.secret=String(n.answer_api_secret??"").trim()||vs,this.host=String(n.answer_api_host??"").trim()||Ki;let r=Number(n.answer_api_timeout??30);this.timeout=De(Number.isFinite(r)&&r?r:30,5,120),this.log=t.log??(()=>{}),this.cache=t.cache??new wn({enabled:Je(n.answer_api_cache,!0)}),this._transport=t.transport,this._sleep=t.sleep??(i=>oe(i*1e3)),this._clock=t.clock??(()=>Date.now()/1e3),this._configuredOpenId=String(n.answer_api_open_id??"").trim(),this._document=t.document??null,this._win=t.win??null,this._providedOpenId=at(t.openId)?String(t.openId).trim():"",this._readOpenId=t.readOpenId??(i=>Ma(this._document??this._win?.document??null)),this.reason=this.enabled?"尚未准备":"已在配置里关闭官方答案接口"}get itemCount(){return this.items.length}get remaining(){return this.flat.length?Math.max(0,this.flat.length-this._cursor):0}get remainingItems(){return this.items.length?Math.max(0,this.items.length-this._cursor):0}get taskKey(){return this.instance&&this.node?Qi(this.instance,this.node):""}get cursor(){return this._cursor}snapshot(){return{enabled:this.enabled,active:this.active,abandoned:this.abandoned,reason:this.reason,instance:this.instance,node:this.node,k:this.k,items:this.items.length,flat:this.flat.length,cursor:this._cursor,open_id:Ra(this.openId),open_id_source:this.openIdSource,stats:{...this.stats}}}describe(){return this.enabled?this.active?`官方答案接口就绪：${this.instance}/${this.node}，${this.items.length} 个大题，游标 ${this._cursor}`:`官方答案接口未命中（${this.reason}）`:this._disabledReason?`官方答案接口已停用（${this._disabledReason}）`:"官方答案接口已关闭"}setOpenId(e){at(e)&&(this._providedOpenId=String(e).trim())}_resolveOpenId(e){if(at(this._configuredOpenId)){this.openId=this._configuredOpenId.trim(),this.openIdSource="config";return}if(at(this._providedOpenId)){this.openId=this._providedOpenId,this.openIdSource="options";return}let t=null;try{t=Nt(Dt(this._win))}catch{t=null}if(t){this.openId=t,this.openIdSource="storage";return}let n=null;try{n=this._readOpenId(e)}catch{n=null}if(n){this.openId=n,this.openIdSource="cookie";return}this.openId=xt,this.openIdSource="placeholder"}async _throttle(){let e=this._clock()-this._lastRequest;e>0&&e<pl&&await this._sleep(pl-e),this._lastRequest=this._clock()}_disableForDependency(e){this._disabledReason=String(e||"缺少必需依赖"),this.enabled=!1,this.reason=this._disabledReason,this.log(`    官方答案接口已停用：${this._disabledReason}`)}_ensureAesReady(){if(this._disabledReason)return this.reason=this._disabledReason,!1;if(this._aesChecked)return!0;this._aesChecked=!0;try{let e=new Uint8Array(16),t=new Uint8Array(16),n=Si(wa(e,t),t);if(n.length!==e.length||n.some((r,i)=>r!==e[i]))throw new gr("AES 自检失败");return!0}catch(e){return this._disableForDependency(e instanceof Error?e.message:String(e)),!1}}async prepare(e,t,n){if(this.reset(),this.stats.used=0,this.stats.fallback=0,!this.enabled)return this.reason=this._disabledReason||"已在配置里关闭官方答案接口",!1;let r=[String(e??"").trim()],i=ah(t);i&&r.push(i);let o=Array.isArray(n)?n:[];for(let h of o)r.push(String(h??"").trim());let a="",l="",u="",c="";for(let h of r)if(h)try{[a,l]=fl(h),u=h;break}catch(f){c=c||(f instanceof Error?f.message:String(f))}if(!a||!l)return this.reason=`未能从当前地址解析任务：${c||"地址为空"}`,!1;this.instance=a,this.node=l,this.taskUrl=u,this._resolveOpenId(t);let d=this.cache.get(a,l);if(d)return this.items=Array.isArray(d.items)?d.items.filter(he):[],this.flat=ji(this.items),this.k=String(d.k??""),this.publishVersion=d.publish_version,this.active=this.items.length>0,this.reason=this.active?"命中本地缓存":"缓存内容为空",this.stats.cache_hits+=1,this.active&&this.log(`    官方答案已就绪（命中缓存）：${this.items.length} 个大题 / ${this.flat.length} 个小题`),this.active;if(!this._ensureAesReady())return this.active=!1,!1;await this._throttle(),this.stats.requests+=1;let p;try{p=await zi(a,l,this.openId,{secret:this.secret,host:this.host,timeout:this.timeout,transport:this._transport,log:this.log,sleep:this._sleep})}catch(h){if(h instanceof gr)this._disableForDependency(h.message);else{let f=h instanceof Error?h.name:"Error",g=h instanceof Error?h.message:String(h);this.reason=Ce(`答案接口异常：${f}: ${g}`,[this.secret,this.openId])}return this.active=!1,!1}if(!p.ok){if(a.startsWith("course-v3:")&&(p.code===2||/No record in db|question instance not exist/i.test(p.message))){let h=await this.resolveCourseNodeIndex();if(h){let f=h.taskChildrenByParent.get(l)??[];if(f.length===1&&f[0]!==l){let g=f[0],m=h.externalNodeIdByNode.get(g)??"",b=(this._document?[...this._document.querySelectorAll("[data-ipublish-question-group-type]")]:[]).map(y=>String(y.id||y.getAttribute("data-group-id")||"").trim()).filter(Boolean);if(!(!!m&&b.length>0&&!b.includes(m))){let y=this.cache.get(a,g);if(y)return this.node=g,this.items=Array.isArray(y.items)?y.items.filter(he):[],this.flat=ji(this.items),this.k=String(y.k??""),this.publishVersion=y.publish_version,this.active=this.items.length>0,this.reason=this.active?"命中本地缓存（课程树定位）":"缓存内容为空",this.stats.cache_hits+=1,this.active&&this.log(`    官方答案已就绪（课程树定位 ${l}→${g}，命中缓存）：${this.items.length} 个大题 / ${this.flat.length} 个小题`),this.active;await this._throttle(),this.stats.requests+=1;try{let w=await zi(a,g,this.openId,{secret:this.secret,host:this.host,timeout:this.timeout,transport:this._transport,log:this.log,sleep:this._sleep});if(w.ok)return this.node=g,this.items=w.items.filter(he),this.flat=[...w.flat],this.k=String(w.k??""),this.publishVersion=w.publish_version,this.active=this.items.length>0,this.reason=this.active?"已取到答案（课程树定位）":"接口返回空答案",this.active&&(this.cache.put(a,g,{k:this.k,items:this.items,publish_version:this.publishVersion}),this.log(`    官方答案已就绪（课程树定位 ${l}→${g}）：${this.items.length} 个大题 / ${this.flat.length} 个小题`)),this.active}catch{}}}else if(f.length>1)return this.reason="多题组小节，将按题组 ID 匹配官方答案",this.active=!1,!1}}return this.reason=p.message||"答案接口未返回答案",p.missing_dependency&&this._disableForDependency(this.reason),this.active=!1,!1}return this.items=p.items.filter(he),this.flat=[...p.flat],this.k=String(p.k??""),this.publishVersion=p.publish_version,this.active=this.items.length>0,this.reason=this.active?"已取到答案":"接口返回空答案",this.active&&(this.cache.put(a,l,{k:this.k,items:this.items,publish_version:this.publishVersion}),this.log(`    官方答案已就绪：${this.items.length} 个大题 / ${this.flat.length} 个小题`)),this.active}async resolveCourseNodeIndex(){if(!this.enabled||!this.instance||!yn(this.instance))return null;if(this._courseIndexCache.has(this.instance))return this._courseIndexCache.get(this.instance)??null;if(!this._transport&&Vn.has(this.instance)){let t=Vn.get(this.instance)??null;return this._courseIndexCache.set(this.instance,t),t}let e=await ih(this.instance,this.openId||xt,{secret:this.secret,host:this.host,timeout:this.timeout,transport:this._transport});return this._courseIndexCache.set(this.instance,e),this._transport||Vn.set(this.instance,e),e}async fetchGroupAnswers(e,t){let n=String(e??"").trim();if(!this.enabled||!n)return null;if(!this.instance&&t?.length){for(let u of t)if(u)try{let[c]=fl(u);if(c&&yn(c)){this.instance=c;break}}catch{}}if(!this.instance||!yn(this.instance))return null;at(this.openId)||this._resolveOpenId();let i=(await this.resolveCourseNodeIndex())?.byExternalNodeId.get(n);if(!i)return null;if(this.active&&this.node===i&&this.items.length)return{node:i,items:[...this.items],fromCache:!0};let o=this.cache.get(this.instance,i);if(o){let u=Array.isArray(o.items)?o.items.filter(he):[];if(u.length)return this.stats.cache_hits+=1,{node:i,items:u,fromCache:!0}}if(!this._ensureAesReady())return null;await this._throttle(),this.stats.requests+=1;let a;try{a=await zi(this.instance,i,this.openId||xt,{secret:this.secret,host:this.host,timeout:this.timeout,transport:this._transport,log:this.log,sleep:this._sleep})}catch{return null}if(!a.ok)return a.missing_dependency&&this._disableForDependency(a.message||"缺少依赖"),null;let l=a.items.filter(he);return l.length?(this.cache.put(this.instance,i,{k:String(a.k??""),items:l,publish_version:a.publish_version}),{node:i,items:l,fromCache:!1}):null}answersAt(e){return!this.active||e<0||e>=this.items.length?null:mr(this.items[e])}peekAligned(e,t=2){if(!this.active||this.abandoned||e<=0)return null;let n=Math.min(this.items.length,this._cursor+Math.max(0,Math.trunc(t))+1);for(let r=this._cursor;r<n;r+=1){let i=mr(this.items[r]);if(!(i===null||i.length!==e))return[r,i]}return null}answersFor(e,t,n=2){if(!this.active||this.abandoned||t<=0)return null;if(e!=null&&Number(e)>=0){let r=this.answersAt(Math.trunc(Number(e)));if(r!==null&&r.length===t)return Yi(r)||Ts(r)?[Math.trunc(Number(e)),r]:null}return this.peekAligned(t,n)}consume(e){this._cursor=Math.max(this._cursor,Math.trunc(e)+1),this.stats.used+=1}markFallback(){this.stats.fallback+=1}abandon(e=""){this.abandoned=!0,e&&(this.reason=e,this.log(`    官方答案接口本任务停用：${e}；剩余题目交回 AI`))}reset(){this.instance="",this.node="",this.taskUrl="",this.k="",this.publishVersion=null,this.items=[],this.flat=[],this.openId="",this.openIdSource="",this.active=!1,this.abandoned=!1,this._cursor=0}},Sl=new Set(["SINGLE_CHOICE","LISTENING_CHOICE","VIDEO_CHOICE","VOCABULARY_TEST"]),kl=new Set(["FILL_IN","BANKED_CLOZE","LISTENING_FILL_IN","DROPDOWN_SELECT"]),ty=new Set([...Sl,...kl,"MULTIPLE_CHOICE","TRUE_FALSE","SORTING","LINK_MATCH","MATCHING","PARAGRAPH_MATCH","TEXT"]);function vl(s){let e=K(s);if(e==="SORTING")return(s.options??[]).length||1;if(e==="LINK_MATCH"){let t=(s.link_items??[]).filter(n=>n&&typeof n=="object"&&n.side==="right");if(t.length)return t.length}if(["FILL_IN","BANKED_CLOZE","LISTENING_FILL_IN","DROPDOWN_SELECT","MATCHING","PARAGRAPH_MATCH","TEXT"].includes(e)){let t=me(s)||(s.banked_blanks??[]).length;if(t>0)return t}return 1}function Tl(s){let e=(s.options??[]).map(t=>String(t.letter??"").toUpperCase()).filter(Boolean);return e.length?e:(s.options??[]).map((t,n)=>String.fromCharCode(65+n))}function lh(s,e){let t=Tl(s),n=String(e??"").trim(),r=n.replace(/^[\d\s.、):：\]]+/,"").toUpperCase();if(r&&t.includes(r))return r;let i=/(?<![A-Z])([A-Z])(?![A-Z])/.exec(r);if(i&&t.includes(i[1]))return i[1];for(let o of s.options??[])if(String(o.text??"").trim().toLowerCase()===n.toLowerCase())return String(o.letter??"").toUpperCase();return""}function uh(s,e){let t=Tl(s),n=[];for(let r of e){let i=String(r??"").trim().toUpperCase();if(t.includes(i)){n.includes(i)||n.push(i);continue}for(let o of i.match(/[A-Z]/g)??[])t.includes(o)&&!n.includes(o)&&n.push(o)}return n.length&&n.every(r=>t.includes(r))?n:[]}var El=/^\s*\d*\s*[.\-:：)）]?\s*([A-Za-z])\s*$/;function ch(s){let e=[];return s.forEach((t,n)=>{let r=El.exec(String(t??""));r&&e.push(`${n+1}.${r[1].toUpperCase()}`)}),e.length===s.length?e.join(" "):""}function dh(s,e){let t=me(s)||e.length;if(!t||e.length!==t)return"";let n=[];for(let r of e){let i=El.exec(String(r??""));if(!i)return"";n.push(i[1].toUpperCase())}return t===1?n[0]:n.map((r,i)=>`${i+1}.${r}`).join(" ")}function ph(s,e){let t=me(s)||1,n=(s.banked_blanks??[]).map(i=>String(i?.hint??""));if(t===1){let i=String(e[0]??"").trim();return n[0]?pn(n[0],i):i}if(e.length!==t)return"";let r=[];for(let i=0;i<e.length;i+=1){let o=i<n.length?n[i]:"",a=(o?pn(o,e[i]):String(e[i]??"")).trim();if(!a)return"";r.push(/^\d/.test(a)?`${i+1}. ${a}`:`${i+1}.${a}`)}return r.join(`
`)}function hh(s,e){let t=e.map(r=>String(r??"").trim()).filter(Boolean);if(!t.length)return"";let n=K(s);if(Sl.has(n))return lh(s,t[0]);if(n==="MULTIPLE_CHOICE")return uh(s,t).join(" ");if(n==="TRUE_FALSE"){for(let r of t){let i=_n(r);if(i)return i}return""}if(n==="SORTING"){let r=t.map(o=>o.trim().toUpperCase()),i=(s.options??[]).map(o=>String(o.letter??"").toUpperCase()).filter(Boolean);return!i.length||r.length!==i.length||r.some(o=>!i.includes(o))?"":r.join(" ")}return n==="LINK_MATCH"?ch(t):n==="MATCHING"||n==="PARAGRAPH_MATCH"?dh(s,t):kl.has(n)||n==="TEXT"?ph(s,t):""}function ks(s,e){if(!s.length||!e.length)return null;let t=s.map(i=>vl(i)),n=e;if(e.length!==s.length)if(e.length===s.length*2&&s.every(i=>K(i)==="TRUE_FALSE")&&Ts(e))n=s.map((i,o)=>e[o*2]);else{if(t.reduce((l,u)=>l+u,0)!==e.length)return null;let o=[],a=0;for(let l of t){let u=e.slice(a,a+l);if(a+=l,u.some(c=>!c.length))return null;o.push(u.map(c=>c[0]))}n=o}else if(s.length===1&&t[0]>1&&e[0].length!==t[0])return null;let r=[];for(let i=0;i<s.length;i+=1){let o=hh(s[i],n[i]??[]);if(!o)return null;r.push(o)}return r}function Zi(s,e,t=null,n){if(!s||!e.length)return null;let r=e.length,i=e.reduce((l,u)=>l+vl(u),0),o=i===r?[i]:[i,r];e.every(l=>K(l)==="TRUE_FALSE")&&o.push(r*2);let a=new Set;for(let l of o){if(l<=0||a.has(l))continue;a.add(l);let u=t!=null?s.answersFor(t,l):s.peekAligned(l);if(!u)continue;let[c,d]=u,p=ks(e,d);if(p!==null)return[c,p];if(t==null&&typeof s.answersAt=="function"&&typeof s.itemCount=="number"&&!s.abandoned){let h=typeof s.cursor=="number"?s.cursor:c,f=Math.min(s.itemCount,h+3);for(let g=c+1;g<f;g+=1){let m=s.answersAt(g);if(!m||m.length!==l)continue;let _=ks(e,m);if(_!==null)return n?.log?.(`官方答案大题 #${c+1} 与本页题型不兼容，lookahead 跳过并改用大题 #${g+1}`),[g,_]}}}return null}var Al=80,Cl="unipus.vocab.v1";function Xi(s){let e=String(s??"").trim();return e=e.replace(/[（(].*?[)）]/g,""),e=e.replace(/[\s，,。.；;、:：!！?？'"“”‘’…—-]+/g,""),e.toLowerCase()}function fh(s,e){if(!s||!e)return 0;if(s===e)return 1;let t=new Set([...s]),n=new Set([...e]),r=0;for(let o of t)n.has(o)&&(r+=1);let i=Math.max(t.size,n.size)||1;return r/i*.9}var Sn=class{static MAX_PAIRS=Al;pairs=new Map;rows=[];get size(){return this.rows.length}get length(){return this.rows.length}clear(){this.pairs.clear(),this.rows=[]}addPair(e,t){return this.add(e,t)}addRows(e){let t=0;for(let n of e??[]){let r,i;if(n&&typeof n=="object"&&!Array.isArray(n)){let o=n;r=o.en??o.english,i=o.zh??o.chinese}else if(Array.isArray(n)&&n.length>=2)[r,i]=n;else continue;this.add(r,i)&&(t+=1)}return t}add(e,t){let n=String(e??"").replace(/\s+/g," ").replace(/^[ .;:-]+|[ .;:-]+$/g,"");n=n.replace(/\.(wav|mp3|m4a|ogg|flac)$/i,"").trim();let r=String(t??"").replace(/\s+/g," ").replace(/^[ .;:-]+|[ .;:-]+$/g,"");if(!n||!r||!/[A-Za-z]{2}/.test(n)||!/[\u4e00-\u9fa5]/.test(r)||n.length>80||r.length>40)return!1;let i=Xi(r);return!i||(this.pairs.get(i)??"").toLowerCase()===n.toLowerCase()||!this.pairs.has(i)&&this.rows.length>=Al?!1:(this.pairs.set(i,n),this.rows=this.rows.filter(([,o])=>Xi(o)!==i),this.rows.push([n,r]),!0)}lookup(e){let t=Xi(e);if(!t)return null;let n=this.pairs.get(t);if(n)return n;for(let[o,a]of this.pairs)if(!(!o||o.length<2)&&t.length>=2&&(t.includes(o)||o.includes(t)))return a;let r=null,i=0;for(let[o,a]of this.pairs){let l=fh(t,o);l>i&&(r=a,i=l)}return i>=.84?r:null}promptLines(e=40){return this.rows.slice(0,e).map(([t,n])=>`     ${n} = ${t}`)}toPromptBlock(e=40){return this.promptLines(e).join(`
`)}toJSON(){return this.rows.map(([e,t])=>[e,t])}fromJSON(e){let t=e;if(typeof t=="string")try{t=JSON.parse(t)}catch{return 0}return Array.isArray(t)?this.addRows(t):0}loadFromStorage(e=Cl){try{return this.fromJSON(Ze(e,null))}catch{return 0}}saveToStorage(e=Cl){if(!this.rows.length)return!1;try{return Xe(e,this.toJSON()),!0}catch{return!1}}},gh=new Set(["SINGLE_CHOICE","MULTIPLE_CHOICE","LISTENING_CHOICE","VIDEO_CHOICE","TRUE_FALSE","SORTING","FILL_IN","LISTENING_FILL_IN"]);function mh(s){return(s.options??[]).map((e,t)=>String(e.letter||String.fromCharCode(65+t)))}function _h(s,e=!0){let t=e?/^\s*\d{1,2}\s*[.、:：)）]\s+/:/^\s*[A-Za-z]\s*[.、:：)）]\s+/;return String(s??"").replace(t,"").trim()}function bh(s){let e=[s.element??null,...(s.options??[]).map(t=>t.element??null)];for(let t of e)try{if(t&&typeof t.querySelector=="function"&&t.querySelector("img[src], img[data-src]"))return!0}catch{}return!1}var zn=class{vocabStore;constructor(e){this.vocabStore=e??null}build(e,t="",n={}){let r=[],i=n.materialCount??0;i>1&&(r.push(`【注意】本章节共有 ${i} 份材料/音频转写，请根据问题判断使用哪份。`),r.push(""));let o=String(t??"");!o&&e.length&&(o=String(e[0].directions??"")),o&&(r.push(`【题目指示】${o}`),r.push("")),r.push(...this.vocabularyBlock(e));let a=new Map;for(let u of e){let c=K(u);a.set(c,(a.get(c)??0)+1)}a.has("VOCABULARY_TEST")&&r.push(...this.vocabularyTestHints()),a.has("BANKED_CLOZE")&&r.push(...this.bankedClozeHints());let l=a.get("TEXT")??0;for(let u of e){let c=K(u);c==="TEXT"?r.push(...this.buildText(u,o,l>1)):r.push(...this.buildQuestion(u,c))}return e.some(u=>gh.has(K(u)))&&(r.push("【核对要求】作答前逐题回到材料原文核对：选择题排除与原文矛盾的选项；填空题逐空定位原句并抄写缺失词，不要添加修饰词，排序题按各选项在原文中首次出现的先后排列。"),r.push("")),r.push(...this.formatInstructions(a)),r.join(`
`)}vocabularyBlock(e){return!this.vocabStore||!this.vocabStore.size?[]:e.some(n=>{let r=K(n);return r==="RECORD"?!0:["FILL_IN","TEXT","BANKED_CLOZE","MY_VOICE_TEXT"].includes(r)?Di(n).length>0||/[\u4e00-\u9fa5]/.test(String(n.text??"")):!1})?["【Vocabulary 对照表（来自本单元 Vocabulary 页，填空/口语稿的用词以它为准）】",...this.vocabStore.promptLines(),"【要求】中文括注的空位若在下表里出现，用词必须取自表里的英文写法，不要自己意译或换同义词。","【词形】词形由你按句子语法判断——该用 -ing / -ed / 复数 / 首字母大写时就改，但词干必须与表里一致；改完要保证整句读起来通顺。",""]:[]}vocabularyTestHints(){return["【重要提示】这是词汇测试题，包含以下类型：","- 类型A（英文→中文）：题干是英文单词，选项是中文释义","- 类型B（中文→英文）：题干是中文释义，选项是英文单词","- 类型C（语境填空）：题干是英文句子，选项是单词填入",`请仔细分析每道题的具体类型，选择最准确的答案。
`]}bankedClozeHints(){return[`【重要提示】这是选词填空题，请从给定的单词/短语列表中选择最合适的填入空白处。
`,"【格式要求】只需返回答案本身，不要添加括号注释、不要解释、不要变形说明！","【词形】若 Directions 要求 Change the form where necessary，答案必须是变形后的形式，不是词库原样。"]}buildQuestion(e,t){switch(t){case"VOCABULARY_TEST":return this.buildVocabTest(e);case"BANKED_CLOZE":return this.buildBankedCloze(e);case"DROPDOWN_SELECT":return this.buildDropdownSelect(e);case"SINGLE_CHOICE":return this.buildSingleChoice(e);case"MULTIPLE_CHOICE":return this.buildMultipleChoice(e);case"TRUE_FALSE":return this.buildTrueFalse(e);case"SORTING":return this.buildSorting(e);case"FILL_IN":return this.buildFillIn(e);case"MY_VOICE_TEXT":return this.buildMyVoiceText(e);case"DISCUSSION_BOARD":return this.buildDiscussionBoard(e);case"VIDEO":case"VOCABULARY_FLASHCARD":return[];case"LISTENING_FILL_IN":return this.buildListeningFillIn(e);case"LISTENING_CHOICE":return this.buildListeningChoice(e);case"VIDEO_CHOICE":return this.buildVideoChoice(e);case"MATCHING":return this.buildMatching(e);case"PARAGRAPH_MATCH":return this.buildParagraphMatch(e);case"LINK_MATCH":return this.buildLinkMatch(e);default:return this.buildUnknown(e)}}buildLinkMatch(e){let t=(e.link_items??[]).filter(r=>r.side==="right"),n=[`${e.number}. 【连线匹配】把每个提示和它对应的选项连起来`,"   提示:"];t.forEach((r,i)=>{n.push(`     ${i+1}. ${_h(r.text,!0)}`)}),n.push("   选项:");for(let r of e.options??[])n.push(`     ${r.letter}. ${r.text}`);return n.push("   请判断每个提示对应哪个选项（同一选项不应重复使用），",`   只返回 {提示序号}.{选项字母}，例如 1. D 2. C 3. A 4. B（共 ${t.length} 组）`,""),n}buildMatching(e){let t=e.banked_options?.length?e.banked_options:mh(e),n=[`${e.number}. 【匹配题】把陈述和人物字母配对`,"   本题的空里只需要填一个字母，不要写单词或句子。",`   可选字母: ${t.join(" / ")}`];return(e.banked_blanks??[]).forEach((r,i)=>{n.push(`   空${(r.index??i)+1}: ${r.statement??""}`)}),n.push("   请根据音频/视频转写判断每个人说了哪一句，",`   只返回 {空号}.{字母}，例如 1. A 2. C（共 ${(e.banked_blanks??[]).length} 个空）`,"   同一个字母可以在不同题里重复使用，但如果人数与陈述数相同则不要重复。",""),n}buildParagraphMatch(e){let t=e.banked_options?.length?e.banked_options:[..."ABCDEFGHIJKLMNO"],n=[`${e.number}. 【段落信息匹配】阅读带字母的段落，判断每条陈述出自哪一段`,`   可选段落字母: ${t.join(" ")}`,"   【阅读材料】",String(e.text??"").slice(0,12e3),"","   【陈述】"];return(e.banked_blanks??[]).forEach((r,i)=>{n.push(`   ${(r.index??i)+1}. ${r.statement??""}`)}),n.push("","   要求：每条陈述只填一个段落字母，不要写单词或句子；同一个段落可以被多条陈述重复选用。",`   只返回 空号.字母，例如 1. ${t[0]} 2. ${t[t.length-1]}（共 ${(e.banked_blanks??[]).length} 个空）`,""),n}buildSorting(e){let t=[`${e.number}. 【排序题】${e.text}`,"   请先在材料/转写中定位每个选项的原句，再按原句首次出现的先后排序。","   不要按常识、重要性或选项当前顺序排列。"];for(let n of e.options??[])t.push(`   ${n.letter}. ${n.text}`);return t.push("","   要求：只返回排序后的选项字母，格式如：B E A D C F",""),t}buildVideoChoice(e){let t=[`${e.number}. 【视频选择题】${e.text}`,"   请根据前面提供的视频转写内容选择最佳答案。"];for(let n of e.options??[])t.push(`   ${n.letter}. ${n.text}`);return t.push(""),t}buildListeningChoice(e){let t=[`${e.number}. 【听力选择题】${e.text}`,"   请结合前面提供的音频转写内容和题干、选项中的图片信息选择最佳答案。"];for(let n of e.options??[])t.push(`   ${n.letter}. ${n.text}`);return t.push(""),t}buildListeningFillIn(e){let t=String(e.directions??"").toLowerCase(),n=["watch","video","clip","view"].some(i=>t.includes(i))?"视频填空题":"听力填空题",r=[`${e.number}. 【${n}】`,String(e.text??""),"","【答题要求】","1. 这是一个音频/视频理解题，请同时根据转写内容和每个空的左右上下文作答","2. 答案优先照抄转写原文里的片段，取刚好能填进空的最短片段，保留原文的冠词、介词、数字和单位写法，不要同义改写或概括","3. 每空只填写缺失部分，不要重复空格左边或右边已经出现的词","4. 如果左边已有 be going to / I'm going to / we're 等结构，答案要能直接拼进原句并保持语法通顺","5. 表格或列表题可参考行标题、列标题判断该空该填哪一类信息；同一个信息有几种说法时，选最具体、最贴合标题的那一种","6. 答案形态要与空位一致：行标题本身已经表达的含义（如长度、宽度、时长）不要在答案里再写一遍；同一信息有形容词和名词两种写法时，选能直接嵌进整行的那一种","7. 不要填整句，不要串用其他空的答案",""];return(e.banked_blanks??[]).forEach((i,o)=>{r.push(`   空${(i.index??o)+1}: ${i.sentence??""}`),i.label&&r.push(`      行标题: ${i.label}`),(i.left_context||i.right_context)&&(r.push(`      左侧: ${i.left_context??""}`),r.push(`      右侧: ${i.right_context??""}`))}),r.push(""),r}buildVocabTest(e){let t=[`${e.number}. 【词汇题】${e.text}`],n=String(e.text??"").replace(/^\d+[.、)\]]\s*/,"").trim();/^[a-zA-Z\-]+$/.test(n)&&n.length<=20?t.push("   → 选择该英文单词的正确中文释义"):/[\u4e00-\u9fa5]/.test(n)?t.push("   → 选择该中文释义对应的正确英文表达"):(n.includes("_")||n.length>50)&&t.push("   → 根据句子语境选择最合适的单词");for(let r of e.options??[])t.push(`   ${r.letter}. ${r.text}`);return t.push(""),t}buildBankedCloze(e){let t=fs(e),n=[`${e.number}. 【选词填空】请从以下选项中选择最合适的${t?"短语":"单词"}填入空白处：`,`   可选${t?"短语":"单词"}: ${(e.banked_options??[]).join(", ")}`],r="";for(let i of String(e.text??"").split(/\r?\n/))if(i.startsWith("【全文】")){r=i.slice(4).trim();break}return r&&n.push(`   全文: ${r.slice(0,1800)}`),n.push("   注意：题干里的词库一般每个词只能用一次，且必须按语法改变词形。"),String(e.directions??"").trim()&&n.push(`   Directions: ${String(e.directions??"").trim().slice(0,400)}`),hn(e)&&n.push(...Oi),t?n.push("注意：这是短语填空！请填写完整短语（如 'in advance' 而不是 'advance'）。","必要时需要改变短语的形式（如时态、单复数等）。"):n.push(" 注意：必要时需要改变单词形式（如时态、单复数等）。"),n.push(""),(e.banked_blanks??[]).forEach((i,o)=>{let a=String(i.context??""),l=a.length>400?`${a.slice(0,400)}...`:a;n.push(`   空${o+1}: ${l.replace(/<[^>]+>/g,"")}`)}),n.push("","   要求："),t?(n.push("1. 必须填写完整短语（不要只填部分）"),n.push("2. 按顺序给出答案，格式：1. in advance 2. make the most of ...")):n.push("1. 按顺序给出答案，格式：1. word1 2. word2 ..."),n.push(""),n}buildSingleChoice(e){let t=[`${e.number}. 【单选】${e.text}`];for(let n of e.options??[])t.push(` ${n.letter}. ${n.text}`);return t.push(""),t}buildMultipleChoice(e){let t=[`${e.number}. 【多选】${e.text}`,"   （注意：本题有多个正确答案）"];for(let n of e.options??[])t.push(`   ${n.letter}. ${n.text}`);return bh(e)&&t.push("   图片选项必须核对图片人物与听力中的说话者是否对应，包括 he/she；不能只因活动关键词出现在转写中就选该项。"),t.push(""),t}buildTrueFalse(e){return[`${e.number}. 【判断】${e.text}`,"   请根据材料/音频/视频内容判断正误，只回答 T（正确）或 F（错误）。",""]}buildFillIn(e){let t=[`${e.number}. 【填空】${e.text}`];(e.inputs??[]).length>1&&t.push(`   （共 ${(e.inputs??[]).length} 个空）`),hn(e)&&t.push(...Oi),e.banked_options?.length&&(t.push(`   可选词: ${e.banked_options.join(", ")}`),t.push("   （只能从可选词中选择；必要时改变词形：单复数/时态/词性/派生词）"),t.push("   （若空位位于句子开头，首字母必须大写，否则会扣分）"));let n=(e.banked_blanks??[]).map((a,l)=>({blank:a,index:l})).filter(({blank:a})=>!!a.hint),r=(e.banked_blanks??[]).map((a,l)=>({blank:a,index:l})).filter(({blank:a})=>!!a.context),i=Di(e),o=[];if(i.length&&this.vocabStore&&i.forEach((a,l)=>{let u=this.vocabStore?.lookup(a);u&&o.push(`     空${l+1}: ${a} → ${u}`)}),o.length?(t.push("   中文括注对应 Vocabulary 里的原词（用词以它为准）:"),t.push(...o),t.push("   （词形按句子语法自行判断：该用 -ing / -ed / 复数 / 首字母大写时就改，词干不要换词）")):i.length&&(t.push("   中文括注提示:"),i.forEach((a,l)=>{t.push(`     空${l+1}: ${a}`)}),t.push("   （答案是从本单元 Vocabulary 学过的英文表达，请用教材里的固定搭配）")),n.length){t.push("   已给出的字母（题干已印在输入框外面，答案请给完整单词，程序会自动去掉这部分）:"),t.push("   优先使用上下文里 Learning 页出现的搭配词汇，不要换成同前缀的其它词；按当前句子语法调整单复数、时态等词形。");for(let{blank:a,index:l}of n){let u=`     空${(a.index??l)+1}: 已给出 ${a.hint}`;a.candidates?.length&&(u+=`；课文里以它开头的词: ${a.candidates.join(", ")}`),t.push(u)}}if(r.length){t.push("   上下文（只给空位附近的一小段）:");for(let{blank:a,index:l}of r){let u=`     空${(a.index??l)+1}: ${String(a.context??"").slice(0,140)}`,c=String(a.right_context??"").trim();c&&(u+=`  ___  ${c.slice(0,80)}`),t.push(u)}}return t.push(""),t}buildText(e,t="",n=!1){let r=[`${e.number}. 【简答题】${e.text}`];(e.inputs??[]).length>1&&r.push(`   （共 ${(e.inputs??[]).length} 小题）`);let i=`${e.directions??""}
${t??""}`,o=al(String(e.text??""),i),a=n||(e.inputs??[]).length>1;if(o==="en"){let l=a?"请按题号分别编号输出":"不要保留中文原文或题号";r.push(`   （翻译题：把原文完整翻译成英文，只输出英文译文，${l}）`)}else if(o==="zh"){let l=a?"请按题号分别编号输出":"不要保留英文原文或题号";r.push(`   （翻译题：把原文完整翻译成中文，只输出中文译文，${l}）`)}else if(o==="generic"){let l=a?"请按题号分别编号输出":"不要保留原文或题号";r.push(`   （翻译题：请按题目指示完成翻译，只输出译文，${l}）`)}else r.push("   （请提供简洁准确的回答，如果不是翻译题，那么只用英文回答）");return r.push(""),r}buildMyVoiceText(e){return[`${e.number}. 【My voice文字作答】${e.text}`,"   要求：只输出一段可直接填写到输入框的英文介绍。","   限制：500字符以内，不要说明自己无法录音或上传。",""]}buildSpeakingScript(e,t="",n=90,r=!1){let i=Number(n)||90,o=Math.max(1,Math.trunc(i*2.1)),a=Math.max(o+1,Math.trunc(i*2.6)),l=[r?"【口语意图判断】依据指令和题干区分朗读与自主回答。有音频不代表要求跟读。":"【口语录音题】请直接用英文回答，不要复读题目。",`【题目要求】${String(e.text??"").trim().slice(0,900)}`],u=String(t??"").trim();return u&&u!==String(e.text??"")&&l.push(`【题目指示】${u.slice(0,400)}`),this.vocabStore&&this.vocabStore.size&&(l.push("【本单元 Vocabulary（尽量自然地用上这些表达，不要硬塞）】"),l.push(...this.vocabStore.promptLines(24))),l.push("【输出要求】",r?'1. 只输出 JSON。跟读或朗读：{"mode":"read"}；自主回答、描述或复述：{"mode":"answer","script":"可直接朗读的英文回答，不复读题目"}；无法确定：{"mode":"unknown"}。':"1. 只输出可以直接朗读的英文正文；不要标题、不要 markdown、不要括号说明、不要中文。",`2. 回答稿目标 ${i} 秒，长度约 ${o}-${a} 词，句子短、口语化，适合朗读。`,"3. 紧扣题目要求组织内容，并结合相关材料给出具体回答。"),l.join(`
`)}buildDiscussionBoard(e){let t=String(e.text??"").trim().slice(0,1200);return[`${e.number}. 【讨论题】${t}`,"   请用英文写一段 60-90 词、观点明确的讨论回复（3 个要点，可举例），","   直接输出正文，不要标题、不要编号、不要解释。",""]}buildUnknown(e){let t=[`${e.number}. 【题】${e.text}`];for(let n of e.options??[])t.push(`   ${n.letter}. ${n.text}`);return t.push(""),t}buildDropdownSelect(e){let t=e.banked_blanks??[],n=t.some(l=>String(l.context??"").trim()),r=(e.banked_options??[]).join(", ");if(!t.length||!n){let l=[`${e.number}. 【选择填空】${e.text}`],u=t.length||(e.inputs??[]).length||(String(e.text??"").match(/\(\d+\)|\b\d{1,2}\)/g)??[]).length||1;return l.push(`   （共 ${u} 个空，按空号 1..${u} 顺序作答）`),r&&(l.push(`   可选选项: ${r}`),l.push("   （只能从选项中选择；必要时按语法改变词形，句首记得大写）")),l.push("   要求：按顺序给出答案，格式：1. 答案1 2. 答案2 ..."),l.push(""),l}let i=[`${e.number}. 【选择填空】请从选项中选择合适的词填入空白处：`];r&&i.push(`   可选选项: ${r}`);let o=String(e.text??"").split(/\r?\n/).find(l=>l.startsWith("【全文】")),a=o?o.slice(4).trim().slice(0,6e3):String(e.text??"").trim().slice(0,6e3);return a&&i.push(`   全文: ${a}`),i.push(""),t.forEach((l,u)=>{let c=String(l.context??""),d=c.length>400?`${c.slice(0,400)}...`:c;i.push(`   空${u+1}: ${d.replace(/<[^>]+>/g,"")}`)}),i.push("","要求：按顺序给出答案，格式：1. do 2. make ...",""),i}formatInstructions(e){let t=["-".repeat(50),"请按以下格式回答："],n=e.has("SINGLE_CHOICE")||e.has("VOCABULARY_TEST")||e.has("LISTENING_CHOICE")||e.has("VIDEO_CHOICE"),r=e.has("MULTIPLE_CHOICE");if(n&&!r?(t.push("单选题: 直接返回选项字母，如：A 或 1. A"),t.push("注意：每道题只选一个答案！")):r&&!n?(t.push("多选题: 返回多个字母，如：AB 或 1. AB"),t.push("注意：每道题可能有一个或多个正确答案！")):n&&r&&(t.push("混合题型："),t.push("- 单选题: 返回单个字母，如：A"),t.push("- 多选题: 返回多个字母，如：AB"),t.push("请仔细判断每道题是单选还是多选！"),t.push("判断依据：题目明确标注'多选'或有多个正确选项时选多个，否则单选")),(e.has("BANKED_CLOZE")||e.has("DROPDOWN_SELECT"))&&t.push("选词/选择填空: 1. 答案1 2. 答案2 ...（答案可以是多词短语）"),e.has("FILL_IN")&&t.push(`填空题: 每空一行，按空号编号：
1. 答案1
2. 答案2 ...（可多词，保留小数）`),e.has("LISTENING_FILL_IN")&&t.push(`听力/视频填空题: 每空一行，按空号编号：
1. 答案1
2. 答案2 ...（照抄转写原文，保留小数）`),e.has("TRUE_FALSE")&&t.push("判断题: 每题回答 T 或 F，如：1. T 2. F"),e.has("TEXT")){let i=e.get("TEXT")??0;t.push(i>1?`简答题: 1. 答案内容...（本页共 ${i} 道简答题，必须从 1 到 ${i} 逐题编号、每题单独一行输出；答案正文里出现的 Para. 2. / Note 3. 之类引用不是题号，不要省略）`:"简答题: 1. 答案内容...")}return e.has("MY_VOICE_TEXT")&&t.push("My voice文字作答: 1. 英文介绍内容（500字符以内）"),e.has("SORTING")&&t.push("排序题: 按题号返回排序后的字母，如：1. B E A D C F"),e.has("MATCHING")&&t.push("匹配题: 每空一个字母，格式：1. B 2. A 3. F（不要写单词）"),e.has("PARAGRAPH_MATCH")&&t.push("段落信息匹配: 1. H 2. N ...（只填段落字母，同一段可重复）"),e.has("LINK_MATCH")&&t.push("连线匹配: 提示序号配选项字母，格式：1. D 2. C 3. A 4. B（不要写选项原文）"),t.push("-".repeat(50)),t}buildFillFormatHint(e){let t=e.filter(a=>["FILL_IN","DROPDOWN_SELECT"].includes(K(a))),n=a=>me(a)||1,r=t.reduce((a,l)=>a+n(l),0);if(t.length<2||r<2)return"";let i=[],o=0;for(let a of t){let l=n(a);i.push(`小题${a.number} 的局部空号 1..${l} 对应整组空号 ${o+1}..${o+l}`),o+=l}return`
【本题组格式】
本题目组共 ${t.length} 道小题、${r} 个空，请按空号 1..${r} 连续编号作答，不要按小题再分组，也不要在答案里加括号或额外题号，例如：1. answer1 2. answer2 3. answer3
`+i.join(`
`)+`
`}buildDropdownOptionsPrompt(e){if(!e.length)return"";let t=[],n=0;for(let r of e){let i=r.banked_blanks??[];i.forEach((a,l)=>{let u=n+l+1,c=(a.options??[]).map(d=>String(d??"").trim()).filter(Boolean);c.length&&t.push(`   空${u} 候选: ${c.join(" / ")}`)});let o=[...new Set(i.flatMap(a=>a.options??[]).filter(Boolean))];o.length&&!(r.banked_options??[]).length&&(r.banked_options=o),n+=me(r)||i.length||1}return t.length?`
【空位候选】每个空只能从下列候选中选择，尽量按原样（含大小写）作答：
${t.join(`
`)}
`:""}buildGroupPrompt(e,t="",n="",r="",i={}){let o=this.build(e,t,i);return o+=this.buildFillFormatHint(e),(n==="fill_blanks_dropdown_group"||r==="dropdown")&&(o+=this.buildDropdownOptionsPrompt(e)),o}},yh=`你是一个专业的英语教学助手，擅长分析英语题目。
请根据题目要求给出准确答案，注意区分不同题型：
- 词汇匹配题：根据英文选中文，或根据中文选英文
- 选词填空：选择最合适的单词填入
- 阅读理解：基于文章内容作答
- 听力选择题：基于音频转写内容作答
- 视频选择题：基于视频转写内容作答
- 排序题：根据材料出现顺序返回选项字母序列`,Gn=class extends Error{status;body;constructor(e,t=0,n=""){super(e),this.name="AiRequestError",this.status=t,this.body=n}};function wh(){return async s=>{let e=await qe({method:s.method,url:s.url,headers:s.headers,data:s.body,timeout:Math.max(1,Math.round(s.timeout*1e3)),responseType:"text"});return{status:e.status,text:e.text}}}function xh(s){return typeof s=="string"?s:Array.isArray(s)?s.map(e=>typeof e=="string"?e:e&&typeof e=="object"&&typeof e.text=="string"?e.text:"").join(""):""}var kn=class{config;enabled;conversationHistory=[];materialMessages=[];currentChapterId=null;accumulatedPassages=new Set;_useMaxCompletionTokens=!1;_omitTemperature=!1;_transport;_log;_sleep;_random;_stopRequested;constructor(e){this.config=e.config,this.enabled=lt(e.config),this._transport=e.transport??wh(),this._log=e.log??(()=>{}),this._sleep=e.sleep??(t=>new Promise(n=>setTimeout(n,t*1e3))),this._random=e.random??Math.random,this._stopRequested=e.stopRequested??(()=>!1)}startNewChapter(e){this.currentChapterId=String(e??""),this._log(` 记录章节: ${this.currentChapterId.slice(0,50)}`)}forceReset(e){this.conversationHistory=[],this.materialMessages=[],this.currentChapterId=String(e??""),this.accumulatedPassages=new Set,this._log(` 强制重置章节: ${this.currentChapterId.slice(0,50)}`)}addPassageIfNew(e){return this.addContextIfNew(e,"阅读材料","材料")}addAudioTranscriptIfNew(e){return this.addContextIfNew(e,"听力音频转写","音频转写")}addVideoTranscriptIfNew(e){return this.addContextIfNew(e,"视频转写","视频转写")}addContextIfNew(e,t,n){let r=String(e??"");if(!r.trim()||t==="阅读材料"&&r.length<50)return!1;let i=$n(r).slice(0,16);if(this.accumulatedPassages.has(i))return this._log(`    ${n}已存在，跳过`),!1;this.accumulatedPassages.add(i);let o=this.accumulatedPassages.size;return this.materialMessages.push({role:"user",content:`【${t} ${o}】

${r}

请理解以上内容，等待后续问题。`}),this.materialMessages.push({role:"assistant",content:`我已理解${n} ${o}。请提出问题。`}),this._log(`    新增${n}（${r.length}字符），当前共${this.accumulatedPassages.size}份上下文`),!0}_screenshotDataUrl(e){return e?typeof e=="string"?e.startsWith("data:")?e:`data:image/png;base64,${e}`:`data:image/png;base64,${lr(e)}`:null}_chatUrl(){return`${String(this.config.base_url??"").replace(/\/+$/,"")}/chat/completions`}_headers(){return{"Content-Type":"application/json",Authorization:`Bearer ${String(this.config.api_key??"")}`}}_rejectsMaxTokensField(e){let t=e.toLowerCase();return t.includes("max_tokens")?["max_completion_tokens","unsupported parameter","not supported","unrecognized","unknown parameter","extra_forbidden"].some(n=>t.includes(n)):!1}_rejectsTemperature(e){let t=e.toLowerCase();return t.includes("temperature")?["unsupported","not supported","only the default","does not support","not allowed","cannot be","must be 1","invalid_value"].some(n=>t.includes(n)):!1}_isBudgetRejection(e){let t=e.toLowerCase();return this._rejectsMaxTokensField(t)?!1:["max_tokens","max_completion_tokens","max output","too large","maximum context","must be <=","at most"].some(n=>t.includes(n))}_isRegionBlocked(e,t){if(e!==403)return!1;let n=t.toLowerCase();return n.includes("unsupported_country_region_territory")||n.includes("country, region, or territory not supported")}_errorSummary(e,t=160){let n="";try{let r=JSON.parse(e),i=o=>{if(typeof o=="string")return o;if(!o||typeof o!="object")return"";let a=o;for(let l of["message","detail"])if(typeof a[l]=="string"&&String(a[l]).trim())return String(a[l]).trim();return i(a.error)};n=i(r)}catch{n=e}return n.replace(/\s+/g," ").trim().slice(0,t)}_parseModelList(e){let t;try{t=JSON.parse(e)}catch{return null}let n=[];if(Array.isArray(t))n.push(...t);else if(t&&typeof t=="object"){let i=t;for(let o of["data","models"])Array.isArray(i[o])&&n.push(...i[o])}let r=new Set;for(let i of n){let o=typeof i=="string"?i:i&&typeof i=="object"?i.id??i.name:null;if(typeof o!="string")continue;let a=o.trim();a&&r.add(a)}return[...r].sort()}_chatBody(e,t){let n={model:this.config.model,messages:e};return this._useMaxCompletionTokens?n.max_completion_tokens=t:n.max_tokens=t,this._omitTemperature||(n.temperature=this.config.temperature),n}_isImageUnsupportedError(e){let t=String(e instanceof Error?e.message:e).toLowerCase();if(!["image","vision","multimodal","image_url","unsupported content"].some(r=>t.includes(r)))return!1;let n=e instanceof Gn?e.status:0;return!n||[400,404,413,415,422].includes(n)}async _post(e,t){let n=await this._transport({url:this._chatUrl(),method:"POST",headers:this._headers(),body:JSON.stringify(e),timeout:t}),r=Number(n.status)||0;if(r<200||r>=300)throw new Gn(`HTTP ${r}: ${n.text.slice(0,800)}`,r,n.text);let i;try{i=JSON.parse(n.text)}catch{throw new Gn("响应不是 JSON",r,n.text)}if(!i||typeof i!="object")throw new Gn("响应结构异常",r,n.text);return i}async ask(e,t={}){if(!this.enabled)return this._log("    未配置 AI 接口，无法调用大模型作答"),null;let n=this._screenshotDataUrl(t.screenshot);if(t.requireImage&&!n)return this._log("   需要题目图片上下文但截图不可用，停止作答"),null;let r=Math.max(1,Math.trunc(t.retryCount??3)),i=t.timeout??120,o=t.stopRequested??this._stopRequested,a=Math.max(Number(this.config.max_tokens??0)||0,32768),l=a,u={maxTokensField:!1,temperature:!1};for(let c=0;c<r;c+=1){if(o())return null;try{let d=c>0?`${e}

【重要】请直接给出最终答案，不要输出推理过程，不要解释。`:e,p=n?{role:"user",content:[{type:"text",text:d},{type:"image_url",image_url:{url:n}}]}:{role:"user",content:d},h=[{role:"system",content:yh},...this.materialMessages,...this.conversationHistory,p],f=h.reduce((y,w)=>{let v=w.content;if(typeof v=="string"){let k=(v.match(/[\u4e00-\u9fff]/g)??[]).length,E=Math.max(0,v.length-k);return y+4+Math.ceil(k*1.5+E/4)}return Array.isArray(v)?y+4+v.reduce((k,E)=>{if(E&&typeof E=="object"&&"text"in E&&typeof E.text=="string"){let I=(E.text.match(/[\u4e00-\u9fff]/g)??[]).length,O=Math.max(0,E.text.length-I);return k+Math.ceil(I*1.5+O/4)}return k+256},0):y+4},0);this._log(`    正在发送题目并等待大模型回答（约 ${f} tokens，模型 ${this.config.model||"未指定"}）...`),l=a;let g;for(;;)try{g=await this._post(this._chatBody(h,l),i);break}catch(y){let w=y instanceof Error?y.message:String(y);if(!u.maxTokensField&&this._rejectsMaxTokensField(w)){u.maxTokensField=!0,this._useMaxCompletionTokens=!0,this._log("    接口不支持 max_tokens，改用 max_completion_tokens 重试");continue}if(!u.temperature&&this._rejectsTemperature(w)){u.temperature=!0,this._omitTemperature=!0,this._log("    接口不支持自定义 temperature，省略该参数重试");continue}if(this._isBudgetRejection(w)&&l>4096){l=Math.floor(l/2),this._log(`    模型不接受 max_tokens，减半到 ${l} 重试`);continue}throw y}a=l;let _=(Array.isArray(g.choices)?g.choices:[])[0],b=_?.finish_reason,x=xh(_?.message?.content??"").trim();if(!x){if(b==="length"){if(c===r-1)return this._log("推理耗尽 token，已达到最大重试次数"),null;a<32768&&(a=Math.min(a*2,32768)),this._log(`推理耗尽 token（finish_reason=length），使用 max_tokens=${a} 和简化问法重试`);continue}return this._log(`模型返回空内容（finish_reason=${String(b)}）`),null}return this._log(`    已收到大模型回答（${x.length} 字）`),t.remember!==!1&&(this.conversationHistory.push({role:"user",content:e}),this.conversationHistory.push({role:"assistant",content:x}),this.conversationHistory=this.conversationHistory.slice(-20)),x}catch(d){if(n&&this._isImageUnsupportedError(d)){if(t.requireImage)return this._log("   接口无法识别题目图片，停止作答"),null;n=null,this._log("   接口拒绝图片，改用纯文本重试")}if(c<r-1){let h=2**c+this._random();await this._sleep(h)}let p=d instanceof Error?d.message:String(d);this._log(`AI调用失败: ${p.slice(0,200)}`)}}return null}_probeBody(){let e={model:this.config.model,messages:[{role:"user",content:"ping"}]};return this._useMaxCompletionTokens?e.max_completion_tokens=16:e.max_tokens=1,e}async testConnection(e=15){if(!this.enabled)return{ok:!0,apiOk:!1,apiFail:!1,apiStatus:"未配置 API"};let t=Date.now();try{let n=()=>this._transport({url:this._chatUrl(),method:"POST",headers:this._headers(),body:JSON.stringify(this._probeBody()),timeout:e}),r=await n(),i=Number(r.status)||0;i===400&&!this._useMaxCompletionTokens&&this._rejectsMaxTokensField(r.text)&&(this._useMaxCompletionTokens=!0,r=await n(),i=Number(r.status)||0);let o=Date.now()-t;if(i>=200&&i<300)return{ok:!0,apiOk:!0,apiFail:!1,apiStatus:`接口正常 · ${(o/1e3).toFixed(1)} s`,elapsedMs:o,statusCode:i};if(this._isRegionBlocked(i,r.text))return{ok:!1,apiOk:!1,apiFail:!0,apiStatus:`当前网络/代理地区不受支持 · ${i}`,elapsedMs:o,statusCode:i};if(i===401||i===403)return{ok:!1,apiOk:!1,apiFail:!0,apiStatus:`API Key 无效 · ${i}`,elapsedMs:o,statusCode:i};let a=this._errorSummary(r.text);return{ok:!1,apiOk:!1,apiFail:!0,apiStatus:a?`接口异常 · ${i}：${a}`:`接口异常 · ${i}`,elapsedMs:o,statusCode:i}}catch(n){return{ok:!1,apiOk:!1,apiFail:!0,apiStatus:`接口连不上 · ${n instanceof Error?n.name:"Error"}`,error:n instanceof Error?n.message:String(n)}}}async fetchModels(e={}){let t=String(e.base_url??this.config.base_url??"").trim().replace(/\/+$/,""),n=String(e.api_key??this.config.api_key??"").trim();if(!t)return{ok:!1,models:[],status:"请先填写接口地址"};let r={Accept:"application/json"};n&&(r.Authorization=`Bearer ${n}`);try{let i=await this._transport({url:`${t}/models`,method:"GET",headers:r,body:"",timeout:e.timeout??15}),o=Number(i.status)||0,a=String(i.text??"");if(this._isRegionBlocked(o,a))return{ok:!1,models:[],status:"拉取失败：当前网络/代理地区不受支持（HTTP 403）",statusCode:o};if(o===401||o===403)return{ok:!1,models:[],status:`拉取失败：API Key 无效或未授权（HTTP ${o}）`,statusCode:o};if(o===404)return{ok:!1,models:[],status:"拉取失败：接口不支持 /models（HTTP 404），请手动填写模型名",statusCode:o};if(o<200||o>=300){let u=this._errorSummary(a);return{ok:!1,models:[],status:`拉取失败：接口异常（HTTP ${o}）${u?`：${u}`:""}`,statusCode:o}}let l=this._parseModelList(a);return l?l.length?{ok:!0,models:l,status:`已拉取 ${l.length} 个模型`,statusCode:o}:{ok:!1,models:[],status:"接口未返回可用模型，请手动填写模型名",statusCode:o}:{ok:!1,models:[],status:"拉取失败：返回格式无法识别，请手动填写模型名",statusCode:o}}catch(i){let o=i instanceof Error?i.name:"Error";return{ok:!1,models:[],status:`拉取失败：接口连不上（${o}）`,error:i instanceof Error?i.message:String(i)}}}};function Sh(s){let e=String(s??"").toLowerCase();return/失败|异常|错误|阻断/.test(e)||/\b(error|exception|traceback|fatal)\b/.test(e)?"error":/警告|重试|超时|跳过|未找到|未能|没有找到|请手动/.test(e)||/(未|没有).{0,6}(完成|成功|提交|就绪)/.test(e)||/\b(warning|warn|retry|timeout|skipped)\b/.test(e)?"warning":/成功|完成|就绪|已提交/.test(e)?"success":"info"}var kh=/^[\s=*\-–—_]+$/,vh=["api_key","token_full","answer_api_secret","stt_api_key","stt_tencent_secret_id","stt_tencent_secret_key","tts_api_key"];function Es(s){return s?[...new Set(vh.map(e=>String(s[e]??"").trim()).filter(Boolean))]:[]}var Th="unipus.logs.v1",Eh=300,Ah=6*60*60*1e3,Ml=5,Ch="_default";function Mh(s=new Date){let e=t=>String(t).padStart(2,"0");return`${e(s.getHours())}:${e(s.getMinutes())}:${e(s.getSeconds())}`}function Ih(s=new Date){let e=t=>String(t).padStart(2,"0");return`${s.getFullYear()}-${e(s.getMonth()+1)}-${e(s.getDate())}`}var Rh=new Set(["debug","info","success","warning","error"]);function Il(s){if(!s||typeof s!="object")return null;let e=s,t=String(e.message??"").trim();if(!t)return null;let n=String(e.level??"info"),r=Number(e.id);return{id:Number.isFinite(r)&&r>0?Math.trunc(r):0,time:String(e.time??""),message:t,level:Rh.has(n)?n:"info",...e.date?{date:String(e.date)}:{}}}var vn=class{maxEntries;debugMode;persist;persistKey;persistScope;persistLimit;persistMaxAgeMs;_hasExplicitScope;_now;_entries=[];_id=0;_configSecrets=[];_extraSecrets=[];_secrets=[];_subscribers=new Set;constructor(e={}){this.maxEntries=Math.max(1,Math.trunc(e.maxEntries??500)),this.debugMode=!!e.debugMode,this.persist=e.persist===!0,this.persistKey=e.persistKey??Th;let t=String(e.persistScope??"").trim();this._hasExplicitScope=!!t,this.persistScope=t||Ch,this.persistLimit=Math.max(1,Math.trunc(e.persistLimit??Eh));let n=e.persistMaxAgeMs;this.persistMaxAgeMs=typeof n=="number"&&Number.isFinite(n)&&n>=0?Math.trunc(n):Ah,this._now=e.now??(()=>Date.now()),e.secrets&&this.setSecrets(e.secrets),e.config&&this.setConfig(e.config),this.persist&&this._loadPersisted()}get entries(){return this._entries}get size(){return this._entries.length}subscribe(e){return this._subscribers.add(e),()=>{this._subscribers.delete(e)}}clear(){if(this._entries=[],!this.persist)return;let{store:e}=this._readPersistedStore();delete e.scopes[this.persistScope],this._writePersistedStore(e)}_readPersistedStore(){let e={version:2,scopes:{}},t;try{t=Ze(this.persistKey,null)}catch{return{store:e,dirty:!1}}if(t==null)return{store:e,dirty:!1};if(typeof t=="string")try{t=JSON.parse(t)}catch{return{store:e,dirty:!0}}if(Array.isArray(t)){if(this._hasExplicitScope)return{store:e,dirty:!0};let a=t.map(l=>Il(l)).filter(l=>l!==null).slice(-this.persistLimit);return a.length&&(e.scopes[this.persistScope]={updatedAt:this._now(),entries:a}),{store:e,dirty:!1}}if(!t||typeof t!="object")return{store:e,dirty:!0};let n=t,r=n.scopes;if(n.version!==2||!r||typeof r!="object"||Array.isArray(r))return{store:e,dirty:!0};let i=this._now(),o=!1;for(let[a,l]of Object.entries(r)){if(!a||!l||typeof l!="object"||Array.isArray(l)){o=!0;continue}let u=l,c=Number(u.updatedAt);if(!Number.isFinite(c)||c<0){o=!0;continue}if(this.persistMaxAgeMs>0&&i-c>this.persistMaxAgeMs){o=!0;continue}if(!Array.isArray(u.entries)){o=!0;continue}let d=[];for(let p of u.entries){let h=Il(p);h?d.push(h):o=!0}if(!d.length){o=!0;continue}e.scopes[a]={updatedAt:c,entries:d.slice(-this.persistLimit)}}return{store:e,dirty:o}}_writePersistedStore(e){try{Object.keys(e.scopes).length?Xe(this.persistKey,e):xa(this.persistKey)}catch{}}_loadPersisted(){let{store:e,dirty:t}=this._readPersistedStore();t&&this._writePersistedStore(e);let n=e.scopes[this.persistScope];!n||!n.entries.length||(this._entries=n.entries.slice(-this.maxEntries),this._id=this._entries.reduce((r,i)=>Math.max(r,i.id),0))}_persistEntries(){if(!this.persist)return;let{store:e}=this._readPersistedStore(),t=this._entries.slice(-this.persistLimit);t.length?e.scopes[this.persistScope]={updatedAt:this._now(),entries:t}:delete e.scopes[this.persistScope];let n=Object.keys(e.scopes);if(n.length>Ml){let r=n.filter(i=>i!==this.persistScope).sort((i,o)=>e.scopes[i].updatedAt-e.scopes[o].updatedAt);for(let i of r){if(Object.keys(e.scopes).length<=Ml)break;delete e.scopes[i]}}this._writePersistedStore(e)}_rebuildSecrets(){this._secrets=[...new Set([...this._configSecrets,...this._extraSecrets])].sort((e,t)=>t.length-e.length)}setConfig(e){e&&(typeof e.debug_mode=="boolean"&&(this.debugMode=e.debug_mode),this._configSecrets=Es(e),this._rebuildSecrets())}setSecrets(e){this._extraSecrets=[...new Set(e.map(t=>String(t??"").trim()).filter(Boolean))],this._rebuildSecrets()}redact(e){let t=String(e??"");for(let n of this._secrets)t=t.split(n).join("••••");return t}log(e,t){let n=String(e??"").trim();if(!n||kh.test(n))return null;let r=t??Sh(n);if(r==="debug"&&!this.debugMode)return null;let i=new Date(this._now()),o={id:this._id+=1,time:Mh(i),date:Ih(i),message:this.redact(n),level:r};this._entries.push(o),this._entries.length>this.maxEntries&&this._entries.splice(0,this._entries.length-this.maxEntries),this._persistEntries();for(let a of[...this._subscribers])try{a(o)}catch{}return o}debug(e){return this.log(e,"debug")}info(e){return this.log(e,"info")}success(e){return this.log(e,"success")}warn(e){return this.log(e,"warning")}error(e,t){let n=t===void 0?"":t instanceof Error?`: ${t.name}: ${t.message}`:`: ${String(t)}`;return this.log(`${e}${n}`,"error")}snapshot(){return this._entries.map(e=>({...e}))}};function qt(s){return String(s??"").replace(/\s+/g," ").trim().toLowerCase()}function Ph(s){return String(s??"").split("/").map(e=>qt(e)).filter(Boolean)}function As(s,e,t){return JSON.stringify([s,e,t])}function Pl(s,e,t){return As(s,Ph(e),qt(t))}function ct(s){return!!s&&typeof s=="object"&&!Array.isArray(s)}function Ll(s){if(!ct(s)||s.role==="unit"||s.role==="section"||s.role==="node")return!1;let e=s.children;return!(Array.isArray(e)&&e.length>0)}function Ol(s){let e=String(s.caption??"").trim(),t=String(s.name??"").trim();return`${e} ${t}`.trim()}function Dl(s){return typeof s=="number"&&Number.isFinite(s)&&s>=0&&s<=100}function Lh(s){if(!s.length||!s.every(Ll))return null;let e=s,t=e.map(p=>p.scoreTaskFlag),n;t.some(p=>p===!0)?n=!0:t.every(p=>p===!1)?n=!1:n=null;let r=0,i=0,o=[],a=[];for(let p of e){if(!Dl(p.score))continue;let h=p.score;if(o.push(h),p.scoreTaskFlag===!0){a.push(h);let f=p.taskQuesTotalScore;typeof f=="number"&&Number.isFinite(f)&&f>0&&(r+=h*f,i+=f)}}let l;i>0?l=_e(r/i,1):a.length?l=_e(a.reduce((p,h)=>p+h,0)/a.length,1):o.length?l=_e(o.reduce((p,h)=>p+h,0)/o.length,1):l=null;let c=e.map(p=>p.finishProgress).filter(p=>typeof p=="number"&&Number.isFinite(p)),d;if(c.length===e.length&&c.every(p=>p>=100))d=100;else if(c.some(p=>p>0)){let p=c.reduce((h,f)=>h+f,0)/e.length;d=Math.max(1,Math.min(99,St(_e(p))))}else c.some(p=>p===0)?d=0:d=null;return{scored:n,score:l,progress:d}}function Nl(s){let e=new Map,t=new Map,n=(i,o,a)=>{if(!ct(i))return;let l=Ol(i),u=i.children;if(Array.isArray(u)&&u.length){if(i.role==="node"&&l){let f=Lh(u);if(f){let g=As(o,a.map(_=>qt(_)),qt(l)),m=t.get(g)??[];m.push(f),t.set(g,m)}}for(let f of u)n(f,o,l?[...a,l]:a);return}if(i.role==="unit"||i.role==="section"||i.role==="node"||!l)return;let c=As(o,a.map(f=>qt(f)),qt(l)),d=i.finishProgress,p={scored:typeof i.scoreTaskFlag=="boolean"?i.scoreTaskFlag:null,score:Dl(i.score)?_e(i.score,1):null,progress:typeof d=="number"&&Number.isFinite(d)?St(d):null},h=e.get(c)??[];h.push(p),e.set(c,h)};for(let i of s??[]){let o=i?.unit_id;if(o){for(let a of i.tree??[])if(ct(a)&&a.nodeId===o&&a.role==="unit"){for(let l of Array.isArray(a.children)?a.children:[])n(l,o,[]);break}}}let r=new Map;for(let[i,o]of e)r.set(i,o.length===1?o[0]:null);for(let[i,o]of t)r.has(i)||r.set(i,o.length===1?o[0]:null);return r}function $l(s){let e=new Map;for(let t of s??[]){let n=t?.unit_id;if(n){for(let r of t.tree??[])if(ct(r)&&r.nodeId===n&&r.role==="unit"){let i=String(r.name||r.caption||"").trim();i&&e.set(n,i.replace(/\s+/g," "));break}}}return e}function Oh(s){return s.map(e=>Pl(String(e._unit_id??""),e.section??"",e.l1_title??""))}var Dh=/^(?:已锁定|加载中\.{0,3}|loading\.{0,3}|locked)$/i;function Bl(s,e){let t=Oh(s),n=new Map;for(let r of t)n.set(r,(n.get(r)??0)+1);s.forEach((r,i)=>{let o=t[i],a=r._unit_id&&n.get(o)===1?e.get(o)??null:null;if(r.is_scored=a?a.scored:null,r.score=a?a.score:null,r.progress=a?a.progress:null,r.status==="unknown"&&typeof r.progress=="number"&&Number.isInteger(r.progress)){let l=String(r.status_text??"").trim(),u=!l||Dh.test(l);r.progress>=100?(r.status="done",u&&(r.status_text="已完成")):r.progress>0&&(r.status="doing",u&&(r.status_text="进行中"))}})}function Fl(s){return typeof s!="number"||!Number.isFinite(s)?"":Number.isInteger(s)?String(s):String(Number(s.toPrecision(6)))}function Ul(s){return s===!0?"计分":s===!1?"不计分":"计分未知"}function Ji(s,e=!1){return!(e&&s.is_scored===!1)}var eo=new Set(["https://ucloud.unipus.cn","https://uai.unipus.cn"]);function Rl(s,e){if(!s)return{};try{let t=JSON.parse(s.getItem(e)||"{}");return ct(t)?t:{}}catch{return{}}}async function Hl(s,e,t={}){let n=e.map(m=>String(m??"").trim()).filter(Boolean),r=t.origin??(typeof location<"u"&&location?location.origin:"");if(!eo.has(r)||!/^\d+$/.test(String(s??"")))return{units:[],failed:n.length};let i=t.storage!==void 0?t.storage:typeof localStorage<"u"?localStorage:null,o=t.fetchImpl??(typeof fetch=="function"?fetch:null);if(!o)return{units:[],failed:n.length};let a=Rl(i,"__token"),l=Rl(i,"PORTAL_STATE_PERSISTENT"),u=ct(l.tokenInfo)?l.tokenInfo:{},c=a.jwt||l.Authorization||u.jwt,d=typeof c=="string"&&c?{Authorization:c}:{},p=new AbortController,h=t.timeoutMs??12e3,f=setTimeout(()=>p.abort(),h),g=async m=>{let _=await o(m,{headers:d,credentials:"same-origin",signal:p.signal});if(!_.ok)throw new Error("records unavailable");let b=await _.json();if(!ct(b)||b.code!==1||b.success===!1||!b.value)throw new Error("records unavailable");return ct(b.value)?b.value:{}};try{let m=await g("/api/account/user/info"),_=ct(m.userInfo)?m.userInfo:{},b=_.appUserId,x=_.ssoId;if(!b||!x)throw new Error("no user");let y=await Promise.all(n.map(async w=>{try{let v=new URLSearchParams({id:String(s),nodeId:w,appUserId:String(b),ssoId:String(x)}),k=await g(`/api/tla/learningDetail/studyRecord/unitTaskSituation?${v.toString()}`);if(!Array.isArray(k.list))throw new Error("no tree");return{unit_id:w,tree:k.list}}catch{return null}}));return{units:y.filter(w=>w!==null),failed:y.filter(w=>w===null).length}}catch(m){return t.log?.(`学习记录读取失败：${m instanceof Error?m.message:String(m)}`),{units:[],failed:n.length}}finally{clearTimeout(f)}}function ql(s,e,t){if(!s?.length||!e?.length)return[];let n=new Set(e.map(l=>String(l._unit_id??"")).filter(Boolean));if(!n.size)return[];let r=new Set(e.filter(l=>!!l._unit_id).map(l=>Pl(String(l._unit_id??""),l.section??"",l.l1_title??""))),i=new Map;for(let l of e){let u=String(l._unit_id??""),c=String(l.unit_label??"").trim();u&&c&&!i.has(u)&&i.set(u,c)}let o=new Map,a=(l,u,c,d)=>{if(!ct(l))return;let p=Ol(l),h=As(u,c.map(v=>qt(v)),qt(p));if(p&&r.has(h))return;let f=d||p,g=l.children;if(Array.isArray(g)&&g.length){let v=p?[...c,p]:c;for(let k of g)a(k,u,v,f);return}if(!Ll(l)||!p)return;let m=l.scoreTaskFlag===!0||l.required===!0||l.isRequired===!0,_=l.finishProgress,b=typeof _=="number"&&Number.isFinite(_)&&_>=100;if(!m||b)return;let x=f||p,y=`${u}\0${x}`,w=o.get(y);w||(w={unitId:u,module:x,items:[]},o.set(y,w)),w.items.push(p)};for(let l of s){let u=String(l?.unit_id??"");if(!(!u||!n.has(u))){for(let c of l.tree??[])if(ct(c)&&c.nodeId===u&&c.role==="unit"){for(let d of Array.isArray(c.children)?c.children:[])a(d,u,[],"");break}}}return[...o.values()].map(l=>({unit_id:l.unitId,unit_name:i.get(l.unitId)||t?.get(l.unitId)||l.unitId,module:l.module,count:l.items.length,items:l.items}))}function Vl(s,e=2){let t=[];for(let n of s??[]){let r=n.items??[],i=r.slice(0,e).join("、");r.length>e&&(i+=" 等");let o=i?`（${i}）`:"";t.push(`[警告] ${n.unit_name} 学习记录中有 ${n.count} 项「${n.module}」必修/计分任务未完成${o}，「教程目录」中无对应入口，请前往对应模块（如手机端 App）单独完成`)}return t}var Nh=["iframe#ipublish-pc-book-easy-iframe",'iframe[id*="ipublish"][id*="iframe"]','iframe[src*="ipub.unipus.cn"]'],$h=["#backlayer iframe",'iframe[src*="uexercise.unipus.cn"]'],no='[data-ipublish-question-group-type], [data-ipublish-event-type="question-submit"]',Bh='[data-lexical-node-type="quiz-paper-link"], .quiz-paper-link',Fh='[class*="unitTabScrollContainer"], [class*="taskItemInnerLayout"], [class*="nodeItemInnerLayout"]',ro='#menuBox.student-menu-ucontent, [class*="menupage--menupageBox"] li.group.courseware, ul > li.group.courseware',Ms=/\/app\/cmgt\/(?:resource|course)-detail\/([^/?#]+)/i;function Tn(s){let e=Is(s);return e?Ms.exec(e.pathname)?.[1]??(e.searchParams.get("courseResourceId")??e.searchParams.get("resourceId")??"").trim():""}var Uh=/^\/(?:sso|login)(?:\/|$)/i;function Is(s){try{return new URL(s)}catch{return null}}function Wt(s){return s||(typeof document<"u"?document:null)}function Vt(s,e){if(!s)return!1;try{return!!s.querySelector(e)}catch{return!1}}function _r(s){return Vt(Wt(s),Fh)}function Gt(s){return Vt(Wt(s),ro)}function to(s){let e=Wt(s);return Vt(e,"#username")&&Vt(e,"#password")}function Gl(s){let e=String(s??"");if(!e.includes("publishpc_default"))return!1;let t=Is(e);if(!t)return!1;let n=t.hostname.toLowerCase();return n==="unipus.cn"||n.endsWith(".unipus.cn")}function Wl(s,e){return/\/(?:testing|quiz)\//i.test(s.pathname)||/[?&](?:quiz|testing)=/i.test(s.search)||/quiz/i.test(s.pathname)?!0:Vt(e,Bh)}function Be(s){let e=Wt(s);if(!e)return null;for(let t of Nh)try{let n=e.querySelector(t);if(n&&n.nodeType===1&&n.tagName==="IFRAME")return n}catch{}return null}function En(s){let e=Wt(s);if(!e)return null;for(let t of $h)try{let n=e.querySelector(t);if(n&&n.nodeType===1&&n.tagName==="IFRAME")return n}catch{}return null}function Hh(s){if(!s)return null;try{return s.contentDocument??null}catch{return null}}function zl(s,e){if(Gl(s))return!0;let t=Wt(e);if(Vt(t,no))return!0;let n=Hh(Be(t));return Vt(n,no)}function qh(s){let e=Wt(s);try{return e?.defaultView?.location?.href??""}catch{return""}}function kt(s,e){let t=String(s??qh(e)),n=Is(t);if(!n)return"other";let r=n.hostname.toLowerCase(),i=Wt(e),o=r==="unipus.cn"||r.endsWith(".unipus.cn");if(o&&(Uh.test(n.pathname)||/\/login(?:\/|$)/i.test(n.pathname)))return"sso";if(r==="uai.unipus.cn"||r==="ucloud.unipus.cn")return _r(i)?"ucloud_directory":to(i)?"sso":Ms.test(n.pathname)?"ucloud_directory":"ucloud_home";if(r==="u.unipus.cn")return Gt(i)||/\/courseCatalog\b/i.test(n.pathname)?"ucloud_directory":to(i)?"sso":"other";if(Gl(t))return"player_v3_shell";if(r==="ipub.unipus.cn")return Wl(n,i)?"player_v3_quiz_frame":"player_v3_frame";if(r==="ucontent.unipus.cn"){if(Vt(i,no))return Wl(n,i)?"player_v3_quiz_frame":"player_v3_frame";if(Be(i))return"player_v3_shell";let a=(()=>{try{return decodeURIComponent(n.hash||"")}catch{return n.hash||""}})();if(a.includes("/course-v3:")||a.includes("course-v3:"))return"player_v3_shell";if(a.includes("/course-v2:")||a.includes("course-v2:")||/(?:^|\/)pc\.html$/i.test(n.pathname)||n.searchParams.has("courseResourceId"))return"player_v2"}return o&&to(i)?"sso":"other"}function Cs(s,e){return(s.get(e)??"").trim()}function br(s){let e=Is(String(s??""));if(!e||e.hostname!=="ucontent.unipus.cn")return["",""];let t=Cs(e.searchParams,"courseResourceId"),n=Cs(e.searchParams,"sourceCallBackUrl"),r=0;for(;!t&&n&&r<4;){r+=1;let a=null;try{a=new URL(n,e.href)}catch{break}t=Cs(a.searchParams,"courseResourceId"),n=Cs(a.searchParams,"sourceCallBackUrl")}if(!/^\d+$/.test(t))return["",""];let i=e.hash.replace(/^#/,"");try{i=decodeURIComponent(i)}catch{}let o=/\/courseware\/([^/]+)/.exec(i);return[t,o?o[1]:""]}var yr='[class*="taskItemInnerLayout"], [class*="nodeItemInnerLayout"]',mt='[class*="unitTabScrollContainer"]',Zl='[class*="taskTypeName"], [class*="nodeTypeName"]',Vh='[class*="nodePassStateTip"], [class*="taskPassStateTip"], [class*="PassStateTip"], [class*="passStateTip"]',Wh='[class*="taskStateContainer"], [class*="nodeStateContainer"]',Gh='[class*="taskRequireIcon"], [class*="nodeRequireIcon"]',Xl='.ant-spin-spinning, [aria-busy="true"]',so=".ant-collapse-header",Jl=/^(?:已锁定|加载中\.{0,3}|loading\.{0,3}|locked)$/i,zh=/^id-(.+)-tab$/,ao=/preview|intro|预备|预习|准备|starter|start\s*up|导学/i,wr=/unit\s*([0-9]+)/i,jh=[".pc-header-tabs-container .pc-tab-row > .tab",".pc-header-tabs-container .ant-col.tab",'.pc-tab-row > [class*="pc-header-tab"]'],Qh=[".pc-header-tasks-row > .pc-task",":scope > div > div > .pc-header-tasks-row > .pc-task"],Kh=[".pc-header-tasks-container",".pc-header-tasks-layout"];function J(s,e,t="info"){if(!s)return;let n=String(e??"");if(typeof s=="function"){s(n,t);return}try{t==="error"?s.error(n):t==="warning"?s.warn(n):t==="debug"?s.debug(n):t==="success"?s.success(n):s.info(n)}catch{}}function zt(s,e="单元切换已停止"){if(s?.aborted)throw new Error(e)}function jl(s){let e=s/1e3;return Number.isInteger(e)?String(e):String(Number(e.toFixed(3)))}function jt(s){return s?.defaultView??null}function st(s,e){return F(s,e)}function lo(s){return s.querySelector(Vh)??s.querySelector(Wh)}function Yh(s){try{return s.querySelector(`:scope > ${so}`)}catch{for(let e of s.children)if(e.matches(so))return e;return null}}function Zh(s){return s.querySelector(".icon-yiwancheng-")?"已完成":s.querySelector(".icon-jinhangzhong")?"进行中":s.querySelector(".icon-todo")?"未开始":""}function eu(s,e){let t=s.querySelector('#menuBox.student-menu-ucontent, [class*="menupage--menupageBox"]')??s,n=[...t.querySelectorAll("ul")].filter(c=>!!c.querySelector("li.group.courseware")),r=n.filter(c=>!n.some(d=>d!==c&&d.contains(c))),i=r.length?r:[t],o=[],a=new Set,l=0,u=c=>{let d=[...c.querySelectorAll(".name")].find(h=>h.closest("li")===c);if(d)return R(Q(d));let p=c.cloneNode(!0);for(let h of p.querySelectorAll("ul, ol, li"))h.remove();return R(Q(p))};return i.forEach((c,d)=>{let p="",h=d,f="",g=[...c.querySelectorAll("li.unit, li.section, li.group.courseware")];for(let m of g){if(m.matches("li.unit")){p=u(m);let I=wr.exec(p);h=I?Math.max(0,Number(I[1])-1):d,f="";continue}if(m.matches("li.section")){f=u(m);continue}if(!m.matches("li.group.courseware")||a.has(m))continue;a.add(m);let _=l;if(l+=1,!st(m,e))continue;let b=m.querySelector(".name a"),x=b??m.querySelector(".name"),w=R(b?.getAttribute("title")??"")||R(Q(x));if(!w)continue;let v=Zh(m),k=m.querySelector(".passIcon"),E=!!m.querySelector(".icon-bixiu");o.push({index:_,name:w,status:v,compulsory:E,section:f,unitLabel:p,unitIdx:h,element:m,nameElement:x,statusElement:k})}}),o}function Qt(s,e){let t=ee(s,e);if(!t)return[];let n=tt(e??jt(t)),r=[...t.querySelectorAll(yr)];if(!r.length&&Gt(t))return eu(t,n);let i=[];return r.forEach((o,a)=>{if(!st(o,n))return;let l=o.querySelector(Zl),u=lo(o),c=o.querySelector(Gh),d=[],p=o.parentElement;for(;p;){let h=Yh(p);if(h){let f=R(Q(h)).replace(/必修|选修/g,"").trim();f&&d.unshift(f)}p=p.parentElement}i.push({index:a,name:R(Q(l)),status:R(Q(u)),compulsory:!!c,section:d.join(" / "),element:o,nameElement:l,statusElement:u})}),i}function jn(s){let e=String(s??"").trim(),t=wr.exec(e);return t?[`Unit ${t[1]}`,!1]:ao.test(e)?[`预备单元 · ${e}`,!0]:/\d/.test(e)?[e||"其他单元",!1]:[`预备单元 · ${e}`,!0]}function tu(s){return!/[A-Za-z0-9\u4e00-\u9fff]/.test(String(s??"").trim())}function Xh(s){let e=ee(s);if(!e)return"";let t=e.querySelectorAll('[class*="unitNameLabel"], [class*="unitName__"], [class*="unitTitle"]');for(let n of t){if(!st(n,jt(e))||n.closest(mt))continue;let r=R(Q(n));if(r)return r}return""}function Jh(s,e=!1,t){let n=s.display,r=s.is_preview;if(!e&&!tu(String(s.label??"")))return[n,r];let i=Xh(t).trim();return i?wr.test(i)?jn(i):(r=ao.test(i),n=i,[n,r]):[n,r]}function Ql(s){let e=String(s??"").trim().toLowerCase();return["进行中","学习中","作答中","未完成","部分完成","继续","未通过","未达标","重做","in progress","ongoing","incomplete","failed","not completed","uncompleted","unfinished","not finished","not passed"].some(i=>e.includes(i))||/\bnot\s+(?:yet\s+)?(?:completed|finished|passed)\b/.test(e)?"doing":["未开始","未学习","未做","待学习","待完成","待作答","not started","unstarted","to do","not done","undone"].some(i=>e.includes(i))||/\bnot\s+(?:yet\s+)?done\b/.test(e)?"todo":["已完成","完成","已通过","通过","满分","已提交","已达标"].some(i=>e.includes(i))||!/\bnot\s+(?:yet\s+)?(?:completed|finished|passed|done)\b/.test(e)&&/\b(?:completed|finished|passed|done)\b/.test(e)?"done":"unknown"}function io(s,e,t,n,r){let i=s?"[必修]":"[选修]",o=String(t??"").split("/").map(c=>c.trim()).filter(Boolean),a=[...new Set(o)].join(" / ");a.trim().toLowerCase()===String(n??"").trim().toLowerCase()&&(a="");let l=[i,e];a&&l.push(a),l.push(n);let u=l.join(" · ");return r&&(u+=` · ${r}`),u}function ef(s){if(!s)return!1;let e=s.getAttribute("aria-selected");if(e==="true")return!0;if(e==="false")return!1;let t=String(s.getAttribute("class")??"");return/tabactive|slideractive/i.test(t)||s.querySelector('[class*="sliderActive"]')?!0:/(?:^|[\s_-])(active|selected|current)(?:$|[\s_-])/i.test(t)}function uo(s){if(!s)return"";let e=s.querySelector('[class*="unitName"], [class*="richName"], [class*="name-item"]'),t=e?e.getAttribute("title")||Q(e):"";return R(t||Q(s))}function oo(s,e){let t={active:!1,linked:!1,ready:!1,loading:!1,taskCount:0,pendingStatus:!1,signature:""};if(!s)return t;let n=ee(e,s.ownerDocument?.defaultView);if(!n)return t;let r=jt(n),i=s.getAttribute("aria-selected"),o=String(s.getAttribute("class")??""),a=i==="true"||i!=="false"&&(/tabactive|slideractive/i.test(o)||!!s.querySelector('[class*="sliderActive"]')||/(?:^|[\s_-])(active|selected|current)(?:$|[\s_-])/i.test(o)),l=s.getAttribute("aria-controls"),u=l?n.getElementById(l):null;!u&&s.id&&(u=[...n.querySelectorAll("[aria-labelledby]")].find(_=>_.getAttribute("aria-labelledby")===s.id)??null);let c=u??n,d=[...c.querySelectorAll(yr)].filter(_=>st(_,r)),p=[...c.querySelectorAll(`${so}, [class*="unitTitle"], [class*="unitName"]`)].filter(_=>st(_,r)&&!_.closest(mt)).map(_=>R(Q(_))),h=[...c.querySelectorAll(Xl)].some(_=>st(_,r)),f=d.map(_=>R(Q(lo(_)))),g=f.length>0&&f.every(_=>!_||Jl.test(_)),m=d.map(_=>{let b=_;return`${b.dataset?JSON.stringify({...b.dataset}):""}|${b.innerHTML}`}).join(`
`);return{active:a,linked:!!u,ready:(!u||st(u,r))&&!h&&d.length>0,loading:h,taskCount:d.length,pendingStatus:g,signature:`${p.join("|")}
${m}`}}async function tf(s,e,t,n){let r=t.nowFn??Date.now,i=t.sleepFn??(t.nowFn?async()=>{}:l=>oe(l,t.signal)),o=r(),a=Math.max(10,Math.ceil(n/100)*4);for(let l=0;l<a;l+=1){zt(t.signal,"单元切换已停止");let u;try{u=oo(s,e)}catch{return}if(u.ready&&!u.pendingStatus||r()-o>=n)return;try{await i(100)}catch(c){throw t.signal?.aborted?new Error("单元切换已停止"):c}}}async function co(s,e={}){if(zt(e.signal,"单元切换已停止"),!s)throw new Error("单元切换目标不存在");let t=ee(e.doc,e.win??s.ownerDocument?.defaultView);if(!t)throw new Error("单元切换缺少文档");let n=e.win??jt(t),r=Math.max(1,e.timeoutMs??(e.timeout!==void 0?e.timeout*1e3:12e3)),i=Math.max(0,e.stableSameSignatureMs??(e.stableSameSignatureSec!==void 0?e.stableSameSignatureSec*1e3:2500)),o=Math.max(0,e.settleTimeoutMs??(e.settleTimeout!==void 0?e.settleTimeout*1e3:0)),a=Math.max(1,e.intervalMs??500),l=e.nowFn??Date.now,u=e.sleepFn??(e.nowFn?async()=>{}:_=>oe(_,e.signal)),c=oo(s,t),d=[...t.querySelectorAll(yr)].filter(_=>st(_,n));try{s.click()}catch{}let p=null,h=null,f=c,g=!1,m=Math.max(20,Math.ceil(r/a)*8+20);for(let _=0;_<m;_+=1){zt(e.signal,"单元切换已停止");let b=l();if(h===null&&(h=b),f=oo(s,t),f.active&&f.ready){if(c.active||f.linked||f.signature!==c.signature){g=!0;break}if(d.length>0&&d.every(y=>!st(y,n))){g=!0;break}if(p===null)p=b;else if(b-p>=i){g=!0;break}}else p=null;if(b-h>=r)throw new Error(`切换Unit超时(${jl(r)}s, active=${f.active}, ready=${f.ready}, tasks=${f.taskCount})`);try{await u(a)}catch(x){throw e.signal?.aborted?new Error("单元切换已停止"):x}}if(!g)throw new Error(`切换Unit超时(${jl(r)}s, active=${f.active}, ready=${f.ready}, tasks=${f.taskCount})`);o>0&&f.pendingStatus&&await tf(s,t,e,o)}function nf(s,e){if(s.element?.isConnected)return s.element;let t=e?.querySelector(mt)??null,n=t?[...t.children]:Array.from(e?.querySelectorAll(`${mt} > *`)??[]);if(s.unit_id){let r=n.find(i=>i.getAttribute("id")===`id-${s.unit_id}-tab`);if(r)return r}return n[s.index]??null}function rf(s){if(!s||typeof s!="object")return null;let e=s;return typeof e.querySelectorAll=="function"?e:null}async function sf(s={}){let e=s.logger,t=s.signal,n=ee(s.doc,s.win),r=s.win??jt(n);if(!n)return[];let i=s.route??r?.location?.href??"",o=s.isPublish??zl(i,n),a="",l="",u=!1,c=[];try{if([a,l]=br(i),o&&!a)throw new Error("播放器地址缺少 courseResourceId，无法定位课程目录");if(o||a){if(s.currentUnitOnly&&!l)throw new Error("播放器地址缺少单元标识，无法确认当前单元");J(e,"从播放器返回本教材课程目录，读取任务列表"),u=!0;let y=`https://ucloud.unipus.cn/app/cmgt/resource-detail/${a}`,w=null;if(s.navigate)w=rf(await s.navigate(y));else try{r?.location?.assign(y)}catch{}if(!w)return J(e,"已从播放器跳转至课程目录页，等待目录页加载完成后重新扫描"),[];n=w,i=y}let d=Math.max(0,s.waitForUnitsMs??5e3),p=null;try{p=await ja(()=>n?.querySelector(mt)??n?.querySelector(ro)??null,d,100,t)}catch{throw new Error("课程目录加载超时")}if(!p)throw new Error("课程目录加载超时");let h=n.querySelector(mt);if(!h&&Gt(n)){let y=eu(n,r),w=i,v=new Set(y.map(E=>E.unitLabel||"").filter(Boolean));J(e,`旧版课程目录页，找到 ${v.size||1} 个 Unit，${y.length} 项任务`);let k=new Map;for(let E of y){let[I,O]=jn(E.unitLabel||"");if(s.currentUnitOnly&&l){let P=wr.exec(I)?.[1],A=/(\d+)/.exec(l)?.[1];if(P&&A&&P!==A)continue}let S=E.name.trim();if(!S)continue;let C=`${E.unitIdx??0}::${S}`,T=k.get(C)??0;k.set(C,T+1);let L=E.section.trim();c.push({l1_idx:c.length,l2_idx:-1,l1_title:S,l2_title:L,display:io(E.compulsory,I,L,S,E.status),is_l2:!1,is_compulsory:E.compulsory,unit_label:I,unit_is_preview:O,section:L,status:Ql(E.status),status_text:E.status.trim(),_element:E.nameElement??E.element,_unit_idx:E.unitIdx??0,_unit_id:"",_section_title:L,_name_occurrence:T,_directory_url:w})}return c.length&&!t?.aborted&&s.enrich!==!1&&await Kl(c,{doc:n,win:r,logger:e,fetchGradingFn:s.fetchGradingFn,route:i,signal:t}),c}let f=[...(h??p).children];J(e,`课程目录页，找到 ${f.length} 个 Unit`);let g=f.map((y,w)=>{let v="";try{v=uo(y)}catch{v=R(Q(y))}let[k,E]=jn(v),I=zh.exec(y.getAttribute("id")??"");return{index:w,label:v,display:k,is_preview:E,element:y,unit_id:I?I[1]:""}}),m=new Map;for(let y of g)m.set(y.label,(m.get(y.label)??0)+1);let _=g.find(y=>ef(y.element))??null;if(s.currentUnitOnly&&l&&(_=g.find(y=>y.element?.getAttribute("id")===`id-${l}-tab`)??null,!_))throw new Error("课程目录中找不到播放器当前单元");let b=i,x=async(y,w)=>{if(zt(t,"扫描已停止"),w){let T=nf(y,n);if(!T){J(e,`单元 ${y.display} 已不在目录中，跳过`,"warning");return}try{await co(T,{doc:n,win:r,signal:t,settleTimeoutMs:3e3,nowFn:s.nowFn,sleepFn:s.sleepFn,...s.selectUnitOptions??{}}),y.element=T}catch(L){if(t?.aborted)throw L;J(e,`单元 ${y.display} 未确认加载完成，跳过扫描`,"warning");return}}else await of(n,{signal:t,nowFn:s.nowFn,sleepFn:s.sleepFn,timeoutMs:3e3});let v=(m.get(y.label)??0)>1,[k,E]=Jh(y,v,n),I=n;if(!I)return;let O=Qt(I,r),S=[...I.querySelectorAll(yr)],C=new Map;for(let T of O){let L=T.name.trim();if(!L)continue;let P=null;if(T.index>=0&&T.index<S.length){let N=S[T.index];P=N.querySelector(Zl)??N??null}P=P??T.nameElement??T.element;let A=T.section.trim(),M=C.get(L)??0;C.set(L,M+1),c.push({l1_idx:c.length,l2_idx:-1,l1_title:L,l2_title:A,display:io(T.compulsory,k,A,L,T.status),is_l2:!1,is_compulsory:T.compulsory,unit_label:k,unit_is_preview:E,section:A,status:Ql(T.status),status_text:T.status.trim(),_element:P,_unit_idx:y.index,_unit_id:y.unit_id,_section_title:A,_name_occurrence:M,_directory_url:b})}};if(s.currentUnitOnly){let y=_??{index:0,label:"",display:"当前单元",is_preview:!1,element:null,unit_id:""};J(e,`仅扫描当前单元: ${y.display}（不切换其它单元）`),await x(y,!!l)}else for(let y of g)zt(t,"扫描已停止"),await x(y,!0)}catch(d){if(t?.aborted)return J(e,"课程目录扫描已停止","warning"),[];let p=d instanceof Error?d.message:String(d);(o||a)&&(u?J(e,`已从播放器跳转至课程目录页，但目录加载失败: ${p.slice(0,100)}（请确认目录页就绪后重试）`,"warning"):J(e,`播放器任务扫描失败: ${p.slice(0,100)}`,"warning")),J(e,`课程目录扫描未命中: ${p}`,"debug")}return c.length&&!t?.aborted&&s.enrich!==!1&&await Kl(c,{doc:n,win:r,logger:e,fetchGradingFn:s.fetchGradingFn,route:i,signal:t}),c}async function of(s,e={}){let t=ee(s);if(!t)return;let n=jt(t),r=e.nowFn??Date.now,i=e.sleepFn??(e.nowFn?async()=>{}:u=>oe(u,e.signal)),o=Math.max(0,e.timeoutMs??3e3),a=r(),l=Math.max(10,Math.ceil(o/100)*4);for(let u=0;u<l;u+=1){zt(e.signal,"扫描已停止");let c=[...t.querySelectorAll(yr)].filter(h=>st(h,n));if(!([...t.querySelectorAll(Xl)].some(h=>st(h,n))||c.length===0||c.every(h=>{let f=R(Q(lo(h)));return!f||Jl.test(f)}))||r()-a>=o)return;try{await i(100)}catch(h){throw e.signal?.aborted?new Error("扫描已停止"):h}}}async function Kl(s,e={}){let t=e.logger,n=ee(e.doc,e.win),r=e.win??jt(n),i=e.route??r?.location?.href??"",o=new Map,a=new Map,l=[],u=null;try{u=new URL(i)}catch{u=null}let c=Tn(i),d=[...new Set(s.map(b=>String(b._unit_id??"")).filter(b=>b.length>0))],p=u?.origin??"";if(eo.has(p)&&c&&d.length)try{J(t,"正在读取学习记录中的计分标记...");let x=await(e.fetchGradingFn??Hl)(c,d,{log:w=>J(t,w,"debug")});l=x?.units??[];let y=x?.failed??0;y>0&&J(t,`${y} 个单元的学习记录读取失败，相关任务标记为计分未知`,"warning"),o=Nl(l),a=$l(l)}catch{J(t,"学习记录计分标记读取失败，保留任务并标记为计分未知","warning")}let h=s.map(b=>b.status_text??""),f=s.map(b=>b.unit_label??"");Bl(s,o),s.forEach((b,x)=>{let y=h[x],w=f[x],v=b.unit_label??"",k=String(b._unit_id??"");if(v.startsWith("预备单元 · ")&&tu(v.replace("预备单元 · ",""))&&a.get(k)){let E=a.get(k);if(wr.test(E)){let[I,O]=jn(E);b.unit_label=I,b.unit_is_preview=O}else b.unit_label=E,b.unit_is_preview=ao.test(E)}((b.status_text??"")!==y||(b.unit_label??"")!==w)&&(b.display=io(!!b.is_compulsory,b.unit_label??"",b.section??"",b.l1_title??"",b.status_text??"")),b.display+=` · ${Ul(b.is_scored)}`,b.score!==null&&b.score!==void 0&&(b.display+=` · 已有 ${Fl(b.score)} 分`)});let g=s.filter(b=>b.is_scored===!1).length,m=s.filter(b=>b.is_scored===null||b.is_scored===void 0).length,_=s.filter(b=>b.score!==null&&b.score!==void 0).length;J(t,`计分标记：计分 ${s.length-g-m}，不计分 ${g}，未知 ${m}`+(m?"；未知任务不会被排除，请按需检查学习记录":"")),_&&J(t,`学习记录里已有 ${_} 个任务带分数`);for(let b of Vl(ql(l,s,a)))J(t,b,"warning");return s}function af(s,e){let t=new Set,n=[];for(let r of s){let i=[];try{i=[...e.querySelectorAll(r)]}catch{continue}for(let o of i)t.has(o)||(t.add(o),n.push(o))}return n}function lf(s,e){if(e){let r=R(s.getAttribute("title")??"");if(r)return r}let t=s.innerText,n=typeof t=="string"?t:s.textContent??"";for(let r of n.split(/\r?\n/)){let i=R(r);if(i)return i}return""}function Yl(s,e,t,n){let r=new Set,i=[];for(let o of af(s,e)){if(!st(o,t))continue;let a=lf(o,n);!a||a.length>=50||r.has(a)||(r.add(a),i.push({element:o,title:a}))}return i}function uf(s){for(let e of Kh)try{let t=s.querySelector(e);if(t)return t}catch{}return null}async function cf(s,e={}){let t=ee(s,e.win);if(!t)return[];let n=e.win??jt(t),r=e.sleepFn??(l=>oe(l,e.signal)),i=Math.max(0,e.clickDelayMs??1200),o=[],a=Yl(jh,t,n,!0);for(let l=0;l<a.length;l+=1){zt(e.signal,"扫描已停止");let u=a[l];if(!U(u.element,n))continue;i>0&&await r(i),zt(e.signal,"扫描已停止");let d=uf(t)??u.element,p=Yl(Qh,d,n,!1);if(!p.length){o.push({l1_idx:l,l2_idx:-1,l1_title:u.title,l2_title:"",display:u.title,is_l2:!1,is_compulsory:!0,section:"",status:"unknown",_element:u.element});continue}p.forEach((h,f)=>{o.push({l1_idx:l,l2_idx:f,l1_title:u.title,l2_title:h.title,display:`  - ${h.title}`,is_l2:!0,is_compulsory:!0,section:"",status:"unknown",_element:h.element})})}return o}async function nu(s={}){let e=await sf(s);if(e.length)return J(s.logger,`课程目录页发现 ${e.length} 个任务`),e;if(s.currentUnitOnly||s.signal?.aborted)return[];let t=await cf(s.doc,{win:s.win,signal:s.signal,sleepFn:s.sleepFn});return J(s.logger,`章节内部页发现 ${t.length} 个任务`),t}var Qn="UNIPUS_AI_HELPER_BRIDGE_V1";function df(s){return/^https:\/\/(?:[a-z0-9-]+\.)*unipus\.cn$/i.test(String(s??""))}function su(s){return s===void 0?df:typeof s=="string"?e=>e===s:s instanceof RegExp?e=>(s.lastIndex=0,s.test(e)):e=>{try{return!!s(e)}catch{return!1}}}function iu(s){return s||(typeof window<"u"?window:null)}var ru=0;function pf(){return ru+=1,`${Date.now().toString(36)}-${ru.toString(36)}-${Math.random().toString(36).slice(2,8)}`}function hf(s){return s instanceof Error?s.message||s.name:String(s)}function ou(s){if(!s||typeof s!="object")return!1;let e=s;return e.channel===Qn&&(e.kind==="request"||e.kind==="response"||e.kind==="notification")}var xr=class{win;allowOrigin;targetOrigin;defaultTimeoutMs;pending=new Map;notifications=new Map;disposed=!1;listener;constructor(e={}){this.win=iu(e.win),this.allowOrigin=su(e.allowOrigin),this.targetOrigin=e.targetOrigin??"*",this.defaultTimeoutMs=Math.max(1,e.defaultTimeoutMs??15e3),this.listener=t=>this.handleMessage(t),this.win?.addEventListener("message",this.listener)}handleMessage(e){if(this.disposed||!this.allowOrigin(String(e.origin??"")))return;let t=e.data;if(ou(t)){if(t.kind==="response"&&t.requestId){let n=this.pending.get(t.requestId);if(!n)return;this.pending.delete(t.requestId),this.cleanup(n),t.ok?n.resolve(t.result):n.reject(new Error(String(t.error??`Bridge call failed: ${n.action}`)));return}if(t.kind==="notification"){let n=this.notifications.get(String(t.action??""));if(!n)return;for(let r of[...n])try{r(t.payload)}catch{}}}}cleanup(e){e.timer!==null&&(clearTimeout(e.timer),e.timer=null),e.signal&&e.onAbort&&e.signal.removeEventListener("abort",e.onAbort)}rejectAll(e){for(let[t,n]of[...this.pending])this.pending.delete(t),this.cleanup(n),n.reject(e)}call(e,t,n,r,i){if(this.disposed)return Promise.reject(new Error("Bridge disposed"));let a=typeof r=="object"&&r!==null&&typeof r.aborted=="boolean"?{timeoutMs:void 0,signal:r}:typeof r=="object"&&r!==null?r:{timeoutMs:r,signal:i},l=Math.max(1,a.timeoutMs??this.defaultTimeoutMs),u=a.signal;return new Promise((c,d)=>{if(u?.aborted){d(new Error(`Bridge call aborted: ${t}`));return}let p=pf(),h={action:t,resolve:c,reject:d,timer:null,signal:u};u&&(h.onAbort=()=>{this.pending.has(p)&&(this.pending.delete(p),this.cleanup(h),d(new Error(`Bridge call aborted: ${t}`)))},u.addEventListener("abort",h.onAbort,{once:!0})),h.timer=setTimeout(()=>{this.pending.has(p)&&(this.pending.delete(p),this.cleanup(h),d(new Error(`Bridge call timeout: ${t}`)))},l),this.pending.set(p,h);let f={channel:Qn,kind:"request",requestId:p,action:t,payload:n};try{e.postMessage(f,this.targetOrigin)}catch(g){this.pending.delete(p),this.cleanup(h),d(g instanceof Error?g:new Error(String(g)))}})}onNotification(e,t){let n=String(e??""),r=this.notifications.get(n);r||(r=new Set,this.notifications.set(n,r)),r.add(t);let i=r;return()=>{i.delete(t),i.size===0&&this.notifications.get(n)===i&&this.notifications.delete(n)}}dispose(){this.disposed||(this.disposed=!0,this.win?.removeEventListener("message",this.listener),this.rejectAll(new Error("Bridge disposed")),this.notifications.clear())}},Rs=class{win;parent;allowOrigin;targetOrigin;handlers=new Map;disposed=!1;listener;constructor(e={}){this.win=iu(e.win);let t=e.parent??this.win?.parent??null;this.parent=t&&t!==this.win?t:e.parent??null,this.allowOrigin=su(e.allowOrigin),this.targetOrigin=e.targetOrigin??"*",this.listener=n=>{this.handleMessage(n)},this.win?.addEventListener("message",this.listener)}async handleMessage(e){if(this.disposed||!this.allowOrigin(String(e.origin??"")))return;let t=e.data;if(!ou(t)||t.kind!=="request")return;let n=e.source??null;if(n&&this.parent&&n!==this.parent)return;let r=String(t.action??""),i=this.handlers.get(r);if(!i)return;let o=a=>{let l=n??this.parent;if(l)try{l.postMessage(a,this.targetOrigin)}catch{}};try{let a=await i(t.payload);o({channel:Qn,kind:"response",requestId:t.requestId,action:r,ok:!0,result:a})}catch(a){o({channel:Qn,kind:"response",requestId:t.requestId,action:r,ok:!1,error:hf(a)})}}registerHandler(e,t){let n=String(e??"");return this.handlers.set(n,t),()=>{this.handlers.get(n)===t&&this.handlers.delete(n)}}notifyParent(e,t){if(this.disposed)return;let n=this.parent;if(!n)return;let r={channel:Qn,kind:"notification",action:String(e??""),payload:t};try{n.postMessage(r,this.targetOrigin)}catch{}}dispose(){this.disposed||(this.disposed=!0,this.win?.removeEventListener("message",this.listener),this.handlers.clear())}};var ff=2e4,gf=6e3,mf=5e3,_f=1200,mo=150,bf=[".question-common-course-page","[data-ipublish-question-group-type]",".p-oral-aloud",".vocabulary-wrapper","video","iframe#ipublish-pc-book-easy-iframe"].join(", ");function mu(s){let e=null;try{e=s.querySelector(mt)}catch{e=null}if(e&&e.children.length)return[...e.children];try{return[...s.querySelectorAll(`${mt} > *`)]}catch{return[]}}function po(s){return String(s??"").replace(/\s+/g,"").toLowerCase()}function au(s,e){let t=po(e);if(!t)return!1;let n="";try{n=uo(s)}catch{n=Q(s)}if(po(n)===t)return!0;try{return po(jn(n)[0])===t}catch{return!1}}function yf(s,e){let t=mu(e);if(!t.length)return null;let n=String(s._unit_id??"").trim();if(n){let a=t.find(l=>l.getAttribute("id")===`id-${n}-tab`);if(a)return a}let r=String(s.unit_label??"").trim(),i=r?t.find(a=>au(a,r))??null:null,o=s._unit_idx;if(typeof o=="number"&&Number.isInteger(o)&&o>=0&&o<t.length){let a=t[o];return i&&i!==a&&!au(a,r)?i:a}return i}function _u(s){try{return String(s?.location?.href??"")}catch{return""}}function wf(s){let e=s.closest(".ant-collapse-item:not(.ant-collapse-item-active)");if(!e)return null;for(let t of[...e.children])if(t.matches(".ant-collapse-header"))return t;try{return e.querySelector(":scope > .ant-collapse-header")}catch{return null}}function xf(s){for(let e of[...s.children])if(e.matches(".ant-collapse-header"))return e;return null}function lu(s,e,t){let r=String(t??"").replace(/\s+/g,"").split("/").map(a=>a.trim()).filter(Boolean),i=0,o=[];try{o=[...s.querySelectorAll(".ant-collapse-item:not(.ant-collapse-item-active)")]}catch{return 0}for(let a of o){let l=xf(a);if(l){if(r.length){let u=Q(l).replace(/\s+/g,"");if(!r.some(c=>u.includes(c)||c.includes(u)))continue}if(U(l,e)&&(i+=1),i>=20)break}}return i}function uu(s,e,t,n){if(n&&n.urls.length>0||e&&_u(e)!==t)return!0;try{if(!_r(s)&&!Gt(s))return!0}catch{}try{return!!s.querySelector(bf)}catch{return!1}}function Sf(s,e){if(!s||!e)return!1;let t;try{t=new URL(String(s.href??""))}catch{return!1}if(t.protocol!=="https:")return!1;let n=t.hostname.toLowerCase();return n==="unipus.cn"||n.endsWith(".unipus.cn")}async function kf(s,e,t,n,r,i,o,a=null){let l=Math.max(0,Math.trunc(i.verifyOpenMs??mf));if(l<=0)return!0;let u=o.nowFn(),c=Math.min(_f,l),d=!1,p=0,h=!1,f=!1,g=()=>{h=!0},m=!1;try{t&&typeof t.addEventListener=="function"&&(t.addEventListener("pagehide",g,{once:!0,capture:!0}),t.addEventListener("beforeunload",g,{once:!0,capture:!0}),m=!0)}catch{m=!1}try{for(;;){if(h||uu(e,t,n,r))return!0;if(o.signal?.aborted)return!1;let _=o.nowFn()-u;if(_>=l||(p+=1,p>500))return!1;if(!d&&_>=c){d=!0,U(s.element,t),se(s.element,t);let b=s.nameElement?.closest("a[href]")??s.element.closest("a[href]")??s.element.querySelector("a[href]");b&&U(b,t);continue}try{await o.sleepFn(mo)}catch{return h}if(a&&!f&&d&&!h&&!uu(e,t,n,r)&&Sf(a,t)){f=!0;try{t?.location.assign(a.href)}catch{}}}}finally{if(m)try{t?.removeEventListener("pagehide",g,!0),t?.removeEventListener("beforeunload",g,!0)}catch{}}}function vf(s){let e=s.nowFn??Date.now,t=s.sleepFn??(s.nowFn?async()=>{}:n=>oe(n,s.signal));return{nowFn:e,sleepFn:t,signal:s.signal}}async function Ps(s,e,t){let n=Math.max(0,Math.trunc(e)),r=t.nowFn()+n,i=Math.ceil(n/mo)+2;for(let o=0;o<i;o+=1){if(t.signal?.aborted)return null;let a=null;try{a=s()}catch{a=null}if(a)return a;if(t.nowFn()>=r)return null;try{await t.sleepFn(mo)}catch{return null}}return null}async function bu(s,e={}){let t=e.logger;if(e.signal?.aborted)return"skipped";let n=ee(e.doc,e.win);if(!n)return"skipped";let r=e.win??n.defaultView??null,i=String(s._unit_id??"").length>0||typeof s._unit_idx=="number"&&Number.isInteger(s._unit_idx),o=!n.querySelector(mt)&&Gt(n),a=vf(e);if(i&&!o){let k=Math.max(0,Math.trunc(e.waitForUnitsMs??ff)),E=await Ps(()=>mu(n).length?"tabs":Gt(n)?"legacy":null,k,a);if(e.signal?.aborted)return"skipped";if(!E)return J(t,`课程目录单元列表加载超时（${k}ms），暂不跳过任务`,"warning"),"not_ready";if(E==="legacy")o=!0;else{let I=yf(s,n);if(!I)return J(t,`找不到目标单元（${s.unit_label||s._unit_id||s._unit_idx}），跳过任务: ${s.l1_title}`,"warning"),"skipped";try{await co(I,{doc:n,win:r,signal:e.signal,nowFn:e.nowFn,sleepFn:e.sleepFn,settleTimeoutMs:3e3,...e.selectUnitOptions??{}})}catch(O){return J(t,`切换到单元失败，跳过任务: ${s.l1_title}（${O instanceof Error?O.message:String(O)}）`,"warning"),"skipped"}}}if(e.signal?.aborted)return"skipped";let l=Qt(n,r),u=Math.max(0,Math.trunc(e.waitForTasksMs??gf));if(!l.length&&u>0&&(l=await Ps(()=>{let k=Qt(n,r);return k.length?k:null},u,a)??[],e.signal?.aborted))return"skipped";let c=String(s.l1_title??"").trim(),d=String(s.section??"").trim(),p=typeof s._name_occurrence=="number"&&s._name_occurrence>=0?Math.trunc(s._name_occurrence):0,h=typeof s._unit_idx=="number"&&Number.isInteger(s._unit_idx)?s._unit_idx:null,f=!1,g=()=>{let E=l.filter(I=>!(I.name.trim()!==c||o&&h!==null&&typeof I.unitIdx=="number"&&I.unitIdx!==h))[p]??null;return E?d&&E.section.trim()!==d?(f||(f=!0,J(t,"任务所在章节与扫描结果不一致，跳过","warning")),null):E:null},m=g();if(!m){let k=lu(n,r,d);k>0&&(J(t,`展开 ${k} 个折叠章节后重试: ${c}`,"info"),l=Qt(n,r),m=g())}if(!m&&u>0){let k=!1;if(m=await Ps(()=>{l=Qt(n,r);let E=g();if(E)return E;if(!k){k=!0;let I=lu(n,r,d);if(I>0)return J(t,`展开 ${I} 个折叠章节后重试: ${c}`,"info"),l=Qt(n,r),g()}return null},Math.min(3e3,u),a)??null,e.signal?.aborted)return"skipped"}if(!m)return J(t,`当前单元未找到匹配任务（同名第 ${p+1} 个），跳过: ${c}`,"warning"),"skipped";if(/^(已锁定|locked)$/i.test(m.status.trim())){let k=String(s.status??"").trim();if((k==="todo"||k==="doing"||k==="done")&&u>0){let I=await Ps(()=>{l=Qt(n,r);let O=g();return O?/^(已锁定|locked)$/i.test(O.status.trim())?null:O:null},Math.min(2e3,u),a);if(e.signal?.aborted)return"skipped";if(!I)return"locked";m=I}else return"locked"}let _=m.nameElement??m.element,b=_.closest("a[href]")??m.element.closest("a[href]")??m.element.querySelector("a[href]");if(b){let k=String(b.getAttribute("target")??"").trim();k&&k.toLowerCase()!=="_self"&&b.setAttribute("target","_self")}let x=_u(r),y=wf(m.element);y&&(J(t,`展开折叠章节后点击任务: ${c}`,"info"),e.click?await e.click(y,r):U(y,r));let w=!1;if(await hs(r,async k=>{try{e.click?await e.click(_,r):U(_,r)}catch(E){return J(t,`点击任务失败: ${c}（${E instanceof Error?E.message:String(E)}）`,"warning"),E}return w=await kf(m,n,r,x,k,e,a,b),null}))return"skipped";if(!w){if(e.signal?.aborted)return"skipped";let k=String(m.element.getAttribute("class")??"").trim(),E=r?r.__unipusOpenCapture?.urls.length?"已捕获 window.open 但页面未跳转":"未捕获 window.open":"窗口不可用";return J(t,`点击任务后页面无反应（${m.element.tagName.toLowerCase()}.${k||"-"}，${E}），记失败继续下一个: ${c}`,"warning"),"not_opened"}return"opened"}var Tf=[".submit-bar-pc--btn-1_Xvo","button.submit-btn",'button[type="submit"]',".question-common-course-page a.btn",".question-common-course-page .btn","a.btn",".btn"],Ef=["上一题","下一题","上一页","下一页","prev","previous","next","nextquestion"],Af=["已提交","已完成","提交成功","保存成功","submitted"],Cf=["提交","确认提交","完成","submit","done","finish"];function Mf(s){return(Q(s)||s.getAttribute("aria-label")||"").replace(/\s+/g,"").toLowerCase()}function If(s){if(!s)return!1;let e=Mf(s);if(Ef.some(r=>e.includes(r))||Af.some(r=>e.includes(r)))return!1;if(Cf.some(r=>e.includes(r)))return!0;let t=s.tagName.toLowerCase(),n=(s.getAttribute("type")??"").toLowerCase();return t==="button"&&n==="submit"}function dt(s){let e=ee(s);if(!e)return null;let t=e.defaultView??null;for(let n of Tf){let r=[];try{r=[...e.querySelectorAll(n)]}catch{continue}for(let i of r)if(F(i,t)&&If(i))return i}for(let n of e.querySelectorAll("button, a, div, span")){if(!F(n,t))continue;let r=Q(n).replace(/\s+/g,"");if(!(r!=="提交"&&r!=="交卷"&&r!=="确认提交")&&!n.querySelector("button, a, div"))return n}return null}var Rf=/还有.*没有作答|请完成后提交|请先作答|字数不足|不能少于|请先上传/,Pf=/本单元学习时间|学习截止时间已过|是否必修/;function Lf(s,e){return[...s.querySelectorAll("button, a.btn, .btn, a")].filter(t=>F(t,e))}function cu(s){let e=ee(s);if(!e)return"none";let t=e.defaultView??null,n=[];try{let r=[...e.querySelectorAll('[role="dialog"], .ant-modal, .ant-modal-confirm, [class*="modal"], [class*="dialog"]')].filter(o=>F(o,t)&&!o.classList.contains("ant-modal-mask")),i=new Set;for(let o of r){let l=String(o.className??"").includes("dialog-header")&&o.parentElement?o.parentElement:o;!i.has(l)&&F(l,t)&&(i.add(l),n.push(l))}}catch{return"none"}if(!n.length)return"none";for(let r=n.length-1;r>=0;r-=1){let i=n[r],o=Q(i).replace(/\s+/g," ").trim();if(!o)continue;let a=Rf.test(o),l=Pf.test(o)||!!i.querySelector(".system-info-cloud-ok-button"),u=Lf(i,t),c=null;if(a||l){if(c=u.find(d=>d.classList.contains("system-info-cloud-ok-button"))??u.find(d=>/我知道了|确定|确认|ok/i.test(Q(d)))??u[0]??null,c){try{c.click()}catch{}return a?"validation_error":"info_overlay"}}else{for(let d of u){let p=Q(d).replace(/\s+/g,"");if(!(!p||/取消|cancel|关闭|close|返回/i.test(p))&&/确认提交|确认|确定|提交|我知道了|继续|ok|submit/i.test(p)){c=d;break}}if(c){try{c.click()}catch{}return"confirm"}}}return"none"}function An(s){if(!s)return null;let e=t=>t?t.__unipusSubmitMonitor??null:null;return e(s)??e(Pe())}function yu(s){An(s)?.reset()}var du=/(?<!未)(?:提交成功|保存成功|已提交)|\b(?:successfully\s+(?:submitted|saved)|(?:submitted|saved)\s+successfully)\b/,Of=["正在提交","评测中","评分中"];async function _o(s={}){let e=s.logger,t=s.signal,n=ee(s.doc,s.win);if(!n)return!1;let r=s.win??n.defaultView??null,i=Math.max(1,s.timeoutMs??18e3),o=Math.max(i,s.gradingTimeoutMs??(s.gradingTimeout!==void 0?s.gradingTimeout*1e3:6e4)),a=s.submitFn??s.submit??s.resubmitFn,l=Math.max(1,s.pollMs??500),u=s.nowFn??Date.now,c=s.sleepFn??(s.nowFn?async()=>{}:w=>oe(w,t)),d=async w=>{if(t?.aborted)return!1;try{return await c(w),!0}catch{return!1}};if(!await d(1500)||t?.aborted)return!1;let p=u(),h=i,f=0,g=0,m=!1,_=!1,b=0,x=async w=>{if(!(f>=2))try{if(a){await a()&&(f+=1,g=w);return}let v=dt(n);v&&(v.click(),f+=1,g=w)}catch{}},y=async w=>{let v=An(r);(v===null||v.reqCount===0&&v.inFlight===0)&&f<2&&(J(e,"已关闭提示遮罩，重新点击提交","info"),await x(w))};for(;;){if(t?.aborted)return!1;if(b+=1,b>6e3)break;let w=u()-p,v=An(r);if(v?.rateLimitCode)return!1;if(v?.lastError)return J(e,v.lastError,"warning"),!1;if(w>=h){if(!_&&!t?.aborted){let S=cu(n);if(S==="validation_error")return J(e,"提交被页面拦截（还有题目没有作答），保留任务为未完成","warning"),!1;if(S!=="none"){_=!0,h=w+8e3,S==="info_overlay"&&await y(w);continue}}break}let k=cu(n);if(k==="validation_error")return J(e,"提交被页面拦截（还有题目没有作答），保留任务为未完成","warning"),!1;if(k==="info_overlay"){if(await y(w),!await d(l))return!1;continue}if(k==="confirm"){if(!await d(l))return!1;continue}let E=dt(n),I=String(n.body?.innerText??n.body?.textContent??"").toLowerCase(),O=!!(v&&(v.gradingPending||v.inFlight>0))||Of.some(S=>I.includes(S));if(!O){if(!E&&/共\s*0\s*道题/.test(I))return J(e,"答题小结为空，提交未被确认","warning"),!1;if(v?.submitSucceeded&&(!E||du.test(I)))return J(e,"平台已确认提交成功","success"),!0;if(du.test(I))return J(e,"检测到成功提示","success"),!0;if((!v||v.reqCount===0)&&!E)return J(e,"提交按钮已消失，提交完成","success"),!0}if(O?(h<o&&(h=o),m||(J(e,`检测到平台提交/智能评测进行中，延长等待上限至 ${Math.round(h/1e3)}s...`,"info"),m=!0)):v&&v.reqCount===0&&v.inFlight===0&&!v.gradingPending&&f<2&&w-g>=4e3&&(J(e,`尚未检测到提交请求，尝试重新点击提交按钮（第 ${f+1}/2 次）`,"warning"),await x(w)),!await d(l))return!1}return J(e,`等待提交确认超时（${Math.round(h/1e3)}s），保留任务为未完成`,"warning"),!1}var Df=[".next-question-btn:not(.disabled)",".btn-next:not([disabled])","button.next:not(.disabled)",".pagination-next:not(.disabled)",".question-next:not(.disabled)",".action.next:not(.disabled)",".submit-bar-pc--btn-next:not(.disabled)",".next-btn:not(.disabled)",'[class*="next"]:not(.disabled)',".question-common-course-page a.btn",".question-common-course-page .btn","a.btn",'a[class*="btn"]'];function pu(s){let e=String(Q(s)||s.getAttribute("aria-label")||"").toLowerCase();return["下一题","下一步","next","下一页","next question"].some(t=>e.includes(t))?!e.includes("submit")&&!e.includes("提交"):!1}function vt(s){let e=ee(s);if(!e)return null;let t=e.defaultView??null;for(let n of Df){let r=[];try{r=[...e.querySelectorAll(n)]}catch{continue}for(let i of r)if(F(i,t)&&!i.disabled&&i.getAttribute("disabled")===null&&pu(i))return i}for(let n of e.querySelectorAll("button, a"))if(F(n,t)&&pu(n))return n;return null}function kr(s){let e=ee(s);if(!e)return null;let t=e.defaultView??null,n=[...e.querySelectorAll(".headerbar ul.TabsBox > li")],r=n.findIndex(o=>o.classList.contains("active"));if(r<0||r+1>=n.length)return null;let i=n[r+1].querySelector("a.topTab");return i&&F(i,t)?i:null}function Tt(s,e){if(!s.length)return"empty";let n=ee(e)?.querySelector(".comp-question-progress .percent")?.style?.width??"",r=s.map(i=>{let o=K(i)||"UNKNOWN",a=String(i.text??"").replace(/\s+/g," ").trim();if(o==="RECORD"||o==="ORAL_ALOUD"){let c=(i.record_items??[]).map(d=>String(d.text||d.prompt||"").trim()).filter(Boolean);c.length&&(a=c.join("|"))}if(o==="VIDEO"||o==="AUDIO"){let c=i.element?.querySelector?.("video, audio")??(i.element?.matches?.("video, audio")?i.element:null),d=String(c?.getAttribute("src")??c?.currentSrc??"").split("#")[0].trim();d&&(a=`${a}|${d}`)}let l=(i.options??[]).slice(0,4).map(c=>String(c.text??"").slice(0,30)).join("|"),u=o==="RECORD"||o==="VIDEO"?n:"";return`${i.number}:${o}:${a}:${l}:${u}`});return $n(r.join("|")).slice(0,16)}var Nf=4,Ls='[data-lexical-node-type="question-block"]',Sr="[data-ipublish-question-group-type]",ho="h1,h2,h3,h4,h5,h6";function Kn(s,e){try{return!!(s.compareDocumentPosition(e)&Nf)}catch{return!1}}function hu(s){let e=(s.getAttribute("data-lexical-node-anchor")??"").trim();return e||(s.id??"").trim()}function fo(s,e){if(!e)return null;let t=s.getElementById(e);if(t)return t;for(let n of s.querySelectorAll("[data-lexical-node-anchor]"))if((n.getAttribute("data-lexical-node-anchor")??"")===e)return n;return null}function go(s){try{return String(s.defaultView?.location?.href??"").split("#")[0]}catch{return""}}function $f(s){return s&&typeof s=="object"&&"element"in s?s.element:s}function Os(s){let e=/^H([1-6])$/i.exec(s.tagName);return e?Number(e[1]):0}function fu(s){return String(Q(s)||s.textContent||"").trim()}var _t=class s{documentUrl;startAnchor;endAnchor;title;blockOnly;constructor(e={}){this.documentUrl=String(e.documentUrl??""),this.startAnchor=String(e.startAnchor??""),this.endAnchor=String(e.endAnchor??""),this.title=String(e.title??""),this.blockOnly=!!e.blockOnly}static captureVisible(e){let t=ee(e);if(!t)throw new Error("无法定位当前可见题块");let n=t.defaultView,r=Ne(n),i=[...t.querySelectorAll(`${Ls}, ${Sr}`)].filter(h=>h.matches(Ls)||!h.closest(Ls)),o=[];i.forEach((h,f)=>{let g=0,m=!1;if(r)try{let _=h.getBoundingClientRect(),b=Math.max(0,_.top),x=Math.min(n?.innerHeight??0,_.bottom),y=Math.max(0,_.left),w=Math.min(n?.innerWidth??0,_.right);for(let v=h.parentElement;v;v=v.parentElement){let k=n?n.getComputedStyle(v):null,E=v.getBoundingClientRect();k&&/auto|scroll|hidden|clip/.test(k.overflowY)&&(b=Math.max(b,E.top),x=Math.min(x,E.bottom)),k&&/auto|scroll|hidden|clip/.test(k.overflowX)&&(y=Math.max(y,E.left),w=Math.min(w,E.right))}m=h.getClientRects().length>0&&w>y&&x>b,g=m?x-b:0}catch{m=!1,g=0}else m=F(h,n),g=m?1:0;o.push({element:h,anchor:hu(h),height:g,order:f})});let a=o.filter(h=>h.anchor&&h.height>0).sort((h,f)=>f.height-h.height||h.order-f.order);if(!a.length)throw new Error("当前视口没有题目，请先滚动到需要处理的题块");let{element:l,anchor:u}=a[0],c=l.closest(".editor-content")??t.body,d=c?[...c.querySelectorAll(ho)].filter(h=>!h.closest(Sr)&&Kn(h,l)):[],p=d[d.length-1];return new s({documentUrl:go(t),startAnchor:u,title:p?fu(p):"当前题块",blockOnly:!0})}static capture(e,t){let n=ee(e);if(!n)throw new Error("无法读取当前任务范围");let r=t&&t.trim()?t.trim():(()=>{try{return decodeURIComponent(String(n.defaultView?.location?.hash??"").replace(/^#/,""))}catch{return""}})(),i=go(n);if(!r){if(n.querySelector('[data-lexical-node-type="heading"], [data-marker-id*="#"]'))throw new Error("没有当前任务锚点");return new s({documentUrl:i})}let o=fo(n,r);if(!o)throw new Error(`找不到当前任务正文锚点: ${r}`);let a=fu(o);if(!/^H[1-6]$/i.test(o.tagName)){if(o.matches(`${Ls}, ${Sr}`))return new s({documentUrl:i,startAnchor:r,title:a,blockOnly:!0});throw new Error("当前任务锚点不是可识别的章节标题或题块")}let l=o.closest(".editor-content")??n.body,u=Os(o),d=(l?[...l.querySelectorAll(ho)]:[]).find(h=>!h.closest(Sr)&&Os(h)<=u&&Kn(o,h)),p=d?hu(d):"";if(d&&!p)throw new Error("下一任务标题缺少定位锚点");return new s({documentUrl:i,startAnchor:r,endAnchor:p,title:a})}captureVisible(e){return s.captureVisible(e)}capture(e,t){return s.capture(e,t)}select(e,t){let n=ee(e);if(!n)return null;let r=go(n);if(this.documentUrl&&r!==this.documentUrl)return null;let i=this.startAnchor?fo(n,this.startAnchor):null,o=this.endAnchor?fo(n,this.endAnchor):null;if(this.startAnchor&&!i||this.endAnchor&&!o)return null;if(!o&&i&&!this.blockOnly&&/^H[1-6]$/i.test(i.tagName)){let l=i.closest(".editor-content")??n.body??n,u=Os(i);o=[...l.querySelectorAll(ho)].find(c=>!c.closest(Sr)&&Os(c)<=u&&Kn(i,c))??null}if(o&&i&&!Kn(i,o))return null;let a=[];for(let l of t){let u=$f(l);if(!u||!u.isConnected)continue;if(!i){a.push(l);continue}if(this.blockOnly){(i===u||i.contains(u))&&a.push(l);continue}let c=i===u||i.contains(u)||Kn(i,u),d=!o||Kn(u,o);c&&d&&a.push(l)}return a}};var Ds=/[_\uFF3F\u2581\u2582\u2014\u2015\u2500]{2,}|\[\s*\]|\(\s{2,}\)|（\s*）/,Bf=/^(?:note|tips?|example|directions?|instructions?|hint|question|answer|step|part|unit|section|summary|remember|warning|attention)$/i;function Me(s){let e=String(s??"");if(Ds.test(e))return!0;let t=je(e);return/^[!?,.;:]/.test(t)}function Ff(s){let e=R(String(s??"").replace(/Your\s+browser\s+does\s+not\s+support\s+the\s+(?:audio|video)\s+element\.?/gi," ").replace(/您的浏览器不支持\s*(?:audio|video|音频|视频)[^\n。.]*[。.]?/gi," ").replace(/(?:准确度|流利度|完整度|总分|得分)\s*[：:]\s*\d+(?:\.\d+)?/g," ").replace(/(?:^|\s)(?:回放|重录|录音|停止录音|开始录音|播放原声|原声|试听)(?=\s|$)/g," ").replace(/^\s*\d{1,3}\s*[.、)]\s*(?=[A-Za-z])/,"").replace(/^\s*\d{1,3}\s*(?=[A-Za-z][A-Za-z.\s]{0,20}\s*[:：])/,""));e=R(e.replace(/^\s*(?:(?:Student|Speaker|Man|Woman|Interviewer|Interviewee|Host|Guest|Teacher|Professor|Doctor|Boy|Girl)\s+)?(?:[A-Za-z]|\d+)\s*[:：]\s*/i,""));let t=/^\s*(?:(?:Dr|Mr|Ms|Mrs|Prof)\.?\s+)?([A-Z][A-Za-z'-]{1,19})(?:\s+[A-Z][A-Za-z'-]{1,19})?\s*[:：]\s*(.+)$/.exec(e);return t&&!Bf.test(t[1])&&t[2]&&(e=R(t[2])),/^\d{1,3}$/.test(e)&&(e=""),e}function je(s){let e=String(s??"").split(/\r?\n/).map(t=>Ff(t)).filter(Boolean);return e.length?e.length===1?e[0]:R(e.join(" ")):""}function vr(s,e){let t=je(Ht(e));if(!t)return"";let n=je(s);if(!n||!Me(n))return t;let r=n.replace(new RegExp(Ds.source,"g")," ").match(/[A-Za-z]{3,}/g)??[],i=t.toLowerCase();if(r.length>0&&r.every(a=>i.includes(a.toLowerCase())))return t;if(r.length===0){let a=n.replace(new RegExp(Ds.source,"g"),"").trim();return/^[.!?]$/.test(a)&&!/[.!?]$/.test(t)?`${t}${a}`:t}if(/^[!?,.;:]/.test(n))return R(`${t}${n}`.replace(/\s+([,!?;:.])/g,"$1"));let o=n.replace(Ds,t).replace(/\s+([,!?;:.])/g,"$1");return R(o)}function*Tr(s,e=20){let t=s,n=null;try{for(let i of Object.keys(t))if(i.startsWith("__reactFiber$")||i.startsWith("__reactInternalInstance$")){n=t[i];break}}catch{return}let r=0;for(;n&&typeof n=="object"&&r<e;){yield n;try{n=n.return}catch{break}r+=1}}function bo(s,e,t=""){let n=["recordConfig","rule","evalText","refText","referenceText","standardText","readText","answerText","correctAnswer","answer","answers","reference"],r=o=>{let a=je(o);return!(!a||a.length<2||a.length>2e3||Me(a)||/^(?:https?:|data:|blob:|\{|\[)/i.test(a)||!/[A-Za-z]/.test(a))},i=o=>{if(typeof o=="string")return[o];if(Array.isArray(o))return o.flatMap(a=>i(a));if(o&&typeof o=="object"){let a=o,l=[];for(let u of["text","words","content","value","answer","answers","refText","evalText"])u in a&&l.push(...i(a[u]));return l}return[]};for(let o of[s,e])for(let a of Tr(o)){let l=a.memoizedProps;if(!(!l||typeof l!="object"))for(let u of n){if(!(u in l))continue;let c=i(l[u]).filter(f=>r(f));if(!c.length)continue;if(t&&Me(t)){for(let f of c){let g=vr(t,f);if(g&&!Me(g))return g}continue}let d=[],p=new Set;for(let f of c){let g=je(f);if(!g)continue;let m=g.toLowerCase();p.has(m)||(p.add(m),d.push(g))}let h=R(d.join(" "));if(h&&!Me(h))return h}}return""}var Uf=/^(?:https?:|data:)/i;function Er(s,e){let t=r=>{if(typeof r!="string")return"";let i=r.trim();return i&&Uf.test(i)?i:""},n=r=>{let o=(Array.isArray(r.relevance)?r.relevance:[]).filter(l=>!!l&&typeof l=="object"),a=[...o.filter(l=>l.control==="after_record"),...o.filter(l=>l.control!=="after_record")];for(let l of a){let u=t(l.path)||t(l.url);if(u)return u}return""};for(let r of[s,e])for(let i of Tr(r)){let o=i.memoizedProps;if(!(!o||typeof o!="object")){if(Array.isArray(o.contents)){let a=o.contents.filter(c=>!!c&&typeof c=="object"&&c.control==="record"),l=a.find(c=>{let d=c.relevance;return Array.isArray(d)&&d.some(p=>!!p&&typeof p=="object"&&p.control==="after_record")}),u=l?[l,...a.filter(c=>c!==l)]:a;for(let c of u){let d=n(c);if(d)return d}}if(o.type==="dialog-follow"||o.recordConfig){let a=o.audio;if(a&&typeof a=="object"){let l=a,u=t(l.path)||t(l.url);if(u)return u}}}}return""}function Ns(s){let e=s.record_items??[];if(e.some(r=>Me(String(r.text??""))))return!0;let t=String(s.directions??"").toLowerCase();return/missing\s+words?|complete\s+the\s+(?:short\s+)?conversations?|expressions?\s+or\s+sentences?\s+in\s+the\s+box/.test(t)?!0:!!(s.banked_options&&s.banked_options.length||e.some(r=>!!String(r.word_bank??"").trim()))&&/complete|fill\s+in/.test(t)}async function Ar(s,e,t){let n=new Map;if(!e.length)return n;let r=t.aiClient;if(!r||r.enabled===!1||typeof r.ask!="function")return n;let i=R(String(s.directions??"")).slice(0,600),o=R(e.map(l=>l.wordBank).find(Boolean)||(s.banked_options??[]).join(" / ")).slice(0,800),a=["【口语选词填空补全】请根据题目要求、可用词库与对话上下文，补全下面每一道带空白的待朗读句子。"];i&&a.push(`【题目要求】${i}`),o&&a.push(`【可用表达/词库（通常每个表达对应一题）】
${o}`),a.push("【待补全朗读句】"),e.forEach((l,u)=>{let c=u+1,d=R(l.context).slice(0,600),p=R(l.template).slice(0,300);a.push(d&&d!==p?`${c}. 对话上下文：${d}
   待朗读句：${p}`:`${c}. 待朗读句：${p}`)}),a.push("【输出要求】","1. 严格按编号 1. / 2. / ... 逐行输出，每行只写该题最终要朗读的那一句完整英文（把空白处填好）。","2. 不要带 A: / B: 等说话人标签，不要输出对话中其他人的台词，不要中文解释，不要 markdown。","3. 若句首或句中需要调整大小写（如句首首字母大写），请自然调整。");try{let l=await r.ask(a.join(`
`));if(!l)return n;let u=l.split(/\r?\n/).map(c=>R(c)).filter(Boolean);e.forEach((c,d)=>{let p=d+1,h=Ge(l,p),f=e.length===1?u[0]??"":u[d]?.replace(/^\s*\d+\s*[.、)\]]\s*/,"")??"",g=h||f,m=vr(c.template,g);m&&!Me(m)&&n.set(c.index,m)})}catch{}return n}async function wu(s,e,t){let n=t.aiClient;if(!n||n.enabled===!1||typeof n.ask!="function")return"";let r=["【口语填空句还原】下面是一道英语口语填空句（缺失位下划线在提取时丢失）和对应的标准填入短语。",`【缺失词后的原句】${je(s)}`,`【应填入的官方短语】${je(e)}`,"请将官方短语插入原句中最通顺、符合语法的缺失位置，只输出最终要朗读的这一句完整英文（不要编号、不要说话人标签、不要解释）。"].join(`
`);try{let i=await n.ask(r),o=je(Ht(i??""));if(!o)return"";let a=je(e).toLowerCase().match(/[a-z]{2,}/g)??[];return a.length&&!a.every(l=>o.toLowerCase().includes(l))?"":o}catch{return""}}function $s(s){if(K(s)!=="RECORD"||s.speaking_intent==="answer"||s.speaking_intent==="unknown")return!1;let e=s.record_items??[];return e.some(t=>t.vocab===!0||t.role_play===!0)?!1:!e.length||e.some(t=>!String(t.url??"").trim())}function Bs(s){let e=s.record_items??[];return e.length>0?e.length:1}function Hf(s){let e=R(s);return!!(!e||/^[A-Za-z](?:\s*[,;/]\s*[A-Za-z])*$/.test(e)||/^[A-H]{2,6}$/.test(e)||/^(?:TRUE|FALSE|T|F|正确|错误|对|错)$/i.test(e)||/^\d+(?:[.\-/]\d+)*$/.test(e))}function xu(s,e,t){if(e<=0||s.length!==e||t.hasTextQuestions&&!t.textUsedOfficial)return null;let n=s.map(r=>String(r?.[0]??"").trim()).filter(Boolean);return n.length!==e||n.every(r=>Hf(r))||n.some(r=>!/[A-Za-z]{2,}/.test(r))?null:n}function Fs(s){let e=s.replace(/\s+/g," "),t=/\b(?:listen (?:and|then) repeat|(?:repeat|read) after|repeat the|read(?: [^.!?]{1,60})? aloud|imitate|shadow the|practice (?:the )?pronunciation)\b|跟读|朗读|模仿发音/i.test(e),n=/\b(?:answer (?:the |these |each |following )*(?:questions?|prompts?)|respond to|talk (?:about|on)|(?:express|give|share) your (?:opinions?|views?|ideas?|experiences?|thoughts?)|retell|describe (?:a|an|the|your|this)|introduce yourself|in your own words)\b|回答问题|用自己的话|谈谈|复述|看图说话|表达观点/i.test(e);return n&&t?"unknown":n?"answer":t?"read":void 0}function Kt(s,e){for(let r of s.querySelectorAll('.count-down-time, [class*="i-record-count-down_title-wrapper"]')){let i=/(?:录音时长|作答时长|^\s*)\s*[:：]?\s*(\d{1,2}):([0-5]\d)/.exec(r.textContent??""),o=i&&Number(i[1])*60+Number(i[2]);if(o)return o}let t=/(?:no more than|up to|within|at most|limited to|(?:speak|talk|record) for|不超过|限时|录音时长)\s*[:：]?\s*(one|two|three|\d+(?:\.\d+)?)\s*(minutes?|mins?|seconds?|secs?|分钟|秒)/i.exec(e);return t&&(Number(t[1])||["one","two","three"].indexOf(t[1].toLowerCase())+1)*(/^m|分钟/i.test(t[2])?60:1)||void 0}function Us(s,e=89){return s?Math.max(1,Math.min(e,Math.floor(s*.85),s-3)):e}function Cr(s,e){let t=Ht(s),n=r=>r.toLowerCase().replace(/[^a-z]/g,"");return n(t)&&n(t)!==n(e)?t:""}function Hs(s,e){try{let t=JSON.parse(s.trim().replace(/^```(?:json)?\s*|\s*```$/gi,""));if(t?.mode==="read")return{mode:"read",script:""};if(t?.mode==="answer"&&typeof t.script=="string"){let n=Cr(t.script,e);if(n)return{mode:"answer",script:n}}}catch{}return null}var Su=new Set(["unselected","deselected","not_selected","non_selected","inactive","unchecked","selectable","noselect"]),qf=new Set(["ant","el","mui","rc","scoop","dropdown","wrapper","selector","menu","trigger","box","input","control","container","list"]);function Vf(s){return String(s??"").split(/\s+/).map(e=>e.trim().toLowerCase()).filter(Boolean)}function Yn(s,e={}){for(let t of Vf(s)){if(Su.has(t)||Su.has(t.replace(/-/g,"_")))continue;let n=t.split(/[-_]+/).filter(Boolean);if(n.length){if(n.length===1){let r=n[0];if(r==="selected"||r==="checked"||r==="is-checked"||r==="is-selected"||e.includeActive&&r==="active"||e.includeSeleToken&&r==="sele"||e.includeSelectToken&&r==="select")return!0;continue}if(n.includes("selected")||n.includes("checked")||e.includeActive&&n.includes("active")||e.includeSeleToken&&n.includes("sele")||e.includeSelectToken&&n[n.length-1]==="select"&&!n.some(r=>qf.has(r)))return!0}}return!1}function Cn(s){return s?.getAttribute("class")??""}function it(s,e){try{return s.matches(e)}catch{return!1}}function Z(s,e,t){try{return[...s.querySelectorAll(e)].filter(n=>F(n,t))}catch{return[]}}function ye(s,e){try{return[...s.querySelectorAll(e)]}catch{return[]}}function Zt(s,e){for(let t of e)try{let n=s.querySelector(t);if(n)return n}catch{}return null}function Fe(s,e){return String(s?.getAttribute(e)??"").trim()}function $(s){return s?R(Q(s)):""}function Rr(s){return s?Q(s).split(/\r?\n/).map(e=>R(e)).filter(Boolean):[]}function Pr(s){if(!s)return"";let e=new Set,t=[];for(let o of ye(s,"audio[src], audio[data-src], source[src]")){if(e.has(o)||(e.add(o),o.closest(".audio-replay")))continue;let a=Fe(o,"src")||Fe(o,"data-src")||Fe(o,"title");/^(https?:|data:)/i.test(a)&&t.push({element:o,src:a})}let n=t.find(o=>!!o.element.closest(".question-audio"));if(n)return n.src;if(t.length)return t[0].src;let r=s.querySelector(".question-audio.audio-origin[title]"),i=Fe(r,"title");return/^(https?:|data:)/i.test(i)?i:""}var Wf=/\b\d{1,5}\s*\/\s*\d{1,5}\b/g;function Mr(s){let e=R(s);return R(e.replace(/^\d+[\s.、)）\]]+/,""))||e}function Gf(s){return R(s).replace(/^[A-Za-z][.、)\]:：]\s*/,"").trim()}function zf(s,e){let t=Zt(s,[".caption",".option-label",".choice-label",'span[class*="index"]','[class*="optionIndex"]','[class*="MultipleChoice--checkbox-opt"]']),n=$(t).replace(/[.、)\]]/g,"").trim();if(/^[A-Za-z]$/.test(n))return n.toUpperCase();let r=Fe(s,"data-option-value")||Fe(s,"data-letter");return/^[A-Za-z]$/.test(r)?r.toUpperCase():String.fromCharCode(65+e)}function jf(s,e){let t=Zt(s,[".component-htmlview.content",'div.html-view[class*="content"]',".html-view",".content",".option-content",".choice-text","p"]),n=$(t??s);if(!n)return"";let r=t?new RegExp(`^${e}\\s*[.、)\\]:：]\\s*`,"i"):new RegExp(`^${e}\\s*[.、)\\]:：]?\\s*`,"i");return R(n.replace(r,""))}function pt(s){let e=Cn(s);if(Yn(e)||Fe(s,"aria-checked")==="true"||Fe(s,"aria-selected")==="true"||s.closest('[aria-checked="true"], [aria-selected="true"]')||s.querySelector('input:checked, [aria-checked="true"]'))return!0;for(let n of ye(s,'[class*="selected" i], [class*="checked" i], [class*="active" i]'))if(Yn(Cn(n)))return!0;return!1}var Qf='.option.isNotReview, div.option, .option-wrap .option, .question-common-abs-choice .option, .answer_option, [class*="MultipleChoice--checkbox-item"], ul[class*="single-choice"] li label, [data-option-value]';function yo(s,e){let t=ye(s,Qf);if(t.length<2&&So(s,"","")){let i=ye(s,".ant-checkbox-wrapper");if(i.length>=2)t=i;else{let o=ye(s,'[role="checkbox"]');o.length>=2&&(t=o)}}let n=new Set,r=[];for(let i of t){if(n.has(i)||t.some(l=>l!==i&&i.contains(l))||(n.add(i),!F(i,e)))continue;let o=zf(i,r.length),a=jf(i,o);!a&&!o||(i.__letter=o,r.push({letter:o,text:a,element:i,is_selected:pt(i)}))}return r}function Et(s,e=6e3){return $(s).slice(0,e)}function Lr(s){return/[\u4e00-\u9fa5]/.test(s)}function Qe(s){return At(s)}var Eu=["listen","audio","hear","conversation","passage","news"],Kf=["watch","video","clip"],Yf=[...Eu,"talk","watch","video","clip","view"];function Vs(s,e){let t=String(s??"").toLowerCase();return e.some(n=>t.includes(n))}function So(s,e,t){let n=Cn(s).toLowerCase();if(n.includes("multiplechoice")||n.includes("multiple-choice")||s.querySelector('input[type="checkbox"], [role="checkbox"], .ant-checkbox-wrapper, .ant-checkbox-group, .multipleChoice, [class*="MultipleChoice"], [class*="multiple-choice"]'))return!0;let r=[...s.querySelectorAll(".ques-title")].map(o=>$(o)),i=[e,t,...r].filter(Boolean).join(" ");return!!(/多选/.test(i)||/choose (?:the )?true statements|which statements are true/i.test(i)||/(?:choose|select|check|tick|mark)\s+(?:all|two|three|four|five|six|seven|eight|nine|ten|[2-9]|multiple|more than one)\b/i.test(i))}function Zf(s){return Vs(s,Eu)}function Xf(s){return Vs(s,Kf)}function ku(s){return/\b(?:choose|answer|decide|best answer|true or false|statements)\b/i.test(s)}function At(s){let e=[".layout-direction-container .component-htmlview",".layout-direction-container",".abs-direction .content",".abs-direction",".direction-container",'[class*="pclayout--direction-con"]','[class*="pclayout--directionPanel"]'];for(let t of e){let r=ye(s,t).map(i=>$(i)).filter(Boolean);if(r.length)return R(r.join(" "))}return""}function Au(s){let e=[".layout-material-container .component-htmlview",".layout-material-container p",".material-container .component-htmlview",".question-common-abs-scoop .component-htmlview",".has-material .component-htmlview"],t=new Set,n=[];for(let r of e){for(let i of ye(s,r)){if(t.has(i)||(t.add(i),i.closest(".question-common-abs-reply, .layout-reply-container")))continue;let o=$(i);o.length>=20&&n.push(o)}if(n.length)break}return R(n.join(`
`)).slice(0,12e3)}function Jf(s){try{let n=new URL(s,"https://ucontent.unipus.cn/").searchParams.get("name");if(n)return decodeURIComponent(n).replace(/\.(wav|mp3|m4a|ogg|flac)$/i,"").replace(/[_+]+/g," ").trim()}catch{}let e=/(?:^|[?&])name=([^&#]+)/i.exec(s);if(e)try{return decodeURIComponent(e[1]).replace(/\.(wav|mp3|m4a|ogg|flac)$/i,"").replace(/[_+]+/g," ").trim()}catch{return e[1]}return""}function Cu(s){let e=[],t=new Set,n=ye(s,".vocabulary-list li, .vocabulary-item, .vocabulary-row, .record-button-wrap, .vocabulary-wrapper .swiper-slide");for(let r of n){let i=Pr(r),o=Jf(i),a=Rr(r);o||(o=a.find(p=>/[A-Za-z]{2}/.test(p)&&!Lr(p)&&p.length<=80)??"");let l=a.find(p=>Lr(p)&&p.length<=60)??$(r.querySelector(".explanations, .explanation, .chinese, .meaning")),u=R(o).replace(/\.(wav|mp3|m4a|ogg|flac)$/i,"").trim(),c=R(l).slice(0,60);if(!u||!c)continue;let d=`${u}\0${c}`;t.has(d)||(t.add(d),e.push([u,c]))}return e}function qs(s,e){if(!s)return{leading:"",hint:"",trailing:""};let t=s.closest(".fe-scoop")??s,n=/^(?:P|DIV|TD|TH|LI|TR|TABLE|SECTION)$/,r=[],i=t.previousSibling;for(let h=0;h<12&&i&&!(i.nodeType===1&&i.querySelector?.(".fe-scoop")||(r.unshift(i.textContent??""),i.nodeType===1&&n.test(i.tagName)));h+=1)i=i.previousSibling;let o=[],a=t.nextSibling;for(let h=0;h<8&&a&&!(a.nodeType===1&&a.querySelector?.(".fe-scoop")||(o.push(a.textContent??""),a.nodeType===1&&n.test(a.tagName)));h+=1)a=a.nextSibling;let l=r.join(""),u=R(l),c=u,d="",p=/([A-Za-z]{1,4})$/.exec(u);return p&&!/\s$/.test(l)&&!Lr(p[1])&&(d=p[1],c=u.slice(0,u.length-d.length).trimEnd()),c=c.slice(-180),{leading:c,hint:d,trailing:R(o.join("")).slice(0,90)}}function eg(s){let e=R(s);if(!e)return"";e=e.replace(/^(?:[A-H]\s*){2,}/,"").trim();let t=e.split(/(?=(?<!\d)\d{1,2}\s*[.、)）]\s*)/).map(n=>R(n)).filter(Boolean);return t.length&&(e=t[t.length-1]),e=e.replace(/^\d{1,2}\s*[.、)）]\s*/,"").trim(),e.slice(-200)}var Zn="点击选择";function Ws(s){let e=new Set,t=[];for(let n of s){let r=R(n);!r||r===Zn||e.has(r)||(e.add(r),t.push(r))}return t}function tg(s){try{let e=s.cloneNode(!0),t=s.ownerDocument,n=t.defaultView?.NodeFilter??(typeof NodeFilter<"u"?NodeFilter:null);if(n){let r=t.createTreeWalker(e,n.SHOW_TEXT),i=r.nextNode();for(;i;)(i.nodeValue??"").trim()===Zn&&(i.nodeValue=" ____ "),i=r.nextNode()}else e.textContent=(e.textContent??"").split(Zn).join(" ____ ");return R(e.textContent??"")}catch{return""}}function ng(s,e){try{let t=s.cloneNode(!0),n=$(e),r=s.ownerDocument,i=r.defaultView?.NodeFilter??(typeof NodeFilter<"u"?NodeFilter:null);if(i){let o=r.createTreeWalker(t,i.SHOW_TEXT),a=o.nextNode();for(;a;){let l=R(a.nodeValue);if(l===Zn||n&&l===n){a.nodeValue=" ____ ";break}a=o.nextNode()}}return R(t.textContent??"")}catch{return""}}function rg(s,e){if(!s)return[];let t=s.ownerDocument,n=s.querySelector('.ant-dropdown-trigger, .ant-select-selector, [role="combobox"]')??s,r=()=>Z(t,'.ant-select-item-option, .ant-dropdown-menu-item, [role="option"], li[class*="option"]',e),i=()=>Ws(r().map(o=>$(o)));try{let o=i();if(o.length)return o;let a=r().length;U(n,e)||se(n,e);let l=r(),u=Ws(l.map(c=>$(c)));try{let d=t.defaultView?.KeyboardEvent??KeyboardEvent;typeof d=="function"&&n.dispatchEvent(new d("keydown",{key:"Escape",code:"Escape",bubbles:!0}))}catch{}return l.length>a&&r().length>a&&(U(n,e)||se(n,e)),u}catch{return[]}}function sg(s,e){return s||(typeof e=="function"?e:e&&typeof e.log=="function"?t=>e.log(t):()=>{})}var Mu=["input.fill-blank--bc-input-DelG1",'.fe-scoop input:not([type="hidden"])',".comp-abs-input input",".blankinput",'input[type="text"]',"input:not([type])"],wo=Mu.join(", "),vu=["textarea.question-textarea-content","textarea.question-inputbox-input","textarea.scoopFill_textarea","textarea"].join(", "),Yt=[".record-icon.button-record",".button-record",".oral-record-btn",".record-btn",".record-button",'[class*="record"][class*="btn"]'].join(", "),Tu=["textarea",'input:not([type="hidden"]):not([type="range"])',"select",'[role="checkbox"]','[role="radio"]','[role="combobox"]','[role="textbox"]',".question-inputbox",'.question-inputbox [contenteditable="true"]','.question-common-abs-reply [contenteditable="true"]','.layout-reply-container [contenteditable="true"]',".fe-scoop",".scoop-select-wrapper",".question-common-abs-choice",".question-common-abs-banked-cloze",".question-common-abs-fill",".question-common-abs-dropdown",".option",".option-wrap",".option-wrapper",".answer_option","[data-option-value]",".banked-options",".ant-radio-wrapper",".ant-checkbox-wrapper",'ul[class*="single-choice"]','[class*="MultipleChoice--"]','[class*="sequence-pc--sequence-container"]','[class*="sequence-pc-card--item"]',".oral-paragraph-container",".oral-study-sentence"].join(", "),ig=["video","textarea",'input:not([type="hidden"])',".fe-scoop",".question-common-abs-choice",".option",".option-wrap",".ant-radio-wrapper",".ant-checkbox-wrapper",".oral-paragraph-container",".oral-study-sentence"].join(", "),og=['input:not([type="hidden"])',"textarea","select",'[contenteditable="true"]','[role="combobox"]','[role="textbox"]','[role="radio"]','[role="checkbox"]'].join(", "),ag=[".question-common-abs-choice",".option-wrapper .option",".option-wrap",".banked-options",".fe-scoop",".question-common-abs-scoop",".comp-abs-input input",".question-inputbox",".question-common-abs-reply",".question-common-abs-textmatch .input-wrapper",".record-icon.button-record",".button-record",".blank-item",'[class*="cloze"]','[class*="fill-blank"]','input[type="text"]','input[type="radio"]','input[type="checkbox"]',".ant-radio-wrapper",".ant-checkbox-wrapper",'[role="radio"]','[role="checkbox"]','[class*="MultipleChoice--"]',"textarea","select",'[contenteditable="true"]',".pc-question-evaluation",".evaluation-slider-reply-component-wrapper_option_item"],lg='.ant-spin-spinning, [aria-busy="true"], #root-loading',ug='.layoutBody-container, .layout-container, .question-common-course-page, .component-htmlview, [class*="pclayout--main-"], [class*="pclayout--flowLayoutScroll"], .html-view';function cg(s,e){return!(!F(s,e)||s.closest(".popupBox, .questionReplyBox, .video-popup"))}function Ir(s){let e=t=>{let n=t?.getAttribute("data-scoop-index"),r=n==null?"":String(n).trim();if(!r)return Number.NaN;let i=Number(r);return Number.isFinite(i)?i:Number.NaN};return[...s].sort((t,n)=>{let r=t.closest("[data-scoop-index]"),i=n.closest("[data-scoop-index]"),o=e(r),a=e(i);return Number.isFinite(o)&&Number.isFinite(a)&&o!==a?o-a:0})}function dg(s,e){let t=[];try{t=[...e.querySelectorAll("input, .fe-scoop, [data-scoop-index]")].filter(n=>n!==s&&!n.contains(s)&&!!(s.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING))}catch{return null}return t.length?t.find(n=>!t.some(r=>r!==n&&r.contains(n)))??t[0]:null}function xo(s){let e=s.closest("td, p, li, div")??s.parentElement;if(!e)return{left:"",right:"",sentence:""};let t=[],n=[],r=dg(s,e),i=e.ownerDocument,o=i.defaultView?.NodeFilter??(typeof NodeFilter<"u"?NodeFilter:null);if(o)try{let c=i.createTreeWalker(e,o.SHOW_TEXT),d=c.nextNode();for(;d;){let p=d.nodeValue??"";if(p.trim()){let h=0;try{h=s.compareDocumentPosition(d)}catch{h=0}if(h&Node.DOCUMENT_POSITION_PRECEDING)t.push(p);else{if(r){let f=!1;try{f=r===d||r.contains(d)||!!(r.compareDocumentPosition(d)&Node.DOCUMENT_POSITION_FOLLOWING)}catch{f=!1}if(f)break}n.push(p)}}d=c.nextNode()}}catch{}let a=R(t.join(" ")).slice(-180),l=R(n.join(" ")).slice(0,90),u=R(`${$(e).replace(/_{2,}/g," ____ ")}`);return{left:a,right:l,sentence:u}}function pg(s){let e=s.closest("tr");if(!e)return"";let t=e.querySelector("td, th"),n=$(t),r=$(s.closest("td, p, div"));return!n||n===r?"":n}var Xt=class{incomplete=!1;lastError="";log;win;doc;signal;_peekedDropdownTriggers=new WeakSet;constructor(e={}){this.log=sg(e.log,e.logger),this.win=e.win??null,this.doc=e.doc??null,this.signal=e.signal}_doc(e){return e??this.doc??ee(null,this.win)}_markIncomplete(e){this.incomplete=!0,this.lastError=e,this.log(`  解析不完整：${e}`)}_visible(e,t){return Z(e,t,this.win)}findContainers(e){let t=this._doc(e);if(!t)return[];let n=[];n.push(Z(t,".layoutBody-container",this.win).filter(p=>p.querySelector(".role-play-wrapper"))),n.push(Z(t,".vocabulary-wrapper",this.win)),n.push(Z(t,".p-oral-aloud",this.win).filter(p=>p.querySelector(".p-oral-aloud-button"))),n.push(Z(t,".question-video-dub-pc",this.win)),n.push(this._findRecordContainers(t)),n.push([...Z(t,".layoutBody-container",this.win).filter(p=>this._looksLikeSelfCheck(p)),...Z(t,'[data-btntype="exitTicket"]',this.win)]),n.push(Z(t,".pc-question-evaluation",this.win)),n.push(this._findReadingQuestionContainers(t)),n.push(Z(t,".question-common-abs-reply",this.win).filter(p=>p.querySelector(".sequence-view, .sortable-list-wrapper")));let r=Z(t,".question-common-abs-reply > .question-common-abs-choice, .question-common-abs-reply > .question-common-abs-banked-cloze",this.win);if(r.length>=2){let p=[];for(let h of r){let f=h.parentElement;f&&it(f,".question-common-abs-reply")&&!p.includes(f)&&p.push(f)}n.push(p.length>=2?p:r)}let i=p=>Z(t,p,this.win).filter(h=>!!h.querySelector(".option-wrapper .option, .banked-options .option")&&!!h.querySelector(".fe-scoop, .comp-abs-input input")),o=i(".layoutBody-container.has-material.has-reply");o.length||(o=i(".layoutBody-container")),n.push(o),n.push(Z(t,".layoutBody-container, .ticket-view",this.win).filter(p=>p.querySelector(".ticket-view table, .ant-table-tbody")&&/got it/i.test($(p))));let a=Z(t,Tu,this.win).filter(p=>!p.closest(".popupBox, .questionReplyBox, .video-popup, .video-js, .vjs-control-bar, .question-video-player, header, nav, .headerbar")),l=a.length>0?[]:Z(t,".layoutBody-container, .question-video-point-read, .video-box, .video-js, .question-video-player",this.win).filter(p=>!!p.querySelector("video, .video-js, .question-video-player"));n.push(l.filter(p=>!l.some(h=>h!==p&&h.contains(p)))),n.push(Z(t,".layout-container",this.win).filter(p=>Z(p,'[class*="questions--question"]',this.win).length<2&&(a.some(h=>p.contains(h))||this._hasClozeDropdownPlaceholder(p))));let u=Z(t,".layoutBody-container, .layout-reply-container, .reply-wrap",this.win);n.push(a.length>0?u.filter(p=>a.some(h=>p.contains(h))):u),n.push(Z(t,".question-common-abs-reply",this.win).filter(p=>p.querySelector("textarea, .fe-scoop input")));let c=Z(t,'[class*="questions--question"], .questions, [class*="pclayout--main-"]',this.win).filter(p=>p.querySelector(vu)||p.querySelector('input[type="radio"], input[type="checkbox"], [role="checkbox"], [role="radio"], .ant-checkbox-wrapper, .ant-radio-wrapper, ul[class*="single-choice"], [class*="MultipleChoice--"]')?!0:Z(p,wo,this.win).some(f=>!f.closest(".video-js, .popupBox")));n.push(c.filter(p=>!c.some(h=>h!==p&&p.contains(h))));let d=Z(t,'[class*="MultipleChoice--"], .ant-checkbox-group',this.win).filter(p=>!/checkbox-item|checkbox-opt/i.test(Cn(p))&&Z(p,'[class*="MultipleChoice--checkbox-item"], .ant-checkbox-wrapper, [role="checkbox"]',this.win).length>=2);n.push(d.filter(p=>!d.some(h=>h!==p&&h.contains(p)))),n.push(Z(t,".vocaluarContaner, .vocContainer, .vocabulary-flashcard, .flashcard-container",this.win)),n.push(Z(t,".itest-section .itest-ques-set .css-danxuan.row",this.win));for(let p of n){let h=[],f=new Set;for(let g of p)f.has(g)||(f.add(g),h.push(g));if(h.length)return h}return[]}_findRecordContainers(e){let t=[],n=new Set;for(let r of Z(e,Yt,this.win)){let i=r.closest(".oral-study-sentence, .oral-paragraph-container, .p-oral-personal-state, .dialog-follow-question-wrapper, .question-video-dub-pc .question-common-abs-reply > .item")??r,o=0;for(;i&&o<10;){let a=Cn(i);if(/oral-study-sentence|oral-paragraph-container|p-oral-personal-state|record-button-group|dialog-follow-question-wrapper|layoutBody-container|question-video-dub-pc/.test(a)||a.includes("question-")){n.has(i)||(n.add(i),t.push(i));break}i=i.parentElement,o+=1}}return t}_looksLikeSelfCheck(e){return!!e.querySelector(".ticket-view table, .ant-table-tbody")&&/got it/i.test($(e))&&!!e.querySelector('.anticon-border, [aria-label="border"]')}_hasClozeDropdownPlaceholder(e){for(let t of ye(e,"span, div, p")){if(!$(t).includes(Zn))continue;let n=t,r=0;for(;n&&r<4;){if(it(n,'.scoop-select-wrapper, [role="combobox"], .ant-select')||n.tagName==="SELECT"||n.hasAttribute("tabindex"))return!0;n=n.parentElement,r+=1}}return!1}_findReadingQuestionContainers(e){let t=At(e).toLowerCase();if(!/answer|question|according to|translate/.test(t))return[];for(let n of Z(e,".layoutBody-container.has-material.has-reply, .layoutBody-container.has-reply",this.win)){if(n.querySelector(".fe-scoop")||n.querySelector(".option-wrapper, .banked-options"))continue;let r=[...n.querySelectorAll(".question-common-abs-reply")].filter(i=>F(i,this.win)&&!!i.querySelector(".question-inputbox"));if(r.length>=2)return r}return[]}_parseRolePlay(e){let t=it(e,".role-play-wrapper")?e:e.querySelector(".role-play-wrapper");if(!t)return null;let n=[];for(let r of ye(t,".role-play-quiz .list-item-review, .role-reply .list-item-review"))n.push({text:$(r.querySelector(".component-htmlview"))||$(r),lines:Rr(r).slice(0,4),url:Pr(r),role_play:!0});return n.length||n.push({text:"角色扮演",role_play:!0}),{number:0,text:$(e).slice(0,900)||"角色扮演",q_type:"RECORD",element:e,group:t,record_items:n,needs_speech_script:!1,blank_count:1}}_parseParagraphMatching(e){let t=this._visible(e,".question-common-abs-textmatch .input-wrapper input.textbox");if(t.length<2)return null;let n=t.map((a,l)=>({index:l,statement:$(a.closest(".input-wrapper")?.querySelector(".component-htmlview"))||$(a.closest(".input-wrapper"))})),r=[],i=e.querySelector(".layout-material-container")??e.ownerDocument.querySelector(".layout-material-container");if(i)for(let a of i.querySelectorAll("ol > li")){let l=String.fromCharCode(65+r.length);r.push(l),n.push({index:n.length,statement:$(a)})}let o=R([...i?.querySelectorAll(".component-htmlview > p")??[]].map(a=>$(a)).join(`
`));return{number:0,text:R(`${o}
${r.map((a,l)=>`${a}. ${n[t.length+l]?.statement??""}`).join(`
`)}`).slice(0,12e3),q_type:"PARAGRAPH_MATCH",element:e,inputs:t,blank_count:t.length,banked_blanks:n.slice(0,t.length),banked_options:r,directions:Qe(e.ownerDocument)}}_parseVocabularyReadAloud(e){let t=it(e,".vocabulary-wrapper")?e:e.querySelector(".vocabulary-wrapper");if(!t)return null;let n=ye(t,".swiper-slide-active, .swiper-vocabulary-slide, .swiper-slide").filter(u=>!u.classList.contains("swiper-slide-duplicate")),r=t.querySelectorAll(".progressBar .ratio span"),i=r.length>=2&&Number.parseInt($(r[0]),10)||0,o=r.length>=2&&Number.parseInt($(r[1]).replace(/[^0-9]/g,""),10)||0,a=t.querySelectorAll(".swiper-slide:not(.swiper-slide-duplicate)").length,l=n.map(u=>({text:R(`${$(u.querySelector(".vocWord .component-htmlview"))} ${$(u.querySelector(".explanations"))}`),url:Pr(u.querySelector(".soundWrap")??u),vocab:!0,group_type:"vocabulary_group"}));return l.length||l.push({text:$(t),vocab:!0,group_type:"vocabulary_group"}),l[0].vocab_index=i,l[0].vocab_total=o,l[0].slideCount=a,{number:0,text:$(t).slice(0,900)||"词汇跟读",q_type:"RECORD",element:e,group:t,record_items:l,needs_speech_script:!1,blank_count:1}}_parseOralAloud(e){let t=it(e,".p-oral-aloud")?e:e.querySelector(".p-oral-aloud");if(!t||!t.querySelector(".p-oral-aloud-button"))return null;let n=ye(t,".p-oral-aloud-sentence .component-htmlview").map(r=>$(r)).filter(r=>r.length>40);return{number:0,text:R(n.join(" ")).slice(0,900)||$(t).slice(0,900),q_type:"ORAL_ALOUD",element:e,group:t,record_items:n.length?n.map(r=>({text:r})):[{text:$(t)}],needs_speech_script:!1,blank_count:1}}_parseVideoDub(e){let t=it(e,".question-video-dub-pc")?e:e.querySelector(".question-video-dub-pc");if(!t)return null;let n=[...t.querySelectorAll(".question-common-abs-reply > .item")].map((r,i)=>({text:$(r.querySelector(".component-htmlview"))||$(r),url:Pr(r),lines:Rr(r).slice(0,4),row_index:i}));return{number:0,text:$(t).slice(0,900)||"视频配音",q_type:"RECORD",element:e,group:t,record_items:n.length?n:[{text:$(t),row_index:0}],needs_speech_script:(n.length?n:[{text:$(t)}]).some(r=>!String(r.url??"").trim()&&!String(r.text??"").trim()),blank_count:1}}_parseVideo(e){if(!e.querySelector("video, .video-js, .video-box, .question-video-player")||[...e.querySelectorAll(Tu)].filter(l=>cg(l,this.win)&&!l.closest(".popupBox, .questionReplyBox, .video-popup, .video-js, .question-video-player")&&l.tagName!=="VIDEO").length)return null;let n=e.querySelector("video"),i=(String(n?.getAttribute("src")??"")||String(n?.currentSrc??"")).split("#")[0].trim(),o=$(e.querySelector(".text-material-wrapper"))||Qe(e.ownerDocument)||"视频观看页面";return{number:0,text:(i?`${o} | ${i}`:o).slice(0,900),q_type:"VIDEO",element:e,blank_count:0,directions:Qe(e.ownerDocument)}}_parseAudio(e){return e.querySelector("video")||e.querySelector(ig)||e.querySelector(Yt)||!e.querySelector('audio[src]:not([src=""]), audio source[src], audio[data-src]')?null:{number:0,text:$(e).slice(0,900),q_type:"AUDIO",element:e,blank_count:0,directions:Qe(e.ownerDocument)}}_isDiscussionBoard(e){return[".discussion-course-page-sdk",".discussion-title",".discussion-view",".ds-discussion-bottom-textArea-container",".ds-discussion-bottom",".discussion-cloud-recordList",".uai-bbs-ant-input-textarea"].reduce((n,r)=>n+(e.querySelector(r)?1:0),0)>=2}_parseDiscussionBoard(e){return this._isDiscussionBoard(e.ownerDocument)?this._buildDiscussionBoard(e):null}_parseDiscussionBoardPage(e){if(!this._isDiscussionBoard(e))return null;let t=e.querySelector(".discussion-course-page-sdk, .discussion-title")?.closest(".layout-container, .layoutBody-container")??e.body;return this._buildDiscussionBoard(t??e.body,e)}_buildDiscussionBoard(e,t){let n=t??e.ownerDocument,r=Zt(n,[".ds-discussion-bottom textarea.uai-bbs-ant-input","textarea.uai-bbs-ant-input",".discussion-view textarea",".ds-discussion-bottom textarea",'textarea[placeholder*="评论"]',".ds-discussion-reply textarea"]),i=[],o=new Set;for(let a of ye(n,".ds-discussion-title, .discussion-title, .layout-direction-container .component-htmlview, .layout-direction-container, .abs-direction, .component-htmlview, p, .question-common-abs-scoop")){if(a.closest('.ds-discussion-bottom, [class*="recordList"], [class*="comment"], .layout-sidebar'))continue;let l=$(a);if(!(l.length<8||l.length>400||o.has(l))&&(o.add(l),i.push(l),i.length>=5))break}return{number:0,text:i.join(" ").slice(0,1200)||$(n.body??e).slice(0,1200),q_type:"DISCUSSION_BOARD",element:e,inputs:r?[r]:[],blank_count:1}}_parseRecord(e){let t=this._visible(e,Yt);if(!t.length)return null;let n=e.querySelector(".oral-personal-state-sentence-container, .oral-personal-state-oral-container"),r=it(e,".vocabulary-wrapper")?e:e.querySelector(".vocabulary-wrapper"),i=e.ownerDocument,o=i?At(i):"",a=e.querySelector(".layout-material-container, .material-container, .word-bank")??i?.querySelector(".layout-material-container, .material-container, .word-bank")??null,l=a?Rr(a).filter(S=>S.length>0&&S.length<=200):[],u=R(l.join(`
`)).slice(0,1500),c=!l.length&&/(?:read\s+(?:the\s+)?(?:conversation|dialogue|dialog|passage|sentences?|words?|text)\s+aloud|pronounce|intonation|stress)/i.test(o)&&!/(?:complete|fill\s+in|missing\s+words?|in\s+the\s+box|word\s+bank)/i.test(o),d=S=>R(String(S??"").replace(/Your\s+browser\s+does\s+not\s+support\s+the\s+(?:audio|video)\s+element\.?/gi," ").replace(/您的浏览器不支持\s*(?:audio|video|音频|视频)[^\n。.]*[。.]?/gi," ").replace(/(?:准确度|流利度|完整度|总分|得分)\s*[：:]\s*\d+(?:\.\d+)?/g," ").replace(/(?:^|\s)(?:回放|重录|录音|停止录音|开始录音|播放原声|原声|试听)(?=\s|$)/g," ").replace(/^\s*\d{1,3}\s*(?=[A-Za-z][A-Za-z.\s]{0,20}\s*[:：])/,"").replace(/^\s*\d{1,3}\s*$/,"")),p=S=>String(S??"").split(/\r?\n/).map(C=>d(C)).filter(Boolean).join(`
`),h=S=>/^(?:directions?|note|tips?|instructions?|requirements?)\s*[:：]/i.test(d(S)),f=S=>{let C=p(S);return!C||h(C)?!1:/[A-Za-z]/.test(C)||/[_\uFF3F\u2581\u2582\u2014\u2015\u2500]{2,}/.test(C)||/^[!?.]+$/.test(C)},g=S=>{let C=[],T=new Set;for(let L of S)for(let P of String(L??"").split(/\r?\n/)){let A=d(P);if(!A||!f(A))continue;let M=A.toLowerCase();T.has(M)||(T.add(M),C.push(A))}return C.join(`
`)},m=(S,C)=>{let T=ye(S,".component-htmlview").filter(P=>!P.closest(".layout-direction-container, .layout-material-container, .material-container, .word-bank, .question-audio, .audio-replay")&&(!C||C(P))),L=new Set(T);return T.filter(P=>{let A=P.parentElement;for(;A&&A!==S;){if(L.has(A))return!1;A=A.parentElement}return!0})},_=/[_\uFF3F\u2581\u2582\u2014\u2015\u2500]{2,}|\[\s*\]|\(\s{2,}\)|（\s*）/,b=(S,C)=>{try{return!!(S.compareDocumentPosition(C)&4)}catch{return!0}},x=S=>{if(!S)return"";let C=P=>{try{let A=P.cloneNode(!0);for(let N of A.querySelectorAll("audio, video, script, style, button, .score_layout, .record-icon, .button-record, .audio-replay, .record-button-wrap, .record-button-group, .ucomp-recorder, .practice-recorder"))N.remove();let M=A.ownerDocument;if(M){for(let N of A.querySelectorAll("br"))N.replaceWith(M.createTextNode(`
`));for(let N of A.querySelectorAll("p, div, li, blockquote, tr, h1, h2, h3, h4, h5, h6"))N!==A&&(N.before(M.createTextNode(`
`)),N.after(M.createTextNode(`
`)))}return String(A.textContent??"").split(/\r?\n/).map(N=>R(N)).filter(Boolean).join(`
`)}catch{return $(P)}},T=C(S);if(_.test(T))return T.replace(/[_\uFF3F\u2581\u2582\u2014\u2015\u2500]{2,}/g," ____ ");if(c)return T;try{let A=[...S.querySelectorAll("*")].map(M=>{if(M.closest("audio, video, script, style, .audio-replay, .record-button-wrap, .record-button-group, .ucomp-recorder, .practice-recorder"))return!1;if(M.tagName==="INPUT"||M.tagName==="HR")return!0;if((M.textContent??"").replace(/[\s\u00a0_\uFF3F\u2581\u2582]+/g,"").length>0||M.querySelector("input, hr, button, audio, video")||[...M.children].some(X=>(X.textContent??"").replace(/[\s\u00a0_\uFF3F\u2581\u2582]+/g,"").length>0)||M.tagName!=="SVG"&&M.children.length>0)return!1;let W=(M.getAttribute("class")??"").toLowerCase();if(/(?:divider|separator|split|spacer)/.test(W))return!1;let ae=(M.getAttribute("style")??"").toLowerCase();if(M.tagName==="U"||M.tagName==="INS"||/(?:blank|underline|fill|gap|slot|scoop|empty|missing|line|space|dash)/.test(W)||/border-bottom|text-decoration\s*:\s*[^;]*underline/.test(ae)||/[\u00a0]{2,}/.test(M.textContent??""))return!0;if(this.win&&typeof this.win.getComputedStyle=="function")try{let X=this.win.getComputedStyle(M),H=Number.parseFloat(X.borderBottomWidth||"0")||0,de=X.borderBottomStyle!=="none"&&X.borderBottomStyle!=="hidden"&&H>0,ue=String(X.textDecorationLine||X.textDecoration||"").includes("underline"),V=Number.parseFloat(X.width||"0")||0;if(de||ue||X.display==="inline-block"&&V>=24)return!0}catch{}try{let X=M.getBoundingClientRect();if(X&&X.width>=24&&X.height>=0&&X.height<=40)return!0}catch{}return!1});if(A.some(Boolean)){let M=S.cloneNode(!0),N=[...M.querySelectorAll("*")],B=!1;for(let W=N.length-1;W>=0;W-=1){if(!A[W])continue;let ae=N[W];!ae||!ae.parentNode||(ae.replaceWith(" ____ "),B=!0)}if(B){let W=C(M);if(W)return W}}}catch{}let L=p(T);return/^\s*(?:\d+\s*[.、)]\s*)?(?:(?:Student|Speaker|Man|Woman)\s*)?[A-Za-z]\s*[:：]\s*[!?,.;:]/i.test(L)?L.replace(/^(\s*(?:\d+\s*[.、)]\s*)?(?:(?:Student|Speaker|Man|Woman)\s*)?[A-Za-z]\s*[:：]\s*)([!?,.;:])/i,"$1____ $2"):/^[!?,.;:]/.test(L)?`____ ${L}`:T},y=(S,C)=>{let T=C,L=C.parentElement,P=0;for(;L&&P<6&&this._visible(L,Yt).length===1;){let A=m(L,B=>b(B,S)).map(B=>p(x(B))).filter(B=>f(B)),M=A.some(B=>_.test(B)),N=p(x(L));if((A.length||f(N))&&(T=L,M)||L===e)break;L=L.parentElement,P+=1}return T},w=S=>{let C=[],T=S;for(let L=0;L<3&&T;L+=1){let P=T.previousElementSibling,A=0;for(;P&&A<20&&!(P.matches(Yt)||P.querySelector(Yt)||P.matches(".question-audio, .layout-direction-container, .layout-material-container, .word-bank")||P.querySelector(".question-audio")||P.querySelector("audio")&&!P.querySelector(".component-htmlview"));){let N=m(P).map(B=>p(x(B))).filter(B=>f(B));if(N.length)C.push(...N.reverse());else{let B=p(x(P));f(B)&&C.push(B)}if(C.some(B=>_.test(B)))return C;P=P.previousElementSibling,A+=1}if(C.length)return C;let M=T.parentElement;if(!M||this._visible(M,Yt).length!==1)break;T=M}return C},v=(S,C,T)=>{let L=m(C,H=>b(H,S)).map(H=>p(x(H))).filter(H=>f(H)),P=[...L].reverse().find(H=>_.test(H));if(P)return P;let A=m(T,H=>b(H,S)).map(H=>p(x(H))).filter(H=>f(H)),M=[...A].reverse().find(H=>_.test(H));if(M)return M;let N=w(T),B=N.find(H=>_.test(H));if(B)return B;if(L.length)return g(L);if(!C.matches(".record-button-group, .record-button-wrap, .ucomp-recorder, .practice-recorder")){let H=p(x(C));if(f(H))return H}if(A.length)return g(A);if(N.length)return g([...N].reverse());let ae=m(C).map(H=>p(x(H))).filter(H=>f(H));if(ae.length)return g(ae);let X=p(x(T));return f(X)?X:""},k=[],E=new Set;for(let[S,C]of t.entries()){let T=C.closest(".oral-study-sentence, .oral-paragraph-container, .question-video-dub-pc .question-common-abs-reply > .item")??C.closest(".record-button-group")??C.parentElement??C;if(E.has(T))continue;E.add(T);let L=y(C,T),P=n?"":Pr(T)||Er(C,T),A=v(C,T,L),M=C.closest(".dialog-follow-question-wrapper"),N=M&&this._visible(M,Yt).length===1?M:L,B=p($(N)).slice(0,1200),W=p($(e.querySelector(".component-htmlview")))||"";k.push({text:n?"":A,url:P,lines:Rr(L).slice(0,6),prompt:n?$(n):A?"":W,context:B,word_bank:u||void 0,group_type:r?"vocabulary_group":void 0,row_index:S})}if(!k.length)return null;let I={number:0,text:$(e).slice(0,900)||"跟读录音",q_type:"RECORD",element:e,directions:o,banked_options:l.length?l:void 0,record_items:k,blank_count:1},O=Ns(I);if(n)I.speaking_intent="answer";else if(!O&&!r&&!t[0].closest(".dialog-follow-question-wrapper")){let S=t[0].closest(".oral-study-sentence, .oral-paragraph-container"),C=e.querySelector(".count-down-time")&&k.some(T=>/[?？]/.test(T.text??""));I.speaking_intent=Fs(o)??(S&&!C?void 0:"unknown")}return I.needs_speech_script=I.speaking_intent==="answer"||I.speaking_intent==="unknown"||k.some(S=>!S.url&&(O||!S.text)),I}_parseChecklist(e){let t=ye(e,"tbody tr.ant-table-row, tr.ant-table-row"),n=e.querySelector('.anticon-border, [aria-label="border"]'),r=Qe(e.ownerDocument),i=`${$(e)} ${r}`;return!/got it/i.test(i)||!t.length||!n||/check in the box|you've learned|you have learned|self-assessment|checklist/i.test(r)?null:{number:0,text:$(e).slice(0,900),q_type:"CHECKLIST",element:e,blank_count:1}}_parseSelfCheck(e){let t=it(e,'[data-btntype="exitTicket"]')?e:e.querySelector('[data-btntype="exitTicket"]');if(t&&t.querySelector('[class*="exit-ticket-pc--checked-div"]'))return{number:0,text:$(t).slice(0,900),q_type:"SELF_CHECK",element:e,blank_count:1};let n=e.querySelector(".ticket-view table, .ant-table-tbody"),r=`${$(e)} ${Qe(e.ownerDocument)}`;return!n||!/got it/i.test(r)||!e.querySelector('.anticon-border, [aria-label="border"]')?null:{number:0,text:$(e).slice(0,900),q_type:"SELF_CHECK",element:e,blank_count:1}}_parseEvaluation(e){let t=it(e,".pc-question-evaluation")?e:e.querySelector(".pc-question-evaluation");if(!t||!ye(t,".evaluation-slider-reply-component-wrapper_option_item").length)return null;let r=ye(t,".evaluation-slider-reply-wrapper");return{number:0,text:([...t.querySelectorAll(".evaluation-slider-reply-wrapper_ques_title")].map(o=>$(o)).filter(Boolean).join(`
`)||$(t)).slice(0,900),q_type:"EVALUATION",element:t,blank_count:r.length||1,is_evaluation:!0}}_parseSorting(e){let t=e.querySelector(".sortable-list-wrapper, .sequence-view")??e,n=ye(t,".sequence-reply-view-item-text, .sortable-list-option");if(n.length<2)return null;let r=n.map((a,l)=>{let u=a.querySelector("span"),c=$(u).replace(/[.、)\]]/g,"").trim();if(!/^[A-Za-z]$/.test(c)){let p=/^([A-Za-z])[\s.、)\]]*/.exec($(a));c=p?p[1]:String.fromCharCode(65+l)}let d=c.toUpperCase();return a.__letter=d,{letter:d,text:Gf($(a)),element:a,is_selected:!1}}),i=Qe(e.ownerDocument),o="排序题：请根据材料出现顺序重新排列选项";return{number:0,text:i?`${i}
${o}`:o,q_type:"SORTING",element:e,options:r,group:t}}_parseVocabularyFlashcard(e){let n=e.matches?.(".vocaluarContaner, .vocContainer, .vocabulary-flashcard, .flashcard-container, .vocActions, .vocabulary-actions")?e:Zt(e,[".vocaluarContaner",".vocContainer",".vocabulary-flashcard",".flashcard-container",".vocActions",".vocabulary-actions"]);return!n||e.querySelector(".option-wrap, .question-common-abs-choice")?null:{number:0,text:$(n).slice(0,900),q_type:"VOCABULARY_FLASHCARD",element:e,group:n,blank_count:0}}_parseVocabularyTest(e,t){if(t.length<2||Z(e,wo,this.win).length||So(e,"",""))return null;let n=R($(e.querySelector(".ques-title")??e).replace(/^\d+[.、)\]]\s*/,"")),r=/^[a-zA-Z\-]+$/.test(n)&&n.length>1&&n.length<=20,i=Lr(n),o=t.filter(l=>/[a-zA-Z]{3,}/.test(l.text)),a=t.filter(l=>Lr(l.text));return r&&a.length>0||i&&o.length>0?this._choiceQuestion(e,t,"VOCABULARY_TEST",n):null}_parseDropdown(e){let t=this._findDropdownTriggers(e);if(!t.length)return null;let n=t.map((l,u)=>{let c=l,d=[];return c.tagName==="SELECT"?d=[...c.querySelectorAll("option")].map(p=>R(p.textContent??"")).filter(Boolean):(d=[...l.querySelectorAll('div[style*="visibility: hidden"] i')].map(h=>$(h)).filter(Boolean),d.length||(d=[...l.querySelectorAll("[data-value]")].map(h=>$(h)).filter(Boolean))),{index:u,options:Ws(d),context:this._dropdownBlankContext(l,e)}});for(let[l,u]of t.entries()){if(n[l].options?.length||u.tagName==="SELECT"||this._peekedDropdownTriggers.has(u))continue;let c=rg(u,this.win);this._peekedDropdownTriggers.add(u),c.length&&(n[l].options=c)}let r=Ws(n.flatMap(l=>l.options??[])),i=tg(e),o=$(e.querySelector(".ques-title"));return{number:0,text:i?R(`${o?`${o}
`:""}【全文】${i}`):Et(e),q_type:"DROPDOWN_SELECT",element:e,inputs:t,banked_blanks:n,banked_options:r,blank_count:t.length}}_dropdownBlankContext(e,t){let n=e.closest("li, p, tr")??e.closest("div")??t;return ng(n??t,e)||$(n)}_findDropdownTriggers(e){let t=[],n=new Set,i=Z(e,'.scoop-select-wrapper, .ant-select, .ant-select-selector, .ant-dropdown-trigger, [role="combobox"], select',this.win);for(let o of i)i.some(a=>a!==o&&a.contains(o))||n.has(o)||(n.add(o),t.push(o));if(t.length)return t;for(let o of Z(e,"span, div, p",this.win)){if(!$(o).includes(Zn))continue;let a=o,l=0;for(;a&&l<4;){if(it(a,'.scoop-select-wrapper, [role="combobox"], .ant-select')||a.tagName==="SELECT"||a.hasAttribute("tabindex")){n.has(a)||(n.add(a),t.push(a));break}a=a.parentElement,l+=1}}return t}_parseBankedCloze(e){let t=ye(e,'.option-wrapper .option-placeholder, .option-wrapper .option, .banked-options .option, [data-rbd-draggable-id^="options-"]');if(!t.length)return null;let n=Ir(Z(e,'.fe-scoop input:not([type="hidden"])',this.win)),r=n.length?n:Ir(Z(e,wo,this.win));if(!r.length)return null;let i=t.map(u=>$(u)).filter(Boolean);if(!i.length)return null;let o=[];for(let u of r){let c=u.closest("p, li, td, div")??u.parentElement;if(!c)continue;let d=c.cloneNode(!0);for(let p of d.querySelectorAll("input, textarea"))p.replaceWith(" ____ ");o.push($(d))}let a=R(o.join(`
`)||$(e.querySelector(".layout-material-container")??e)),l=Qe(e.ownerDocument);return{number:0,text:`【全文】${a}
${R($(e)).slice(0,1800)}`,q_type:"BANKED_CLOZE",element:e,inputs:r,banked_options:i,banked_blanks:r.map((u,c)=>{let d=xo(u),p=qs(u,e);return{index:c,context:d.sentence,left_context:p.leading,right_context:p.trailing,hint:qn(p.hint)?p.hint:""}}),blank_count:r.length,directions:l}}_parseMatching(e,t){let n=Ir(Z(e,'.fe-scoop input:not([type="hidden"])',this.win));if(n.length<2||e.querySelector(".option-wrapper .option, .banked-options .option"))return null;let r=t||At(e.ownerDocument);if(!/match the (?:people|persons?|speakers?|statements?|answers?)|fill(?:ing)? (?:in )?the blanks? with (?:the )?(?:letters )?[A-Z]-[A-Z]|choose the correct letter/i.test(r))return null;let i=new Set;for(let u of ye(e,"td, .caption")){let c=$(u);/^[A-H]$/.test(c)&&i.add(c)}if(i.size<2)for(let u of $(e.ownerDocument.body).matchAll(/\b([A-H])\b/g))i.add(u[1]);let o=[...i].sort(),a=o.length>=2?o:"ABCDEFGH".slice(0,Math.min(8,Math.max(2,n.length))).split(""),l=n.map((u,c)=>{let d=qs(u,e),p=u.closest("td, p, li, div")??u.parentElement,h=$(u),f=p&&h?R($(p).split(h)[0]??""):"",g=xo(u).sentence,m=d.leading||f||g;return{index:c,statement:eg(m),hint:qn(d.hint)?d.hint:""}});return{number:0,text:Et(e),q_type:"MATCHING",element:e,inputs:n,banked_blanks:l,banked_options:a,options:a.map(u=>({letter:u,text:"",element:null})),blank_count:n.length,directions:r}}_parseListeningFillIn(e,t){let n=Ir(Z(e,'.fe-scoop input:not([type="hidden"]), input.fill-blank--bc-input-DelG1, [class*="fill-blank"] input:not([type="hidden"])',this.win));if(!n.length||e.querySelector(".option-wrapper .option, .banked-options .option")||!Vs(t,Yf)||!Vs(t,["fill in","complete","blank","blanks"]))return null;let r=n.map((i,o)=>{let a=xo(i);return{index:o,sentence:a.sentence,label:pg(i),left_context:a.left,right_context:a.right,hint:(()=>{let l=qs(i,e).hint;return qn(l)?l:""})()}});return{number:0,text:Et(e),q_type:"LISTENING_FILL_IN",element:e,inputs:n,banked_blanks:r,blank_count:n.length,directions:t}}_choiceQuestion(e,t,n,r,i){return{number:0,text:R(r)||Et(e),q_type:n,element:i??e,options:t,blank_count:1,directions:Qe(e.ownerDocument)}}_choiceStemTextWithBlanks(e,t=!1){if(!e)return"";try{let n=e.cloneNode(!0),r=t?'.option, .option-wrap, .option-wrapper, .answer_option, [data-option-value], .options, .choice-list, ul[class*="single-choice"], [class*="MultipleChoice--checkbox-item"], .ant-checkbox-wrapper, [role="checkbox"], audio, video, script, style, .component-analysis, .audio-replay':"audio, video, script, style, .component-analysis, .audio-replay";for(let o of n.querySelectorAll(r))o.remove();for(let o of n.querySelectorAll('input, hr, u, ins, [class*="blank"], [class*="underline"], [class*="scoop"], [style*="border-bottom"]')){if(!o.parentNode)continue;let a=(o.textContent??"").replace(/[\s\u00a0_\uFF3F\u2581\u2582]+/g,"");(o.tagName==="INPUT"||o.tagName==="HR"||a.length===0)&&o.replaceWith(" ____ ")}let i=R(n.textContent??"").replace(/[_\uFF3F\u2581\u2582]{2,}/g," ____ ");return R(i)}catch{return $(e)}}_isSubstantiveChoiceStem(e){let t=R(e);return t?t.replace(/^\d+\s*[.、)）\]:：]?\s*/,"").trim().length>=2:!1}_choiceStem(e,t,n){let r='.option, .option-wrap, .option-wrapper, .answer_option, [data-option-value], [class*="MultipleChoice--checkbox-item"], .ant-checkbox-wrapper, [role="checkbox"]',i=[...e.querySelectorAll(".ques-title")].filter(d=>!d.closest(r)).map(d=>this._choiceStemTextWithBlanks(d,!1)).filter(Boolean);if(i.length){let d=R(i.join(" "));if(this._isSubstantiveChoiceStem(d))return d}let o=[...e.querySelectorAll(".component-htmlview")].filter(d=>!d.closest(r)),l=o.filter(d=>!o.some(p=>p!==d&&p.contains(d))).map(d=>this._choiceStemTextWithBlanks(d,!1)).filter(Boolean);if(l.length){let d=R(l.join(" "));if(this._isSubstantiveChoiceStem(d))return d}let u=this._choiceStemTextWithBlanks(e,!0);if(this._isSubstantiveChoiceStem(u))return u;let c=e;for(let d=0;d<3&&c;d+=1){if(d>0){let _=this._choiceStemTextWithBlanks(c,!0);if(this._isSubstantiveChoiceStem(_))return _}let p=c.previousElementSibling,h=0,f=[];for(;p&&h<3&&!(it(p,".question-common-abs-choice, .question-common-abs-banked-cloze")||p.querySelector(r));){let _=this._choiceStemTextWithBlanks(p,!0);_&&f.unshift(_);let b=R(f.join(" "));if(this._isSubstantiveChoiceStem(b))return b;p=p.previousElementSibling,h+=1}let g=c.parentElement;if(!g||g===t||g.querySelectorAll(".question-common-abs-choice, .question-common-abs-banked-cloze").length!==1)break;c=g}return i.length?R(i.join(" ")):l.length?R(l.join(" ")):n?R(n):Et(t)}_parseStandardChoice(e,t){let n=[...e.querySelectorAll(".question-common-abs-choice, .question-common-abs-banked-cloze")].filter(o=>F(o,this.win)),r=n.length>1?n:[e],i=[];for(let o of r){let a=yo(o,this.win);if(a.length<2){if(r.length>1)return null;continue}let l=this._choiceStem(o,e,t),u=So(o,t,l),c=u?"MULTIPLE_CHOICE":"SINGLE_CHOICE";if(!u){let d=this._parseVocabularyTest(o,a);if(d&&!Array.isArray(d)){i.push(d);continue}Xf(t)&&ku(t)?c="VIDEO_CHOICE":Zf(t)&&ku(t)&&(c="LISTENING_CHOICE")}i.push(this._choiceQuestion(e,a,c,l,o))}return i.length?i:null}_parseMyVoiceText(e){let t=$(e.ownerDocument.body).toLowerCase(),n=e.querySelector(".question-multi-file-upload, .unipus-upload"),r=Zt(e,[".question-multi-file-upload textarea.ant-input",".question-multi-file-upload textarea",'textarea[placeholder*="输入文字作答"]'])??null;if(!r||!n)return null;let i=`${t} ${Fe(r,"placeholder")} ${Cn(e)}`.toLowerCase();return/record|upload|introduction|my voice|输入文字作答/.test(i)?{number:0,text:Et(e),q_type:"MY_VOICE_TEXT",element:e,inputs:[r],blank_count:1,needs_upload:!0,directions:Qe(e.ownerDocument)}:null}_writingMode(e,t,n){let r=`${n}
${t}`.toLowerCase();if(["topic","topic sentence","outline","things to do","concluding sentence","more topics"].some(a=>r.includes(a)))return!0;let i=!!e.querySelector(".fe-scoop");if(i&&/\b(?:write|essay|composition|paragraph)\b/i.test(t)||/\bmodel\b|\bexample\b|示例|例句/i.test(n))return!0;let o=e.querySelector("textarea");return!!(i&&o&&Number(Fe(o,"rows")||0)>=5)}_isWritingTextInput(e,t,n){let r=!!e.querySelector(".question-inputbox"),i=!!e.querySelector(".fe-scoop, .question-common-abs-scoop");return r&&!i?!1:i&&!r?!0:this._writingMode(e,t,n)}_inputboxStem(e){let t=$(e.querySelector(".question-inputbox-header"));if(t)return Mr(t);let n=$(e.querySelector(".ques-title"));if(n)return Mr(n);let r=[...e.querySelectorAll(".component-htmlview")].find(o=>!o.closest(".question-inputbox-body")&&!o.querySelector("textarea"));if(r){let o=$(r);if(o)return Mr(o)}let i=e.cloneNode(!0);for(let o of[...i.querySelectorAll("textarea, .question-inputbox-body, [data-count], .layout-material-container")])o.remove();return Mr($(i).replace(Wf," "))}_parseTextInput(e,t){let n=Z(e,vu,this.win).filter(h=>h.tagName==="TEXTAREA");if(!n.length){let f=!!e.ownerDocument.querySelector("video, audio");n=Z(e,f?'[contenteditable="true"], [role="textbox"]':'.question-inputbox [contenteditable="true"], .question-common-abs-reply [contenteditable="true"], .layout-reply-container [contenteditable="true"]',this.win)}if(!n.length)return null;let r=e.ownerDocument,i=e.querySelector(".layout-material-container, .question-common-abs-scoop"),o=r.querySelector(".layout-material-container, .question-common-abs-scoop"),a=R($(i??o??e)),l=this._isWritingTextInput(e,t,a),u=$(e.querySelector(".ques-title, .question-number"))||$(e),c=R(u)||R(t),d=a.slice(0,500),p=[];for(let h of n){let f,g;if(l){let _=h.closest(".fe-scoop, .question-common-abs-scoop")??e;g=_;let b=$(_.querySelector(".question-number")),x=$(_.querySelector(".question-inputbox-header, .ques-title"))||Fe(h,"placeholder");f=Mr(b&&x&&!x.includes(b)?`题${b}: ${x}`:x||b),f||(f=c)}else{let _=h.closest(".question-inputbox")??h.closest(".question-common-abs-reply")??e;g=_,f=this._inputboxStem(_)||c}let m=[l&&d?`【写作提纲/材料】
${d}`:"",f?l?`【问题】
${f}`:f:""].filter(Boolean);p.push({number:0,text:R(m.join(`

`)),q_type:"TEXT",element:g,inputs:[h],blank_count:1,directions:t||u,banked_blanks:[{index:p.length,words:f,question_text:f,input:h}]})}return p}_parseFillIn(e){if(e.querySelector(".option-wrapper .option, .banked-options .option"))return null;let t=Z(e,'.fe-scoop input:not([type="hidden"])',this.win),n=[];if(t.length)n=t;else{if(e.querySelector(".layout-material-container, textarea.question-textarea-content"))return null;for(let u of Mu){let c=Z(e,u,this.win);if(c.length){n=c;break}}}if(n=Ir(n),!n.length)return null;if(n.length===1){let u=Fe(n[0],"placeholder").toLowerCase();if(u.includes("word")||u.includes("不少于"))return null}let r=Qe(e.ownerDocument),i=/\b(?:first|initial)\s+letters?\b/i.test(r),o=n.map((u,c)=>{let d=qs(u,e),p=qn(d.hint)?d.hint:"";if(i){let h=/\b([A-Za-z]{1,4})$/.exec(d.leading);p=h&&qn(h[1])?h[1]:p}return{index:c,hint:p,left_context:d.leading,right_context:d.trailing}}),a=e.cloneNode(!0);return[...a.querySelectorAll("input, textarea")].forEach((u,c)=>{u.replaceWith(` 【空${c+1}】 `)}),{number:0,text:R($(a)).slice(0,6e3),q_type:"FILL_IN",element:e,inputs:n,banked_blanks:o,blank_count:n.length,directions:r}}_parseGenericReply(e){let t=e.ownerDocument,n=Qe(t);if(!(!!t.querySelector("video, audio")||/summari|summarize|translat|总结|概括|翻译/i.test(n)))return null;let i=Zt(e,["textarea"]);if(i&&F(i,this.win))return{number:0,text:Et(e),q_type:"TEXT",element:e,inputs:[i],blank_count:1,directions:n};let o=Zt(e,['.fe-scoop input:not([type="hidden"])']);if(o&&F(o,this.win))return{number:0,text:Et(e),q_type:"TEXT",element:e,inputs:[o],blank_count:1,directions:n};let a=Zt(e,['[contenteditable="true"]','[role="textbox"]']);return a&&F(a,this.win)?{number:0,text:Et(e),q_type:"TEXT",element:e,inputs:[a],blank_count:1,directions:n}:null}_parseItestRow(e){if(!e.matches(".css-danxuan.row")||!e.closest(".itest-section"))return null;let t=e.closest(".itest-section"),n=e.closest(".itest-ques-set"),r=$(t?.querySelector(":scope > .title")),i=$(t?.querySelector(":scope > .itest-direction .text, :scope > .itest-direction dd")),o=[r,i].filter(Boolean).join(`
`),a=ye(e,'input[type="radio"]');if(a.length>0){let u=yo(e,this.win);if(!u.length)return null;let c=$(e.querySelector(".option-head .nu"))||Fe(a[0],"qindex"),d=parseInt(c.replace(/\D+/g,""),10)||0;return{number:d,text:d?`Question ${d}`:"Listening Question",q_type:"SINGLE_CHOICE",element:e,group:n??t,options:u,directions:o,blank_count:1}}let l=this._visible(e,'input.blankinput[type="text"], input[type="text"]');if(l.length>0){let u=parseInt(Fe(l[0],"qindex").replace(/\D+/g,""),10)||0,d=(e.querySelector(".option-head span")??e).cloneNode(!0);for(let h of d.querySelectorAll("input"))h.replaceWith(e.ownerDocument.createTextNode("____"));let p=R(d.textContent??"");return{number:u,text:p||`Dictation (${l.length} blanks)`,q_type:"FILL_IN",element:e,group:n??t,inputs:l,directions:o,blank_count:l.length}}return null}parseContainer(e){let t=e.ownerDocument,n=Qe(t),r=[()=>this._parseRolePlay(e),()=>this._parseItestRow(e),()=>this._parseParagraphMatching(e),()=>this._parseVocabularyReadAloud(e),()=>this._parseOralAloud(e),()=>this._parseVideoDub(e),()=>this._parseVideo(e),()=>this._parseAudio(e),()=>this._parseDiscussionBoard(e),()=>this._parseRecord(e),()=>this._parseChecklist(e),()=>this._parseSelfCheck(e),()=>this._parseEvaluation(e),()=>this._parseSorting(e),()=>this._parseVocabularyFlashcard(e),()=>this._parseVocabularyTest(e,yo(e,this.win)),()=>this._parseDropdown(e),()=>this._parseBankedCloze(e),()=>this._parseMatching(e,n),()=>this._parseListeningFillIn(e,n),()=>this._parseStandardChoice(e,n),()=>this._parseMyVoiceText(e),()=>this._parseTextInput(e,n),()=>this._parseFillIn(e),()=>this._parseGenericReply(e)];for(let o of r){if(this.signal?.aborted)return[];let a;try{a=o()}catch(u){return this._markIncomplete(`解析容器时异常：${u instanceof Error?u.message:String(u)}`),[]}if(!a)continue;let l=Array.isArray(a)?a:[a];if(l.length)return l}let i=[...e.querySelectorAll(og)].filter(o=>F(o,this.win));return i.length&&this._markIncomplete(`未解析的可交互容器：${i[0].tagName.toLowerCase()} ${Cn(i[0]).slice(0,80)}`),[]}parseAll(e){this.incomplete=!1,this.lastError="";let t=this._doc(e);if(!t)return this._markIncomplete("无法定位当前文档"),[];let n=this._parseDiscussionBoardPage(t);if(n&&!Array.isArray(n))return n.number=1,[n];let r=this.findContainers(t),i=[];for(let o of r){if(this.signal?.aborted)break;let a=this.parseContainer(o);for(let l of a)l.number=i.length+1,i.push(l)}return i}pageNeedsAnswer(e){let t=this._doc(e);if(!t)return{needsAnswer:!1,nonAnswerContainers:0};for(let i of ag){let o=[];try{o=[...t.querySelectorAll(i)]}catch{continue}for(let a of o)if(!a.closest(".popupBox, .questionReplyBox, .video-popup")&&F(a,this.win))return{needsAnswer:!0,nonAnswerContainers:0}}let n=this.findContainers(t).filter(i=>F(i,this.win));return n.length>0?{needsAnswer:!1,nonAnswerContainers:n.length}:Z(t,lg,this.win).length>0?{needsAnswer:!1,nonAnswerContainers:0}:{needsAnswer:!1,nonAnswerContainers:Z(t,ug,this.win).filter(i=>$(i).length>=6||[...i.querySelectorAll("img")].some(o=>F(o,this.win))).length}}isAudioOnlyPage(e){let t=this._doc(e);if(!t)return!1;let n=Z(t,".layoutBody-container",this.win);return!n.length||t.querySelector(".sequence-view, .sortable-list-wrapper, .question-common-abs-fill, .question-common-abs-choice, .question-common-abs-banked-cloze, .question-common-abs-dropdown")?!1:n.every(r=>r.querySelector('audio[src]:not([src=""]), audio source[src]')?!r.querySelector('video, textarea, input:not([type="hidden"]), .fe-scoop, .option, .ant-radio-wrapper, .ant-checkbox-wrapper, .oral-paragraph-container, .oral-study-sentence'):!1)}isSubmittedAnalysisView(e){let t=this._doc(e);if(!t?.body)return!1;let n=`${t.body.textContent??""}`,i=n.replace(/\s+/g,"").includes("查看答题小结"),o=/答案解析|评分评语/.test(n)&&Z(t,'.component-analysis, [class*="analysis"]',this.win).length>0,a=(()=>{try{return t.defaultView?.location?.href??""}catch{return""}})(),l=/[?&#]sequence=review\b/i.test(a),u=/\bReference\s*:/i.test(n);return!i&&!o&&!l&&!u||Z(t,'textarea, input:not([type="hidden"]), [contenteditable="true"]',this.win).length?!1:!Z(t,"button, a.btn, .btn, a",this.win).find(d=>/^(?:提交|交卷|确认提交|提交答案)$/.test($(d).replace(/\s+/g,"")))}isAttachmentUploadQuestion(e){let t=e?.element;return t?it(t,".question-multi-file-upload, .unipus-upload-drag, .ant-upload-drag")?!0:!!t.querySelector?.(".question-multi-file-upload, .unipus-upload-drag, .ant-upload-drag"):!1}};var Eo={single_choice_group:"choice",multiple_choice_group:"choice",multi_choice_group:"choice",evaluation_group:"choice",true_false_group:"true_false",fill_blanks_group:"fill",fill_blanks_choice_group:"fill",fill_blanks_dropdown_group:"dropdown",short_answer_group:"text",translation_group:"text",writing_group:"text",multi_media_upload_group:"upload",ai_oral_practice_group:"ai_oral",rich_text_read_group:"skip",discussion_group:"skip",text_match_group:"link_match",oral_personal_state_group:"record",oral_sentence_scoop_group:"record",vocabulary_group:"record",sequence_group:"sorting"},Iu={single_choice:"choice",multiple_choice:"choice",multi_choice:"choice",evaluation:"choice",true_false:"true_false",fill_blanks:"fill",fill_blanks_choice:"fill",fill_blanks_dropdown:"dropdown",dropdown:"dropdown",short_answer:"text",translation:"text",writing:"text",text:"text",text_match:"link_match",link_match:"link_match",record:"record",oral:"record",sorting:"sorting",sequence:"sorting"},hg=["自动判题","AI判题","AI 判题","计分","已提交","重新作答","提交"],fg=["请选择","请选择...","请作答","点击选择","please select","select one","choose","--- choose ---","...","-","--"],Ao=["重新作答","已提交","查看答案","已批改"],Gs="[data-ipublish-question-group-type]",Or="[data-question-id]",ko='[class*="answer_sample-audio-wrapper"] audio, [class*="q-oral-vocabulary-content_media"] audio',gg=/^(?:P|DIV|H[1-6]|LI|TR|TABLE|UL|OL|BLOCKQUOTE)$/,mg=/^(?:TD|TH)$/;function Ru(s){if(s.nodeType===3)return s.textContent??"";if(s.nodeType!==1)return"";let e=s;if(e.tagName==="BR")return`
`;let t=[...e.childNodes].map(Ru).join("");return mg.test(e.tagName)?`${t.trim()} | `:gg.test(e.tagName)?`
${t}
`:t}function te(s,e){return String(s?.getAttribute(e)??"").trim()}function Dr(s){return s?.getAttribute("class")??""}function Ue(s){return s?R(Q(s)||s.textContent||""):""}function Ie(s,e,t){try{return[...s.querySelectorAll(e)].filter(n=>F(n,t))}catch{return[]}}function zs(s,e){try{return[...s.querySelectorAll(e)]}catch{return[]}}function Mn(s,e,t){if(!s)return null;for(let n of e)for(let r of Ie(s,n,t))return r;return null}function Se(s){return String(s??"").replace(/\s+/g,"").toLowerCase()}function Ke(s){let e=Se(s);if(!e)return!0;let t=String(s??"").trim().toLowerCase();return t.startsWith("请选择")||t.includes("please select")||t.includes("select one")||/^-+$/.test(e)||/^[.\-—]+$/.test(e)||e.includes("choose")&&e.replace(/[-_—\s]/g,"").includes("choose")?!0:fg.some(n=>{let r=Se(n);return r===e||r.length>3&&e.includes(r)})}function vo(s){if(te(s,"aria-checked")==="true"||te(s,"aria-selected")==="true"||Yn(Dr(s))||s.querySelector('[aria-checked="true"], [aria-selected="true"], input:checked'))return!0;for(let t of s.querySelectorAll('[class*="selected"], [class*="checked"]'))if(Yn(Dr(t)))return!0;return!1}function In(s){return[...s.querySelectorAll(Or)].filter(e=>!e.hasAttribute("data-option-value")&&!e.closest(`${Or}:not([data-option-value]) ${Or}`))}function Xn(s){let e=In(s);return e.length?e:[s]}function To(s){return String(s??"").replace(/\r\n?/g,`
`).split(`
`).map(n=>n.replace(/[ \t]+/g," ").trim()).join(`
`).replace(/\n{3,}/g,`

`).trim()}function _g(s){let e=String(s??"");for(let t of hg)e=e.split(t).join(" ");return e=e.replace(/得分[：:]\s*\d+(?:\s*分)?/g," ").replace(/小题\s*\d+/g," ").replace(/^\s*\d+\s*分\s*/g," "),To(e)}var Ct=class{win;log;doc;signal;_sleep;_now;constructor(e={}){this.win=e.win??null,this.doc=e.doc??null,this.signal=e.signal,this._sleep=e.sleepFn??(n=>n>0?oe(n,e.signal):Promise.resolve()),this._now=e.now??(()=>Date.now());let t=e.logger;e.log?this.log=e.log:typeof t=="function"?this.log=t:t&&typeof t.log=="function"?this.log=n=>t.log(n):this.log=()=>{}}_kindFromQuestions(e){let t=te(e.querySelector("[data-ipublish-question-type]"),"data-ipublish-question-type")||te(e,"data-ipublish-question-type");return t&&Iu[t]?Iu[t]:/choice/i.test(t)?"choice":/fill/i.test(t)?"fill":/record|oral/i.test(t)?"record":/sort|sequence/i.test(t)?"sorting":/text|writing|translation|short_answer/i.test(t)?"text":/true_false/i.test(t)?"true_false":/link|match/i.test(t)?"link_match":null}collectGroups(e){let t=e??this.doc??this.win?.document??null;return t?[...t.querySelectorAll(Gs)].map(n=>{let r=te(n,"data-ipublish-question-group-type"),i=Eo[r]??this._kindFromQuestions(n)??"unknown";return{element:n,type:r,kind:i,visible:F(n,this.win)}}):[]}groupKey(e,t){let n=t??te(e,"data-ipublish-question-group-type"),r=e.id||te(e,"data-group-id"),i=In(e).map(o=>te(o,"data-question-id")).filter(Boolean).join(",");return!r&&!i?`${n}:${Ue(e).slice(0,120)}`:`${n}:${r}:${i}`}_isVisibleWithin(e,t){let n=e;for(;n;){let r=n;if(r.hidden===!0||n.hasAttribute("hidden")||te(n,"aria-hidden").toLowerCase()==="true")return!1;let i=String(r.style?.display??"").toLowerCase(),o=String(r.style?.visibility??"").toLowerCase();if(i==="none"||o==="hidden"||o==="collapse")return!1;try{let a=this.win??n.ownerDocument?.defaultView??null,l=a&&typeof a.getComputedStyle=="function"?a.getComputedStyle(n):null;if(l){let u=String(l.display??"").toLowerCase(),c=String(l.visibility??"").toLowerCase();if(u==="none"||c==="hidden"||c==="collapse")return!1}}catch{}if(n===t)break;n=n.parentElement}return e.isConnected?F(e,this.win):!0}groupSubmitted(e){let t=[...e.querySelectorAll('[data-ipublish-event-type="question-submit"], button, [role="button"], [class*="submit"], [class*="btn"]')].filter(r=>this._isVisibleWithin(r,e));return t.some(r=>Ao.some(i=>Ue(r).replace(/\s+/g,"").includes(i)))?!0:t.some(r=>{let i=Ue(r).replace(/\s+/g,"");return i==="提交"||i==="交卷"||i==="提交答案"})?!1:[...e.querySelectorAll('[class*="status"], [class*="state"], [class*="tag"], [class*="badge"], [class*="tip"], [class*="submit"], [class*="redo"], [class*="retry"]')].some(r=>{if(r.children.length>2||r.closest('.editor-content, [class*="option"], [class*="answer_option"]')||!this._isVisibleWithin(r,e))return!1;let i=Ue(r).replace(/\s+/g,"");return i==="重新作答"||i==="已提交"})}collectPassages(e){let t=[];for(let n of e){if(n.kind!=="skip"||n.type!=="rich_text_read_group")continue;let r=this.domText(n.element,{limit:0});r.length>=80&&t.push(r)}return t}groupDirection(e){let t=[],n=e.closest('[data-lexical-node-type="question-block"]')??e;for(let i=n.previousElementSibling;i&&t.length<12&&!(i.matches(Gs)||i.querySelector(Gs));i=i.previousElementSibling){let o=te(i,"data-lexical-node-type"),a=/^(?:base-paragraph|paragraph|highlight-block|table|list)$/i.test(o),l=/^(?:P|TABLE|UL|OL|BLOCKQUOTE)$/.test(i.tagName),u=/(?:base-paragraph|paragraph|highlight-block|table|list)/i.test(Dr(i));if(!a&&!l&&!u)break;let c=this.domText(i,{limit:12e3});c&&t.unshift(c)}for(let i of e.querySelectorAll('[class*="title-content"], [class*="titleContent"]')){if(i.closest(Or))continue;let o=Ue(i);if(o){t.push(o);break}}for(let i of e.querySelectorAll(".editor-content")){if(i.closest(Or)||i.closest(Gs)!==e)continue;let o=this.domText(i,{limit:12e3});o&&t.push(o)}let r=[...new Set(t.filter(Boolean))].join(`
`);return To(r).slice(0,12e3)}_blankOwnText(e){let t=e.cloneNode(!0);for(let r of t.querySelectorAll('[class*="digEmptyIndexIcon"], svg, input, textarea'))r.remove();let n=R(t.textContent??"");return!n||/^\(\s*\d+\s*\)$/.test(n)||/^_+$/.test(n)?"":n}hasExistingAnswer(e,t){if(t==="choice"||t==="true_false")return[...e.querySelectorAll('[data-option-value], [class*="answer_option"], [class*="strongItem"], [class*="strongListView"], [role="radio"][aria-posinset], [role="checkbox"]')].some(r=>vo(r));if(t==="fill"){for(let n of e.querySelectorAll("input, textarea"))if(String(n.value??"").trim())return!0;for(let n of e.querySelectorAll("[data-dig-empty-id]")){if(n.querySelector('input:not([type="hidden"]), textarea'))continue;let r=this._blankOwnText(n);if(r&&!Ke(r))return!0}return!1}if(t==="dropdown"){for(let n of this.dropdownTriggers(e))if(n.tagName==="SELECT"){let r=n,i=r.options?.[r.selectedIndex]?.textContent??"";if(!Ke(i)||String(r.value??"").trim())return!0}else{let r=this._blankOwnText(n);if(r&&!Ke(r))return!0}return!1}if(t==="text"){for(let n of e.querySelectorAll('textarea, input:not([type="hidden"])'))if(te(n,"placeholder")!=="请输入"&&String(n.value??"").trim())return!0;return!1}if(t==="link_match")return e.querySelectorAll(".react-flow__edge").length>0;if(t==="record"){for(let n of e.querySelectorAll("audio[src]")){if(n.closest(ko))continue;let r=te(n,"src");if(/^https?:\/\//i.test(r)&&!r.includes("sample"))return!0}return!1}return!1}_dropdownTriggerInBlank(e){return Mn(e,['[class*="selectTrigger"]','[class*="digEmptySelectView"]','[role="combobox"]','[class*="select"]',"select"],this.win)??e}dropdownTriggers(e){let t=[...e.querySelectorAll("[data-dig-empty-id]")].filter(o=>!o.closest("[data-dig-empty-id] [data-dig-empty-id]")),n=[],r=new Set;for(let o of t){let a=this._dropdownTriggerInBlank(o);r.has(a)||(r.add(a),n.push(a))}if(n.length)return n;let i=Ie(e,'[class*="selectTrigger"], [class*="digEmptySelectView"], [role="combobox"], select',this.win);for(let o of i)i.some(a=>a!==o&&a.contains(o))||r.has(o)||(r.add(o),n.push(o));return n}stemText(e,t="",n=4e3){let r=[...e.querySelectorAll(".editor-content")].filter(l=>!l.closest('[class*="q-answer-and-analysis"]')&&!l.closest('[class*="options"]')&&!l.closest('[class*="answer_option"]')&&!l.closest('[class*="strongListView"]')&&!l.closest("[data-ipublish-event-type]")&&(!t||!l.closest(`[class*="${t}"]`))),i=[];for(let l of r){let u=this.domText(l,{limit:0});u&&!i.includes(u)&&i.push(u)}let o=i.length?i.join(`

`):this.domText(e,{limit:0}),a=_g(o);return n>0?a.slice(0,n):a}domText(e,t=!1){let n=typeof t=="boolean"?{numbered:t}:t,r=n.limit??4e3,i=e.cloneNode(!0);for(let a of i.querySelectorAll('[class*="options"], [class*="ListView"], [class*="shortAnswerWrap"], textarea, input, button, [data-ipublish-event-type], [class*="answerPreview"], [class*="upload"], [class*="title-content"], [data-option-value], [class*="answerContent"], audio, video, script, style, [aria-hidden="true"]'))a.remove();if(n.numbered){let a=0;for(let l of i.querySelectorAll("span[data-dig-empty-id]"))a+=1,l.textContent=`(${a})`}let o=To(Ru(i));return r>0?o.slice(0,r):o}_questionType(e){return te(e.querySelector("[data-ipublish-question-type]"),"data-ipublish-question-type")||te(e,"data-ipublish-question-type")}_optionLetter(e,t){let n=te(e,"data-option-value");if(/^[A-Za-z]$/.test(n))return n.toUpperCase();let r=Mn(e,['[class*="option-label"]','[class*="optionLabel"]','[class*="index"]',".caption"],this.win),i=Ue(r).replace(/[.、)\]]/g,"").trim();return/^[A-Za-z]$/.test(i)?i.toUpperCase():String.fromCharCode(65+t)}_optionText(e,t){let n=Mn(e,[".editor-content",".component-htmlview","p"],this.win),r=Ue(n??e);return R(r.replace(new RegExp(`^${t}\\s*[.、)\\]:：]\\s*`,"i"),""))}_strongListOptions(e){let t=Ie(e,'[class*="strongListView"]',this.win),n=[];return t.forEach((r,i)=>{let o=Mn(r,['[class*="strongItem"]'],this.win);if(!o)return;let a=Ue(o).replace(/[.、):：\s]/g,""),l=/^[A-Za-z]$/.test(a)?a.toUpperCase():String.fromCharCode(65+i),u=Mn(r,[".editor-content"],this.win),c=u?Ue(u):R(Ue(r).replace(new RegExp(`^${l.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}\\s*[.、)\\]:：]\\s*`,"i"),"")),d=`${Dr(o)} ${Dr(r)}`;n.push({letter:l,text:c,element:o,is_selected:Yn(d,{includeSeleToken:!0})})}),n}_parseChoiceQuestion(e,t){if(t.type==="evaluation_group"||/evaluation/i.test(this._questionType(e))||!!e.querySelector('[role="radio"][aria-posinset]')){let o=Ie(e.matches('[role="radio"][aria-posinset]')||e.querySelectorAll('[role="radio"][aria-posinset]').length?e:t.element,'[role="radio"][aria-posinset], [role="radio"]',this.win),a=Ie(e,'[class*="q-rates_title__"]',this.win),l=(a.length?a:Ie(t.element,'[class*="q-rates_title__"]',this.win)).map(c=>Ue(c)),u=o.map((c,d)=>{let p=Number(te(c,"aria-posinset")||d+1),h=R(Ue(c)),g=!h||h===String(p)||h.replace(/\s+/g,"")===`${p}${p}`?String(p):h,m=d===0?l[0]??"":d===o.length-1?l[l.length-1]??l[0]??"":"",_=(d===0||d===o.length-1)&&m?`${g} (${m})`:g;return{letter:String.fromCharCode(64+p),text:R(_),element:c,is_selected:te(c,"aria-checked")==="true"}});return{number:0,text:this.stemText(e),q_type:"SINGLE_CHOICE",element:e,options:u,blank_count:1,is_evaluation:!0,group_kind:t.kind,group_type:t.type,question_id:te(e,"data-question-id")||void 0}}let r=this._strongListOptions(e);if(!r.length){let o=Ie(e,'[data-option-value], [class*="answer_option"]',this.win).length?Ie(e,'[data-option-value], [class*="answer_option"]',this.win):Ie(t.element,'[data-option-value], [class*="answer_option"]',this.win);r=o.filter(a=>o.filter(u=>u!==a&&a.contains(u)).length?!a.matches("[data-option-value]"):!0).map((a,l)=>{let u=this._optionLetter(a,l);return{letter:u,text:this._optionText(a,u),element:a,is_selected:vo(a)}})}let i=/multiple|multi_choice/i.test(t.type)||/multiple|multi_choice/i.test(this._questionType(e))||!!e.querySelector('input[type="checkbox"], [role="checkbox"]');return{number:0,text:this.stemText(e)||this.domText(e,{limit:0})||this.stemText(t.element),q_type:i?"MULTIPLE_CHOICE":"SINGLE_CHOICE",element:e,options:r,blank_count:1,group_kind:t.kind,group_type:t.type,question_id:te(e,"data-question-id")||void 0}}_parseTrueFalse(e,t){let r=Ie(e,'[data-option-value], [class*="answer_option"]',this.win).map((a,l)=>{let u=this._optionLetter(a,l),c=this._optionText(a,u),d=c.toUpperCase(),p="";return/^(TRUE|T|正确|对|是)$/.test(d)||d.startsWith("TRUE")?p="T":(/^(FALSE|F|错误|错|否)$/.test(d)||d.startsWith("FALSE"))&&(p="F"),{letter:u,mapped:p,text:c,option:a}}),i=r.filter(a=>a.mapped),o=[];for(let a of i.length>=2?i:r){let l=a.mapped||a.letter;o.some(u=>u.letter===l)||o.push({letter:l,text:a.text,element:a.option,is_selected:vo(a.option)})}return{number:0,text:this.stemText(e,"answer_shortAnswerWrap")||this.stemText(t.element),q_type:"TRUE_FALSE",element:e,options:o,blank_count:1,group_kind:t.kind,group_type:t.type,question_id:te(e,"data-question-id")||void 0}}_bankedOptions(e){let t=[];for(let n of zs(e,"[data-option-value]")){let r=te(n,"data-option-value");r&&!t.includes(r)&&t.push(r)}return t}_blankExplicitIndex(e){let t=e.querySelector('[class*="digEmptyIndexIcon"]');if(t){let r=/^\(?(\d+)\)?$/.exec(R(t.textContent??""));if(r){let i=Number(r[1]);if(Number.isInteger(i)&&i>0)return i}}let n=R(e.previousSibling?.textContent??"");if(n){let r=/\((\d+)\)$/.exec(n);if(r){let i=Number(r[1]);if(Number.isInteger(i)&&i>0)return i}}return null}_orderBlanksByIndex(e){if(e.length<=1)return e;let t=e.map((i,o)=>({entry:i,domIndex:o,explicit:i.blank?this._blankExplicitIndex(i.blank):null})),n=new Set;for(let i of t){if(i.explicit===null||n.has(i.explicit))return e;n.add(i.explicit)}let r=[...t].sort((i,o)=>i.explicit-o.explicit);return r.every((i,o)=>i.domIndex===o)?e:r.map(i=>i.entry)}_parseFillGroup(e,t){let n=Xn(e.element),r=n.length>1,i=this._bankedOptions(e.element),o=[];for(let a of n){let l=this._bankedOptions(a),u=l.length?l:i,c=Ie(a,"[data-dig-empty-id]",this.win).filter(y=>!y.closest("[data-dig-empty-id] [data-dig-empty-id]")),d=Ie(a,'input:not([type="hidden"]), textarea',this.win),p=d.filter(y=>te(y,"placeholder")!=="请输入"),h=p.length||!u.length?p:d,f=t?this.dropdownTriggers(r?a:e.element):[],g=t?f.length||c.length:c.length||h.length;if(!g)continue;let m=[];for(let y=0;y<g;y+=1){let w=c[y];if(t){let k=w?this._dropdownTriggerInBlank(w):f[y];m.push({blank:w,input:k??w??e.element});continue}let v=(w?Mn(w,['input:not([type="hidden"])',"textarea"],this.win):null)??h[y];v?m.push({blank:w,input:v}):w&&m.push({blank:w,input:w})}let _=this._orderBlanksByIndex(m),b=_.map(y=>y.input),x=_.map((y,w)=>({index:w,id:te(y.input,"data-dig-empty-id")||te(y.blank,"data-dig-empty-id"),hint:""}));o.push({number:0,text:this.domText(a,!0)||this.stemText(a),q_type:t?"DROPDOWN_SELECT":"FILL_IN",element:a,inputs:b,banked_blanks:x,...u.length?{banked_options:u}:{},blank_count:g,actual_inputs:h.length,blank_ids:x.map(y=>String(y.id??"")),group_kind:e.kind,group_type:e.type,question_id:te(a,"data-question-id")||void 0})}if(!o.length){let a=Ie(e.element,"[data-dig-empty-id]",this.win).filter(h=>!h.closest("[data-dig-empty-id] [data-dig-empty-id]")),l=Ie(e.element,'input:not([type="hidden"]), textarea',this.win),u=l.filter(h=>te(h,"placeholder")!=="请输入"),c=u.length||!i.length?u:l,d=t?this.dropdownTriggers(e.element):[],p=t?d.length||a.length:a.length||c.length;if(p){let h=[];for(let _=0;_<p;_+=1){let b=a[_],x=t?b?this._dropdownTriggerInBlank(b):d[_]:(b?Mn(b,['input:not([type="hidden"])',"textarea"],this.win):null)??b??c[_];x&&h.push({blank:b,input:x})}let f=this._orderBlanksByIndex(h),g=f.map(_=>_.input),m=f.map((_,b)=>({index:b,id:te(_.input,"data-dig-empty-id")||te(_.blank,"data-dig-empty-id")}));o.push({number:0,text:this.domText(e.element,!0)||this.stemText(e.element),q_type:t?"DROPDOWN_SELECT":"FILL_IN",element:e.element,inputs:g,banked_blanks:m,...i.length?{banked_options:i}:{},blank_count:p,actual_inputs:c.length,blank_ids:m.map(_=>String(_.id??"")),group_kind:e.kind,group_type:e.type})}}return o}_parseText(e){let t=Xn(e.element),n=t.length>1,r=[];for(let i of t){let o=Ie(i,'textarea, input:not([type="hidden"])',this.win).filter(a=>te(a,"placeholder")!=="请输入");if(o.length&&(r.push({number:0,text:this.stemText(i,"",0)||this.stemText(e.element,"",0),q_type:"TEXT",element:i,inputs:o,blank_count:o.length,actual_inputs:o.length,group_kind:e.kind,group_type:e.type,question_id:te(i,"data-question-id")||void 0}),!n))break}return r}_linkLabel(e,t){return R(String(e??"").replace(t?/^\s*\d{1,2}\s*[.、:：)）]\s+/:/^\s*[A-Za-z]\s*[.、:：)）]\s+/,""))}async waitLinkNodes(e,t=12e3,n=300,r){let i=[...e.querySelectorAll(".react-flow__node")];if(!i.length)return!1;let o=()=>i.every(d=>R(d.textContent??"")!=="");if(o())return!0;let a=Math.max(0,t),l=Math.max(1,Math.trunc(n)),u=Math.max(1,Math.ceil(a/l)+1),c=this._now();for(let d=0;d<u;d+=1){if((r??this.signal)?.aborted)return o();if(this._now()-c>=a)break;try{await this._sleep(l)}catch{break}if(o())return!0}return o()}_parseLinkMatch(e){let t=zs(e.element,".react-flow__node");if(t.length<2)return[];let n=[],r=[];if(t.forEach((a,l)=>{let u=te(a.querySelector(".react-flow__handle"),"data-handlepos"),c=R(a.textContent??"")||`#${l+1}`;u==="right"?n.push({text:c,element:a}):u==="left"&&r.push({text:c,element:a})}),!n.length||!r.length)return[];let i=[...n.map((a,l)=>({id:te(a.element,"data-id")||`prompt-${l}`,side:"right",text:this._linkLabel(a.text,!0)})),...r.map((a,l)=>({id:te(a.element,"data-id")||`option-${l}`,side:"left",text:this._linkLabel(a.text,!1)}))],o=r.map((a,l)=>({letter:String.fromCharCode(65+l),text:this._linkLabel(a.text,!1),element:a.element}));return[{number:0,text:this.groupDirection(e.element)||this.stemText(e.element),q_type:"LINK_MATCH",element:e.element,link_items:i,options:o,blank_count:n.length,node_count:t.length,group_kind:e.kind,group_type:e.type}]}_parseRecord(e){let t=Xn(e.element),n=zs(e.element,ko).map(u=>te(u,"src")).filter(Boolean),r=Ue(e.element.querySelector('[class*="i-record-count-down_title-wrapper"]')),i=/准备时长\s*(\d{2})\s*:\s*(\d{2})/.exec(r),o=i?Number(i[1])*60+Number(i[2]):0,a=e.type==="oral_sentence_scoop_group"||e.type==="oral_personal_state_group",l=[];for(let u of t){let c=zs(u,ko).map(f=>te(f,"src")).filter(Boolean),d=this.stemText(u),p=a&&!c.length?"":d,h=c.length?c.map(f=>({url:f,text:p,group_type:e.type})):[{url:"",text:p,group_type:e.type}];l.push({number:0,text:d||this.stemText(e.element),q_type:"RECORD",element:u,record_items:h,blank_count:1,sample_audio:c,prep_seconds:o,needs_speech_script:h.every(f=>!String(f.url??"").trim()&&!String(f.text??"").trim()),group_kind:e.kind,group_type:e.type,question_id:te(u,"data-question-id")||void 0})}if(!l.length){let u=this.stemText(e.element),c=a&&!n.length?"":u,d=n.length?n.map(p=>({url:p,text:c,group_type:e.type})):[{url:"",text:c,group_type:e.type}];l.push({number:0,text:u,q_type:"RECORD",element:e.element,record_items:d,blank_count:1,sample_audio:n,prep_seconds:o,needs_speech_script:d.every(p=>!String(p.url??"").trim()&&!String(p.text??"").trim()),group_kind:e.kind,group_type:e.type})}if(e.type!=="vocabulary_group"&&e.type!=="oral_sentence_scoop_group"){let u=this.groupDirection(e.element),c=Fs(u);for(let d of l)d.directions=u,d.speaking_intent=c??(e.type==="oral_personal_state_group"&&!d.sample_audio?.length?"answer":"unknown"),d.needs_speech_script=d.speaking_intent!=="read"}return l}_parseSorting(e){let t=Xn(e.element),n=[];for(let r of t){let i=Ie(r,"[data-optionid][data-index]",this.win).sort((a,l)=>Number(te(a,"data-index"))-Number(te(l,"data-index")));if(!i.length)continue;let o=i.map((a,l)=>({letter:String.fromCharCode(65+l),text:this.domText(a)||Ue(a),element:a}));n.push({number:0,text:this.stemText(e.element)||this.groupDirection(e.element),q_type:"SORTING",element:r,options:o,blank_count:i.length,sort_rows:i.map((a,l)=>({option_id:te(a,"data-optionid"),index:Number(te(a,"data-index")),element:a})),group_kind:e.kind,group_type:e.type,question_id:te(r,"data-question-id")||void 0})}return n}parseGroup(e){return this._parseGroup(e).map((n,r)=>({...n,number:r+1}))}_parseGroup(e){let t=e;switch(t.kind){case"choice":return Xn(t.element).map(r=>this._parseChoiceQuestion(r,t));case"true_false":return Xn(t.element).map(r=>this._parseTrueFalse(r,t));case"fill":return this._parseFillGroup(t,!1);case"dropdown":return this._parseFillGroup(t,!0);case"text":return this._parseText(t);case"link_match":return this._parseLinkMatch(t);case"record":return this._parseRecord(t);case"sorting":return this._parseSorting(t);default:return[]}}};var bg=1,yg=50,wg=160*1024,Co=800,xg=[".layout-container",".layoutBody-container",".question-common-course-page",'[class*="unitTabScrollContainer"]',"[data-ipublish-question-group-type]"].join(", "),Sg="#unipus-ai-helper-host, script, style, noscript",Pu=/data:[^\s"'<>()]+/gi,Lu=/data:/i;function kg(s){return s||(typeof document<"u"?document:null)}function vg(s){try{return s?.defaultView??null}catch{return null}}function Tg(s){try{return String(s?.location?.href??"")}catch{return""}}function Ou(s){return s?R(Q(s)):""}function js(s,e){if(!s)return[];try{return[...s.querySelectorAll(e)]}catch{return[]}}function Du(s){return s==="player_v3_shell"||s==="player_v3_frame"||s==="player_v3_quiz_frame"}function Eg(s,e){let t=s.banked_blanks??[];return{number:Number(s.number)||0,q_type:String(s.q_type??""),textSnippet:Ce(R(s.text??""),e).slice(0,160),optionCount:(s.options??[]).length,inputCount:Array.isArray(s.inputs)?s.inputs.length:0,blankCount:Number(s.blank_count)||t.length||0,hasHint:t.some(n=>!!String(n?.hint??"").trim())}}function Ag(s,e,t){let n=new Xt({win:e}),r=[];try{r=n.parseAll(s)}catch{r=[]}let i=0;try{i=n.findContainers(s).length}catch{i=0}let o=!1;try{o=n.pageNeedsAnswer(s).needsAnswer}catch{o=!1}let a=dt(s),l=vt(s);return{containerCount:i,incomplete:!!n.incomplete,pageNeedsAnswer:o,directions:Ce(At(s),t).slice(0,400),submitButton:{found:!!a,text:Ce(Ou(a),t).slice(0,60)},nextPageButton:{found:!!l,text:Ce(Ou(l),t).slice(0,60)},questions:r.map(u=>Eg(u,t))}}function Cg(s,e,t){let n=new Ct({win:e,doc:s}),r=[];try{r=n.collectGroups(s).map(o=>({type:String(o.type??""),kind:String(o.kind??""),submitted:n.groupSubmitted(o.element),questionCount:In(o.element).length,key:Ce(n.groupKey(o.element,o.type),[...t])}))}catch{r=[]}let i="";try{let o=Be(s);i=Ce(o?.getAttribute("src")??"",[...t])}catch{i=""}return{iframeSrc:i,groups:r}}function Mg(s){let e=js(s,xg);if(!e.length)return s.body??s.documentElement??null;let t=e[0],n=-1;for(let r of e){let i=0;for(let o of e)o!==r&&r.contains(o)&&(i+=1);i>n&&(t=r,n=i)}if(n<=0&&e.length>1){let r=e[0].parentElement;for(;r&&!e.every(i=>r.contains(i));)r=r.parentElement;if(r)return r}return t}function Ig(s){for(;s.firstChild;)s.removeChild(s.firstChild);s.setAttribute("data-snapshot-omitted","children")}function Rg(s,e=[]){let t=[...e];for(let o of js(s,Sg))o.remove();for(let o of js(s,"svg"))Ig(o);let r=(s.ownerDocument?.defaultView??null)?.NodeFilter?.SHOW_TEXT??4;for(let o of[s,...js(s,"*")])for(let a of[...o.attributes]){if(a.name.toLowerCase().startsWith("on")){o.removeAttribute(a.name);continue}let u=a.value;Lu.test(u)&&(u=u.replace(Pu,"<data-uri>")),u=Ce(u,t),u!==a.value&&o.setAttribute(a.name,u)}let i=s.ownerDocument;if(i&&typeof i.createTreeWalker=="function")try{let o=i.createTreeWalker(s,r),a=o.nextNode();for(;a;){let l=a.nodeValue??"";Lu.test(l)&&(l=l.replace(Pu,"<data-uri>")),l=Ce(l,t),l.length>Co&&(l=`${l.slice(0,Co)}…[truncated ${l.length-Co}]`),l!==a.nodeValue&&(a.nodeValue=l),a=o.nextNode()}}catch{}}function Nu(s){try{return new TextEncoder().encode(s).length}catch{return s.length}}function Pg(s,e=wg,t=[]){let n=Mg(s);if(!n)return"";try{let r=n.cloneNode(!0);Rg(r,t);let i=r.outerHTML;if(Nu(i)<=e)return i;let a=new TextEncoder().encode(i).slice(0,e),l="";try{l=new TextDecoder("utf-8",{fatal:!1}).decode(a)}catch{l=i.slice(0,e)}return`${l}
<!-- truncated: ${Nu(i)} bytes > ${e} bytes -->`}catch{return""}}function Lg(s,e){return!s||!s.length?[]:s.slice(-yg).map(t=>({...t,message:Ce(t.message,e)}))}function Mo(s,e,t=""){return/^(?:k|.*(?:secret|token|password|authorization|cookie).*)$/i.test(t)?"<redacted>":typeof s=="string"?Ce(s,e):Array.isArray(s)?s.map(n=>Mo(n,e)):s&&typeof s=="object"?Object.fromEntries(Object.entries(s).map(([n,r])=>[n,Mo(r,e,n)])):s}function Qs(s={}){let e=kg(s.doc),t=s.win??vg(e),n=(s.secrets??[]).map(l=>String(l??"")).filter(Boolean),r=Ce(Tg(t),n),i=s.pageKind??(e?kt(r,e):"other"),o=(s.now?.()??new Date).toISOString(),a={width:0,height:0};try{a={width:Math.trunc(Number(t?.innerWidth)||0),height:Math.trunc(Number(t?.innerHeight)||0)}}catch{a={width:0,height:0}}return{version:bg,capturedAt:o,url:r,pageKind:String(i),title:Ce(R(e?.title??""),n).slice(0,200),viewport:a,v2:e&&!Du(String(i))?Ag(e,t,n):null,v3:e&&Du(String(i))?Cg(e,t,n):null,officialAnswer:s.officialAnswer?Mo(s.officialAnswer,n):null,recentLogs:Lg(s.logs,n),sanitizedHtml:e?Pg(e,s.htmlLimitBytes,n):""}}var Og="https://ucontent.unipus.cn/";function Fu(){return async s=>{let e=await qe({method:s.method,url:s.url,headers:s.headers,data:s.data,timeout:Math.max(1,Math.round((s.timeout??60)*1e3)),responseType:s.responseType??"text"});return{status:e.status,text:e.text,response:e.response,finalUrl:e.finalUrl}}}function Lo(s){return ArrayBuffer.isView(s)?s.buffer.slice(s.byteOffset,s.byteOffset+s.byteLength):s&&Object.prototype.toString.call(s)==="[object ArrayBuffer]"?s:null}function Ro(s){return String(s??"").replace(/\/+$/,"")}function Uu(s){let e=String(s??"").trim();return e?{Authorization:`Bearer ${e}`}:{}}function Dg(s){let e=String(s.text??"").trim();if(e)return e;let t=Lo(s.response);if(!t||t.byteLength===0)return"";try{return new TextDecoder("utf-8",{fatal:!1}).decode(t).trim()}catch{return""}}function Hu(s){if(typeof s=="string")return s.trim();if(!s||typeof s!="object")return"";let e=s;for(let t of["message","detail"])if(typeof e[t]=="string"&&String(e[t]).trim())return String(e[t]).trim();return Hu(e.error)}function Ng(s,e=160){if(!s)return"";let t=s;try{let n=Hu(JSON.parse(s));n&&(t=n)}catch{}return t.replace(/\s+/g," ").trim().slice(0,e)}var Io="asr.tencentcloudapi.com",$u="asr.cloud.tencent.com",$g="2019-06-14",Bg=new Set(["wav","pcm","ogg-opus","speex","silk","mp3","m4a","aac","amr"]);function Po(){let s=globalThis.crypto?.subtle;if(!s)throw new Error("当前环境不支持 Web Crypto API (crypto.subtle)");return s}function qu(s){let e=s instanceof Uint8Array?s:new Uint8Array(s),t="";for(let n=0;n<e.length;n+=1)t+=e[n].toString(16).padStart(2,"0");return t}function Fg(s){let e=s instanceof Uint8Array?s:new Uint8Array(s),t="";for(let n=0;n<e.length;n+=1)t+=String.fromCharCode(e[n]);return btoa(t)}async function Bu(s){let e=await Po().digest("SHA-256",new TextEncoder().encode(s));return qu(e)}async function Nr(s,e,t){let n=new TextEncoder,r=typeof e=="string"?n.encode(e):e,i=await Po().importKey("raw",r,{name:"HMAC",hash:s},!1,["sign"]),o=await Po().sign("HMAC",i,n.encode(t));return new Uint8Array(o)}async function Ug(s){let{secretId:e,secretKey:t,host:n,service:r,payload:i,timestamp:o}=s,a=new Date(o*1e3).toISOString().slice(0,10),l=`${a}/${r}/tc3_request`,u=`content-type:application/json; charset=utf-8
host:${n}
`,c="content-type;host",d=await Bu(i),p=["POST","/","",u,c,d].join(`
`),h=["TC3-HMAC-SHA256",String(o),l,await Bu(p)].join(`
`),f=await Nr("SHA-256",`TC3${t}`,a),g=await Nr("SHA-256",f,r),m=await Nr("SHA-256",g,"tc3_request"),_=qu(await Nr("SHA-256",m,h));return`TC3-HMAC-SHA256 Credential=${e}/${l}, SignedHeaders=${c}, Signature=${_}`}function Hg(s){return/\.mp4(?:$|[?#])/i.test(s)}function qg(s){let e=s.match(/\.([a-z0-9-]+)(?:$|[?#])/i),t=e?e[1].toLowerCase():"";return t==="opus"?"ogg-opus":Bg.has(t)?t:"mp3"}function Vg(s){return String(s??"").replace(/^\[\d+:\d+\.\d+,\d+:\d+\.\d+\]\s*/gm,"").replace(/\s+/g," ").trim()}async function Wg(s){let e=globalThis,t=e.AudioContext??e.webkitAudioContext,n=e.OfflineAudioContext;if(!t||!n)throw new Error("当前浏览器不支持 Web Audio API 抽取 MP4 音轨");let r=new t,i;try{i=await r.decodeAudioData(s)}finally{await r.close().catch(()=>{})}let o=16e3,a=Math.max(1,Math.ceil(i.duration*o)),l=new n(1,a,o),u=l.createBufferSource();u.buffer=i,u.connect(l.destination),u.start(0);let d=(await l.startRendering()).getChannelData(0),p=new ArrayBuffer(44+d.length*2),h=new DataView(p),f=(m,_)=>{for(let b=0;b<_.length;b+=1)h.setUint8(m+b,_.charCodeAt(b))};f(0,"RIFF"),h.setUint32(4,36+d.length*2,!0),f(8,"WAVE"),f(12,"fmt "),h.setUint32(16,16,!0),h.setUint16(20,1,!0),h.setUint16(22,1,!0),h.setUint32(24,o,!0),h.setUint32(28,o*2,!0),h.setUint16(32,2,!0),h.setUint16(34,16,!0),f(36,"data"),h.setUint32(40,d.length*2,!0);let g=44;for(let m=0;m<d.length;m+=1,g+=2){let _=Math.max(-1,Math.min(1,d[m]));h.setInt16(g,_<0?_*32768:_*32767,!0)}return p}var Ks=class{transcriptCache;enabled;_config;_transport;_log;_sleep;_pollIntervalMs;_maxPollAttempts;_decodeMp4ToWav;constructor(e,t={}){this._config=e,this._transport=t.transport??Fu(),this._log=t.log??(()=>{}),this.transcriptCache=t.cache??new Map,this._sleep=t.sleepFn??(r=>new Promise(i=>setTimeout(i,r))),this._pollIntervalMs=t.pollIntervalMs??2e3,this._maxPollAttempts=t.maxPollAttempts??90,this._decodeMp4ToWav=t.decodeMp4ToWav??Wg,(e.stt_engine??"openai")==="tencent"?this.enabled=!!(e.stt_enabled&&String(e.stt_tencent_secret_id??"").trim()&&String(e.stt_tencent_secret_key??"").trim()):this.enabled=!!(e.stt_enabled&&Ro(e.stt_base_url)&&String(e.stt_api_key??"").trim()&&String(e.stt_model??"").trim())}clearCache(){this.transcriptCache.clear()}_cacheKey(e){return String(e??"").split("#")[0]}async _download(e){let t=await this._transport({url:e,method:"GET",headers:{Referer:Og},responseType:"arraybuffer",timeout:30});return t.status<200||t.status>=300?null:Lo(t.response)}_buildFormData(e,t){if(typeof FormData>"u")throw new Error("当前环境不支持 multipart/form-data");let n=new FormData;n.append("model",String(this._config.stt_model??"whisper-1")),n.append("language",t||"en");let r=typeof Blob<"u"?new Blob([e],{type:"audio/mpeg"}):e;return n.append("file",r,"audio.mp3"),n}async transcribe(e,t="en"){let n=this._cacheKey(e);if(n&&this.transcriptCache.has(n))return this._log("       使用缓存的识别结果"),this.transcriptCache.get(n)??"";if(!this.enabled)return this._log("       未启用在线音频转写（请检查 STT 配置）"),"";try{let r=(this._config.stt_engine??"openai")==="tencent"?await this._transcribeTencent(n,t):await this._transcribeOpenAI(n,t);return r?(n&&this.transcriptCache.set(n,r),this._log(`       识别成功 (${r.length} 字符)`),this._log(`       音频识别结果${r}`),r):(this._log("       音频转写为空"),"")}catch(r){return this._log(`       识别失败：${r instanceof Error?r.message:String(r)}`),""}}async _transcribeOpenAI(e,t){let n=await this._download(e);if(!n)return this._log("       下载音频失败"),"";let r=this._buildFormData(n,t),i=await this._transport({url:`${Ro(this._config.stt_base_url)}/audio/transcriptions`,method:"POST",headers:Uu(this._config.stt_api_key),data:r,timeout:120});if(i.status<200||i.status>=300)return this._log(`       识别失败（HTTP ${i.status}）`),"";try{let o=JSON.parse(i.text),a=o.text??o.transcription;return typeof a=="string"?a.trim():""}catch{return this._log("       识别失败（响应不是 JSON）"),""}}async _callTencentCommonASR(e,t,n,r){let i=Math.floor(Date.now()/1e3),o=JSON.stringify(t),a=await Ug({secretId:n,secretKey:r,host:Io,service:"asr",payload:o,timestamp:i}),l=await this._transport({url:`https://${Io}`,method:"POST",headers:{Authorization:a,"Content-Type":"application/json; charset=utf-8",Host:Io,"X-TC-Action":e,"X-TC-Timestamp":String(i),"X-TC-Version":$g},data:o,timeout:30});if(l.status<200||l.status>=300)throw new Error(`HTTP ${l.status}`);let c=JSON.parse(l.text).Response;if(!c)throw new Error("腾讯云 ASR 响应格式异常");if(c.Error)throw new Error(`${c.Error.Code??"Error"}: ${c.Error.Message??"未知错误"}`);return c.Data??{}}async _transcribeTencentByUrl(e,t,n,r){let o=(await this._callTencentCommonASR("CreateRecTask",{EngineModelType:t,ChannelNum:1,ResTextFormat:0,SourceType:0,Url:e},n,r)).TaskId;if(o==null)throw new Error("CreateRecTask 未返回 TaskId");for(let a=0;a<this._maxPollAttempts;a+=1){this._pollIntervalMs>0&&await this._sleep(this._pollIntervalMs);let l=await this._callTencentCommonASR("DescribeTaskStatus",{TaskId:o},n,r),u=Number(l.Status);if(u===2)return Vg(l.Result);if(u===3)throw new Error(String(l.ErrorMsg??"录音文件识别失败"))}throw new Error("腾讯云录音文件识别轮询超时")}async _transcribeTencentFlash(e,t,n,r,i,o){let a=`/asr/flash/v1/${r}`,l={engine_type:n,secretid:i,timestamp:String(Math.floor(Date.now()/1e3)),voice_format:t,word_info:"0"},u=Object.keys(l).sort().map(f=>`${f}=${encodeURIComponent(l[f])}`).join("&"),c=`POST${$u}${a}?${u}`,d=Fg(await Nr("SHA-1",o,c)),p=await this._transport({url:`https://${$u}${a}?${u}`,method:"POST",headers:{Authorization:d,"Content-Type":"application/octet-stream"},data:e,timeout:120});if(p.status<200||p.status>=300)throw new Error(`极速版 ASR HTTP ${p.status}`);let h=JSON.parse(p.text);if(h.code!==0)throw new Error(`极速版 ASR 错误 (${h.code}): ${h.message??"未知错误"}`);return(h.flash_result??[]).map(f=>String(f.text??"").trim()).filter(Boolean).join(" ").trim()}async _transcribeTencent(e,t){let n=String(this._config.stt_tencent_app_id??"").trim(),r=String(this._config.stt_tencent_secret_id??"").trim(),i=String(this._config.stt_tencent_secret_key??"").trim(),o=String(this._config.stt_tencent_engine_type??"").trim()||(t.toLowerCase().startsWith("zh")?"16k_zh":"16k_en");if(Hg(e))try{return this._log("       使用腾讯云 CreateRecTask 识别 MP4 视频..."),await this._transcribeTencentByUrl(e,o,r,i)}catch(a){if(!n)throw a;this._log(`       URL 直连识别失败（${a instanceof Error?a.message:String(a)}），回退本地抽音轨 + 极速版`);let l=await this._download(e);if(!l)return this._log("       下载 MP4 失败"),"";let u=await this._decodeMp4ToWav(l);return await this._transcribeTencentFlash(u,"wav",o,n,r,i)}if(n){let a=await this._download(e);return a?await this._transcribeTencentFlash(a,qg(e),o,n,r,i):(this._log("       下载音频失败"),"")}return await this._transcribeTencentByUrl(e,o,r,i)}},Ys=class s{static CACHE_LIMIT=16;cache;_config;_transport;_log;constructor(e,t={}){this._config=e,this._transport=t.transport??Fu(),this._log=t.log??(()=>{}),this.cache=t.cache??new Map}get size(){return this.cache.size}clearCache(){this.cache.clear()}_cacheKey(e,t,n){return`${String(this._config.tts_engine??"off")}|${n}|${t}|${e}`}_remember(e,t){if(!this.cache.has(e)&&this.cache.size>=s.CACHE_LIMIT){let n=this.cache.keys().next().value;n!==void 0&&this.cache.delete(n)}this.cache.set(e,t)}async synthesize(e,t={}){let n=String(e??"").trim();if(!n)return null;let r=String(this._config.tts_engine??"off");if(r==="off")return this._log("       TTS 已关闭，跳过合成"),null;let i=String(t.model??this._config.tts_model??"tts-1"),o=String(t.voice??this._config.tts_voice??"alloy"),a=this._cacheKey(n,o,i),l=this.cache.get(a);if(l)return l;let u="",c=null;if(r==="custom"){if(u=String(this._config.tts_custom_url??"").trim(),!u)return this._log("       自定义 TTS 地址为空，跳过合成"),null;c={text:n,voice:o,model:i}}else if(r==="openai"){let p=Ro(this._config.tts_base_url);if(!p||!String(this._config.tts_api_key??"").trim())return this._log("       OpenAI TTS 未配置 base_url / api_key，跳过合成"),null;u=`${p}/audio/speech`,c={model:i,input:n,voice:o,response_format:"mp3"}}else return this._log(`       未知 TTS 引擎：${r}`),null;let d=!!this._config.debug_mode;if(d){let p=n.replace(/\s+/g," ").slice(0,120);this._log(`       [DEBUG] TTS 请求：url=${u}，model=${i}，voice=${o}，文本="${p}"`)}try{let p={"Content-Type":"application/json",...Uu(this._config.tts_api_key)},h=await this._transport({url:u,method:"POST",headers:p,data:JSON.stringify(c),responseType:"arraybuffer",timeout:120});if(h.status<200||h.status>=300){let g=Dg(h),m=Ng(g);if(this._log(`       TTS 合成失败（HTTP ${h.status}${m?`：${m}`:""}）`),d){let _=(g||"(无响应体)").replace(/\s+/g," ").slice(0,300);this._log(`       [DEBUG] TTS 失败详情：url=${u}，HTTP ${h.status}，响应=${_}`)}return null}let f=Lo(h.response);return!f||f.byteLength===0?(this._log("       TTS 返回空音频"),null):(this._remember(a,f),f)}catch(p){let h=p instanceof Error?p.message:String(p);return this._log(`       TTS 合成失败：${h}`),d&&this._log(`       [DEBUG] TTS 失败详情：url=${u}，异常=${h.slice(0,200)}`),null}}};var Gg=20,Oo=[".role-reply .record-seat",".role-play-quiz .record-seat",".record-seat"];function Fr(s){return s?R(Q(s)):""}function No(s,e,t){try{return[...s.querySelectorAll(e)].filter(n=>F(n,t))}catch{return[]}}function $r(s,e,t){if(!s)return null;for(let n of e)for(let r of No(s,n,t))return r;return null}function zg(s){if(!s)return null;let t=((s.matches('.score_layout, .score, [class*="score"]')?Fr(s):"")||Fr(s.querySelector('.score_layout, .score, [class*="score"]'))).match(/(\d{1,3}(?:\.\d+)?)/);if(!t)return null;let n=Number(t[1]);return Number.isFinite(n)?n:null}function Vu(s){let e=new Set,t=[];for(let n of s)e.has(n)||(e.add(n),t.push(n));return t}function jg(s){let e=[],t=s;try{t.wrappedJSObject&&typeof t.wrappedJSObject=="object"&&e.push(t.wrappedJSObject)}catch{}return e.push(t),e}function*Qg(s){let e=null;for(let n of jg(s)){try{for(let r of Object.keys(n))if(r.startsWith("__reactFiber$")||r.startsWith("__reactInternalInstance$")){e=n[r];break}}catch{}if(e)break}let t=0;for(;e&&typeof e=="object"&&t<Gg;){yield e;try{e=e.return}catch{break}t+=1}}function Kg(s){let e=s.role;if(e&&typeof e=="object"){let t=e,n=String(t.name??t.roleName??t.label??"").trim();if(n)return n}else if(typeof e=="string"&&e.trim())return e.trim();return String(s.roleName??s.name??"").trim()}function Yg(s){if(!s)return"";let e=Fr(s);if(!e)return"";let t=e.replace(/^[A-Za-z][.、:：]\s*/,"").trim(),n=t.split(/\s+/).filter(Boolean);return n.length>=2&&/^[A-Za-z]$/.test(n[0])?n.slice(1).join(" ").trim():t}function Wu(s){if(!s||typeof s!="object")return!1;let e=s,t=Array.isArray(e.contents)||Array.isArray(e.content),n="role"in e||"roleName"in e||typeof e.name=="string",r=!!(e.config&&typeof e.config=="object"&&"recordTime"in e.config);return t||r||n&&(t||r)}function Zg(s,e){let t=[s.querySelector(".role-reply .list-item-review"),s.querySelector(".role-play-quiz .list-item-review"),s.querySelector(".role-reply"),s.querySelector(".role-play-quiz"),s,e],n=new Set,r=[];for(let i of t)!i||n.has(i)||(n.add(i),r.push(i));return r}function zu(s,e){for(let t of Zg(s,e))for(let n of Qg(t))try{let i=n.memoizedProps?.question?.children;if(Array.isArray(i)&&i.length>0&&i.some(o=>Wu(o)))return i.filter(o=>Wu(o))}catch{}return[]}function Br(s){return R(s).toLowerCase()}function Gu(s,e,t,n){if(!s.length)return[];let r=Br(t),i=[...new Set(s.map(u=>R(e(u))).filter(Boolean))];if(!r)return new Set(i.map(Br)).size!==1?(n(`   角色扮演未确认目标角色且存在多角色或无角色标注（可选：${i.join(" / ")||"无"}），拒绝排队`),[]):[...s];let o=s.filter(u=>Br(e(u))===r);if(o.length)return o;let a=s.filter(u=>{let c=Br(e(u));return!!c&&(c.includes(r)||r.includes(c))}),l=new Set(a.map(u=>Br(e(u))).filter(Boolean));if(l.size===1)return a;if(l.size>1){let u=[...new Set(a.map(c=>R(e(c))).filter(Boolean))];return n(`   角色扮演目标角色「${t}」同时命中多个不同角色（${u.join(" / ")}），无法唯一确认归属，拒绝排队`),[]}return n(`   角色扮演未在台词节点中匹配到目标角色「${t}」（可选：${i.join(" / ")||"无"}），拒绝兜底播放全部角色`),[]}function Xg(s,e,t={}){let n=t.log??(()=>{}),r=[],i=zu(s,t.fallbackHost);if(i.length){let l=Gu(i,Kg,e,n);if(!l.length)return[];for(let u of l){let c=u.contents??u.content??[];if(!Array.isArray(c))continue;let d="";for(let p of c){if(!p||typeof p!="object")continue;let h=p;if(h.type!==1)continue;let f=String(h.path??h.url??h.src??"").trim().split("#")[0];/^https?:\/\//i.test(f)&&(r.push(f),d=f)}if(!d)for(let p of c){if(!p||typeof p!="object")continue;let h=p,f=String(h.path??h.url??h.src??"").trim().split("#")[0];if(/^https?:\/\/.+\.(?:mp3|wav|m4a|ogg|aac)(?:\?.*)?$/i.test(f)){r.push(f);break}}}return r}let o=[],a=!1;for(let l of s.querySelectorAll("audio[src]")){if(l.closest(".audio-replay"))continue;let u=String(l.getAttribute("src")??"").trim().split("#")[0];if(!/^https?:\/\//i.test(u))continue;let c=l.closest(".list-item-review"),d=Fr(c?.querySelector(".role"));if(!d){a=!0;continue}o.push({role:d,url:u})}return a||!o.length?(a&&n(`   角色扮演无 Fiber 台词节点且页面音频缺少明确角色归属（目标：${e||"未知"}），拒绝盲扫排队`),[]):Gu(o,l=>l.role,e,n).map(l=>l.url)}function Jg(s,e){let t=zu(s,e);if(!t.length)return 0;let n=0;for(let r of t){let i=Number(r.config?.recordTime??0);Number.isFinite(i)&&i>0&&(n+=i)}return n}function em(s,e){let n=s.querySelector(".role-reply .score:not(.hide), .role-play-quiz .score:not(.hide)")?.closest(".list-item-review")?.querySelector(".role");return Fr(n)||e}async function Do(s,e,t,n){let r=s.now??(()=>Date.now()),i=s.sleepFn??(async()=>{}),o=r(),a=Math.max(1,Math.ceil(t/Math.max(10,n))+1);for(let l=0;l<a;l+=1){if(s.signal?.aborted)return!1;if(e())return!0;if(r()-o>=t)break;try{await i(n)}catch{return!1}}return e()}async function ju(s,e,t){let n=e.log??(()=>{}),r=e.win??(typeof window<"u"?window:null),i=s.element?.querySelector(".role-play-wrapper")??s.element??null;if(!i)return!1;let o=$r(i,[".role-list label.label",".role-list label"],r),a=Yg(o);o&&(U(o,r)||se(o,r));let l=$r(i,Oo,r);if(l){if(!await Do(e,()=>F(l,r),e.cardTimeoutMs??6e3,100))return!1}else if(!await Do(e,()=>(l=$r(i,Oo,r),!!(l&&F(l,r))),e.cardTimeoutMs??6e3,100)||!l)return!1;await Do(e,()=>!!i.querySelector(".role-reply .list-item-review, .role-play-quiz .list-item-review"),Math.min(2e3,e.cardTimeoutMs??2e3),100);let u=em(i,a),c=Jg(i,s.element)||Number(e.config?.recordTime??0)||0,d=Xg(i,u,{fallbackHost:s.element,recordTimeMs:c,log:n});if(!d.length)return n("   角色扮演未找到匹配当前角色的原声台词"),!1;let p=[];for(let w of d){let v=await(e.fetchAudio??t.fetchAudioBytes)(w);if(!v)return n("   角色扮演原声下载失败"),!1;p.push(v)}let h=t.virtualMicOf(r);if(!h)return!1;let f=await t.decodeBuffers(r,p);if(f.length<d.length)return n(`   角色扮演音频解码失败（成功 ${f.length}/${d.length} 句）`),!1;let g=e.now??(()=>Date.now()),m=e.sleepFn??(async()=>{}),_=g(),x=Ne(r)?3e3:0,y=null;try{h.clearRolePlayQueue?.();try{h.buf=null,h.pad=t.leadPad,h.maxDur=0}catch{}h.pushRolePlayBuffers&&h.pushRolePlayBuffers(f),h.arm(!0);let w=$r(i,Oo,r)??l,v=$r(w,[":scope > svg"],r);v?se(v,r):U(w,r)||se(w,r);let k=e.rolePlayTimeoutMs??De(c*2+6e4,9e4,6e5);for(;;){if(e.signal?.aborted)return!1;let E=h.getState?.(),I=Number(E?.queued??0),S=Vu([...No(i,".role-play-quiz .score:not(.hide)",r),...No(i,".role-reply .score:not(.hide)",r)]).map(M=>zg(M)).filter(M=>M!==null),C=Vu([...i.querySelectorAll(".role-play-quiz .list-item-review"),...i.querySelectorAll(".role-reply .list-item-review")]),T=C[C.length-1],L=i.querySelector(".role-reply audio")??i.querySelector(".role-play-quiz audio")??T?.querySelector("audio"),P=!L||L.paused||L.ended;if(f.length>0&&S.length>=f.length&&S.every(M=>M>=0)){y===null&&(y=g());let M=I===0||g()-y>=x;if(P&&M)return!0}if(g()-_>=k)return n("   角色扮演等待得分超时"),!1;try{await m(500)}catch{return!1}}}finally{try{h.clearRolePlayQueue?.()}catch{}t.disarmVirtualMic(r)}}var Qu="https://ucontent.unipus.cn/",tm=64,Ho=.8,nm=1.3,Ku=105,Jt=new Map;function rm(s){return ArrayBuffer.isView(s)?s.buffer.slice(s.byteOffset,s.byteOffset+s.byteLength):s&&Object.prototype.toString.call(s)==="[object ArrayBuffer]"?s:null}function Yu(s,e){for(Jt.delete(s),Jt.set(s,e);Jt.size>tm;){let t=Jt.keys().next().value;if(t===void 0)break;Jt.delete(t)}}async function Jn(s,e={}){let t=String(s??"").trim();if(!t||!/^https?:\/\//i.test(t)&&!t.startsWith("data:"))return null;let n=t.split("#")[0],r=e.cache??Jt,i=r.get(n);if(i)return r!==Jt?(r.delete(n),r.set(n,i)):Yu(n,i),i;if(t.startsWith("data:")){let o=/^data:[^;]*;base64,(.*)$/i.exec(t);if(!o)return null;try{let a=atob(o[1]),l=new Uint8Array(a.length);for(let c=0;c<a.length;c+=1)l[c]=a.charCodeAt(c);let u=l.buffer;return r.set(n,u),u}catch{return null}}try{let o=null;if(e.fetcher)o=await e.fetcher(n,{Referer:Qu});else{let a=await qe({method:"GET",url:n,headers:{Referer:Qu},responseType:"arraybuffer",timeout:3e4});a.status>=200&&a.status<300&&(o=rm(a.response))}return!o||o.byteLength===0?null:(r!==Jt?r.set(n,o):Yu(n,o),o)}catch{return null}}function sm(s){if(s)return s;let e=Pe();return e||(typeof window<"u"?window:null)}function en(s){let e=sm(s);return e?e.__ucRec?e.__ucRec:dr(e):null}async function Hr(s,e,t=.8,n=0){let r=en(s);if(!r)return{ok:!1,error:"虚拟麦克风不可用"};let i=await r.loadAudioBytes(e,t,n);return i.ok?(r.arm(!0),{ok:!0,dur:i.dur,srcDur:i.srcDur}):{ok:!1,error:i.error}}function Rn(s){try{en(s)?.arm(!1)}catch{}}async function sc(s,e){let t=en(s),n=s??Pe(),r=n?.Uint8Array??Uint8Array,i=globalThis.exportFunction,o=l=>{if(typeof i!="function"||!n)return l;try{return i(l,n)}catch{return l}},a=[];for(let l of e)try{if(typeof t?.decodeAudioBytes=="function"){let f=await t.decodeAudioBytes(l);if(f){a.push(f);continue}}let u=t?.ctxOf();if(!u||typeof u.decodeAudioData!="function")continue;let c=new Uint8Array(l),d=new r(c.byteLength);d.set(c);let p=d.buffer.slice(d.byteOffset,d.byteOffset+d.byteLength),h=await new Promise(f=>{let g=!1,m=_=>{g||(g=!0,f(_))};try{let _=u.decodeAudioData(p);if(_&&typeof _.then=="function"){_.then(b=>m(b),()=>m(null));return}}catch{}try{let _=o(y=>m(y)),b=o(()=>m(null)),x=u.decodeAudioData(p,_,b);x&&typeof x.then=="function"&&x.then(y=>m(y),()=>m(null))}catch{m(null)}});h&&a.push(h)}catch{}return a}function qr(s,e){return s||(typeof e=="function"?e:e&&typeof e.log=="function"?t=>e.log(t):()=>{})}var Zs=[".record-icon.button-record",".ucomp-recorder .button-record",".button-record",".oral-record-btn",".record-btn",".record-button",'[class*="record"][class*="btn"]'].join(", ");function tr(s){return s.win?s.win:typeof window<"u"?window:null}function Mt(s){return s?R(Q(s)):""}function qo(s,e,t){try{return[...s.querySelectorAll(e)].filter(n=>F(n,t))}catch{return[]}}function $o(s,e,t){if(!s)return null;for(let n of e)for(let r of qo(s,n,t))return r;return null}function Zu(s){if(!s)return"";let e=new Set,t=[];for(let o of s.querySelectorAll("audio[src], audio[data-src], source[src]")){if(e.has(o)||(e.add(o),o.closest(".audio-replay")))continue;let a=String(o.getAttribute("src")??o.getAttribute("data-src")??"").trim();/^(https?:|data:)/i.test(a)&&t.push({element:o,src:a})}let n=t.find(o=>!!o.element.closest(".question-audio"));if(n)return n.src;if(t.length)return t[0].src;let r=s.querySelector(".question-audio.audio-origin[title]"),i=String(r?.getAttribute("title")??"").trim();return/^(https?:|data:)/i.test(i)?i:""}function Xu(s){if(!s)return null;let t=((s.matches('.score_layout, .score, [class*="score"]')?Mt(s):"")||Mt(s.querySelector('.score_layout, .score, [class*="score"]'))).match(/(\d{1,3}(?:\.\d+)?)/);if(!t)return null;let n=Number(t[1]);return Number.isFinite(n)?n:null}function Pn(s){return s.sleepFn??(e=>e>0?oe(e,s.signal):Promise.resolve())}function Vr(s){return s.now??(()=>Date.now())}async function Vo(s,e,t,n=250){let r=Vr(s),i=Pn(s),o=r(),a=0;for(;;){if(a+=1,s.signal?.aborted)return!1;if(e())return!0;if(a>1e4||r()-o>=t)return!1;try{await i(n)}catch{return!1}}}function ei(s){return Array.isArray(s.record_items)?s.record_items:[]}function im(s,e){return R(String(s.text??s.prompt??(s.lines??[]).join(" ")??e.text??""))}function om(s){return s.element?.querySelector(".vocabulary-wrapper")?!0:ei(s).some(e=>e.vocab===!0)}function am(s){return s.element?.querySelector(".role-play-wrapper")?!0:ei(s).some(e=>e.role_play===!0)}function lm(s){return K(s)==="ORAL_ALOUD"||!!s.element?.querySelector(".p-oral-aloud")}var Ju=".vocabulary-wrapper",ec=".ucomp-recorder .button-record, .button-record",um=[".swiper-button-next",".action.next",'[class*="vocNext"]','[class*="next-btn"]','[class*="nextBtn"]'];function cm(s){return s?s.matches(Ju)?s:s.querySelector(Ju):null}function Xs(s){let e=s.querySelector(".swiper-slide-active");if(e&&!e.classList.contains("swiper-slide-duplicate"))return e;let t=s.querySelector(".swiper-vocabulary-slide");return t&&!t.classList.contains("swiper-slide-duplicate")?t:s.querySelector(".swiper-slide:not(.swiper-slide-duplicate)")}function Js(s,e){let t=e?.querySelector(ec)??null;return t||s.querySelector(ec)}function dm(s){let e=s.querySelectorAll(".swiper-slide:not(.swiper-slide-duplicate)");return e.length?e.length:s.querySelectorAll(".swiper-vocabulary-slide:not(.swiper-slide-duplicate)").length}function er(s){let e=Xs(s),t=(g,m)=>g?Mt(g.querySelector(m)):"",n=e?.querySelector(".soundWrap .question-audio audio, .soundWrap audio"),r=String(n?.getAttribute("src")??n?.getAttribute("title")??"").trim(),i=/duration=([0-9.]+)/.exec(r),o=i&&Number(i[1])||0,a=/name=([^&]*)/.exec(r),l="";if(a)try{l=decodeURIComponent(a[1])}catch{l=a[1]}let u=0,c=0,d=s.querySelectorAll(".progressBar .ratio span");d.length>=2&&(u=Number.parseInt(Mt(d[0]),10)||0,c=Number.parseInt(Mt(d[1]).replace(/[^0-9]/g,""),10)||0);let p=dm(s);u<=0&&p===1&&(u=1);let h=Js(s,e),f=[];for(let g of[e,s])if(g)for(let m of g.querySelectorAll(".practice-recorder audio")){let _=String(m.getAttribute("src")??"");_&&!f.includes(_)&&f.push(_)}return{word:t(e,".vocWord .component-htmlview"),definition:t(e,".explanations"),audio:r,duration:o,name:l,index:u,total:c,slideCount:p,hasButton:!!h,recording:!!h?.querySelector('svg rect[fill="currentColor"]'),recordings:f}}function pm(s){try{let e=s.querySelector('.swiper-container, [class*="swiper-container"]');if(e?.swiper)return e.swiper}catch{}return null}function hm(s,e){let n=s?.[e];return n&&typeof n=="object"?n:null}function Bo(s,e,t=!1){let n=r=>r?t?typeof r.slideTo!="function"?!1:(r.slideTo(0,0),!0):typeof r.slideNext!="function"?!1:(r.slideNext(0),!0):!1;if(n(pm(s)))return"swiper";if(!t)for(let r of um){let i=s.querySelector(r);if(i)return U(i,e)||se(i,e),"button"}for(let r of["vocSwiper","swiper","mySwiper"])if(n(hm(e,r)))return"window";return""}async function tc(s,e,t,n){let r=Vr(t),i=Pn(t),o=Math.max(250,t.cardTimeoutMs??6e3),a=Math.max(50,Math.round(o/24)),l=r();for(let u=0;u<24;u+=1){if(t.signal?.aborted)return null;let c=er(s);if((c.index===e||c.index<=0&&c.slideCount<=1)&&c.word&&(!n||c.hasButton))return c;if(r()-l>=o)break;try{await i(a)}catch{return null}}return null}async function fm(s,e,t){let n=new Set(e.recordings);return Vo(t,()=>{let r=er(s);return r.index!==e.index||r.word!==e.word?!1:r.recordings.some(o=>/^https?:\/\//i.test(o)&&!n.has(o))&&!r.recording},t.recordUploadTimeoutMs??3e4,250)}async function gm(s,e,t){if(!e.recording)return e;let n=tr(t),r=Js(s,Xs(s));return r&&(U(r,n)||se(r,n)),await Vo(t,()=>!er(s).recording,3e3,250),er(s)}async function nc(s,e,t){let n=qr(t.log,t.logger),r=tr(t),i=Pn(t),o=e.word,a=e.audio.split("#")[0].trim(),l=a?await(t.fetchAudio??(f=>Jn(f)))(a):await Wo(o,t);if(!l)return n(`   ${o}: ${a?"原声下载失败":"TTS 生成失败"}`),!1;let u=er(s);if(u.index!==e.index||u.word!==o)return!1;let c=Js(s,Xs(s));if(!c)return n(`   ${o}: 没找到录音按钮`),!1;let d=Ho,p=await Hr(r,l,d,0);if(!p.ok)return n(`   ${o}: 音频注入失败`),!1;let h=p.dur||e.duration+d;try{U(c,r),await i(Math.max(0,h+.8)*1e3);let f=Js(s,Xs(s));return!f||!(U(f,r)||se(f,r))?(n(`   ${o}: 点击停止失败`),!1):t.signal?.aborted?!1:await fm(s,u,t)?!0:(n(`   ${o}: 未确认本次录音上传完成`),!1)}finally{Rn(r)}}async function mm(s,e={}){let t=qr(e.log,e.logger),n=tr(e),r=cm(s.element??null);if(!r)return!1;let i=Pn(e),o=(e.config??{}).vocab_record_enabled!==!1,a=ei(s)[0]??{},l=er(r),u=Number(a.vocab_total??0)||0;if(u<=0&&(u=l.total>0?l.total:l.slideCount),u<=0)return t("   未读到词汇卡片总数，停止以免遗漏卡片"),!1;t(`   词汇跟读：共 ${u} 张卡片，${o?"使用页面原声逐张跟读（不调用 AI）":"已关闭词汇录音，仅遍历卡片"}`);try{if(l.index!==1&&!Bo(r,n,!0))return t("   无法返回第一张词汇卡片，停止"),!1}catch{return!1}let c=0;try{for(let d=1;d<=u;d+=1){if(e.signal?.aborted)return!1;let p=await tc(r,d,e,o);if(!p){t(`   第 ${d} 张卡片尚未就绪，停止`);break}let h=p.word;if(!o)t(`   词汇学习 [${d}/${u}] ${h}（已关闭词汇录音，直接切换下一词）`),await i(400),c+=1;else{let g=await nc(r,p,e);if(!g&&!e.signal?.aborted){t(`   词汇跟读 [${d}/${u}] ${h} 首次失败，重试一次...`),await i(500);let m=await tc(r,d,e,!0);m?.recording&&(m=await gm(r,m,e)),m&&!m.recording&&(g=await nc(r,m,e),p=m)}if(t(`   词汇跟读 [${d}/${u}] ${h} -> ${g?"OK":"失败"}`),!g||e.signal?.aborted)return!1;c+=1}if(d===u){if(p.slideCount>u){try{Bo(r,n,!1)}catch{}await i(1500)}break}if(!Bo(r,n,!1)){t("   找不到下一张卡片的切换方式，停止");break}}}catch{return!1}return t(`   词汇跟读完成 ${c}/${u} 张`),c===u&&!e.signal?.aborted}async function Wo(s,e){let t=Ht(s);if(!t||!e.synthesizer?.synthesize)return null;try{return await e.synthesizer.synthesize(t)}catch{return null}}async function _m(s,e={}){let t=qr(e.log,e.logger),n=tr(e),r=s.element?.querySelector(".p-oral-aloud")??s.element??null;if(!r)return!1;if(Xu(r)!==null)return t("   段落朗读已有分数，跳过"),!0;let i=qo(r,".p-oral-aloud-sentence .component-htmlview",n).map(f=>Mt(f)).filter(f=>f.length>40),o=R((i.length?i.join(" "):Mt(r)||String(s.text??"")).slice(0,900)),a=await Wo(o,e);if(!a)return t("   段落朗读缺少 TTS 音频，跳过本题"),!1;let l=$o(r,[".p-oral-aloud-button .button-start",".button-start"],n)??$o(r,[".button-start","button"],n);if(!l)return!1;let u=Vr(e),c=Pn(e),d=u(),p=0,h=null;try{let f=await Hr(n,a,.8,105);if(!f.ok)return!1;p=(f.dur??0)+1,U(l,n);let g=e.oralTimeoutMs??42e4,m=!1;for(;;){if(e.signal?.aborted)return!1;if(Xu(r)!==null)return!0;let _=Mt(r.querySelector(".count-down-time")),b=/(\d{1,2}):(\d{2})/.exec(_);if(!!(b&&(Number(b[1])>0||Number(b[2])>0))&&(h===null&&(h=u()),!m&&p>0&&u()-h>=p*1e3)){let y=$o(r,[".record-icon.button-record",Zs],n);y&&(U(y,n)||se(y,n)),m=!0}if(u()-d>=g)return t("   段落朗读等待分数超时"),!1;try{await c(2e3)}catch{return!1}}}finally{Rn(n)}}async function bm(s,e={}){let t=qr(e.log,e.logger),n=tr(e);return ju(s,{win:n,config:e.config,log:t,now:Vr(e),sleepFn:Pn(e),signal:e.signal,fetchAudio:e.fetchAudio,rolePlayTimeoutMs:e.rolePlayTimeoutMs,cardTimeoutMs:e.cardTimeoutMs},{fetchAudioBytes:r=>Jn(r),virtualMicOf:r=>en(r),decodeBuffers:(r,i)=>sc(r,[...i]),disarmVirtualMic:r=>Rn(r),leadPad:Ho})}async function Fo(s,e,t,n,r,i){let o=t.aiClient;if(!o?.ask||o.enabled===!1||t.signal?.aborted)return null;let a=im(e,s)||e.prompt||s.text,u=(t.promptBuilder??new zn).buildSpeakingScript({...s,text:a},s.directions,Us(n,t.targetSeconds),r);e.context&&e.context!==a&&(u+=`
【上下文】${e.context.slice(0,800)}`),r&&(u+=`
【题目音频】${e.url?"有":"未发现"}`),i!==void 0&&(u+=`
上次录音得 ${i} 分。以题目要求为准，检查是否误读题干，回答时给出具体理由或例子。`);let c=null,d=t.config??{},p=s.element;if(d.screenshot&&p?.querySelector("img[src], img[data-src]"))try{c=(await(t.imageExtractor??(g=>Va(g)))([p]))[0]??null}catch{c=null}try{let h=await o.ask(u,{screenshot:c});if(r)return Hs(h??"",a);let f=Cr(h??"",a);return f?{mode:"answer",script:f}:null}catch{return null}}function rc(s){return String(s.getAttribute("src")??"").trim()}function Ur(s){let e={score:null,stop:!1,uploaded:0,blob:0,replay:""};if(!s)return e;let t=s;try{let c=s.closest(".oral-paragraph-container, .p-oral-personal-state");c&&!s.querySelector(".score_layout")&&c.querySelectorAll(Zs).length===1&&(t=c)}catch{t=s}let n=s.querySelector(".score_layout")??(s.matches(".item")?s.querySelector(".score"):null)??t.querySelector(".score_layout"),r=n?Mt(n):"",i=/(\d{1,3}(?:\.\d+)?)/.exec(r),o=s.querySelector(Zs),a=ym(o),l=[...t.querySelectorAll("audio")].filter(c=>c.closest(".paragraphPlayerContainer")||c.closest(".record-button-wrap")&&!c.closest(".audio-replay")?!1:rc(c).length>0),u=l.filter(c=>/^(?:blob:|data:)/i.test(rc(c))).length;return{score:i?Number(i[1]):null,replay:t.querySelector(".audio-replay audio")?.getAttribute("src")??"",stop:a,uploaded:l.length-u,blob:u}}function ym(s){if(!s)return!1;for(let e of Tr(s,6)){let t=e.memoizedProps;if(t&&typeof t=="object"&&typeof t.isRecording=="boolean")return t.isRecording}if(s.querySelector('svg rect[fill="currentColor"]'))return!0;for(let e of s.querySelectorAll("svg circle[stroke-dasharray]")){let t=e.getAttribute("stroke-dashoffset");if(!((t===null?null:Number.parseFloat(t))===0&&!!e.closest("svg")?.querySelector("path")))return!0}return!1}function Uo(s){return s.closest(".oral-study-sentence, .oral-paragraph-container, .question-video-dub-pc .question-common-abs-reply > .item")??s.closest(".record-button-group")??s.parentElement??s}function wm(s){for(let e of Tr(s,12)){let t=e.memoizedProps?.point,{start:n,end:r}=t??{};if(typeof n=="number"&&typeof r=="number"&&Number.isFinite(n)&&Number.isFinite(r)&&n>=0&&r>n)return{start:n,end:r}}return null}async function xm(s,e={}){let t=qr(e.log,e.logger),n=tr(e),r=s.element;if(!r)return"failed";let i=qo(r,Zs,n);if(!i.length)return"failed";let o=ei(s),a=[];if(o.length)for(let[S,C]of o.entries()){let T=Number(C.row_index),L=Number.isInteger(T)&&T>=0&&T<i.length?i[T]:i[S];L&&a.push({button:L,item:C})}else for(let[S,C]of i.entries())a.push({button:C,item:{}});if(!a.length)return"failed";if(o.length&&a.length!==o.length)return t("   录音条目与录音按钮数量不匹配，保留未完成"),"failed";let l=Array.isArray(e.officialScripts)?e.officialScripts:[],u=s.speaking_intent,c=r.matches(".question-video-dub-pc")?r:r.querySelector(".question-video-dub-pc"),d=c?.querySelector("video"),p=d?.currentSrc||d?.src,h,f=Ns(s),g=a.map(({button:S})=>Kt(a.length===1?r:Uo(S),s.directions??"")),m=(S="")=>({mediaUrl:"",spokenText:S,sourceLabel:"AI 写稿",needsBlankAi:!1,needsFreeScript:!0,template:"",context:"",wordBank:""}),_=a.map((S,C)=>{if(u==="answer")return m();let T=Uo(S.button),L=String(S.item.text??S.item.prompt??"").trim(),P=String(S.item.context??""),A=String(S.item.word_bank??""),M=c?Zu(T.querySelector(".audio-origin")):String(S.item.url??"")||Zu(T)||Er(S.button,T);if(M)return{mediaUrl:M,spokenText:"",sourceLabel:"原声",needsBlankAi:!1,needsFreeScript:!1,template:L,context:P,wordBank:A};let N=je(L),B=N.match(/[A-Za-z]{2,}/g)??[],W=!f&&!Me(L)&&B.length>0,ae=String(l[C]??"").trim();if(ae){let H=vr(L,ae),de=je(Ht(ae)),ue=de.match(/[A-Za-z]{2,}/g)??[],V=W&&B.length>=8&&ue.length<Math.ceil(B.length*.6),Y=f&&!Me(N)&&B.length>=3&&ue.length>0&&!N.toLowerCase().includes(de.toLowerCase())&&!B.every(ge=>de.toLowerCase().includes(ge.toLowerCase()));if(!V&&H&&!Me(H))return{mediaUrl:"",spokenText:H,sourceLabel:"官方答案",needsBlankAi:!1,needsOfficialMergeAi:Y,officialPhrase:Y?de:void 0,needsFreeScript:!1,template:L,context:P,wordBank:A}}let X=bo(S.button,T,L);return X&&!Me(X)?{mediaUrl:"",spokenText:X,sourceLabel:"页面参考句",needsBlankAi:!1,needsFreeScript:!1,template:L,context:P,wordBank:A}:Me(L)||f&&L?{mediaUrl:"",spokenText:"",sourceLabel:"AI 补全",needsBlankAi:!0,needsFreeScript:!1,template:L,context:P,wordBank:A}:N?{mediaUrl:"",spokenText:N,sourceLabel:"原文朗读",needsBlankAi:!1,needsFreeScript:!1,template:L,context:P,wordBank:A}:m()});if((u==="unknown"||_.some(S=>S.needsBlankAi||S.needsFreeScript)||s.needs_speech_script===!0&&_.some(S=>!S.mediaUrl&&!S.spokenText))&&(!e.aiClient||e.aiClient.enabled===!1||typeof e.aiClient.ask!="function"))return t("   口语题需要 AI 补全或写稿，但未配置 AI 接口，跳过该任务"),"skipped_no_ai";let x=new Set;if(u==="unknown"){for(let[S,C]of _.entries()){t(`   第 ${S+1} 句指令不明确，使用 AI 判断口语意图`);let T=await Fo(s,a[S].item,e,g[S],!0);if(!T||e.signal?.aborted)return t("   无法确认录音意图，保留未完成"),"failed";if(T.mode==="read"){if(t("   AI 判断：跟读"),e.config?.skip_record_mode==="follow_aloud")x.add(S);else if(!C.mediaUrl&&!C.spokenText)return"failed"}else t("   AI 判断：自主回答"),_[S]=m(T.script)}if(x.size===a.length)return"skipped_record"}else u&&t(`   题型或指令判定：${u==="answer"?"自主回答":"跟读"}`);let y=_.map((S,C)=>({entry:S,index:C})).filter(({entry:S})=>S.needsBlankAi).map(({entry:S,index:C})=>({index:C,template:S.template,context:S.context,wordBank:S.wordBank}));if(y.length){let S=await Ar(s,y,e);for(let[C,T]of S.entries())_[C].spokenText=T,_[C].needsBlankAi=!1}for(let S of _)if(S.needsOfficialMergeAi&&S.officialPhrase&&S.template){let C=await wu(S.template,S.officialPhrase,e);C&&(S.spokenText=C),S.needsOfficialMergeAi=!1}let w=Pn(e),v=new Map,k=new Set,E=e.config?.record_score_threshold??60,I=async S=>{if(e.signal?.aborted)return!1;let C=a[S],T=C.button,L=C.item,P=Uo(T),A=_[S],M=g[S],N=`   第 ${S+1} 句`,B=c?wm(P):null,W=null;if(B&&p){h??=(async()=>{let de=await(e.fetchAudio??Jn)(p);return de?(await sc(n,[de]))[0]:void 0})().catch(()=>{});let H=await h;if(H&&B.end<=H.duration+.05){let de=Math.round(B.start*H.sampleRate),ue=Math.min(H.length,Math.round(B.end*H.sampleRate)),V=en(n);if(V&&ue>de){W=V.ctxOf().createBuffer(H.numberOfChannels,ue-de,H.sampleRate);for(let Y=0;Y<H.numberOfChannels;Y+=1)W.copyToChannel(H.getChannelData(Y).subarray(de,ue),Y)}}}if(!W&&A.needsBlankAi)return t(`${N}口语填空补全失败，跳过该句`),!1;if(!W&&A.needsFreeScript&&!A.spokenText){if(u==="read")return t(`${N}跟读缺少样音和台词，保留未完成`),!1;let H=await Fo(s,L,e,M,!1);if(!H?.script||e.signal?.aborted)return t(`${N}口语稿生成失败，跳过该句`),!1;A.spokenText=H.script}let ae=!W&&A.mediaUrl?await(e.fetchAudio??Jn)(A.mediaUrl):v.get(S),X=2;for(let H=0;H<X;H+=1){let de=H===0?Ho:nm;if(e.signal?.aborted)return!1;if(!W&&!ae&&!A.mediaUrl){if(!e.synthesizer?.synthesize)return t("   TTS 已关闭，跳过该题"),!1;if(ae=await Wo(A.spokenText,e),!ae||e.signal?.aborted)return t(`${N} TTS 合成失败，跳过该题`),!1;v.set(S,ae)}let ue=Ur(P),V=null;try{let Y;if(W){t(`${N}使用视频原声，时长 ${W.duration.toFixed(1)} 秒`);let ce=en(n);if(!ce)return!1;ce.buf=W,ce.pad=de,ce.maxDur=0,ce.srcDur=W.duration,ce.dur=Y=W.duration+de,ce.arm(!0)}else if(ae){let ce=A.needsFreeScript&&M?Math.max(1,Math.min(Ku,M-de-1)):Ku,ir=await Hr(n,ae,de,A.mediaUrl?0:ce);if(!ir.ok)return!1;Y=ir.dur??0;let or=ir.srcDur??Y-de,ar=A.mediaUrl?"原声":`${A.sourceLabel} + TTS（${A.spokenText.split(/\s+/).length} 词）`;t(`${N}来源：${ar}，音频 ${or.toFixed(1)} 秒${M?`，录音上限 ${M} 秒`:""}`),!A.mediaUrl&&or>ce&&t(`${N}音频超长，仅录制前 ${ce.toFixed(1)} 秒`)}else return t(`${N}缺少音频，跳过该句`),!1;if(e.signal?.aborted)return!1;U(T,n);let ge=ue.score===null||Ur(P).score===null;await w(Math.max(0,Y+1)*1e3);let ie=Ur(P);ie.score===null&&(ge=!0),ie.stop&&(U(T,n)||se(T,n));let pe=e.recordFinishTimeoutMs??De(Y*1.2,30,120)*1e3,Ee=Vr(e),Ae;if(await Vo(e,()=>{let ce=Ur(P);return ce.score!==null?ge||ce.score!==ue.score||!!(ce.replay&&ce.replay!==ue.replay):(ge=!0,ce.uploaded<=ue.uploaded&&ce.blob<=ue.blob?!1:(Ae??=Ee(),Ee()-Ae>=Math.min(pe,1500)))},pe,500)||Ae!==void 0&&!e.signal?.aborted){if(V=Ur(P).score,V===null)return t(`${N}已检测到新录音，页面未显示评分`),!0;if(t(`${N}课程评分：${V} 分`),V>=E)return!0}}catch{if(e.signal?.aborted)return!1}finally{Rn(n)}if(e.signal?.aborted)return!1;if(V!==null&&!c&&!f&&!T.closest(".dialog-follow-question-wrapper")){if(k.has(S))return!1;if(k.add(S),X=H+2,u==="read"||!e.aiClient?.ask||e.aiClient.enabled===!1)t(`${N}低分，保留原策略并调整录音时序`);else{t(`${N}低分，复核${A.sourceLabel}是否符合题目要求`);let Y=await Fo(s,L,e,M,u!=="answer",V);if(!Y||e.signal?.aborted)return t(`${N}无法确认录音意图，保留未完成`),!1;if(Y.mode==="answer")A=m(Y.script),v.delete(S),ae=void 0,t(`${N}复核为自主回答，使用新回答稿`);else{if(A.needsFreeScript)return t(`${N}两次判断冲突，保留未完成`),!1;t(`${N}复核为跟读，保留原音频`)}}}t(`${N}${V===null?"未获得新评分或录音":"录音未通过"}（pad=${de}s），${H+1<X?"用 1.3s 重试":"本轮结束"}`)}return!1},O=new Array(a.length).fill(!1);try{for(let C=0;C<a.length;C+=1){if(e.signal?.aborted)return"failed";O[C]=x.has(C)||await I(C)}let S=O.map((C,T)=>C?-1:T).filter(C=>C>=0&&!k.has(C));if(S.length){t(`   有 ${S.length} 条没有录制结果，补录: ${S.map(C=>C+1).join(",")}`);for(let C of S){if(e.signal?.aborted)return"failed";O[C]=await I(C)}}}finally{Rn(n)}return O.every(Boolean)?x.size?"skipped_record":"done":"failed"}async function ic(s,e={}){let t=e.config??{};return bn(s,t.skip_record_mode??"off")?((e.log??(()=>{}))("   命中 skip_record_mode，跳过录音题"),"skipped_record"):om(s)?await mm(s,e)?"done":"failed":lm(s)?await _m(s,e)?"done":"failed":am(s)?await bm(s,e)?"done":"failed":xm(s,e)}var oc=/正确率未达到|正确率不足|正确率未达|未达到\s*60\s*%|未达到60%/,Sm='.ant-message-notice-content, .ant-message-notice, .ant-modal-confirm, [class*="toast"], [role="alert"]',km=['[class*="i-record_record-wave-wrapper"]','[class*="result_re-record-wrapper"]','[class*="i-oral-reply_oral-base-re-record-wrapper"]',".record-icon.button-record",".button-record"],vm=['[class*="answer_sample-audio-wrapper"] audio','[class*="q-oral-vocabulary-content_media"] audio'],Go=['[class*="selectTrigger"]','[class*="digEmptySelectView"]','[role="combobox"]','[class*="select"]',"select"],ac=['[class*="digEmptySelectView_dropdownContent"]','[class*="digEmptySelectView_dropdown"]','[role="listbox"]','[class*="dropdown"]'],zo=['[class*="optionItem"]','[role="option"]','[class*="option"]',"li"];function Oe(s){return s?R(Q(s)||s.textContent||""):""}function ne(s,e){return String(s?.getAttribute(e)??"").trim()}function ht(s,e,t){try{return[...s.querySelectorAll(e)].filter(n=>F(n,t))}catch{return[]}}function ti(s,e,t){if(!s)return null;for(let n of e)for(let r of ht(s,n,t))return r;return null}function Tm(s,e){return ht(s,'input:not([type="hidden"]), textarea',e).filter(t=>t.tagName==="INPUT"||t.tagName==="TEXTAREA")}function Wr(s){if(ne(s,"aria-checked")==="true"||ne(s,"aria-selected")==="true")return!0;let e=`${s.getAttribute("class")??""} ${s.firstElementChild?.getAttribute("class")??""}`;return/\b(?:selected|checked|is-selected|is-checked)\b/i.test(e)&&!/unselected|deselected|not_selected|unchecked/i.test(e)}function ni(s){if(ne(s,"aria-checked")==="true"||Wr(s))return!0;let e=s.closest("li");if(!e)return!1;let t=e.getAttribute("class")??"";return/ant-rate-star-full|rc-rate-star-full|star-full/i.test(t)&&!/star-zero/i.test(t)}function Em(s,e,t){let n=String(s??"").trim(),r=/^\d+\s*[.)）、:：]\s*(.+)$/.exec(n);if(!r)return n;let i=r[1].trim();if(!i)return n;if(/^\d+$/.test(i)||e.some(l=>l.toUpperCase()===i.toUpperCase()))return i;let o=i.toLowerCase().replace(/\s+/g," ");return(t.options??[]).some(l=>{let u=String(l.text??"").trim().toLowerCase().replace(/\s+/g," ");return!!u&&(u===o||u.includes(o)||o.includes(u))})?i:n}function Am(s,e){let t=String(s??"").trim().toLowerCase().replace(/\s+/g," ");if(!t)return[];let n=[];for(let r of e.options??[]){let i=String(r.text??"").trim().toLowerCase().replace(/\s+/g," ");i&&(i===t||i.includes(t)||t.includes(i))&&n.push(String(r.letter).toUpperCase())}return[...new Set(n)]}function lc(s){if(s.tagName==="INPUT"||s.tagName==="TEXTAREA")return s;let e=s.querySelector('input:not([type="hidden"]), textarea');if(e)return e;let t=s.nextElementSibling;for(let n=0;t&&n<2;n+=1){if(t.tagName==="INPUT"||t.tagName==="TEXTAREA")return t;let r=t.querySelector('input:not([type="hidden"]), textarea');if(r)return r;t=t.nextElementSibling}return null}function Cm(s){if(s.tagName==="SELECT"||s.matches('[class*="select"], [class*="combobox"], [class*="digEmptySelectView"], [role="combobox"]'))return null;for(let e of[s,...s.querySelectorAll("input, textarea")]){if(e.tagName!=="INPUT"&&e.tagName!=="TEXTAREA")continue;let t=e;if(String(t.type??"").toLowerCase()!=="hidden"&&!(t.disabled||t.readOnly)&&!e.closest('[class*="selectTrigger"], [class*="digEmptySelectView"], [role="combobox"], [class*="select"]'))return t}return null}function zr(s,e){if(!s.length)return[];let t=s.map(u=>Math.max(1,me(u)||1)),n=t.reduce((u,c)=>u+c,0);if(s.length===1){let u=s[0],c=K(u);if(c==="TEXT")return[[u,rt(e)]];if(c==="FILL_IN"||c==="BANKED_CLOZE"||c==="LISTENING_FILL_IN"){let d=t[0],p=$e(e,d).map(f=>String(f??"").trim());if(!p.length||!p.some(Boolean))return[[u,String(e??"").trim()]];let h=$i(u.text??"",p);return[[u,h.map((f,g)=>f?`${g+1}.${f}`:"").filter(Boolean).join(" ")]]}return[[u,String(e??"").trim()]]}let r=pr(e),i=[];for(let u=1;u<=n;u+=1)i.push(String(r.get(u)??"").trim());let o=i;if(o.some(u=>!u)&&(o=$e(e,n).map(u=>String(u??"").trim())),o.some(u=>!u)){let u=String(e??"").split(/\r?\n/).map(c=>rt(c)).filter(Boolean);u.length>=n&&(o=u.slice(0,n))}let a=[],l=0;for(let u=0;u<s.length;u+=1){let c=s[u],d=t[u],p=o.slice(l,l+d);l+=d;let h=$i(c.text,p),f=K(c);if(f==="TEXT"){a.push([c,rt(p.join(" "))]);continue}if(d===1&&(f==="SINGLE_CHOICE"||f==="MULTIPLE_CHOICE"||f==="TRUE_FALSE"||c.is_evaluation===!0)){a.push([c,String(p[0]??"").trim()]);continue}a.push([c,h.map((m,_)=>`${_+1}.${m}`).join(" ")])}return a}function ii(s,e){let t=e??s?.document??null;try{let n=Ot().pageWindow();if(n&&(!t||n.document===t))return n}catch{}return t?.defaultView??s??null}function Mm(s,e){let t=new Set;for(let r of[ii(s,e),e?.defaultView??null,s??null,typeof window<"u"?window:null]){let i=r?.Element;i?.prototype&&t.add(i.prototype)}if(!t.size&&typeof Element<"u"&&Element.prototype&&t.add(Element.prototype),!t.size)return()=>{};let n=[];for(let r of t){let i={proto:r,set:r.setPointerCapture,release:r.releasePointerCapture,has:r.hasPointerCapture};try{Object.defineProperty(r,"setPointerCapture",{configurable:!0,value:()=>{}}),Object.defineProperty(r,"releasePointerCapture",{configurable:!0,value:()=>{}}),Object.defineProperty(r,"hasPointerCapture",{configurable:!0,value:()=>!0}),n.push(i)}catch{}}return()=>{for(let{proto:r,set:i,release:o,has:a}of n)try{i===void 0?delete r.setPointerCapture:Object.defineProperty(r,"setPointerCapture",{configurable:!0,value:i}),o===void 0?delete r.releasePointerCapture:Object.defineProperty(r,"releasePointerCapture",{configurable:!0,value:o}),a===void 0?delete r.hasPointerCapture:Object.defineProperty(r,"hasPointerCapture",{configurable:!0,value:a})}catch{}}}function cc(s,e,t,n){if(!s)return null;if(n)try{return new s(e,{...t,view:n})}catch{}try{return new s(e,t)}catch{return null}}function tn(s,e,t,n,r){let i=s.ownerDocument??null,o=ii(e,i),a=o?.MouseEvent??e?.MouseEvent??(typeof MouseEvent=="function"?MouseEvent:null),l=cc(a,t,{bubbles:!0,cancelable:!0,composed:!0,clientX:n.x,clientY:n.y,button:0,buttons:r},o);if(l)try{s.dispatchEvent(l)}catch{}}function ri(s,e,t,n,r){let i=s.ownerDocument??null,o=ii(e,i),a=o?.PointerEvent??e?.PointerEvent??(typeof PointerEvent=="function"?PointerEvent:null),l=cc(a,t,{bubbles:!0,cancelable:!0,composed:!0,clientX:n.x,clientY:n.y,button:0,buttons:r,pointerId:1,pointerType:"mouse",isPrimary:!0},o);if(l)try{s.dispatchEvent(l)}catch{}}function Gr(s){try{let e=s.getBoundingClientRect();return{x:e.left+e.width/2,y:e.top+e.height/2}}catch{return{x:0,y:0}}}function uc(s,e){let t=Gr(s);if(!e)return t;let n=s.ownerDocument.elementFromPoint?.(t.x,t.y);if(t.x>=0&&t.x<e.innerWidth&&t.y>=0&&t.y<e.innerHeight&&(n===void 0||s.contains(n)))return t;try{s.scrollIntoView?.({block:"center",inline:"nearest",behavior:"instant"})}catch{}return Gr(s)}function si(s){return[...s.querySelectorAll(".react-flow__edge")].map(e=>{let t=ne(e,"data-source"),n=ne(e,"data-target");if(t&&n)return[t,n];let r=/^Edge from (.+) to (.+)$/.exec(ne(e,"aria-label"));return r?[r[1],r[2]]:null})}function Im(s){return s.sleepFn??(e=>e>0?oe(e,s.signal):Promise.resolve())}var Ln=class{log;win;signal;last_rejection="";_doc;_sleep;_now;_fetchAudio;_synthesizer;_dropdownTimeout;_submitTimeout;_recordTimeout;_samplePlaySeconds;_vocabRecordEnabled;constructor(e={}){let t=e.logger;e.log?this.log=e.log:typeof t=="function"?this.log=t:t&&typeof t.log=="function"?this.log=n=>t.log(n):this.log=()=>{},this.win=e.win??null,this.signal=e.signal,this._doc=ee(e.doc,e.win),this._sleep=Im(e),this._now=e.now??(()=>Date.now()),this._fetchAudio=e.fetchAudio??(n=>Jn(n)),this._synthesizer=e.synthesizer??null,this._dropdownTimeout=Math.max(50,e.dropdownTimeoutMs??5e3),this._submitTimeout=Math.max(100,e.submitTimeoutMs??2e4),this._recordTimeout=Math.max(100,e.recordTimeoutMs??12e4),this._samplePlaySeconds=Math.max(0,e.samplePlaySeconds??3),this._vocabRecordEnabled=e.config?.vocab_record_enabled!==!1}async _waitUntil(e,t,n=100,r){let i=this._now(),o=0;for(;;){if(o+=1,(r??this.signal)?.aborted)return!1;if(e())return!0;if(o>1e4||this._now()-i>=t)return!1;try{await this._sleep(n)}catch{return!1}}}async revealGroup(e){let t=this.win??e.ownerDocument.defaultView??null,n=[];for(let i=e;i;i=i.parentElement){for(let o of i.querySelectorAll('[data-lexical-node-type="collapsible-content"]'))n.push(o);i.matches('[data-lexical-node-type="collapsible-content"]')&&n.push(i)}let r=0;for(let i of new Set(n)){if(!(i.hasAttribute("hidden")||/none|hidden/i.test(i.style?.display??"")||/hidden/i.test(i.style?.contentVisibility??"")||!F(i,t)))continue;let a=i.previousElementSibling?.querySelector('[data-lexical-node-type="collapsible-head"], summary')??i.previousElementSibling??i.parentElement?.querySelector('[data-lexical-node-type="collapsible-head"], summary');a&&(U(a,t),await this._waitUntil(()=>F(i,t),1200,100)&&(r+=1))}return r}_resolveDropdownTrigger(e){return e.tagName==="SELECT"||e.matches(Go.join(", "))?e:ti(e,Go,this.win)??e}_dropdownTriggers(e){let t=[...e.querySelectorAll("[data-dig-empty-id]")].filter(i=>!i.closest("[data-dig-empty-id] [data-dig-empty-id]")),n=[],r=new Set;for(let i of t){let o=this._resolveDropdownTrigger(i);r.has(o)||(r.add(o),n.push(o))}if(n.length)return n;for(let i of ht(e,Go.join(", "),this.win))r.has(i)||(r.add(i),n.push(i));return n}_findPopup(e){let t=e.ownerDocument;for(let r of ac)for(let i of ht(t,r,this.win))if(ht(i,zo.join(", "),this.win).length)return i;return e.querySelector(ac.join(", "))??null}_popupOptions(e){let t=ht(e,zo.join(", "),this.win),n=[],r=new Set;for(let i of t){if(t.some(l=>l!==i&&i.contains(l)))continue;let o=Oe(i);if(!o||Ke(o))continue;let a=Se(o);if(!r.has(a)&&(r.add(a),n.push(o),n.length>=20))break}return n}async peekDropdownOptions(e){let t=this._dropdownTriggers(e),n=[];for(let r of t){if(this.signal?.aborted)break;if(r.tagName==="SELECT"){n.push([...r.options].map(o=>R(o.textContent??"")).filter(o=>o&&!Ke(o)).slice(0,20));continue}U(r,this.win);let i=await this._waitUntil(()=>this._findPopup(r)!==null,this._dropdownTimeout,100)?this._findPopup(r):null;n.push(i?this._popupOptions(i):[]);try{r.ownerDocument.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:!0}))}catch{}U(r,this.win)}return n}async executeGroup(e,t,n,r={}){if(!t.length)return!0;await this.revealGroup(e.element);let i;if(typeof n=="string")i=zr(t,n);else if(n.length===t.length)i=t.map((o,a)=>[o,String(n[a]??"")]);else if(n.length===1&&t.length>1)i=zr(t,String(n[0]??""));else return!1;if(e.kind==="record")return this._executeRecordGroup(e,i,r.signal);for(let[o,a]of i){if(this.signal?.aborted||r.signal?.aborted)return!1;if(!await this._executeQuestion(e,o,a,r))return this.log(`  v3 题组作答失败：${o.text.slice(0,80)}`),!1}return!0}async _executeQuestion(e,t,n,r){switch(e.kind){case"choice":return this._answerChoice(t,n,r.signal);case"true_false":return this._answerTrueFalse(t,n,r.signal);case"fill":return this._answerFill(t,n,r.signal);case"dropdown":return this._answerDropdown(t,n,r.signal);case"text":return this._answerText(t,n,r.signal);case"sorting":return this._answerSorting(t,n,r.signal);case"link_match":return this.answerLinkMatch(t,n,r.signal);default:return!1}}_optionLetters(e){return(e.options??[]).map((t,n)=>String(t.letter||String.fromCharCode(65+n)).toUpperCase())}async _answerChoice(e,t,n){let r=e.options??[];if(!r.length)return!1;let i=this._optionLetters(e),o=e.is_evaluation===!0,a=o?Em(t,i,e):String(t??""),l=Ut(a,i);if(l.length||(l=hr(a,e)),!l.length){let p=String(a??"").trim().toUpperCase();if(/^\d+$/.test(p)){let h=Number(p)-1;h>=0&&h<i.length&&(l=[i[h]])}else{let h=i.find(f=>p===f);h&&(l=[h])}}if(!l.length&&o&&(l=Am(a,e)),!l.length)return!1;let u=K(e)==="MULTIPLE_CHOICE";if(!u&&l.length!==1)return!1;if(e.is_evaluation||r.some(p=>ne(p.element,"role")==="radio")){let p=r.findIndex(_=>_.letter===l[0]),f=(p>=0?r[p]:void 0)?.element;if(!f)return!1;let g=r.map(_=>!!_.element&&ni(_.element));if(g[p]&&(p===r.length-1||!g[p+1]))return!0;try{U(f,this.win)}catch{}if(await this._waitUntil(()=>ni(f),300,50,n))return!0;let m=f.querySelector(".ant-rate-star-second, .rc-rate-star-second");return ni(f)?!0:(se(m??f,this.win),this._waitUntil(()=>ni(f),1200,50,n))}if(!u){let h=r.find(f=>f.letter===l[0])?.element;return h?(Wr(h)||U(h,this.win),!0):!1}let c=new Set(l),d=0;for(let p of r){if(n?.aborted)return!1;let h=c.has(p.letter),f=p.element;f&&Wr(f)!==h&&U(f,this.win)&&(d+=1)}return d>0||r.every(p=>!!p.element&&Wr(p.element)===c.has(p.letter))}_answerTrueFalse(e,t,n){let r=_n(t);if(!r)return!1;let i=e.options??[],o=i.find(a=>a.letter===r)??i.find(a=>{let l=a.text.toUpperCase();return r==="T"?/^(TRUE|T|正确|对)$/.test(l):/^(FALSE|F|错误|错)$/.test(l)});if(!o?.element){let a=e.element;if(!a)return!1;let u=[...a.querySelectorAll('[data-option-value], [class*="answer_option"]')].find(c=>{let d=Oe(c).toUpperCase();return r==="T"?/^(TRUE|T|正确|对)$/.test(d)||ne(c,"data-option-value").toUpperCase()==="T":/^(FALSE|F|错误|错)$/.test(d)||ne(c,"data-option-value").toUpperCase()==="F"});return u?(U(u,this.win),!0):!1}return Wr(o.element)||U(o.element,this.win)||se(o.element,this.win),!0}_answerFill(e,t,n){let r=e.banked_blanks??[],i=Math.max(r.length,me(e));if(!i)return!1;let o=$e(t,i).map(l=>R(l));if(o.length!==i||o.some(l=>!l))return!1;let a=(e.inputs??[]).map(l=>l&&typeof l=="object"&&l.nodeType===1?lc(l):null);if(a.length!==i||a.some(l=>!l))return!1;for(let l=0;l<a.length;l+=1)if(n?.aborted||!$t(a[l],o[l],this.win))return!1;return!0}_answerText(e,t,n){let i=(e.inputs??[]).filter(c=>!!c&&typeof c=="object"&&c.nodeType===1).map(c=>lc(c)).filter(c=>!!c&&ne(c,"placeholder")!=="请输入"),o=i.length?i:Tm(e.element,this.win).filter(c=>ne(c,"placeholder")!=="请输入");if(!o.length)return!1;let a=o.length,l=Ge(t,e.number),u;if(a===1?u=[l||rt(t)]:(u=$e(l||t,a).map(d=>rt(d)),u.some(d=>!d.trim())&&(u=$e(t,a).map(d=>rt(d)))),u.length!==a||u.some(c=>!c.trim()))return!1;for(let c=0;c<o.length;c+=1)if(n?.aborted||!$t(o[c],u[c],this.win))return!1;return!0}_answeredTriggerText(e){let t=e.querySelector('[class*="selection-item"], [class*="digEmptySelectView_content"], [class*="selectValue"], .user-answer-text');if(t)return Oe(t);if(e.tagName==="SELECT"){let n=e;return R(n.options?.[n.selectedIndex]?.textContent??"")}return Oe(e)}_elementImageTokens(e){let t=[],n=new Set;for(let r of e.querySelectorAll("img"))for(let i of[String(r.getAttribute("src")??"").trim(),String(r.src??"").trim()])!i||n.has(i)||(n.add(i),t.push(i));return t}_optionIdentityTokens(e){let t=["data-option-value","data-value","data-option-id","data-key","aria-label","title"],n=[],r=new Set,i=a=>{let l=Se(a);!l||Ke(l)||r.has(l)||(r.add(l),n.push(l))},o=[e,...e.querySelectorAll('img, [class*="selection-item"], [class*="digEmptySelectView_content"], [class*="selectValue"], .user-answer-text')];for(let a of o){for(let l of t)i(ne(a,l));a.tagName==="IMG"&&i(ne(a,"alt"))}return n}_svgSignatures(e){let t=[],n=new Set;for(let r of e.querySelectorAll("svg")){let i=r.querySelector("use"),a=String(i?.getAttribute("href")??i?.getAttribute("xlink:href")??"").trim()||String(r.outerHTML??"").replace(/\s+/g,"");!a||n.has(a)||(n.add(a),t.push(a))}return t}async _answerDropdown(e,t,n){let r=(e.inputs??[]).filter(l=>!!l&&typeof l=="object"&&l.nodeType===1),i=r.length?r.map(l=>this._resolveDropdownTrigger(l)):this._dropdownTriggers(e.element),o=me(e)||i.length,a=$e(t,o).map(l=>R(l));if(!i.length||i.length!==o||a.length!==o||a.some(l=>!l))return!1;for(let l=0;l<i.length;l+=1){if(n?.aborted)return!1;let u=i[l],c=(e.banked_blanks??[])[l]?.options??[],d=this._resolveChoice(a[l],c);if(!d)return!1;if(u.tagName==="SELECT"){if(!this._selectNative(u,d))return!1;continue}let p=this._answeredTriggerText(u);if(!Ke(p)&&Se(p)===Se(d))continue;let h=u.querySelector('.ant-dropdown-trigger, .ant-select-selector, [role="combobox"]')??u;U(h,this.win);let g=await this._waitUntil(()=>this._findPopup(u)!==null,this._dropdownTimeout,100,n)?this._findPopup(u):null,m=!1;if(g){let b=ht(g,zo.join(", "),this.win),x=Se(d),y=b.find(w=>x&&Se(Oe(w))===x)??(/^[A-Za-z]$/.test(d)?b.filter(w=>{let v=Oe(w);return!v||!Ke(v)})[d.toUpperCase().charCodeAt(0)-65]??null:null)??b.find(w=>{let v=Se(Oe(w));return!!(v&&x&&(v.includes(x)||x.includes(v)))});if(y){let w=Se(Oe(y)),v=this._elementImageTokens(y),k=this._optionIdentityTokens(y),E=this._svgSignatures(y),I=v.length>0||!w&&!!y.querySelector("img, svg, canvas");if(m=I,U(y,this.win),await this._waitUntil(()=>{let S=this._answeredTriggerText(u),C=Se(S);if(!I)return!!(x&&(C===x||!Ke(S)&&C.includes(x)));if(w&&(C===w||!Ke(S)&&C.includes(w))||!w&&x&&C===x)return!0;if(v.length>0){let T=this._elementImageTokens(u);if(T.length>0)return v.some(L=>T.includes(L));if(k.length>0){let L=this._optionIdentityTokens(u);return k.some(P=>L.includes(P))}return!1}if(k.length>0){let T=this._optionIdentityTokens(u);if(k.some(L=>T.includes(L)))return!0}if(E.length>0){let T=this._svgSignatures(u);if(E.some(L=>T.includes(L)))return!0}return!1},1200,50,n))continue}}if(m)return this.log(`  下拉空 ${l+1} 媒体选项未能确认与目标一致`),!1;let _=Cm(u);if(_&&$t(_,d,this.win)){this.log(`  下拉空 ${l+1} 无弹层，直接写入输入框`);continue}if(this._callReactOnChange(u,d)){if(await this._waitUntil(()=>!Ke(this._answeredTriggerText(u)),Math.min(800,this._dropdownTimeout),50,n)){this.log(`  下拉空 ${l+1} 通过 React onChange 同步`);continue}this.log(`  下拉空 ${l+1} React onChange 未改变占位文本`)}return this.log(`  下拉空 ${l+1} 未能确认选中`),!1}return!0}_resolveChoice(e,t){let n=String(e??"").trim(),r=t.map(u=>String(u));if(!r.length)return n;let i=r.find(u=>u===n);if(i)return i;let o=Se(n),a=r.find(u=>Se(u)===o);if(a)return a;let l=/^([A-Za-z])(?:[.、:：)）]\s*(.*))?$/.exec(n);if(l){let u=String(l[2]??"").trim();if(u){let d=Se(u),p=r.find(h=>Se(h)===d);if(p)return p}let c=l[1].toUpperCase().charCodeAt(0)-65;if(c>=0&&c<r.length)return r[c]}return n}_selectNative(e,t){let n=e,r=[...n.options??[]].find(i=>Se(i.textContent??"")===Se(t));return r?(n.value=r.value,e.dispatchEvent(new Event("input",{bubbles:!0})),e.dispatchEvent(new Event("change",{bubbles:!0})),!Ke(this._answeredTriggerText(e))):!1}_callReactOnChange(e,t){let n=e,r=null;for(let o of Object.keys(n))if(o.startsWith("__reactFiber$")||o.startsWith("__reactInternalInstance$")){r=n[o];break}let i=0;for(;r&&i<12;){let a=r.memoizedProps?.onChange;if(typeof a=="function")try{return a({target:{value:t},currentTarget:{value:t}}),!0}catch{try{return a(t),!0}catch{return!1}}r=r.return??null,i+=1}return!1}_sortRows(e){let t=e.sort_rows?.map(r=>r.element)??[];return[...t.length?t:ht(e.element,"[data-optionid][data-index]",this.win)].sort((r,i)=>Number(ne(r,"data-index"))-Number(ne(i,"data-index")))}async _answerSorting(e,t,n){let r=this._sortRows(e);if(r.length<2)return!1;let i=(e.options??[]).map((f,g)=>String(f.letter||String.fromCharCode(65+g)).toUpperCase()),o=Un(t,i);if(!o.length)return!1;let a=new Map;r.forEach((f,g)=>a.set(i[g],ne(f,"data-optionid")));let l=o.map(f=>a.get(f)??"");if(l.some(f=>!f))return!1;let u=e.element.ownerDocument,c=this.win??u.defaultView??null;for(let f=0;f<l.length;f+=1){if(n?.aborted)return!1;let g=this._sortRows(e);if(ne(g[f],"data-optionid")===l[f])continue;let m=g.findIndex(k=>ne(k,"data-optionid")===l[f]);if(m<0)return!1;let _=g[m],b=g[f],x=_.querySelector('[class*="q-drag_dragBox"]')??_.querySelector('[class*="drag"]')??_,y=Gr(x),w=Gr(b);tn(x,c,"mousedown",y,1);for(let k=1;k<=12;k+=1){let E=k/12,I={x:y.x+(w.x-y.x)*E,y:y.y+(w.y-y.y)*E};tn(u,c,"mousemove",I,1),tn(b,c,"mousemove",I,1)}tn(b,c,"mouseup",w,0);let v=_.parentElement;v&&v.insertBefore(_,b),_.setAttribute("data-index",String(f)),b.setAttribute("data-index",String(m)),await this._sleep(20)}let h=this._sortRows(e).map(f=>ne(f,"data-optionid")).join("|")===l.join("|");return h||this.log("  v3 排序未能确认最终顺序"),h}_reactFlowNodes(e,t){return ht(e,".react-flow__node",this.win).filter(n=>{let r=n.querySelector(".react-flow__handle");return ne(r,"data-handlepos")===t})}async answerLinkMatch(e,t,n){let r=e.element;if(!r)return!1;try{r.scrollIntoView?.({block:"center",inline:"nearest"})}catch{}let i=this._reactFlowNodes(r,"right"),o=this._reactFlowNodes(r,"left");if(!i.length||!o.length)return!1;let a=Hn(t,i.length,o.length);if(!a.length)return!1;let l=r.ownerDocument,u=ii(this.win,l),c=Mm(u,l),d=[];try{for(let[h,f]of a){if((n??this.signal)?.aborted)return!1;let g=i[h],m=o[f.charCodeAt(0)-65];if(!g||!m)return!1;let _=g.querySelector('.react-flow__handle-right, .react-flow__handle[data-handlepos="right"]')??g.querySelector(".react-flow__handle")??g,b=m.querySelector('.react-flow__handle-left, .react-flow__handle[data-handlepos="left"]')??m.querySelector(".react-flow__handle")??m,x=ne(g,"data-id")||ne(_,"data-nodeid"),y=ne(m,"data-id")||ne(b,"data-nodeid"),w=O=>O.some(S=>S?.[0]===x&&S[1]===y),v=si(r);if(w(v)){d.push(w);continue}let k=O=>x&&y?O.filter(S=>S===null).length:O.length,E=k(v),I=!1;for(let O=0;O<2;O+=1){let S=O>0;if(S&&await this._sleep(250),(n??this.signal)?.aborted)return!1;let C=uc(_,u),T=Gr(b);S&&ri(_,u,"pointerdown",C,1),tn(_,u,"mousedown",C,1);for(let P=1;P<=12;P+=1){let A=P/12,M={x:C.x+(T.x-C.x)*A,y:C.y+(T.y-C.y)*A};S&&ri(l,u,"pointermove",M,1),tn(_,u,"mousemove",M,1)}let L=uc(b,u);if(S&&ri(b,u,"pointermove",L,1),tn(b,u,"mousemove",L,1),S&&ri(b,u,"pointerup",L,0),tn(b,u,"mouseup",L,0),I=await this._waitUntil(()=>{let P=si(r);return w(P)||k(P)>E},1500,50,n),I)break}if(!I)return this.log("  v3 连线未确认目标配对"),!1;w(si(r))&&d.push(w)}let p=si(r);return p.length>=i.length&&d.every(h=>h(p))}finally{c()}}_sampleAudioUrls(e){let t=[];for(let n of vm)for(let r of e.querySelectorAll(n)){let i=ne(r,"src");i&&!t.includes(i)&&t.push(i)}return t}_prepSeconds(e,t){if(typeof t.prep_seconds=="number"&&t.prep_seconds>0)return t.prep_seconds;let n=Oe(e.querySelector('[class*="i-record-count-down_title-wrapper"]')),r=/准备时长\s*(\d{2})\s*:\s*(\d{2})/.exec(n);return r?Number(r[1])*60+Number(r[2]):0}_recordButton(e){return e?ti(e,km,this.win)??ti(e,["button"],this.win):null}_recordGroupSignature(e){let t=ne(e,"data-ipublish-question-group-type"),n=e.id||ne(e,"data-group-id"),r=[...e.querySelectorAll("[data-question-id]")].filter(i=>!i.hasAttribute("data-option-value")).map(i=>ne(i,"data-question-id")).filter(Boolean);return{type:t,groupId:n,qids:r}}_resolveLiveRecordGroup(e,t,n){if(e.isConnected)return e;let r=ee(this._doc,this.win)??e.ownerDocument;if(!r)return e;let i=[...r.querySelectorAll("[data-ipublish-question-group-type]")];if(n){let o=i.find(a=>[...a.querySelectorAll("[data-question-id]")].some(l=>!l.hasAttribute("data-option-value")&&ne(l,"data-question-id")===n));if(o)return o}if(t?.groupId){let o=i.find(a=>(a.id||ne(a,"data-group-id"))===t.groupId&&(!t.type||ne(a,"data-ipublish-question-group-type")===t.type));if(o)return o}if(t?.qids.length){let o=new Set(t.qids),a=i.find(l=>[...l.querySelectorAll("[data-question-id]")].some(u=>!u.hasAttribute("data-option-value")&&o.has(ne(u,"data-question-id"))));if(a)return a}return e}_resolveLiveRecordNode(e,t){let n=t.element,r=String(t.question_id??(n?ne(n,"data-question-id"):"")).trim();if(r){let i=[...e.querySelectorAll("[data-question-id]")].find(o=>!o.hasAttribute("data-option-value")&&ne(o,"data-question-id")===r);if(i)return t.element=i,i}return n?.isConnected?n:null}async _playSample(e,t){if(!e.length||this._samplePlaySeconds<=0)return;let n=this._doc??this.win?.document??null;if(!n)return;let r=n.createElement("audio");r.src=e[0];try{r.muted=!0,r.muted=!0;let o=r.play();o&&typeof o.then=="function"&&await o}catch{return}let i=this._now();await this._waitUntil(()=>{let o=Number(r.currentTime??0);return r.ended===!0||o>=this._samplePlaySeconds},Math.max(1e3,this._samplePlaySeconds*2e3),100,t);try{r.pause()}catch{}}async _answerRecord(e,t,n,r,i){let o=String(e.question_id??ne(e.element,"data-question-id")).trim(),a=i??this._recordGroupSignature(t),l=this._resolveLiveRecordGroup(t,a,o),u=this._resolveLiveRecordNode(l,e)??e.element,c=this.win??l.ownerDocument.defaultView??null,d=this._sampleAudioUrls(l),p=(e.record_items??[]).map(k=>String(k.url??"")).filter(Boolean),h=e.speaking_intent==="answer";if(e.speaking_intent==="unknown"||h&&!r?.trim())return!1;let f=h?[]:p.length||e.speaking_intent==="read"?p:d;await this._playSample(f,n);let m=f.length?await this._fetchAudio(f[0]):null,_=!1;if(!m){let k=String(r??"").trim()||String(e.text??"").trim();if(!this._synthesizer)return this.log("  v3 录音题缺少样音且未配置 TTS，无法注入虚拟麦克风"),!1;if(!k)return this.log("  v3 录音题缺少样音且没有可朗读文本，无法合成语音"),!1;try{m=await this._synthesizer.synthesize(k)}catch(E){this.log(`  v3 口语稿语音合成失败：${E instanceof Error?E.message:String(E)}`),m=null}if(!m)return this.log("  v3 口语稿语音合成未返回音频，无法注入虚拟麦克风"),!1;_=!0}l=this._resolveLiveRecordGroup(l,a,o),u=this._resolveLiveRecordNode(l,e)??u;let b=this._prepSeconds(l,e),x=this._recordButton(u);if(!x)return!1;let y=en(c);if(!y)return!1;let w=y.calls,v=new Set([...l.querySelectorAll("audio[src]")].map(k=>ne(k,"src")).filter(k=>/^https?:\/\//i.test(k)&&!d.includes(k)));try{let k=Kt(u??l,"")??Kt(l,e.directions??""),E=h&&k?Math.max(1,Math.min(105,k-1.8)):105,I=await Hr(c,m,b+.8,_?E:0);if(!I.ok)return!1;let O=I.dur??0,S=_?r?`AI 写稿 + TTS（${r.split(/\s+/).length} 词）`:"原文朗读 + TTS":"原声";this.log(`  v3 录音来源：${S}，音频 ${(I.srcDur??O-b-.8).toFixed(1)} 秒${k?`，录音上限 ${k} 秒`:""}`),l=this._resolveLiveRecordGroup(l,a,o),u=this._resolveLiveRecordNode(l,e)??u;let C=(x.isConnected?x:this._recordButton(u))??x;if(U(C,c)||se(C,c),!await this._waitUntil(()=>y.calls>w,(b+15)*1e3,100,n))return!1;await this._sleep(Math.max(0,O+1)*1e3),l=this._resolveLiveRecordGroup(l,a,o),u=this._resolveLiveRecordNode(l,e)??u;let L=this._recordButton(u)??(x.isConnected?x:null);if(!L)return!1;U(L,c)||se(L,c);let P=De(O,30,120)*1e3;return this._waitUntil(()=>(l=this._resolveLiveRecordGroup(l,a,o),[...l.querySelectorAll("audio[src]")].some(A=>{let M=ne(A,"src");return/^https?:\/\//i.test(M)&&!M.startsWith("blob:")&&!d.includes(M)&&!v.has(M)})),Math.min(P,this._recordTimeout),250,n)}finally{Rn(c)}}async _selectRecordQuestion(e,t,n,r){let i=String(t.question_id??ne(t.element,"data-question-id")).trim(),o=r??this._recordGroupSignature(e),a=this._resolveLiveRecordGroup(e,o,i),l=d=>[...d.querySelectorAll("[data-question-id]")].filter(p=>!p.hasAttribute("data-option-value")),u=l(a);if(!u.length)return!0;if(!i)return!1;let c=Math.max(2,u.length+1);for(let d=0;d<c;d+=1){if((n??this.signal)?.aborted)return!1;a=this._resolveLiveRecordGroup(a,o,i),u=l(a),c=Math.max(c,u.length+1);let p=u.findIndex(m=>ne(m,"data-question-id")===i);if(p<0)return!1;let h=u.map((m,_)=>({node:m,index:_})).filter(({node:m})=>F(m,this.win)).map(({index:m})=>m);if(h.includes(p))return t.element=u[p],!0;if(h.length!==1)return!1;let f=h[0]<p?"下一个":"上一个",g=ht(a,'[class*="q-oral-header_handle-btn"]',this.win).find(m=>Oe(m).includes(f)&&!(m.getAttribute("class")??"").toLowerCase().includes("disabled")&&!m.hasAttribute("disabled"));if(!g||!(U(g,this.win)||se(g,this.win)))return!1;await this._sleep(300),await this._waitUntil(()=>{a=this._resolveLiveRecordGroup(a,o,i);let m=l(a).find(_=>ne(_,"data-question-id")===i);return!m||!F(m,this.win)?!1:(t.element=m,!0)},3e3,100,n)}return!1}_isRecordNodeUploaded(e,t){if(!e)return!1;for(let n of e.querySelectorAll("audio[src]")){if(n.closest('[class*="answer_sample-audio-wrapper"], [class*="sample-audio"], [class*="q-oral-vocabulary-content_media"], [data-lexical-node-type="insert-audio"]'))continue;let r=ne(n,"src");if(/^https?:\/\//i.test(r)&&!t.includes(r))return!0}return!1}async _executeRecordGroup(e,t,n){let r=t.map(([l])=>l),i=this._recordGroupSignature(e.element),o=this._sampleAudioUrls(e.element),a=e.type==="vocabulary_group"&&!this._vocabRecordEnabled;a&&this.log("  词汇题已关闭录音：只逐个切换到每个单词，不点击录音按钮");for(let l=0;l<r.length;l+=1){if(n?.aborted||this.signal?.aborted)return!1;let u=r[l],c=String(u.question_id??"").trim();if(e.element=this._resolveLiveRecordGroup(e.element,i,c),!await this._selectRecordQuestion(e.element,u,n,i))return this.log("  无法切换到目标口语小题，不提交"),!1;e.element=this._resolveLiveRecordGroup(e.element,i,c);let d=this._resolveLiveRecordNode(e.element,u);if(this._isRecordNodeUploaded(d,o)){this.log("  本题已有上传录音，保留现有结果");continue}if(a){await this._sleep(300);continue}if(!await this._answerRecord(u,e.element,n,t[l]?.[1],i))return!1}return!0}findSubmitButton(e){let t=ti(e,['[data-ipublish-event-type="question-submit"]'],this.win)??ht(e,'button, [role="button"]',this.win).find(n=>/^(?:\s*提交|\s*submit)/i.test(Oe(n)))??null;if(t)return t;try{return e.querySelector('[data-ipublish-event-type="question-submit"]')??[...e.querySelectorAll('button, [role="button"]')].find(n=>/^(?:\s*提交|\s*submit)/i.test(Oe(n)))??null}catch{return null}}buttonIsSubmitted(e){if(!e)return!1;let t=Oe(e);return Ao.some(n=>t.includes(n))}findRejectionMessage(e,t=[]){let n=ee(e??this._doc,this.win),r=[],i=o=>{!o||!o.body||r.includes(o)||r.push(o)};i(n);for(let o of t)i(o);if(n)try{i(n.defaultView?.parent?.document??null)}catch{}for(let o of r){let a=this._rejectionInDocument(o);if(a)return a}return""}_rejectionInDocument(e){let t=e.defaultView??this.win;try{for(let r of e.querySelectorAll(Sm)){if(!F(r,t))continue;let i=Oe(r);if(!(!i||i.length>120)&&oc.test(i))return i}}catch{}let n=e.body;if(!n)return"";try{for(let r of n.querySelectorAll("*")){if(r.children.length>2||!F(r,t))continue;let i=Oe(r);if(!(!i||i.length>120)&&oc.test(i))return i}}catch{}return""}async submitAndWaitGraded(e,t,n={}){let r=n.signal??this.signal,i=ee(t??this._doc,this.win),o=()=>{try{let h=n.resolver?n.resolver():e;return h&&h.isConnected?h:e.isConnected?e:null}catch{return e.isConnected?e:null}},a=o();if(!a)return"failed";let l=this.findSubmitButton(a);if(this.buttonIsSubmitted(l))return"graded";if(!l)return this.log("  v3 未找到题组提交按钮"),"failed";this.last_rejection="";let u=An(e.ownerDocument.defaultView);u?.reset(),U(l,this.win)||se(l,this.win);let c=Math.max(100,n.timeoutMs??this._submitTimeout),d=this._now(),p=0;for(;;){if(p+=1,r?.aborted||u?.rateLimitCode)return"failed";let h=o();if(!h)return"failed";if(l=this.findSubmitButton(h),!u?.inFlight&&(this.buttonIsSubmitted(l)||h.querySelector('[class*="answerPreview"]')))return"graded";if(i){let f=this.findRejectionMessage(i);if(f)return this.last_rejection=f,this.log(`  v3 题组被平台拒绝：${f}`),"rejected"}if(p>1e4||this._now()-d>=c)return this.log("  v3 提交等待评分超时"),"failed";try{await this._sleep(500)}catch{return"failed"}}}};var Rm=".question-multi-file-upload .media-list, .unipus-upload .media-list";function Pm(s,e){return s||(typeof e=="function"?e:e&&typeof e.log=="function"?t=>e.log(t):()=>{})}function _c(s){return!!s&&typeof s=="object"&&s.nodeType===1}function ve(s){return _c(s)?s:null}function Lm(s){let e=s.getAttribute("contenteditable");return e==="true"||e===""||!!s.isContentEditable}function dc(s){return s.tagName==="INPUT"||s.tagName==="TEXTAREA"||Lm(s)}function nr(s){return s?.getAttribute("class")??""}function Te(s){return s?R(Q(s)||s.textContent||""):""}function ke(s,e,t){try{return[...s.querySelectorAll(e)].filter(n=>F(n,t))}catch{return[]}}function bt(s,e){return String(s?.getAttribute(e)??"").trim()}function we(s){return String(s??"").replace(/\s+/g,"").toLowerCase()}function pc(s){let e=s;for(let t of Object.keys(e))if(t.startsWith("__reactFiber$")||t.startsWith("__reactInternalInstance$")){let n=e[t];if(n&&typeof n=="object")return n}return null}function*Qo(s,e={}){let t=e.maxDepth??12,n=pc(s),r=0;for(;n&&r<=t;)yield n,n=n.return??null,r+=1;if(e.includeChildren)for(let i of s.querySelectorAll("*")){let o=pc(i),a=0;for(;o&&a<=t;)yield o,o=o.return??null,a+=1}}function bc(s,e,t={}){for(let n of Qo(s,t)){let i=n.memoizedProps?.[e];if(typeof i=="function")return i}return null}function Om(s,e){if(s.matches(".scoop-select-wrapper")){for(let n of Qo(s,{includeChildren:!0})){let r=n.memoizedProps;if(typeof r?.onChange!="function"||!Array.isArray(r.options))continue;let i=r.options.find(o=>{let a=s.ownerDocument.createElement("div");return a.innerHTML=String(o.text??""),we(Te(a))===we(e)});if(!i)return!1;try{return r.onChange(i.value),!0}catch{return!1}}return!1}let t=bc(s,"onChange",{includeChildren:!0});if(!t)return!1;try{return t({target:{value:e},currentTarget:{value:e}}),!0}catch{try{return t(e),!0}catch{return!1}}}var Dm='.option.isNotReview, div.option, .option-wrap .option, .question-common-abs-choice .option, .answer_option, [class*="MultipleChoice--checkbox-item"], ul[class*="single-choice"] li label, [data-option-value]';function jo(s,e){let t=(s.options??[]).map(i=>ve(i.element)).filter(i=>!!i);if(t.length)return t;let n=ve(s.element);if(!n)return[];let r=ke(n,Dm,e);return r.filter(i=>!r.some(o=>o!==i&&i.contains(o)))}function hc(s,e){let t=String(s.__letter??"").trim();if(/^[A-Za-z]$/.test(t))return t.toUpperCase();let n=s.querySelector('.caption, .option-label, .choice-label, span[class*="index"], [class*="optionIndex"], [class*="MultipleChoice--checkbox-opt"], span'),r=Te(n).replace(/[.、)\]]/g,"").trim();if(/^[A-Za-z]$/.test(r))return r.toUpperCase();let i=bt(s,"data-option-value")||bt(s,"data-letter");return/^[A-Za-z]$/.test(i)?i.toUpperCase():String.fromCharCode(65+e)}function fc(s){let e=[...s.querySelectorAll(".sequence-reply-view-item-text")];return(e.length?e:[...s.querySelectorAll(".sortable-list-option")]).sort(Nm)}function gc(s,e){let t=s.querySelector('.caption, .option-label, .choice-label, span[class*="index"], [class*="optionIndex"], span'),n=Te(t).replace(/[.、)\]]/g,"").trim();if(/^[A-Za-z]$/.test(n))return n.toUpperCase();let r=Te(s).match(/^([A-Za-z])[.、)\]:：]/);if(r)return r[1].toUpperCase();let i=bt(s,"data-option-value")||bt(s,"data-letter");return/^[A-Za-z]$/.test(i)?i.toUpperCase():String.fromCharCode(65+e)}function mc(s,e){let t=s.querySelector(".component-htmlview.content, .html-view, .content, .option-content, .choice-text, p"),n=Te(t??s);if(!n)return"";let r=t?new RegExp(`^${e}\\s*[.、)\\]:：]\\s*`,"i"):new RegExp(`^${e}\\s*[.、)\\]:：]?\\s*`,"i");return R(n.replace(r,""))}function nn(s,e){let t=(s.inputs??[]).map(r=>ve(r)).filter(r=>r!==null&&dc(r));if(t.length)return t;let n=ve(s.element);return n?ke(n,'input:not([type="hidden"]), textarea, [contenteditable="true"], [contenteditable=""]',e).filter(r=>dc(r)):[]}function oi(s,e){return(s.banked_blanks??[])[e]??{}}function jr(s,e){let t=Math.max(0,Math.trunc(e));return t?$e(s,t).slice(0,t).map(r=>String(r??"")):[]}function Qr(s){let e=new Set,t=[];for(let n of s)!_c(n)||e.has(n)||(e.add(n),t.push(n));return t}function Nm(s,e){if(s===e)return 0;let t=s.compareDocumentPosition(e);return t&Node.DOCUMENT_POSITION_FOLLOWING?-1:t&Node.DOCUMENT_POSITION_PRECEDING?1:0}var ai=class{log;win;signal;_doc;_sleep;_now;_dropdownTimeout;_uploadTimeout;_discussionTimeout;_flashcardMaxClicks;_flashcardStartDelayMs;_flashcardStepDelayMs;_pdfFilename;_postedDiscussionDocs=new WeakSet;constructor(e={}){this.log=Pm(e.log,e.logger),this.win=e.win??null,this.signal=e.signal,this._doc=ee(e.doc,e.win),this._sleep=e.sleepFn??(t=>t>0?oe(t):Promise.resolve()),this._now=e.now??(()=>Date.now()),this._dropdownTimeout=Math.max(1,e.dropdownTimeoutMs??5e3),this._uploadTimeout=Math.max(1,e.uploadTimeoutMs??2e4),this._discussionTimeout=Math.max(1,e.discussionTimeoutMs??3e3),this._flashcardMaxClicks=Math.max(1,e.flashcardMaxClicks??100),this._flashcardStartDelayMs=Math.max(0,e.flashcardStartDelayMs??1500),this._flashcardStepDelayMs=Math.max(0,e.flashcardStepDelayMs??450),this._pdfFilename=e.pdfFilename}_sleepMs(e,t){return(t??this.signal)?.aborted?Promise.reject(new Error("已停止")):this._sleep(e)}async _waitUntil(e,t,n=100,r){let i=this._now(),o=0;for(;;){if(o+=1,(r??this.signal)?.aborted)return!1;if(e())return!0;if(o>1e4||this._now()-i>=t)return!1;try{await this._sleepMs(n,r)}catch{return!1}}}async execute(e,t,n={}){let r=n.signal??this.signal;if(r?.aborted)return!1;let i=K(e),o=!!n.exactOfficialMode;switch(i){case"SINGLE_CHOICE":case"LISTENING_CHOICE":case"VIDEO_CHOICE":case"VOCABULARY_TEST":return this._fillSingleChoice(e,t,r);case"MULTIPLE_CHOICE":return this._fillMultipleChoice(e,t,r);case"TRUE_FALSE":return this._fillTrueFalse(e,t,r);case"FILL_IN":return this._fillFillIn(e,t,r);case"BANKED_CLOZE":return this._fillBankedCloze(e,t,{exactOfficialMode:o,signal:r});case"LISTENING_FILL_IN":return this._fillListeningFillIn(e,t,r,o);case"DROPDOWN_SELECT":return this._fillDropdownSelect(e,t,{exactOfficialMode:o,signal:r});case"MATCHING":return this._fillMatching(e,t,r);case"PARAGRAPH_MATCH":return this._fillParagraphMatch(e,t,r);case"SORTING":return this._fillSorting(e,t,r);case"LINK_MATCH":return this._fillLinkMatch(e,t,r);case"TEXT":return this._fillText(e,t,r);case"MY_VOICE_TEXT":return this._fillMyVoiceText(e,t,r);case"DISCUSSION_BOARD":return this._fillDiscussionBoard(e,t,r);case"SELF_CHECK":case"CHECKLIST":return this._fillSelfCheckOrChecklist(e,r);case"VOCABULARY_FLASHCARD":return this._fillVocabularyFlashcard(e,r);case"EVALUATION":return this._fillEvaluation(e,r);default:return this.log(`  暂不支持执行题型：${i}`),!1}}_fillSingleChoice(e,t,n){let r=jo(e,this.win);if(!r.length)return!1;let i=r.map((d,p)=>hc(d,p)),o=Ut(t,i);if(o.length||(o=hr(t,{...e,options:r.map((d,p)=>({letter:i[p],text:mc(d,i[p])}))})),!o.length)return!1;let a=o[0],l=i.indexOf(a);if(l<0&&(l=a.charCodeAt(0)-65),l<0||l>=r.length)return!1;let u=r[l];if(pt(u))return!0;let c=u.matches(".option.hear-row")?u.querySelector('input[type="radio"], label')??u:u;return U(c,this.win)?!0:se(c,this.win)}_fillMultipleChoice(e,t,n){let r=jo(e,this.win);if(!r.length)return!1;let i=r.map((g,m)=>hc(g,m)),o=Ut(t,i);if(o.length||(o=hr(t,{...e,options:r.map((g,m)=>({letter:i[m],text:mc(g,i[m])}))})),!o.length)return!1;let a=new Set(o),l=()=>r.every((g,m)=>pt(g)===a.has(i[m]));if(l())return!0;let u='input[type="checkbox"], .ant-checkbox-input, [role="checkbox"], .ant-checkbox-wrapper',c=(g,m)=>{let _=U(g,this.win)||se(g,this.win);if(pt(g)===m)return _;let b=Qr([...ke(g,'input[type="checkbox"], .ant-checkbox-input, [role="checkbox"]',this.win),...ke(g,".ant-checkbox-wrapper, label",this.win)]).filter(x=>x!==g);for(let x of b)if((U(x,this.win)||se(x,this.win))&&(_=!0),pt(g)===m)break;return _},d=0,p=0,h=!1,f=!1;for(let g=0;g<r.length;g+=1){if(n?.aborted)return!1;let m=r[g],_=i[g],b=a.has(_);if(pt(m)===b)continue;p+=1,(m.matches(u)||m.querySelector(u))&&(f=!0);let x=r.map(w=>pt(w));c(m,b)&&(d+=1,r.some((w,v)=>pt(w)!==x[v])&&(h=!0))}return l()?!0:!h&&!f?p===0||d===p:!1}_fillTrueFalse(e,t,n){let r=_n(t);if(!r)return!1;let i=ve(e.element)??this._doc;if(!i)return!1;for(let u of e.options??[]){if(String(u.letter??"").toUpperCase()!==r)continue;let d=ve(u.element);if(d)return U(d,this.win)||se(d,this.win)}let o=Qr([...jo(e,this.win),...ke(i,'div[class*="answer_option"], .option, .ant-radio-wrapper, input[type="radio"]',this.win)]),a=r==="T",l=u=>a?/^(?:TRUE|T|YES|Y|正确|对|是|√)$/.test(u):/^(?:FALSE|F|NO|N|错误|错|否|×)$/.test(u);for(let u of o){let c=bt(u,"data-option-value").toUpperCase();if(c&&l(c))return U(u,this.win)?!0:se(u,this.win)}for(let u of o){let c=Te(u).toUpperCase(),d=bt(u,"data-option-value").toUpperCase(),p=`${c} ${d}`,h=/\b(?:TRUE|T|YES|Y|正确|对)\b/.test(p)||/^(?:TRUE|T|YES|Y|正确|对)$/.test(d),f=/\b(?:FALSE|F|NO|N|错误|错)\b/.test(p)||/^(?:FALSE|F|NO|N|错误|错)$/.test(d);if(a?h:f)return U(u,this.win)?!0:se(u,this.win)}return!1}_fillInputs(e,t,n){if(!e.length||t.length!==e.length)return!1;let r=0;for(let i=0;i<e.length;i+=1){if(n?.aborted)return!1;$t(e[i],t[i],this.win)&&(r+=1)}return r!==e.length?(this.log(`  填空写入成功 ${r}/${e.length}，保留未完成`),!1):!0}_fillFillIn(e,t,n){let r=nn(e,this.win);if(!r.length)return!1;let i=Math.max(r.length,me(e));if(i!==r.length)return!1;let o=jr(t,i);if(o.length!==i||o.some(l=>!l.trim()))return!1;let a=o.map((l,u)=>{let c=String(oi(e,u).hint??"");return pn(c,l)});return this._fillInputs(r,a,n)}_fillBankedCloze(e,t,n={}){let r=nn(e,this.win);if(!r.length)return!1;let i=Math.max(r.length,me(e));if(i!==r.length)return!1;let o=jr(t,i);if(o.length!==i||o.some(d=>!d.trim()))return!1;let a=(e.banked_options??[]).map(d=>String(d)),l=hn(e),u=fs(e),c=o.map((d,p)=>{let h=d;if(!n.exactOfficialMode){let f=l?Ni(d,a,u,!1):Ni(d,a,u,!0);f&&(h=f)}return pn(String(oi(e,p).hint??""),h)});return this._fillInputs(r,c,n.signal)}_fillListeningFillIn(e,t,n,r=!1){let i=nn(e,this.win);if(!i.length)return!1;let o=Math.max(i.length,me(e));if(o!==i.length)return!1;let a=jr(t,o);if(a.length!==o||a.some(u=>!u.trim()))return!1;let l=a.map((u,c)=>{let d=oi(e,c),p=r?String(u??"").replace(/\s+/g," ").trim():ol(d,u);return pn(String(d.hint??""),p)});return this._fillInputs(i,l,n)}_fillLetterInputs(e,t,n){let r=nn(e,this.win);return!r.length||t.length!==r.length||t.some(i=>!String(i??"").trim())?!1:this._fillInputs(r,t,n)}_fillMatching(e,t,n){let r=nn(e,this.win);if(!r.length)return!1;let i=Math.max(r.length,me(e));if(i!==r.length)return!1;let o=e.banked_options?.length?e.banked_options.map(l=>String(l).toUpperCase()):"ABCDEFGH".split(""),a=sl(t,i,o);return a.length?this._fillLetterInputs(e,a,n):!1}_fillParagraphMatch(e,t,n){let r=nn(e,this.win);if(!r.length)return!1;let i=Math.max(r.length,me(e));if(i!==r.length)return!1;let o=e.banked_options?.length?e.banked_options.map(l=>String(l).toUpperCase()):"ABCDEFGHIJKLMNO".split(""),a=ms(t,i,o);return a.length?this._fillLetterInputs(e,a,n):!1}async _fillLinkMatch(e,t,n){let r=(e.link_items??[]).filter(u=>u.side==="right"),i=(e.link_items??[]).filter(u=>u.side==="left");if(!r.length||!i.length||!Hn(t,r.length,i.length).length)return!1;let a=ve(e.element);return a?a.querySelector(".react-flow__node")?new Ln({win:this.win,log:this.log,signal:n??this.signal,sleepFn:u=>this._sleep(u)}).answerLinkMatch({element:a},t,n):(this.log("  v2 连线题没有 React Flow 节点，无法连线"),!1):!1}_dropdownTriggers(e){let t=Qr((e.inputs??[]).map(i=>ve(i)).filter(i=>!!i));if(t.length)return t.filter(i=>!t.some(o=>o!==i&&o.contains(i)));let n=ve(e.element);if(!n)return[];let r=Qr(ke(n,'.scoop-select-wrapper, .ant-select, .ant-select-selector, .ant-dropdown-trigger, [role="combobox"], select',this.win));return r.filter(i=>!r.some(o=>o!==i&&o.contains(i)))}_dropdownClickTarget(e){return e.querySelector('.ant-dropdown-trigger, .ant-select-selector, [role="combobox"]')??e}_normalizeImageSrc(e){return String(e??"").trim().replace(/#.*$/,"")}_canonicalImageSrc(e){let t=this._normalizeImageSrc(e);if(!t)return"";if(/^(?:data|blob):/i.test(t))return t;let n=new Set(["ossaccesskeyid","expires","signature","security-token","x-oss-expires","x-oss-signature","x-oss-access-key-id","x-oss-security-token","x-oss-credential","x-oss-date","x-amz-expires","x-amz-signature","x-amz-credential","x-amz-date","x-amz-security-token","q-sign-algorithm","q-ak","q-sign-time","q-key-time","q-header-list","q-url-param-list","q-signature","auth_key","sign","sig","token","timestamp","_ts","nonce"]);try{let r=(this.win?.location?.href&&/^https?:/i.test(this.win.location.href)?this.win.location.href:null)??"https://unipus.local/",i=new URL(t,r),o=[];for(let[l,u]of i.searchParams.entries())n.has(l.toLowerCase())||o.push([l,u]);o.sort((l,u)=>l[0]!==u[0]?l[0].localeCompare(u[0]):l[1].localeCompare(u[1]));let a=o.length?`?${new URLSearchParams(o).toString()}`:"";return`${i.origin}${i.pathname}${a}`}catch{return t}}_sameImageSrc(e,t){let n=this._normalizeImageSrc(e),r=this._normalizeImageSrc(t);return!n||!r?!1:n===r?!0:this._canonicalImageSrc(n)===this._canonicalImageSrc(r)}_imageSrcList(e){let t=[];for(let n of e.querySelectorAll("img")){let r=this._normalizeImageSrc(n.getAttribute("src")||n.currentSrc||n.src||"");r&&!t.includes(r)&&t.push(r)}return t}_isMediaOptionNode(e){if(Te(e))return!1;if(e.querySelector("img, svg, canvas"))return!0;try{let t=this.win?.getComputedStyle?.(e);if(t?.backgroundImage&&t.backgroundImage!=="none")return!0}catch{}return!1}_selectedText(e){let t=e.querySelector(".user-answer-text, .ant-select-selection-item");if(t)return Te(t);if(e.tagName==="SELECT"){let n=e,r=n.options?.[n.selectedIndex]??null;return R(r?.textContent??"")}return R(e.textContent??"")}_isDropdownPlaceholder(e){let t=we(e);return!t||/^(?:请选择|请作答|点击选择|pleaseselect|selectone|choose|---choose---|---|\.{3}|-+|--)$/.test(t)}_resolveDropdownChoice(e,t,n){let r=String(n??"").trim(),i=(oi(e,t).options??[]).map(c=>String(c));if(!i.length)return r;let o=i.find(c=>c===r);if(o)return o;let a=we(r),l=i.find(c=>we(c)===a);if(l)return l;let u=/^([A-Za-z])(?:[.、:：)）]\s*(.*))?$/.exec(r);if(u){let c=String(u[2]??"").trim();if(c){let p=we(c),h=i.find(f=>we(f)===p);if(h)return h}let d=u[1].toUpperCase().charCodeAt(0)-65;if(d>=0&&d<i.length)return i[d]}return r}_visibleDropdownPopups(e,t){let n='.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu, .ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item, [role="listbox"], [class*="dropdown"] li, [class*="dropdownContent"], [class*="dropdown"]',r=t?t.closest(".scoop-select-wrapper")??t:null,i=r?Qr([...ke(r,n,this.win),...ke(e,n,this.win)]):ke(e,n,this.win),o=new Set,a=[];for(let l of i){if(t&&l.contains(t))continue;let u=l.closest(".ant-select-dropdown, .ant-dropdown"),c=u??l;t&&c.contains(t)||o.has(c)||u&&(c.matches('.ant-dropdown-hidden, .ant-select-dropdown-hidden, [class*="-leave"]')||!F(c,this.win))||this._dropdownOptionNodes(c).length&&(o.add(c),a.push(c))}return a}_popupDistance(e,t){try{let n=e.getBoundingClientRect(),r=t.getBoundingClientRect();if(!n.width&&!n.height&&!r.width&&!r.height)return 0;let i=n.left+n.width/2,o=n.bottom,a=r.left+r.width/2,l=r.top>=n.top?r.top:r.bottom;return Math.hypot(i-a,o-l)}catch{return 0}}_findDropdownPopup(e,t){let n=this._visibleDropdownPopups(e.ownerDocument,e);if(!n.length)return null;let r=t?.size?n.filter(a=>!t.has(a)):n,i=r.length?r:n;if(i.length===1)return i[0];let o=this._dropdownClickTarget(e);return[...i].sort((a,l)=>this._popupDistance(o,a)-this._popupDistance(o,l))[0]}_dropdownOptionNodes(e){let t=ke(e,'.ant-select-item-option, .ant-dropdown-menu-item, [role="option"], li[class*="option"], li',this.win);if(t.length)return t;let n=ke(e,"img",this.win);if(n.length<2)return[];let r=new Set,i=[];for(let o of n){let a=o.closest('[class*="option"], [class*="item"], a, button')??o.parentElement;!a||a===e||!e.contains(a)||r.has(a)||(r.add(a),i.push(a))}return i.length>=2?i:[]}async _fillDropdownSelect(e,t,n={}){let r=this._dropdownTriggers(e);if(!r.length)return!1;let i=me(e)||r.length;if(i!==r.length)return!1;let o=jr(t,i);return o.length!==i||o.some(a=>!a.trim())?!1:this._fillDropdownAsync(e,r,o,n.signal)}async _fillDropdownAsync(e,t,n,r){for(let i=0;i<t.length;i+=1){if(r?.aborted)return!1;let o=t[i],a=this._resolveDropdownChoice(e,i,n[i]);if(!a)return!1;let l=this._selectedText(o);if(!this._isDropdownPlaceholder(l)&&we(l)===we(a))continue;if(o.tagName==="SELECT"){if(this._selectNativeOption(o,a))continue;return!1}let u=this._imageSrcList(o),c=new Set(this._visibleDropdownPopups(o.ownerDocument,o)),d=this._dropdownClickTarget(o);U(d,this.win);let p=await this._pollPopup(o,r,c),h=!1;if(p){let f=this._findDropdownOption(p,a);if(!f&&/^[A-Za-z]$/.test(a)&&(f=this._dropdownOptionNodes(p).filter(_=>{let b=Te(_);return!b||!this._isDropdownPlaceholder(b)})[a.toUpperCase().charCodeAt(0)-65]??null),f){let g=we(Te(f)),m=this._imageSrcList(f),_=this._optionIdentityTokens(f),b=this._svgSignatures(f),x=m.length>0||this._isMediaOptionNode(f);if(h=x,U(f,this.win),await this._pollSelected(o,a,r,{beforeText:l,beforeImgs:u,optionText:g,optionImgs:m,optionIds:_,optionSvgs:b,isMediaOption:x,popup:p})){await this._waitPopupClosed(p,r);continue}}}if(h)return this.log(`  下拉空 ${i+1} 媒体选项未能确认与目标一致，保留未完成`),!1;if(Om(o,a)){if(await this._pollSelected(o,a,r)||await this._pollReactChangeApplied(o,l,u,r)){this.log(`  下拉空 ${i+1} 通过 React onChange 同步`);continue}this.log(`  下拉空 ${i+1} React onChange 未改变占位文本`)}return this.log(`  下拉空 ${i+1} 未能确认选中，保留未完成`),!1}return!0}async _pollPopup(e,t,n){let r=this._now(),i=0;for(;;){i+=1;let o=this._findDropdownPopup(e,n);if(o)return o;if(t?.aborted||i>2e3||this._now()-r>=this._dropdownTimeout)return null;try{await this._sleepMs(50,t)}catch{return null}}}async _waitPopupClosed(e,t){let n=this._now();for(let r=0;r<4;r+=1){if(t?.aborted||!e.isConnected||e.classList.contains("ant-dropdown-hidden")||e.classList.contains("ant-select-dropdown-hidden")||!F(e,this.win)||this._now()-n>=150)return;try{await this._sleepMs(40,t)}catch{return}}}_hasImagesChanged(e,t){return t.length!==e.length?t.length>0:t.some((n,r)=>!this._sameImageSrc(n,e[r]??""))}_optionIdentityTokens(e){let t=["data-option-value","data-value","data-option-id","data-key","aria-label","title"],n=[],r=new Set,i=a=>{let l=we(a);!l||this._isDropdownPlaceholder(l)||r.has(l)||(r.add(l),n.push(l))},o=[e,...e.querySelectorAll('img, .user-answer-text, .ant-select-selection-item, [class*="selectValue"], [class*="selected"]')];for(let a of o){for(let l of t)i(String(a.getAttribute(l)??"").trim());a.tagName==="IMG"&&i(String(a.getAttribute("alt")??"").trim())}return n}_svgSignatures(e){let t=[],n=new Set;for(let r of e.querySelectorAll("svg")){let i=r.querySelector("use"),a=String(i?.getAttribute("href")??i?.getAttribute("xlink:href")??"").trim()||String(r.outerHTML??"").replace(/\s+/g,"");!a||n.has(a)||(n.add(a),t.push(a))}return t}async _pollSelected(e,t,n,r){let i=this._now(),o=0,a=we(t);for(;;){if(o+=1,n?.aborted)return!1;let l=this._selectedText(e),u=we(l);if(r?.isMediaOption){let c=r.optionText??"";if(c&&(u===c||l&&!this._isDropdownPlaceholder(l)&&u.includes(c))||!c&&a&&u===a)return!0;let d=this._imageSrcList(e),p=!r.popup.isConnected||r.popup.classList.contains("ant-dropdown-hidden")||r.popup.classList.contains("ant-select-dropdown-hidden")||!F(r.popup,this.win);if(r.optionImgs.length>0){if(d.length>0){if(r.optionImgs.some(f=>d.some(g=>this._sameImageSrc(g,f)))){let f=this._optionIdentityTokens(e);if(!(!!r.optionIds?.length&&f.length>0&&!r.optionIds.some(m=>f.includes(m)))&&(!r.optionImgs.some(_=>r.beforeImgs.some(b=>this._sameImageSrc(b,_)))||p||!this._isDropdownPlaceholder(l)))return!0}}else if(r.optionIds?.length){let h=this._optionIdentityTokens(e);if(r.optionIds.some(f=>h.includes(f)))return!0}}else{if(r.optionIds?.length){let h=this._optionIdentityTokens(e);if(r.optionIds.some(f=>h.includes(f)))return!0}if(r.optionSvgs?.length){let h=this._svgSignatures(e);if(r.optionSvgs.some(f=>h.includes(f)))return!0}}}else if(a&&u===a||a&&l&&!this._isDropdownPlaceholder(l)&&u.includes(a))return!0;if(o>2e3||this._now()-i>=1e3)return!1;try{await this._sleepMs(50,n)}catch{return!1}}}async _pollReactChangeApplied(e,t,n,r){let i=this._now(),o=Math.min(400,this._dropdownTimeout);for(let a=0;a<20;a+=1){if(r?.aborted)return!1;let l=this._selectedText(e);if(l&&!this._isDropdownPlaceholder(l))return!0;let u=this._imageSrcList(e);if(this._hasImagesChanged(n,u)||t&&this._isDropdownPlaceholder(t)&&l!==t&&e.querySelector("img, svg, canvas"))return!0;if(this._now()-i>=o)return!1;try{await this._sleepMs(40,r)}catch{return!1}}return!1}_selectNativeOption(e,t){let n=e,i=[...n.options].find(o=>we(o.textContent??"")===we(t));return i?(n.value=i.value,e.dispatchEvent(new Event("input",{bubbles:!0})),e.dispatchEvent(new Event("change",{bubbles:!0})),!this._isDropdownPlaceholder(this._selectedText(e))):!1}_findDropdownOption(e,t){let n=this._dropdownOptionNodes(e),r=we(t);if(!r)return null;for(let i of n)if(we(Te(i))===r)return i;for(let i of n){let o=bt(i,"data-value")||bt(i,"data-key")||bt(i,"data-option-value")||bt(i.querySelector("img"),"alt");if(o&&we(o)===r)return i}for(let i of n){let o=we(Te(i));if(o&&(o.includes(r)||r.includes(o)))return i}return null}_sortingWrapper(e){let t=ve(e.element);return ve(e.group)??t?.querySelector(".sortable-list-wrapper, .sequence-view")??t??null}_domSortingOrder(e){return fc(e).map((t,n)=>gc(t,n))}_sortingPairs(e){return fc(e).map((t,n)=>{let r=t.previousElementSibling,i=r&&r.classList.contains("sortable-list-question-no")?r:null;return{letter:gc(t,n),item:t,number:i}})}_sortingTarget(e,t){let n=(e.options??[]).map((r,i)=>String(r.letter||String.fromCharCode(65+i)).toUpperCase());return Un(t,n)}_sortingMoveTarget(e,t){for(let n=0;n<t.length;n+=1){if(e[n]===t[n])continue;let r=e.indexOf(t[n],n);return r<0||r===n?null:{oldIndex:r,newIndex:n}}return null}_onSortEndHandler(e){for(let t of Qo(e,{maxDepth:12,includeChildren:!0})){let r=t.memoizedProps?.onSortEnd;if(typeof r=="function")return r}return null}async _trySortingViaReact(e,t,n,r){for(let i=0;i<n.length*2;i+=1){let o=this._domSortingOrder(e);if(o.join("")===n.join(""))return!0;let a=this._sortingMoveTarget(o,n);if(!a)return!1;try{t({...a,node:null})}catch{return!1}let l=o.join("");try{await this._sleepMs(80,r)}catch{return!1}if(this._domSortingOrder(e).join("")===l)return!1}return this._domSortingOrder(e).join("")===n.join("")}async _fillSortingAsync(e,t,n){let r=this._sortingWrapper(e);if(!r)return!1;let i=this._sortingTarget(e,t);if(!i.length)return!1;if(this._domSortingOrder(r).join("")===i.join(""))return!0;let o=this._onSortEndHandler(r);if(o)return await this._trySortingViaReact(r,o,i,n)?!0:(this.log("  排序题 React onSortEnd 未能达到目标顺序，放弃作答"),!1);for(let p=0;p<i.length;p+=1){if(n?.aborted)return!1;let h=this._sortingPairs(r);if(h.map(m=>m.letter).join("")===i.join(""))return!0;let f=h.find(m=>m.letter===i[p]),g=h[p];if(!f||!g)return!1;try{await Ha(f.item,g.item,{win:this.win,steps:8,usePointer:!0})}catch{}if(this._domSortingOrder(r).join("")===i.join(""))return!0}let a=this._sortingPairs(r),l=new Map(a.map(p=>[p.letter,p]));if(!i.every(p=>l.has(p)))return!1;i.forEach((p,h)=>{let f=l.get(p);if(f){if(f.number){let g=f.number.querySelector("strong");g&&(g.textContent=String(h+1)),r.appendChild(f.number)}r.appendChild(f.item)}});let u=i.join("");for(let p of a.map(h=>h.item))for(let h of["input","change","mouseup","drop","dragend","sortupdate"])try{p.dispatchEvent(new Event(h,{bubbles:!0}))}catch{}try{r.dispatchEvent(new Event("input",{bubbles:!0})),r.dispatchEvent(new Event("change",{bubbles:!0})),r.dispatchEvent(new Event("sortupdate",{bubbles:!0}))}catch{}let c=bc(r,"onChange",{includeChildren:!0});if(c)try{c(u)}catch{try{c(i)}catch{}}let d=this._domSortingOrder(r).join("")===i.join("");return d||this.log("  排序题未能确认最终顺序，保留未完成"),d}_fillSorting(e,t,n){return this._fillSortingAsync(e,t,n)}_fillText(e,t,n){let r=nn(e,this.win);if(!r.length)return!1;let i;if(r.length===1){let o=Ge(t,e.number);i=[rt(o||t)]}else if(i=jr(t,r.length),i.every(o=>!o.trim())){let o=dn(t,e.number);o&&(i=[rt(o)])}return i.length!==r.length||i.some(o=>!o.trim())?!1:this._fillInputs(r,i,n)}async _fillMyVoiceText(e,t,n){let r=nn(e,this.win);if(!r.length)return!1;let i=il(rt(t),500);return!i.trim()||!$t(r[0],i,this.win)?!1:this._waitMyVoiceUpload(e,i,n)}async _waitMyVoiceUpload(e,t,n){let r=ve(e.element);if(!r)return!0;let i=()=>!!r.querySelector(Rm)?.children.length;if(i())return!0;let o=r.querySelector('input[type="file"]');if(!o)return e.needs_upload===!0?(this.log("  My Voice 需要上传附件，但未找到 input[type=file]，保留未完成"),!1):!0;if(!qa(o,t,this._pdfFilename))return this.log("  My Voice 附件写入失败，保留未完成"),!1;let a=this._now(),l=!1,u=0;for(;;){if(u+=1,n?.aborted)return!1;if(r.querySelector(".media-status-done")||i())return!0;let c=[...r.ownerDocument?.querySelectorAll(".ant-message-notice")??[]].map(d=>Te(d));if(c.some(d=>/上传失败/.test(d)))return!1;if(c.some(d=>/上传成功/.test(d)))return!0;if(r.querySelector('.media-status-uploading, .ant-progress, .ant-spin-spinning, [class*="progress"]')&&(l=!0),u>1e4||this._now()-a>=this._uploadTimeout)return this.log(`  My Voice 附件上传${l?"超时":"未开始"}（${Math.round((this._now()-a)/1e3)}s），保留未完成`),!1;try{await this._sleepMs(100,n)}catch{return!1}}}async _fillDiscussionBoard(e,t,n){let r=ve(e.element)??this._doc;if(!r)return!1;let i=ve(e.inputs?.[0])??r.querySelector('.ds-discussion-bottom textarea.uai-bbs-ant-input, textarea.uai-bbs-ant-input, .discussion-view textarea, .ds-discussion-bottom textarea, textarea[placeholder*="评论"], .ds-discussion-reply textarea');if(!i)return!1;let o=rt(t).slice(0,900);if(!o.trim())return!1;let a=i.ownerDocument;if(this._postedDiscussionDocs.has(a))return this.log("  讨论区本页已发布过，跳过重复发帖"),!0;let l=/全部评论[（(]\s*(\d+)\s*[）)]/g,u=this._commentCount(a,l);if(!$t(i,o,this.win))return!1;let c=ke(r,"button.submit-btn, button.uai-bbs-ant-btn, .submit-btn, .uai-bbs-ant-btn, .btns-submit button, .ds-discussion-bottom-btns button, .ds-discussion-bottom button, button.ant-btn-default, button, a.btn",this.win),d=["发布","发表","提交","回复","发送","submit","post"],p=c.find(m=>d.some(_=>we(Te(m))===_))??c.find(m=>d.some(_=>we(Te(m)).includes(_)));if(!p)return this.log("  未找到讨论区发布按钮，保留未完成"),!1;if(await this._waitUntil(()=>this._buttonEnabled(p),2e3,100,n)||this.log("  讨论区发布按钮仍为禁用态，尝试直接点击"),this._postedDiscussionDocs.add(a),!U(p,this.win)&&!se(p,this.win))return this._postedDiscussionDocs.delete(a),!1;let f=this._now(),g=0;for(;;){if(g+=1,n?.aborted)return!1;let m=this._commentCount(a,l);if(u!==null&&m!==null&&m>u||!String(i.value??"").trim())return!0;if(g>1e4||this._now()-f>=this._discussionTimeout)break;try{await this._sleepMs(100,n)}catch{return!1}}return this.log("  讨论区发布后未检测到评论数增加或输入框清空，保留未完成"),!1}_commentCount(e,t){let n=`${e.body?.innerText??e.body?.textContent??""}`;t.lastIndex=0;let r,i=null;for(;(r=t.exec(n))!==null;)i=Number(r[1]);return i}_buttonEnabled(e){return e.disabled===!0||e.hasAttribute("disabled")||String(e.getAttribute("aria-disabled")??"")==="true"?!1:!/disabled/i.test(nr(e))}async _fillEvaluation(e,t){let n=ve(e.element)??this._doc;if(!n)return!1;let r=ke(n,".evaluation-slider-reply-wrapper",this.win),i=r.length?r:[n],o=0;for(let a of i){if(t?.aborted)return!1;let l=ke(a,".evaluation-slider-reply-component-wrapper_option_item",this.win);if(!l.length)continue;if(l.some(f=>pt(f))){o+=1;continue}let u=l[Math.max(0,l.length-2)],c=l.map(f=>nr(f));try{u.scrollIntoView?.({block:"center",inline:"center"})}catch{}if(!se(u,this.win))return this.log("  量表评估点击事件派发失败，保留未完成"),!1;try{await this._sleepMs(80,t)}catch{return!1}let d=l.indexOf(u),p=/_unselected/i.test(c[d]??"")&&!/_unselected/i.test(nr(u)),h=l.some((f,g)=>nr(f)!==c[g]);if(!pt(u)&&!p&&!h)return this.log("  量表评估点击后选中态未变化，保留未完成"),!1;o+=1}return o?(this.log(`  量表评估已选择 ${o} 行`),!0):(this.log("  未找到量表评估的可选项，保留未完成"),!1)}_fillSelfCheckOrChecklist(e,t){let n=ve(e.element)??this._doc;if(!n)return!1;let r=ke(n,'[class*="exit-ticket-pc--checked-div"]',this.win);if(r.length){for(let o of r){if(t?.aborted)return!1;let a=o.firstElementChild??o;if(a.style?.cursor==="auto")continue;if(!(U(a,this.win)||se(a,this.win)))return!1}return!0}let i=ke(n,"tbody tr.ant-table-row, tr.ant-table-row",this.win).filter(o=>!nr(o).includes("category-name"));if(!i.length)return!1;for(let o of i){if(t?.aborted)return!1;let a=o.querySelector('.anticon-border, [aria-label="border"]');if(a){if(!(U(a,this.win)||se(a,this.win)))return!1;continue}o.querySelector('.anticon-check, [aria-label="check"]')}return!0}async _fillVocabularyFlashcard(e,t){let n=ve(e.element)??this._doc?.body??null;if(!n)return!1;let r=()=>n.isConnected?n:this._doc?.body??n,i=0;if(this._flashcardStartDelayMs>0)try{await this._sleepMs(this._flashcardStartDelayMs,t)}catch{return!1}let o=()=>{let c=r();return Te(c.querySelector('#question-vocabulary-base-id, [id*="question-vocabulary"], .voc-card, .vocabulary-card, .vocCard')??c).slice(0,120)},a=c=>!!c.disabled||c.getAttribute("disabled")!==null||nr(c).includes("disabled"),l=c=>{let d=ke(c,'.vocActions .next, .action.next, .next-btn, .vocabulary-actions .next, button.next, .flashcard-next, [class*="next"]:not([class*="disabled"])',this.win).find(p=>!a(p));return d||ke(c,"button, a",this.win).find(p=>{if(a(p))return!1;let h=Te(p).trim().toLowerCase();return h==="next"||h==="下一词"||h==="下一个"})},u=o();for(let c=0;c<this._flashcardMaxClicks;c+=1){if(t?.aborted)return!1;let d=r();if(d.querySelector(".action.next.disabled"))return!0;let p=l(d);if(!p)return i>0||d.querySelector(".action.next.disabled")||this.log("  单词闪卡只有一张（未找到 next 按钮），视为已完成"),!0;if(!U(p,this.win))return!1;i+=1;try{await this._sleepMs(this._flashcardStepDelayMs,t)}catch{return!1}let h=o();h&&u&&h!==u&&this.log(`  单词闪卡第 ${i} 张：${h.slice(0,40)}`),u=h||u}return this.log(`  单词闪卡点击 ${i} 次后仍未结束`),!1}};var $m=90,Bm=30,Fm=300;function ci(s,e){return s||(typeof e=="function"?e:e&&typeof e.log=="function"?t=>e.log(t):()=>{})}var Um=[".video-box .popupBox .questionReplyBox",".popupBox .question-common-abs-choice",".questionReplyBox .question-common-abs-choice",".video-popup .question-common-abs-choice",".popupBox"],Hm='.option, .option-wrap .option, [class*="option"]',qm='.submit-btn, .confirm-btn, .ok-btn, button[type="submit"], .popup-submit, .questionReplyBox .submit, button';function Zr(s){return s?R(Q(s)||s.textContent||""):""}function Yr(s,e,t){try{return[...s.querySelectorAll(e)].filter(n=>F(n,t))}catch{return[]}}function Vm(s){let e=s.querySelector(".content, .option-content, .text, .choice-text, .component-htmlview, p");return Zr(e??s)}function Wm(s,e){let t=s.querySelector(".caption, .index, .option-label, .choice-label"),n=Zr(t).replace(/[.、)\]]/g,"").trim();return/^[A-Za-z]$/.test(n)?n.toUpperCase():String.fromCharCode(65+e)}function Gm(s){let e=`${s.getAttribute("class")??""} ${s.firstElementChild?.getAttribute("class")??""}`;return/\b(?:selected|checked|is-selected|is-checked)\b/i.test(e)&&!/unselected|deselected|not_selected|unchecked/i.test(e)}function xc(s,e,t){let n=ee(s,e);if(!n)return null;for(let r of Um)for(let i of Yr(n,r,e)){let o=Yr(i,Hm,e).filter(c=>c!==i&&(c.matches(".option")||c.closest(".option-wrap, .popupBox, .questionReplyBox")));if(o.length<2)continue;let a=zm(o);if(a.length<2)continue;let l=Zr(i).slice(0,800),u=$n(l.slice(0,200)).slice(0,16);if(!t?.has(u))return{element:i,text:l,options:a,key:u}}return null}function zm(s){let e=new Set,t=[];for(let n of s)e.has(n)||s.some(r=>r!==n&&n.contains(r))||(e.add(n),t.push({letter:Wm(n,t.length),text:Vm(n),element:n,is_selected:Gm(n)}));return t}function Ko(s){return[...String(s??"").toLowerCase().matchAll(/[a-z']{4,}/g)].map(e=>e[0])}function jm(s,e){if(!s.options.length)return"";let t=String(e??"").toLowerCase(),n=Ko(e),r=new Map;for(let l of n)r.set(l,(r.get(l)??0)+1);let i=new Set(Ko(s.text)),o="",a=0;for(let l of s.options){let u=Ko(l.text),c=0;for(let d of u)c+=(r.get(d)??0)*2,d.length>=7&&t.includes(d)&&(c+=1),i.has(d)&&(c+=3);c>a&&(a=c,o=l.letter)}return a>0?o:s.options[0]?.letter??""}function yc(s,e){let t=String(s??"").trim().toUpperCase(),n=[];for(let i of t.match(/[A-Z]/g)??[])e.includes(i)&&!n.includes(i)&&n.push(i);if(n.length)return n;let r=t.replace(/^[\d\s.、):：\]]+/,"");return e.includes(r)?[r]:[]}async function Qm(s,e={}){let t=ci(e.log,e.logger),n=e.now??(()=>Date.now()),r=e.sleepFn??(h=>oe(h,e.signal)),i=s.options.map(h=>h.letter),o="",a=String(e.transcript??"");if(e.officialAnswer)try{let h=await e.officialAnswer(s),f=yc(h??"",i);f.length&&(o=f[0],t(`   弹窗题使用官方答案：${o}`))}catch(h){t(`   弹窗题官方答案查询失败：${h instanceof Error?h.message:String(h)}`)}let l=e.aiClient;if(!o&&l&&l.enabled!==!1&&typeof l.ask=="function"){let h=["【视频弹窗题】请根据视频内容与题干选择答案，只返回一个选项字母。","注意题干中的 NOT / EXCEPT / INCORRECT / 不正确 等否定词：必须选择不符合的那一项。",`【题目】${s.text}`,...s.options.map(f=>`${f.letter}. ${f.text}`),...a?["【视频转写】",a.slice(0,12e3)]:[]].join(`
`);try{let f=await l.ask(h),g=yc(f??"",i);g.length?(o=g[0],t(`   弹窗题使用 AI 作答：${o}`)):t("   弹窗题 AI 未返回有效选项字母")}catch(f){t(`   弹窗题 AI 作答失败：${f instanceof Error?f.message:String(f)}`)}}o||(o=jm(s,a),o&&t(`   弹窗题降级为关键词匹配：${o}`)),o||(o=s.options[0]?.letter??"");let u=s.options.find(h=>h.letter===o)??s.options[0];if(!u?.element)return!1;U(u.element,u.element.ownerDocument.defaultView??null);let c=Yr(s.element,qm).filter(h=>/submit|confirm|ok|提交|确定|继续/i.test(Zr(h)||h.tagName)).at(-1);c&&(U(c,c.ownerDocument.defaultView??null)||se(c,c.ownerDocument.defaultView??null));let d=Math.max(100,e.popupSubmitTimeoutMs??3e3),p=n();for(;;){if(e.signal?.aborted)return!1;if(n()-p>=d||!(xc(s.element.ownerDocument,null,new Set)!==null))return!0;if(n()===p){try{await r(100)}catch{return!1}continue}try{await r(100)}catch{return!1}break}return!0}function Km(s){let e=s.element;return e?.querySelector?.("video")??e?.ownerDocument?.querySelector("video")??null}function Kr(s,e){try{e.loop!==void 0&&(s.loop=e.loop),e.muted!==void 0&&(s.muted=e.muted),e.playbackRate!==void 0&&(s.playbackRate=e.playbackRate),e.currentTime!==void 0&&(s.currentTime=e.currentTime)}catch{}}async function ui(s){try{let e=s.play();return e&&typeof e.then=="function"&&await e,!0}catch{return!1}}function It(s,e){let t=s[e];return typeof t=="number"&&Number.isFinite(t)?t:0}function Zo(s){return s.ended===!0}var Ym='.video-completed, .watched, .finished, [class*="completed"], [class*="finished"]';function li(s){if(!s)return!1;try{return!!s.querySelector?.(Ym)}catch{return!1}}async function Sc(s,e={}){let t=ci(e.log,e.logger),n=e.now??(()=>Date.now()),r=e.sleepFn??(S=>oe(S,e.signal)),i=Km(s);if(!i){let S=s.element??null;return li(S)||li(S?.ownerDocument??null)?(t("   视频已标记为完成，跳过"),!0):(t("   未找到 <video>，视频任务失败"),!1)}let o=i.closest('[class*="video"], .question-common-abs-reply')??i.parentElement??null,a=s.element??null;if(Zo(i)||li(o)||li(a))return t("   视频已标记为完成，跳过"),!0;let l=i.ownerDocument,u=e.win??l.defaultView??null,c=2;Kr(i,{muted:!0,playbackRate:c}),await ui(i)?t("   开始播放视频（静音 2x）"):t("   视频首次播放被拒绝，进入停滞自愈重试");let d=String(i.currentSrc??"")||String(i.getAttribute("src")??"")||String(i.querySelector("source[src]")?.getAttribute("src")??""),p="",h=!0,f=null;e.enableStt!==!1&&!!e.transcriber&&e.transcriber?.enabled!==!1&&e.transcriber&&d&&(h=!1,f=e.transcriber.transcribe(d,"en").then(S=>{S.trim()&&(p=S,e.aiClient?.addVideoTranscriptIfNew?.(S),t(`   视频转写完成（${S.length} 字符）`))}).catch(S=>{t(`   视频转写失败：${S instanceof Error?S.message:String(S)}`)}).finally(()=>{h=!0}));let m=e.maxWaitSeconds??(It(i,"duration")>0?It(i,"duration")/2+30:60),_=Math.max(1e3,m*1e3),b=Math.max(1e3,(e.stallAbortSeconds??$m)*1e3),x=Fm*1e3,y=n(),w=0,v=null,k=It(i,"currentTime"),E=n(),I=0,O=new Set;for(;;){if(e.signal?.aborted)return!1;if(Zo(i)){if(f&&!h){let A=Math.max(0,e.sttWaitTimeoutMs??3e4);A>0&&(t("   视频播放完成，等待视频转写结果…"),await Promise.race([f,r(A).catch(()=>{})])),h||t("   等待视频转写超时，跳过转写继续后续步骤")}return t("   视频播放完成"),!0}let S=n(),C=It(i,"currentTime");Math.abs(C-k)>.01&&(k=C,E=S);let T=xc(l,u,O);if(T&&S-I>=500){I=S,v=S,O.add(T.key),t(`   检测到视频弹窗题：${T.text.slice(0,60)}`);try{await Qm(T,{aiClient:e.aiClient,transcript:p,log:t,now:n,sleepFn:r,signal:e.signal,popupSubmitTimeoutMs:1500,officialAnswer:e.officialAnswer})}finally{v!==null&&(w+=n()-v),v=null}Kr(i,{muted:!0,playbackRate:c}),await ui(i),E=n()}if(v!==null&&S-v>x)return t("   视频弹窗处理累计超过 300s，放弃当前任务"),!1;let L=S-E;if(L>=3e3&&(T||(t("   视频停滞 3s，重新尝试播放"),Kr(i,{muted:!0,playbackRate:c}),await ui(i)),L>=b))return t(`   视频连续 ${Math.round(b/1e3)}s 无进度，放弃当前任务`),!1;if(S-y-w>=_)return t("   等待视频播放完成超时"),!1;try{await r(500)}catch{return!1}}}function Zm(s){let e=s.element;return e?[...e.querySelectorAll("audio[src], audio")].filter(t=>t.tagName==="AUDIO"):[]}function wc(s,e){let t=s,n=Object.keys(t).find(i=>i.startsWith("__reactFiber$")||i.startsWith("__reactInternalInstance$"));if(!n)return;let r=t[n];for(let i=0;r&&i<12;i+=1,r=r.return){let o=r.stateNode;if(!(typeof o?.state?.speed!="number"||typeof o.state.muted!="boolean"||typeof o.speed!="function"||typeof o.mute!="function")){try{o.state.speed!==e&&o.speed(e),o.state.muted!==!0&&o.mute(!0)}catch{}return}}}async function kc(s,e={}){let t=ci(e.log,e.logger),n=e.now??(()=>Date.now()),r=e.sleepFn??(c=>oe(c,e.signal)),i=Zm(s);if(!i.length)return t("   未找到 <audio>，音频任务失败"),!1;let o=Math.max(1,e.audioStallSeconds??Bm),a=Math.min(2,Math.max(.25,Number(e.playbackRate??2)||2)),l=(()=>{try{return String(i[0].ownerDocument?.defaultView?.location?.href??"")}catch{return""}})(),u=0;for(let c of i){if(e.signal?.aborted)return!1;let d=It(c,"duration"),p=It(c,"currentTime"),h=p>1&&(d<=0||p<d-2);if(wc(c,a),Kr(c,{loop:!1,muted:!0,playbackRate:a,...h?{}:{currentTime:0}}),t(`   开始播放音频（静音 ${a}x${d>0?`，时长 ${Math.round(d)}s`:""}${h?`，从 ${Math.round(p)}s 续播`:""}）`),!await ui(c))return t("   音频播放失败"),!1;let f=n(),g=It(c,"currentTime"),m=n();for(;;){if(e.signal?.aborted)return!1;if(!c.isConnected)return t("   音频元素已随页面切换卸载，停止当前任务"),!1;let _=(()=>{try{return String(c.ownerDocument?.defaultView?.location?.href??"")}catch{return l}})();if(l&&_&&_!==l)return t("   页面已切换，停止当前音频任务"),!1;if(c.error)return t("   音频播放出错"),!1;(c.muted!==!0||Math.abs(It(c,"playbackRate")-a)>.01)&&(wc(c,a),Kr(c,{muted:!0,playbackRate:a}));let b=n(),x=It(c,"currentTime");if(Zo(c)&&x>0){u+=1;break}if(Math.abs(x-g)>.01&&(g=x,m=b),b-m>=o*1e3)return t(`   音频 ${Math.round(o)}s 无进度，任务失败`),!1;if(e.maxWaitSeconds&&b-f>=e.maxWaitSeconds*1e3)return t("   音频播放超时，任务失败"),!1;try{await r(250)}catch{return!1}}}return u===i.length&&u>0}function Xm(s){let e=[];for(let t of s.querySelectorAll("audio, audio source")){let n=String(t.getAttribute("src")??"").trim();if(!n)continue;let r=n.split("#")[0];r&&!e.includes(r)&&e.push(r)}return e}var Jm=[".record-icon.button-record",".button-record",".oral-record-btn",".record-btn",".record-button",'[class*="record"][class*="btn"]','[class*="sentencesToRead--record-circle-player"]'].join(", ");function e_(s,e){return Yr(s,Jm,e).length>0}function t_(s,e){if(Yr(s,"audio[src], audio",e).some(n=>n.getAttribute("src")||n.querySelector("source[src]"))||Yo(s).some(n=>!n.closest('.paragraphPlayerContainer, .record-button-wrap, [class*="sentencesToRead--"]')))return!0;if(s.querySelector('.audio-material-wrapper, .question-audio, [class*="audio-material--"], [class*="audio--audio-player"]'))return Yo(s).length>0;let t=Zr(s.querySelector('.layout-direction-container, .abs-direction, [class*="pclayout--direction"]'));return/\b(?:listen|audio|hear|talk|conversation)\b/i.test(t)?Yo(s).length>0:!1}function Yo(s){return[...s.querySelectorAll("audio, audio source")].filter(e=>String(e.getAttribute("src")??"").trim())}async function vc(s={}){let e=ci(s.log,s.logger),t=ee(s.doc,s.win),n=s.stopRequested;if(n?.())return!1;if(!t)return e("   无法定位当前文档，跳过音频转写"),!1;let r=s.parser??new Xt({win:s.win,log:e});if(t.querySelector("video"))return!0;if(s.officialAnswerCovered)return e("   官方答案已覆盖本页，跳过音频转写"),!0;if(s.skipTranscription)return e("   该页不需要作答，跳过音频转写"),!0;if(e_(t,s.win)||r.isAudioOnlyPage(t)||!t_(t,s.win))return!0;let i=Xm(t);if(!i.length)return e("   未找到有效音频URL，停止当前任务"),!1;let o=s.state??{processedTabs:new Set,processedContext:null},a=s.aiClient&&"materialMessages"in s.aiClient?s.aiClient.materialMessages:void 0;a!==void 0&&o.processedContext!==a&&(o.processedTabs.clear(),o.processedContext=a);let l=i.filter(c=>!o.processedTabs.has(c.split("#")[0]));if(!l.length)return!0;let u=s.transcriber;if(!u||u.enabled===!1)return e("   未启用在线音频转写，跳过转写并继续（不使用空转写答题）"),!0;for(let c=0;c<l.length;c+=1){if(n?.()||s.signal?.aborted)return!1;let d=l[c];e(`   音频转写 ${c+1}/${l.length}...`);let p="";try{p=await u.transcribe(d,"en")}catch(h){return e(`   音频转写异常：${h instanceof Error?h.message:String(h)}`),!1}if(n?.()||s.signal?.aborted)return!1;if(!String(p??"").trim())return e("   音频转写为空"),!1;s.aiClient?.addAudioTranscriptIfNew(p),o.processedTabs.add(d.split("#")[0]),e(`   音频转写完成（${p.length}字符）`)}if(s.onTranscript)try{s.onTranscript("audio")}catch(c){e(`   预取答案启动失败: ${c instanceof Error?c.message:String(c)}`)}return!0}var Tc=new Set(["choice","true_false","fill","dropdown","text","sorting","link_match"]),n_=new Set(["VIDEO","AUDIO","VOCABULARY_FLASHCARD","SELF_CHECK","DISCUSSION_BOARD"]),rr=new Set(["RECORD","ORAL_ALOUD"]),Xo='[data-lexical-node-type="insert-video"], [data-lexical-node-type="insert-audio"]';function He(s,e){return String(s?.getAttribute(e)??"").trim()}function Jo(s){if(!s)return!1;let e=s.closest('[data-lexical-node-type="insert-audio"]')??s;return He(e,"data-media-inline").toLowerCase()==="true"}function r_(s){let e=He(s,"data-subtitle-array")||He(s.querySelector("[data-subtitle-array]"),"data-subtitle-array");if(!e)return"";try{let t=JSON.parse(e);if(!Array.isArray(t))return"";let n=t.filter(i=>!!i&&typeof i=="object"&&typeof i.fileUrl=="string");if(!n.length)return"";let r=n.find(i=>{let o=String(i.suffix??"").toLowerCase(),a=String(i.fileType??"").toLowerCase(),l=String(i.fileUrl??"").toLowerCase();return o==="vtt"||a.includes("vtt")||/\.vtt(?:$|[?#])/i.test(l)})??n.find(i=>{let o=String(i.suffix??"").toLowerCase(),a=String(i.fileType??"").toLowerCase(),l=String(i.fileUrl??"").toLowerCase();return o==="srt"||a.includes("srt")||/\.srt(?:$|[?#])/i.test(l)});return r?String(r.fileUrl??"").trim():""}catch{return""}}var s_=/^\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}(?:\s|$)/;function i_(s){let e=String(s??"").replace(/^\uFEFF/,""),t=e.trimStart();if(!t||/^(?:<!doctype\b|<html\b|<head\b|<body\b|<\?xml\b)/i.test(t)||/<(?:html|head|body|title|script|style)\b/i.test(e))return"";let n=e.replace(/\r\n?/g,`
`).split(`
`),r=[],i=!1,o=!1,a=0;for(let l of n){let u=l.trim();if(!u){i=!1,o=!1;continue}if(i||/^WEBVTT\b/i.test(u))continue;if(/^(?:NOTE|STYLE|REGION)\b/i.test(u)){i=!0,o=!1;continue}if(/^(?:Kind|Language)\s*:/i.test(u))continue;if(s_.test(u)){a+=1,o=!0;continue}if(!o)continue;let c=u.replace(/<[^>]+>/g," ").replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/&quot;/gi,'"').replace(/&#39;/gi,"'").replace(/\s+/g," ").trim();c&&r[r.length-1]!==c&&r.push(c)}return a===0?"":r.join(" ").replace(/\s+/g," ").trim()}function o_(s){return{...q,...s??{}}}function a_(s){let e=String(s??"").trim();if(!e)return"";try{let t=new URL(e),n=t.hash?t.hash.slice(0,96):"";return`${t.origin}${t.pathname}${t.search?"?…":""}${n}`}catch{return e.replace(/[?#].*$/,"").slice(0,120)}}function l_(s){return String(s?.textContent??"").replace(/\s+/g," ").trim()}function u_(s){let e=s.element;if(!e)return"";for(let n of["data-question-id","data-qid","data-id","data-q","data-item-id","id"]){let r=String(e.getAttribute(n)??"").trim();if(r)return`${n}=${r}`}let t=e.querySelector("[data-question-id], [data-qid], [data-q], [data-id], [data-item-id]");if(t)for(let n of["data-question-id","data-qid","data-q","data-id","data-item-id"]){let r=String(t.getAttribute(n)??"").trim();if(r)return`${n}=${r}`}return""}function c_(s,e){if(!s||!e||e.length<=s.length||e.length-s.length>24)return!1;let n=0;for(;n<s.length&&s.charCodeAt(n)===e.charCodeAt(n);)n+=1;let r=0;for(;r<s.length-n&&s.charCodeAt(s.length-1-r)===e.charCodeAt(e.length-1-r);)r+=1;return n+r>=s.length}function ea(s,e){let t=s.querySelector(".comp-question-progress .percent"),n=String(t?.style?.width??"").trim(),r=At(s),i=e.map(g=>K(g)),o=i.join(","),a=e[0]?.element??null,l=a?.querySelector?.("input, textarea")??s.querySelector(".layoutBody-container input, .layoutBody-container textarea")??null,u=Array.from(s.querySelectorAll("button, a")).some(g=>{if(!F(g,s.defaultView))return!1;let m=l_(g);return m==="上一题"||m==="上一页"}),c=!!dt(s),d=e.map(g=>u_(g)).filter(Boolean).join("|"),p=e.map(g=>(g.options??[]).map(m=>`${String(m.letter??"").trim()}:${String(m.text??"").replace(/\s+/g," ").trim()}`).join("||")).join("###"),h=e.map(g=>String(g.text??"").replace(/\s+/g," ").trim()),f=i.some(g=>["FILL_IN","BANKED_CLOZE","LISTENING_FILL_IN","TEXT","MY_VOICE_TEXT"].includes(g));return{progressWidth:n,directions:r,typeList:o,firstEl:a,firstInput:l,hasPrevBtn:u,hasSubmitBtn:c,questionIds:d,optionKey:p,stems:h,hasTextInputType:f}}function Ec(s,e){if(s.progressWidth&&e.progressWidth&&s.progressWidth!==e.progressWidth||s.firstEl&&!s.firstEl.isConnected||s.firstInput&&!s.firstInput.isConnected||s.typeList!==e.typeList||s.directions&&e.directions&&s.directions!==e.directions||s.hasSubmitBtn!==e.hasSubmitBtn||s.hasPrevBtn!==e.hasPrevBtn||s.questionIds&&e.questionIds&&s.questionIds!==e.questionIds||s.optionKey!==e.optionKey||s.stems.length!==e.stems.length)return!0;for(let t=0;t<s.stems.length;t+=1){let n=s.stems[t]??"",r=e.stems[t]??"";if(n!==r&&!(s.hasTextInputType&&c_(n,r)))return!0}return!1}function ta(s){let e=An(s)?.rateLimitCode;return e?{outcome:"rate_limited",reason:`平台限制提交频率（${e}），请休息几分钟后再继续学习`}:{outcome:"error",reason:"提交未被确认"}}var Xr=class{config;logger;aiClient;vocabStore;transcriber;synthesizer;answerProvider;accuracy;v2Parser;v2Executor;v3Parser;v3Executor;promptBuilder;media;sleepFn;now;_doc;_win;_signal;_retryHint;_fetchText;_logHook;_solvesMedia;_providerPrepared=!1;_aiContextKey="";_processedGroups=new Set;_processedVideos=new Set;_playedMediaElements=new Set;_transcribedMediaUrls=new Set;_quizFrameHandled=!1;_customV3Parser;_customV3Executor;lastQuizOutcome=null;constructor(e={}){this.config=o_(e.config),this._doc=e.doc??null,this._win=e.win??null,this._signal=e.signal,this._retryHint=String(e.retryHint??"").trim(),this._fetchText=e.fetchText,this._logHook=e.log,this.logger=e.logger??new vn({config:this.config}),this.aiClient=e.aiClient!==void 0?e.aiClient:lt(this.config)?new kn({config:this.config,log:t=>this._log(t)}):null,this.vocabStore=e.vocabStore??new Sn,e.vocabStore||this.vocabStore.loadFromStorage(),this.transcriber=e.transcriber!==void 0?e.transcriber:new Ks(this.config,{log:t=>this._log(t)}),this.synthesizer=e.synthesizer!==void 0?e.synthesizer:new Ys(this.config,{log:t=>this._log(t)}),this.answerProvider=e.answerProvider!==void 0?e.answerProvider:new xn(this.config,{log:t=>this._log(t),document:this._doc,win:this._win,openId:Nt(Dt(this._win))??""}),this.accuracy=e.accuracy??gn.fromConfigValue(this.config.target_accuracy),this.sleepFn=e.sleepFn??(t=>t>0?oe(t,e.signal):Promise.resolve()),this.now=e.now??(()=>Date.now()),this.promptBuilder=e.promptBuilder??new zn(this.vocabStore),this.v2Parser=e.v2Parser??new Xt({win:this._win,log:this._log}),this.v2Executor=e.v2Executor??new ai({win:this._win,log:this._log,sleepFn:this.sleepFn,now:this.now,signal:this._signal}),this._customV3Parser=!!e.v3Parser,this._customV3Executor=!!e.v3Executor,this.v3Parser=e.v3Parser??new Ct({win:this._win,log:this._log,sleepFn:this.sleepFn,now:this.now}),this.v3Executor=e.v3Executor??new Ln({win:this._win,log:this._log,sleepFn:this.sleepFn,now:this.now,signal:this._signal,config:this.config,synthesizer:this.synthesizer}),this.media={solveVideoQuestion:e.media?.solveVideoQuestion??Sc,solveAudioQuestion:e.media?.solveAudioQuestion??kc,solveRecordQuestion:e.media?.solveRecordQuestion??ic,preprocessAudioTranscriptIfNeeded:e.media?.preprocessAudioTranscriptIfNeeded??vc},this._solvesMedia=this.media}get document(){return ee(this._doc,this._win)}_log=(e,t)=>{try{this._logHook?.(e,t)}catch{}try{t?this.logger.log(e,t):this.logger.info(e)}catch{}};_stop(e){return!!(e??this._signal)?.aborted}_sleepWith(e){return e??this._signal?async t=>{if((e??this._signal)?.aborted)throw new Error("已停止");await this.sleepFn(t)}:this.sleepFn}async waitForContentChange(e,t,n=3e4,r=500,i,o,a=0,l){let u=Math.max(0,n),c=Math.max(1,Math.trunc(r)),d=Math.max(1,Math.ceil(u/c)+1),p=this.now(),h=new Set(o??[]);if(t&&h.add(t),a>0){if(this._stop(i))return!1;try{await this.sleepFn(a)}catch{return!1}}for(let f=0;f<d;f+=1){if(this._stop(i))return!1;let g=this.v2Parser.parseAll(e),m=Tt(g,e);if(m!=="empty"){if(l){let _=ea(e,g);if(Ec(l,_))return!0}else if(!h.has(m))return!0}if(this.now()-p>=u)return!1;try{await this.sleepFn(c)}catch{return!1}}return!1}_retryHintFor(e){return String(e.retryHint??this._retryHint??"").trim()}_withRetryHint(e,t){let n=String(t??"").trim();return n?`${e}

【平台答案解析】
${n.slice(0,2e3)}`:e}isScoreAbnormal(e,t=[]){if(e==null||!Number.isFinite(Number(e)))return!1;let[n,r]=mn(this.config.target_accuracy),i=t.some(a=>a==="RECORD"||a==="ORAL_ALOUD"||a==="MY_VOICE_TEXT"),o=_s(Number(this.config.score_threshold),[n,r],{isRecordOrSubjective:i,recordScoreThreshold:Number(this.config.record_score_threshold)});return Number(e)<o}async solveV2Task(e={}){let t=ee(e.doc??this._doc,e.win??this._win);if(!t)return{outcome:"error",reason:"无法定位当前文档"};let n=e.win??this._win??t.defaultView;yu(n);let r=e.signal??this._signal,i=this._retryHintFor(e),o=Math.max(0,e.pageChangeTimeoutMs??3e4),a=Math.max(1,Math.trunc(e.pageChangePollMs??500)),l=Math.max(1,Math.min(50,e.maxPages??50));this._processedVideos.clear();let u=[],c=0,d=0,p=String(e.pageSignature??""),h=null,f=null,g=!1,m=Math.max(0,e.readyTimeoutMs??(Ne(t.defaultView)?6e3:0)),_=this._documentHref(t);_&&_!==this._aiContextKey&&(this._aiContextKey=_,this.aiClient?.forceReset?.(_));for(let b=0;b<l;b+=1){if(this._stop(r))return{outcome:"error",reason:"已停止"};let x=this.v2Parser.parseAll(t);if(this.v2Parser.incomplete)return this._log("页面存在未解析的交互容器，安全中止且不提交","error"),{outcome:"error",reason:"解析不完整"};let y=()=>{let D=[...t.querySelectorAll('[class*="circleTabsBox"] a')],z=D.findIndex(j=>j.classList.contains("selected"));if(z>=0){for(let j=z+1;j<D.length;j+=1)if(D[j].classList.contains("discompelet"))return D[j];return null}return D.find(j=>j.classList.contains("discompelet"))??null},w=async D=>{let z=Tt(x,t),j=n?.location?.href??"";U(D,n);let le=Math.min(o,8e3),re=this.now();for(;this.now()-re<le&&!this._stop(r);){if((n?.location?.href??"")!==j)return await this.sleepFn(250),!0;let G=Tt(this.v2Parser.parseAll(t),t);if(G!==z&&G!=="empty")return!0;await this.sleepFn(Math.min(200,a))}return!1},v=()=>{if(this.v2Parser.isSubmittedAnalysisView?.(t))return!0;if(this._retryHint)return!1;let D=t.querySelector('[class*="submit-bar-pc--submit-info"], [class*="objective-report-info"], footer, [class*="submit-bar-pc--container"]')?.textContent??"";return/首次提交时间\s*[:：]/.test(D)?!0:!!t.querySelector('[class*="circleTabsBox"] a.selected.compelet')},k=async()=>{let D=b<l-1?y()??vt(t)??kr(t):null;return D?(this._log("当前子页已作答，自动跳过并翻到下一页"),await w(D)?"continued":(this._log("已作答子页翻页未生效，停止并保留未完成","warning"),{outcome:"error",reason:"切换页签未生效",pages:c,question_types:u})):(this._log("该页已提交（当前处于解析视图），自动跳过"),{outcome:"already_done",pages:c,question_types:u})};if(v()){let D=await k();if(D==="continued")continue;return D}if(x.find(D=>this.v2Parser.isAttachmentUploadQuestion?.(D)))return this._log("检测到附件上传题，不在适配范围内，跳过处理","warning"),{outcome:"skipped_unsupported",reason:"附件上传题不在适配范围内",pages:c,question_types:u};if(t.querySelector('[class*="sequence-pc--sequence-container"]')){let D=b<l-1?vt(t)??y():null;if(D&&(this._log("检测到图文拖拽配对题，暂不支持自动作答，跳过并切换下一题","warning"),await w(D)))continue;return this._log("检测到图文拖拽配对题，暂不支持自动作答，跳过处理","warning"),{outcome:"skipped_unsupported",reason:"图文拖拽配对题暂不支持自动作答",pages:c,question_types:u}}let I=t.querySelector("#load-success");if(I&&F(I,n)){let D=I.querySelector("#success-ok, .success-sure");D&&U(D,n)}if(!x.length&&b===0){let D=()=>[...t.querySelectorAll('[class*="utButtonStyle--toDoButton"], button')].find(G=>F(G,n)&&(G.matches('[class*="utButtonStyle--toDoButton"]')||/^(?:开始做题|开始答题)$/.test((G.textContent??"").trim()))),z=this.v2Parser.pageNeedsAnswer(t),j=this.v2Parser.incomplete,le=D(),re=En(t);if(!le&&!re&&!z.needsAnswer&&z.nonAnswerContainers===0&&m>0){let G=this.now();for(;this.now()-G<m&&!this._stop(r)&&(await this.sleepFn(250),x=this.v2Parser.parseAll(t),j=this.v2Parser.incomplete,z=this.v2Parser.pageNeedsAnswer(t),le=D(),re=En(t),!(x.length||le||re||z.needsAnswer||z.nonAnswerContainers>0)););}if(!x.length&&!re&&le&&(this._log(`检测到单元测试入口（${(le.textContent??"").trim()||"开始做题"}），自动进入试卷…`),await hs(n,async G=>{G&&(G.redirectSameTab=!0),U(le,n);let ot=Math.min(5e3,Math.max(800,m)),wi=this.now();for(;this.now()-wi<ot&&!this._stop(r)&&(await this.sleepFn(200),re=En(t),!(re||G&&G.urls.length>0||this.v2Parser.parseAll(t).length>0)););G&&G.urls.length>0&&this._log(`已捕获单元测试地址：${G.urls[0].slice(0,80)}`)}),re=re??En(t),x=this.v2Parser.parseAll(t),j=this.v2Parser.incomplete,z=this.v2Parser.pageNeedsAnswer(t)),!x.length&&re&&e.onUnitTestFrame){let G=await e.onUnitTestFrame(re,t);if(G)return{...G,pages:G.pages??Math.max(1,c)}}if(!x.length){if(!j&&z.nonAnswerContainers>0&&!z.needsAnswer){let G=b<l-1?y()??vt(t)??kr(t):null;if(G){if(this._log(`该页无需作答，自动切换到下一页签：${(G.textContent??"").trim()||"下一页"}`),await w(G))continue;return this._log("存在下一页签但内容未变化，停止并保留未完成","warning"),{outcome:"error",reason:"切换页签未生效",pages:c,question_types:u}}return this._log("该页无需作答（未检测到作答控件），跳过并继续"),{outcome:"skipped_no_answer",pages:c,question_types:u}}return this._log("未确认有可处理内容，保留任务为未完成","error"),{outcome:"error",reason:"未确认有可处理内容，保留任务为未完成",pages:c,question_types:u}}if(j)return this._log("页面存在未解析的交互容器，安全中止且不提交","error"),{outcome:"error",reason:"解析不完整"};if(v()){let G=await k();if(G==="continued")continue;return G}if(t.querySelector('[class*="sequence-pc--sequence-container"]')){let G=b<l-1?y()??vt(t):null;if(G&&(this._log("检测到图文拖拽配对题，暂不支持自动作答，跳过并切换下一题","warning"),await w(G)))continue;return this._log("检测到图文拖拽配对题，暂不支持自动作答，跳过处理","warning"),{outcome:"skipped_unsupported",reason:"图文拖拽配对题暂不支持自动作答",pages:c,question_types:u}}}let O=Tt(x,t),S=ea(t,x);if(p&&O===p&&(!h||!Ec(h,S)))return this._log("翻页后题目未变化，停止并保留未完成","warning"),{outcome:"error",reason:"翻页未生效"};if(p=O,h=S,c+=1,u.push(...x.map(D=>K(D))),this._populateVocabulary(t),!x.length)break;let C=x.filter(D=>!["VIDEO","AUDIO"].includes(K(D))),T=C.filter(D=>rr.has(K(D))),L=C.filter(D=>!rr.has(K(D)));if(!C.length){let D=!0;for(let re of x)if(K(re)==="VIDEO")if(!await this._solvesMedia.solveVideoQuestion(re,this._mediaDeps()))D=!1;else{let ot=re.element?.querySelector?.("video")??t.querySelector("video"),ha=(String(ot?.getAttribute("src")??"")||String(ot?.currentSrc??"")).split("#")[0];ha&&this._processedVideos.add(ha)}else await this._solvesMedia.solveAudioQuestion(re,this._mediaDeps())||(D=!1);if(!D)return{outcome:"error",reason:"音视频播放失败"};let z=b===l-1?null:vt(t);if(!z){if(e.autoSubmit??this.config.auto_submit!==!1){let ot=await this._submitPageIfPresent(t,n,r,e.submitTimeoutMs);if(ot===!1)return{...ta(n),pages:c,question_types:u};ot===!0&&(f=ln(t)??We(t))}let G=b<l-1?y()??kr(t):null;if(G){let ot=Tt(this.v2Parser.parseAll(t),t);if(this._log(`切换到下一个子页/页签：${(G.textContent??"").trim()||"下一页"}`),U(G,n),await this.waitForContentChange(t,ot,o,a,r))continue;if(this._stop(r))return{outcome:"error",reason:"已停止",pages:c,question_types:u}}break}let j=Tt(this.v2Parser.parseAll(t),t);if(U(z,n),!await this.waitForContentChange(t,j,o,a,r))return this._stop(r)?{outcome:"error",reason:"已停止",pages:c,question_types:u}:(this._log("存在下一页按钮但内容未变化，停止翻页","warning"),{outcome:"error",reason:"翻页未生效",pages:c,question_types:u});continue}let P=t.querySelector("video");if(P&&C.length>0){let z=(String(P.getAttribute("src")??"")||String(P.currentSrc??"")||"inline-video").split("#")[0]||"inline-video";if(!this._processedVideos.has(z)&&(this._processedVideos.add(z),this._log("检测到混合页视频，先播放视频并处理弹窗，再作答文字题"),!await this._solvesMedia.solveVideoQuestion({number:0,text:"",q_type:"VIDEO",element:P.parentElement??t.body},this._mediaDeps())))return{outcome:"error",reason:"视频播放失败",pages:c,question_types:u}}if(C.find(D=>K(D)==="DISCUSSION_BOARD")&&!this._aiEnabled())return this._log("讨论区发帖需要 AI 作答，但未配置 AI 接口，跳过该任务","warning"),{outcome:"skipped_no_ai",pages:c,question_types:u};let M=[],N=!1,B=L,W=B.filter(D=>this._questionNeedsAi(D)),X=B.some(D=>!["SELF_CHECK","CHECKLIST","VOCABULARY_FLASHCARD","EVALUATION"].includes(K(D)))?await this._prepareProvider(t,e.url,e.urlCandidates,e.openId):null,H=X?this._officialCoverage(B):null;if(X&&H){let D=Zi(X,B,null,{log:z=>this._log(z,"info")});if(D){let[z,j]=D;M=j,N=!0,X.consume?.(z),this._log(`官方答案命中本页（${j.length} 题），跳过转写与 AI`)}else X.markFallback?.(),X.abandon?.("本页题目无可用官方答案（主观题或结构不匹配）"),this._log("官方答案与本页结构不匹配，回落 AI","warning")}else X&&H===!1&&(X.abandon?.("本页含接口未覆盖的题型"),this._log("官方答案接口未覆盖本页题型，本任务后续改用 AI","warning"));let de=async()=>{if(!await this._solvesMedia.preprocessAudioTranscriptIfNeeded({doc:t,win:n,aiClient:this.aiClient,transcriber:this.transcriber,skipTranscription:e.skipTranscription??(x.every(re=>rr.has(K(re)))||x.some(re=>K(re)==="VIDEO")),stopRequested:()=>this._stop(r),onTranscript:i?void 0:e.onTranscript,log:this._log,signal:r,parser:this.v2Parser}))return null;await this._preprocessItestAudio(W,r),i||this._addPageContext(t);let z=await this._askV2Questions(W,t,e,r);if(!z)return null;let j=new Map;W.forEach((re,G)=>j.set(re,z[G]??""));let le=B.map(re=>j.get(re)??"");return this.accuracy.enabled&&le.length&&(le=this.accuracy.applyToItems(B.map((G,ot)=>[G,le[ot]]),{enforceSubmitFloor:!1})[0]),le};if(!M.length&&!W.length)M=B.map(()=>"");else if(M.length)this.accuracy.enabled&&(M=this.accuracy.applyToItems(B.map((z,j)=>[z,M[j]]),{enforceSubmitFloor:!1})[0]);else{if(!this._aiEnabled()&&W.length)return this._log("未配置 AI 接口，跳过该任务","warning"),{outcome:"skipped_no_ai",pages:c,question_types:u};let D=await de();if(!D)return this._log("音频转写或 AI 作答失败，安全中止且不答题","error"),{outcome:"error",reason:"AI 未返回答案"};M=D}let ue=async()=>{for(let D=0;D<B.length;D+=1){if(this._stop(r))return null;let z=B[D];if(!await this.v2Executor.execute(z,M[D]??"",{exactOfficialMode:N,signal:r}))return this._log(`题目 ${z.number} 作答失败`,"warning"),D}return B.length},V=await ue();if(V===null)return{outcome:"error",reason:"已停止"};if(V<B.length&&N){if(this._log(`官方答案写入未完全成功（${V}/${B.length}），回落 AI 流程`,"warning"),X?.markFallback?.(),M=[],N=!1,!this._aiEnabled())return this._log("官方答案未能完成本页且未配置 AI 接口，跳过该任务","warning"),{outcome:"skipped_no_ai",pages:c,question_types:u};let D=await de();if(!D)return this._log("音频转写或 AI 作答失败，安全中止且不答题","error"),{outcome:"error",reason:"AI 未返回答案"};if(M=D,V=await ue(),V===null)return{outcome:"error",reason:"已停止"}}if(V<B.length){let D=B[V];return this._log(`题目 ${D.number} 作答失败，保留未完成`,"error"),{outcome:"error",reason:`题目 ${D.number} 作答失败`}}d+=B.length;let Y=T.filter(D=>!bn(D,this.config.skip_record_mode)),ge=new Set(Y),ie=T.filter($s),pe=Y.filter($s),Ee=ie.length!==pe.length,Ae=[];if(pe.length&&!Ee){let D=pe.reduce((j,le)=>j+Bs(le),0),z=X??await this._prepareProvider(t,e.url,e.urlCandidates,e.openId);if(z?.active&&!z.abandoned&&D>0)try{let j=z.peekAligned(D);if(j){let[le,re]=j,G=xu(re,D,{hasTextQuestions:B.length>0,textUsedOfficial:N});G&&(Ae=G,z.consume?.(le),this._log(`口语题命中官方答案（${G.length} 句），优先按官方参考句合成朗读`))}}catch{}}if(!Ae.length&&pe.length>1&&this._aiEnabled()){let D=[],z=0;for(let j of pe){let le=j.record_items??[];if(!le.length){z+=1;continue}for(let re of le){let G=String(re.text??re.prompt??"").trim();!String(re.url??"").trim()&&Me(G)&&D.push({index:z,template:G,context:String(re.context??""),wordBank:String(re.word_bank??"")}),z+=1}}if(D.length>1){let j=await Ar(pe[0],D,{aiClient:this.aiClient});if(j.size>0){let le=pe.reduce((re,G)=>re+Bs(G),0);Ae=Array.from({length:le},(re,G)=>j.get(G)??""),this._log(`口语选词填空题已批量补全 ${j.size}/${D.length} 句`)}}}let Re=0;for(let D of T){let z;if(Ae.length&&ge.has(D)&&$s(D)){let le=Bs(D);z=Ae.slice(Re,Re+le),Re+=le}let j=await this._solveSpeaking(D,r,{officialScripts:z});if(j==="skipped_no_ai")return{outcome:"skipped_no_ai",pages:c,question_types:u};if(j==="skipped_record"){g=!0;continue}if(j!=="done")return this._stop(r)?{outcome:"error",reason:"已停止"}:(this._log("录音题未完成，停止当前页","error"),{outcome:"error",reason:"录音题未完成",pages:c,question_types:u});d+=1}let ce=e.autoSubmit??this.config.auto_submit!==!1,ir=B.some(D=>!["SELF_CHECK","CHECKLIST","VOCABULARY_FLASHCARD","DISCUSSION_BOARD"].includes(K(D))),or=this._isSelfSubmittingRecordPage(B,T),ar=T.length>0&&!g?dt(t):null,sd=ar!==null&&!this._isQuizButtonDisabled(ar)&&T.some(D=>D.record_items?.some(z=>z.role_play===!0)),da=ar!==null&&(!or||sd),id=B.length>0&&B.every(D=>["SELF_CHECK","CHECKLIST","VOCABULARY_FLASHCARD","DISCUSSION_BOARD"].includes(K(D)));if(this._stop(r))return{outcome:"error",reason:"已停止"};let pa=id?null:vt(t);if(pa){try{t.activeElement?.blur?.()}catch{}if(Ne(n))try{await this.sleepFn(50)}catch{return{outcome:"error",reason:"已停止"}}let D=this.v2Parser.parseAll(t),z=Tt(D,t),j=ea(t,D),le=new Set([O,z]);if(U(pa,n),!await this.waitForContentChange(t,z,o,a,r,le,Ne(n)?Math.min(200,a):0,j))return this._stop(r)?{outcome:"error",reason:"已停止",pages:c,question_types:u,answered:d}:(this._log("存在下一页按钮但内容未变化，停止翻页","warning"),{outcome:"error",reason:"翻页未生效",pages:c,question_types:u,answered:d});continue}if(ce&&(ir||da)){let D=dt(t);if(D){if(U(D,n),!await _o({doc:t,win:n,signal:r,timeoutMs:e.submitTimeoutMs??18e3,logger:j=>this._log(j),submitFn:()=>{let j=dt(t);return j?U(j,n):!1},sleepFn:this._sleepWith(r),nowFn:this.now,pollMs:50}))return{...ta(n),pages:c,question_types:u,answered:d};f=ln(t)??We(t)}else return this._log("未找到提交按钮，保留任务为未完成","error"),{outcome:"error",reason:"未找到提交按钮",pages:c,question_types:u}}else or&&!da&&!g&&this._log("本页录音已逐条上传/评分，无需点击提交");let yi=b<l-1?y()??kr(t):null;if(yi){let D=Tt(this.v2Parser.parseAll(t),t);if(this._log(`切换到下一个子页/页签：${(yi.textContent??"").trim()||"下一页"}`),U(yi,n),await this.waitForContentChange(t,D,o,a,r))continue;return this._stop(r)?{outcome:"error",reason:"已停止",pages:c,question_types:u,answered:d}:(this._log("存在下一页签但内容未变化，停止并保留未完成","warning"),{outcome:"error",reason:"切换页签未生效",pages:c,question_types:u,answered:d})}break}return d===0&&g?{outcome:"skipped_record",reason:"录音题已跳过",pages:c,question_types:u}:(this._log(`v2 任务完成：${d===0&&u.every(b=>["VIDEO","AUDIO"].includes(b))?"媒体内容已完成":`${d} 题`}${f!==null?`，得分 ${f}`:""}`,"success"),{outcome:"done",score:f,pages:c,question_types:u,answered:d})}async _submitPageIfPresent(e,t,n,r){let i=dt(e);return i?(this._log("播放完成，点击提交"),U(i,t),await _o({doc:e,win:t,signal:n,timeoutMs:r??18e3,logger:a=>this._log(a),submitFn:()=>{let a=dt(e);return a?U(a,t):!1},sleepFn:this._sleepWith(n),nowFn:this.now,pollMs:50})):null}_mediaDeps(){return{doc:this.document,win:this._win,config:this.config,aiClient:this.aiClient,synthesizer:this.synthesizer,log:this._log,now:this.now,sleepFn:this.sleepFn,signal:this._signal,transcriber:this.transcriber,parser:this.v2Parser,playbackRate:Number(this.config.video_playback_rate??2),officialAnswer:e=>{let t=this.answerProvider;if(!t?.active)return null;try{let n=t.peekAligned(1);if(!n)return null;let r=String(n[1]?.[0]?.[0]??"").toUpperCase(),i=e.options.map(a=>String(a.letter??"").toUpperCase());return(r.match(/[A-Z]/g)??[]).find(a=>i.includes(a))??null}catch{return null}}}}async _solveSpeaking(e,t,n={}){if(bn(e,this.config.skip_record_mode))return this._log("命中 skip_record_mode，跳过录音题","warning"),"skipped_record";let r=await this._solvesMedia.solveRecordQuestion(e,{...this._mediaDeps(),...n.officialScripts?.length?{officialScripts:n.officialScripts}:{},signal:t});return r!=="done"&&(!!t?.aborted||this._stop(t)?this._log("用户已停止，录音题中止（cancelled）","warning"):this._log(`录音题未完成（${r}）`,r==="skipped_record"?"warning":"error")),r}_questionNeedsAi(e){let t=K(e);return!(t==="SELF_CHECK"||t==="CHECKLIST"||t==="VOCABULARY_FLASHCARD"||t==="EVALUATION"||rr.has(t))}_isSelfSubmittingRecordPage(e,t){return e.length||!t.length?!1:t.every(n=>{let r=K(n);return rr.has(r)?r==="ORAL_ALOUD"?!0:(n.record_items??[]).some(i=>i.vocab===!0||i.role_play===!0):!1})}_populateVocabulary(e){let t=0;for(let[n,r]of Cu(e))this.vocabStore.add(n,r)&&(t+=1);t&&this.vocabStore.saveToStorage()}_addPageContext(e){let t=Au(e);t&&this.aiClient?.addPassageIfNew?.(t)}_aiEnabled(){return this.aiClient?this.aiClient.enabled!==!1:lt(this.config)}async _prepareProvider(e,t,n,r){let i=this.answerProvider;if(!i||i.enabled===!1)return null;if(this._providerPrepared)return i.active?i:null;this._providerPrepared=!0;let o=String(t??"")||this._documentHref(e),a=this._answerCandidates(e,o,n);if(this._applyProviderOpenId(i,r),typeof i.prepare!="function")return i.active?i:null;try{if(await i.prepare(o,null,a))this._log(`官方答案接口已就绪：${i.instance??""}/${i.node??""}（${i.itemCount??0} 个大题）`,"success");else{let u=String(i.reason??"").trim()||"未知原因";this._log(`官方答案接口未命中：${u}`,"warning"),this.config.debug_mode&&this._log(`官方答案候选地址（已脱敏）：${a.map(a_).join(" | ")||"(空)"}`,"debug")}}catch(l){return this._log(`官方答案接口异常：${l instanceof Error?l.message:String(l)}`,"warning"),null}return i.active?i:null}_documentHref(e){try{return String(e.defaultView?.location?.href??"")}catch{return""}}_answerCandidates(e,t,n){let r=[],i=o=>{let a=typeof o=="string"?o.trim():"";a&&!r.includes(a)&&r.push(a)};i(t);for(let o of n??[])i(o);i(this._documentHref(e));try{i(Be(e)?.getAttribute("src")??"")}catch{}try{i(e.referrer)}catch{}return r}_applyProviderOpenId(e,t){let n=at(t)?String(t).trim():"";if(!n)try{n=Nt(Dt(this._win))??""}catch{n=""}return n?(typeof e.setOpenId=="function"?e.setOpenId(n):at(e.openId)||(e.openId=n),n):""}_officialCoverage(e){if(!e.length)return!1;for(let t of e){let n=K(t);if(n_.has(n)||rr.has(n)||!gs.has(n==="PARAGRAPH_MATCH"?"matching":n.toLowerCase())&&!["SINGLE_CHOICE","MULTIPLE_CHOICE","LISTENING_CHOICE","VIDEO_CHOICE","VOCABULARY_TEST","TRUE_FALSE","SORTING","LINK_MATCH","MATCHING","PARAGRAPH_MATCH","FILL_IN","BANKED_CLOZE","LISTENING_FILL_IN","DROPDOWN_SELECT","TEXT"].includes(n))return!1}return!0}_questionAnswerCount(e){return Math.max(1,me(e)||1)}_materialCount(e=""){if(e)return 0;let t=this.aiClient?.accumulatedPassages?.size;return typeof t=="number"&&Number.isFinite(t)?t:this.aiClient?.materialMessages?.length??0}_parseQuestionAnswer(e,t){let n=K(e);if(["SINGLE_CHOICE","MULTIPLE_CHOICE","TRUE_FALSE","SORTING"].includes(n))return Ge(t,e.number)||dn(t,e.number)||String(t??"").trim();if(["MATCHING","PARAGRAPH_MATCH","LINK_MATCH"].includes(n))return this._questionAnswerCount(e)<=1&&(Ge(t,e.number)||dn(t,e.number))||String(t??"").trim();if(n==="TEXT"||n==="MY_VOICE_TEXT"){let i=Ge(t,e.number);return i||dn(t,e.number)||String(t??"").trim()}let r=this._questionAnswerCount(e);if(r<=1)return dn(t,e.number)||Ge(t,e.number)||String(t??"").trim();if(["FILL_IN","BANKED_CLOZE","LISTENING_FILL_IN","DROPDOWN_SELECT"].includes(n)){let i=$e(t,r).map(o=>String(o??"").trim());if(i.length===r&&i.every(Boolean))return String(t??"").trim()}return Ge(t,e.number)||String(t??"").trim()}async _preprocessItestAudio(e,t){let n=e.filter(l=>l.group?.classList?.contains("itest-ques-set"));if(!n.length)return;let r=this.transcriber;if(!r||r.enabled===!1||typeof r.transcribe!="function"){this._log("未配置音视频转写，跳过单元测试听力转写","warning");return}let i=new Map;for(let l of n){if(!l.group)continue;let u=i.get(l.group)??[];u.push(l),i.set(l.group,u)}let o=new Map,a=async l=>{let u=l.startsWith("//")?`https:${l}`:l;if(o.has(u))return o.get(u)??"";if(this._stop(t))return"";try{let c=String(await r.transcribe(u,"en")??"").trim();return o.set(u,c),c&&this.aiClient?.addAudioTranscriptIfNew?.(c),c}catch(c){return this._log(`单元测试听力转写失败：${String(c)}`,"warning"),o.set(u,""),""}};this._log(`检测到 ${i.size} 组单元测试听力音频，开始逐组转写…`);for(let[l,u]of i){if(this._stop(t))break;let c=l.querySelector(".itest-hear-reslist span")?.textContent?.trim()??"";if(!c)continue;let d=[];try{let f=JSON.parse(c);Array.isArray(f)&&(d=f.map(g=>String(g??"").trim()))}catch{d=c.match(/(?:https?:)?\/\/[^\s"'<>]+\.mp3/gi)??[]}let p=d.filter(f=>/^(?:https?:)?\/\//i.test(f)&&!/\/question_num\/question\.mp3$/i.test(f));if(!p.length)continue;let h=await a(p[0]);if(u.length>1&&p.length>=1+u.length)for(let f=0;f<u.length;f+=1){let g=await a(p[1+f]),m=[h?`[听力原文]
${h}`:"",g?`[听力问题]
${g}`:""].filter(Boolean).join(`

`);m&&(u[f].text=`${m}

${u[f].text}`)}else{let f=h?[h]:[];for(let m of p.slice(1)){let _=await a(m);_&&f.push(_)}let g=f.join(`
`);if(g)for(let m of u)m.text=`[听力原文]
${g}

${m.text}`}}}async _askV2Questions(e,t,n,r){if(!this._aiEnabled())return null;let i=At(t),o=this._retryHintFor(n),a=e.map(()=>""),l=e.filter(d=>{let p=K(d);return(p==="FILL_IN"||p==="BANKED_CLOZE"||p==="LISTENING_FILL_IN")&&this._questionAnswerCount(d)>8&&!hn(d)}),u=e.filter(d=>!l.includes(d));if(u.length){if(this._stop(r))return null;let d=this._withRetryHint(this.promptBuilder.build(u,i,{materialCount:this._materialCount(o)}),o),p=await this.aiClient?.ask(d,{stopRequested:()=>this._stop(r)});if(!p)return null;this._assignBatchAnswers(u,p,a,e)}for(let d of l){if(this._stop(r))return null;let p=e.indexOf(d);a[p]=await this._chunkedFillAnswer(d,i,o)??""}let c=e.map((d,p)=>({question:d,index:p})).filter(({index:d})=>!String(a[d]??"").trim());if(c.length&&this._aiEnabled()){let d=await this._repairQuestions(c.map(({question:p})=>p),a,c.map(({index:p})=>p),i,o);for(let[p,h]of d)h&&(a[p]=h)}return a}_assignBatchAnswers(e,t,n,r){let i=e.filter(o=>["FILL_IN","BANKED_CLOZE","LISTENING_FILL_IN","DROPDOWN_SELECT"].includes(K(o)));if(i.length>1){let a=i.map(c=>this._questionAnswerCount(c)).reduce((c,d)=>c+d,0),l=pr(t),u=[];for(let c=1;c<=a;c+=1)u.push(String(l.get(c)??"").trim());if(u.every(Boolean)){let c=0;for(let d of i){let p=this._questionAnswerCount(d),h=u.slice(c,c+p);c+=p,n[r.indexOf(d)]=h.map((f,g)=>`${g+1}.${f}`).join(" ")}for(let d of e)i.includes(d)||(n[r.indexOf(d)]=this._parseQuestionAnswer(d,t));return}}e.forEach(o=>{n[r.indexOf(o)]=this._parseQuestionAnswer(o,t)})}async _repairQuestions(e,t,n,r,i=""){if(!e.length||!this.aiClient)return[];let o=["【修正要求】以下题目上一次作答为空或格式不正确，请重新作答。","选项/匹配题只输出字母（如 1. B），填空题每空一个答案，文本题给完整段落。",r?`【题目指示】${r}`:"",...e.map((l,u)=>{let c=n[u]??0;return[`${l.number}. ${l.text}`,...(l.options??[]).map(d=>`${d.letter}. ${d.text}`),`上一次答案：${String(t[c]??"").slice(0,200)}`].join(`
`)})].filter(Boolean).join(`

`),a=await this.aiClient.ask(this._withRetryHint(o,i),{retryCount:2});return a?e.map((l,u)=>[n[u]??0,this._parseQuestionAnswer(l,a)]):[]}async _chunkedFillAnswer(e,t,n=""){if(!this.aiClient)return null;let r=this._questionAnswerCount(e);if(!r)return null;let i=/only\s+once|once\s+only/i.test(t),o=(e.banked_blanks??[]).map(u=>String(u.hint??"")),a=(e.banked_options??[]).map(u=>String(u)),l=[];for(let u=1;u<=r;u+=8){let c=Math.min(r,u+7),d=await this._fillChunkRange(e,t,u,c,i?l.filter(Boolean):[],n,i);if(!d)return null;let[p]=this.accuracy.applyToBlankList(d,{hints:o.slice(u-1,c),bankedOptions:a,enforceSubmitFloor:!1});l.push(...p)}return l.map((u,c)=>`${c+1}.${u}`).join(" ")}async _fillChunkRange(e,t,n,r,i,o,a){if(!this.aiClient)return null;let u=[this.promptBuilder.build([e],t),`
【本批要求】本批只包含第 ${n}-${r} 空，请按整组空号作答，格式：${Array.from({length:r-n+1},(b,x)=>`${n+x}. 答案`).join(" ")}`];i.length&&u.push(`【已使用答案】${i.join(", ")}（这些答案只能使用一次，不要重复）`);let c=await this.aiClient.ask(this._withRetryHint(u.join(`
`),o),{retryCount:1});if(!c)return null;let d=pr(c),p=[],h=!1;for(let b=n;b<=r;b+=1){let x=String(d.get(b)??"").trim();x||(h=!0),p.push(x)}if(!h)return p;let f=r-n+1;if(f<=2)return null;let g=n+Math.floor(f/2)-1;this._log(`填空分批第 ${n}-${r} 空未完整返回，拆分为 ${n}-${g} / ${g+1}-${r} 重试`,"warning");let m=await this._fillChunkRange(e,t,n,g,i,o,a),_=await this._fillChunkRange(e,t,g+1,r,a?[...i,...m??[]].filter(Boolean):i,o,a);return!m||!_?null:[...m,..._]}_scopeFor(e,t){if(t.scope)return t.scope;try{return t.scopeAnchor?_t.capture(e,t.scopeAnchor):_t.captureVisible(e)}catch(n){return this._log(`无法捕获 v3 任务范围：${n instanceof Error?n.message:String(n)}`,"error"),null}}_findScopeAnchor(e,t){let n=String(t??"").trim();if(!n)return null;try{let r=e.getElementById(n);if(r)return r;for(let i of e.querySelectorAll("[data-marker-id]"))if((i.getAttribute("data-marker-id")??"")===n)return i;for(let i of e.querySelectorAll("[data-lexical-node-anchor]"))if((i.getAttribute("data-lexical-node-anchor")??"")===n)return i}catch{return null}return null}async _revealGroup(e,t=this.v3Executor){let n=t.revealGroup;if(typeof n=="function")try{await n.call(t,e)}catch{}}async _loadTextUrl(e){if(this._fetchText)try{return String(await this._fetchText(e)??"")}catch{return""}try{let t=await qe({method:"GET",url:e,headers:{Referer:"https://ucontent.unipus.cn/"},responseType:"text",timeout:15e3});if(t.status>=200&&t.status<300)return String(t.text??"")}catch{}if(typeof fetch=="function")try{let t=await fetch(e);if(t.ok)return await t.text()}catch{}return""}async _ensureMediaElement(e,t,n,r=8e3){let i=t?"video":"audio",o=e.querySelector(i);if(o)return o;if(!t)return null;let a=()=>e.querySelector('[class*="i-adaptive-video_container"], [class*="videoNodeView"], [class*="poster"], .vjs-big-play-button, [class*="play"], img, button'),l=a();if(!l)return null;let u=e.ownerDocument.defaultView??this._win;try{e.scrollIntoView?.({block:"center"})}catch{}U(l,u);let c=this.now(),d=200,p=Math.max(1,Math.ceil(r/d)+1),h=!1;for(let f=0;f<p;f+=1){if(this._stop(n))return null;let g=e.querySelector("video");if(g)return g;if(!h&&this.now()-c>=2500){h=!0;let m=a();m&&U(m,u)}if(this.now()-c>=r)break;try{await this.sleepFn(d)}catch{return null}}return e.querySelector("video")}async _playTaskMedia(e,t,n,r={}){let i=[...e.querySelectorAll(Xo)],o=0;for(let a of i){if(this._stop(n))return null;if(Jo(a))continue;let l=He(a,"data-lexical-node-type")==="insert-video",u=a.closest("[data-ipublish-question-group-type]"),c=He(u,"data-ipublish-question-group-type");if(u&&c!=="rich_text_read_group"&&c!=="discussion_group"||t&&(t.select(e,[a])??[]).length===0)continue;let d=await this._ensureMediaElement(a,l,n);if(d&&!this._playedMediaElements.has(d)){if(!await this._playMediaElement(d,n,r,a))return null;this._playedMediaElements.add(d),o+=1}}return o}async _playMediaElement(e,t,n={},r){let i=Math.max(20,Math.trunc(n.mediaPollMs??500)),o=Math.max(.5,Number(this.config.video_playback_rate)||2),a=(r??e).ownerDocument?.defaultView??this._win;try{e.scrollIntoView?.({block:"center"})}catch{}let l=(y=!1)=>{if(y&&r){let w=r.querySelector('.vjs-big-play-button, [class*="playBtn"], [class*="play-btn"], [class*="i-adaptive-video_container"], [class*="play"], button')??e;U(w,a)}try{e.muted=!0,e.playbackRate=o;let w=e.play();w&&typeof w.then=="function"&&w.catch(()=>{y||this._log("   任务媒体播放启动被拒，进入停滞重试","warning")})}catch{y||this._log("   任务媒体播放启动被拒，进入停滞重试","warning")}},u=Number(e.duration),c=Number.isFinite(u)&&u>0?`，时长 ${Math.round(u)} 秒`:"",d=e.tagName==="AUDIO"?"音频":"视频";this._log(`   正在播放任务${d}（${o}x 倍速${c}）...`),l(!1);let p=typeof n.mediaTimeoutMs=="number",h=()=>{if(p)return Math.max(1e3,n.mediaTimeoutMs);let y=Number(e.duration);return Number.isFinite(y)&&y>0?Math.max(6e4,Math.ceil(y/o*1e3)+9e4):12e4},f=this.now(),g=Number(e.currentTime)||0,m=f,_=f,b=0,x=!1;for(;;){if(b+=1,this._stop(t))return!1;if(e.error)return this._log("   任务媒体播放出错，停止当前任务","error"),!1;if(e.ended===!0){x=!0;break}let y=Number(e.currentTime)||0,w=this.now();y>g+.05?(g=y,m=w):w-m>=2500&&w-_>=3e3&&(_=w,l(!0));let v=h(),k=!p&&Ne(a)&&w-m>=3e4&&y<=.1;if(b>1e5||w-f>=v||b*i>v+i||k)break;try{await this.sleepFn(i)}catch{return!1}}try{e.pause()}catch{}return x?(this._log(`   任务${d}播放完成`),!0):(this._log("   任务音视频未播完，停止当前任务","error"),!1)}async _playGroupMaterial(e,t,n={},r){let i=Math.max(20,Math.trunc(n.mediaPollMs??250)),o=typeof n.mediaTimeoutMs=="number"?Math.max(1e3,n.mediaTimeoutMs):2e4,a=(r??e).ownerDocument?.defaultView??this._win,l=e.tagName==="AUDIO"?"音频":"视频";this._log(`   正在预播题组${l}（约 3 秒）...`);try{e.scrollIntoView?.({block:"center"})}catch{}try{e.currentTime=0}catch{}let u=Number(e.currentTime)||0,c=(_=!1)=>{if(_&&r){let b=r.querySelector('.vjs-big-play-button, [class*="playBtn"], [class*="play-btn"], [class*="i-adaptive-video_container"], [class*="play"], button')??e;U(b,a)}try{e.muted=!0;let b=e.play();b&&typeof b.then=="function"&&b.catch(()=>{})}catch{}};c(!1);let d=this.now(),p=u,h=d,f=d,g=0,m=!1;try{for(;;){if(g+=1,this._stop(t))return!1;if(e.error)return this._log("   题组媒体播放出错，停止当前任务","error"),!1;let _=Number(e.currentTime)||0,b=_-u,x=e.ended===!0;if(b>=3||x&&b>=0){m=!0;break}let y=this.now();if(_>p+.05?(p=_,h=y):y-h>=2e3&&y-f>=2500&&(f=y,c(!0)),g>1e3||y-d>=o||g*i>o+i)break;try{await this.sleepFn(i)}catch{return!1}}}finally{try{e.pause()}catch{}}return m?!0:(this._log("   题组媒体未能确认播放，不提交","error"),!1)}_groupMediaWrappers(e,t){let n=[...e.querySelectorAll(Xo)].filter(a=>!Jo(a)),r=new Set(n),i=[];for(let a of e.ownerDocument.querySelectorAll(Xo))r.has(a)||Jo(a)||a.closest("[data-ipublish-question-group-type]")||i.push(a);let o=t?t.select(e.ownerDocument,i)??[]:i;return n.push(...o),n}_mediaSrc(e,t){let n=t?"data-video-url":"data-audio-url",r=He(e,n)||He(e.querySelector(`[${n}]`),n),i=e.querySelector(t?"video":"audio"),o=He(i,"src"),a=He(i?.querySelector("source"),"src");return(t?[r,o,a]:[o,a,r]).find(u=>!!u)??""}async _prepareGroupMedia(e,t={}){let n=t.signal;for(let r of this._groupMediaWrappers(e,t.scope)){if(this._stop(n))return"已停止";let i=He(r,"data-lexical-node-type")==="insert-video",o=await this._ensureMediaElement(r,i,n);if(!o)return this._log("   音视频播放器未加载，不提交","error"),"音视频播放器未加载";if(!this._playedMediaElements.has(o)){let p=!!r.closest("[data-ipublish-question-group-type]"),h={mediaTimeoutMs:t.mediaTimeoutMs,mediaPollMs:t.mediaPollMs};if(!(p?await this._playGroupMaterial(o,n,h,r):await this._playMediaElement(o,n,h,r)))return"音视频播放失败";this._playedMediaElements.add(o)}if(t.skipTranscription)continue;let a=this._mediaSrc(r,i),l=a.split("#")[0];if(i){let p=r_(r),h=l||p;if(p&&(!h||!this._transcribedMediaUrls.has(h))){let f=await this._loadTextUrl(p),g=i_(f);if(g.length>=20){h&&this._transcribedMediaUrls.add(h),this._log(`   已读取视频内置字幕（${g.length} 字），跳过在线转写`),this.aiClient?.addVideoTranscriptIfNew?.(g);continue}}}if(!a)return this._log("   未找到可下载的音视频材料，不提交","error"),"未找到可下载的音视频材料";if(!l||this._transcribedMediaUrls.has(l))continue;let u=this.transcriber;if(!u||u.enabled===!1||typeof u.transcribe!="function"){this._log("   未配置音视频转写，跳过材料转写","warning");continue}let c=await u.transcribe(l,"en");if(!String(c??"").trim()||this._stop(n))return this._log("   音视频转写失败，不提交","error"),"音视频转写失败";this._transcribedMediaUrls.add(l);let d=String(c).trim();i?this.aiClient?.addVideoTranscriptIfNew?.(d):this.aiClient?.addAudioTranscriptIfNew?.(d)}return null}async _peekDropdownInto(e,t,n=this.v3Executor){let r=n.peekDropdownOptions;if(!r)return;let i=await r.call(n,t),o=0;for(let a of e){let l=a.banked_blanks??[],u=Math.max(l.length,this._questionAnswerCount(a)||1),c=a.element,d=[];if(c&&c!==t)try{d=await r.call(n,c)}catch{d=[]}let p=[];for(let h=0;h<u;h+=1){let f=d[h]?.length?d[h]:i[o+h]??[];l[h]&&f.length&&(l[h].options=[...f]);for(let g of f)p.includes(g)||p.push(g)}o+=u,!a.banked_options?.length&&p.length&&(a.banked_options=p)}}async solveV3InDocument(e={}){let t=ee(e.doc??this._doc,e.win??this._win);if(!t)return{outcome:"error",reason:"无法定位当前文档"};let n=e.signal??this._signal,r=this._retryHintFor(e);this._populateVocabulary(t);let i=[...t.querySelectorAll('[data-lexical-node-type="quiz-paper-link"]')],o=this._scopeFor(t,e),a=o?o.select(t,i.map(E=>({element:E})))??[]:[];if(e.publishQuiz||!o&&i.length||a.length)return await this.solvePublishQuizInDocument({doc:t,win:e.win,scope:o,signal:n,publishQuiz:e.publishQuiz,retryHint:r,onCrossOriginQuizFrame:e.onCrossOriginQuizFrame,confirmInParent:e.confirmInParent})?{outcome:"done",groups:0}:this.lastQuizOutcome==="skipped_no_ai"?{outcome:"skipped_no_ai",reason:"单元测试需要 AI"}:{outcome:"error",reason:"单元测试未完成"};if(!o)return{outcome:"error",reason:"缺少任务范围"};this._processedGroups.clear(),this._playedMediaElements.clear(),this._transcribedMediaUrls.clear();let l=Math.max(0,e.groupRenderTimeoutMs??(Ne(t.defaultView)?3e3:0)),u=!1;if(e.playMedia)await e.playMedia(),u=!0;else{let E=await this._playTaskMedia(t,o,n,{mediaTimeoutMs:e.mediaTimeoutMs,mediaPollMs:e.mediaPollMs});if(E===null)return{outcome:"error",reason:"任务音视频未播完"};u=E>0}let c=this.v3Parser.collectGroups(t),d=o.select(t,c);if(d===null)return{outcome:"error",reason:"任务范围越界"};c=d;let p=this.v3Parser.collectPassages(c);for(let E of p)this.aiClient?.addPassageIfNew?.(E);let h=c.filter(E=>E.kind!=="skip").map(E=>E.element),f=()=>{let E=this.v3Parser.collectGroups(t),O=(o.select(t,E)??[]).filter(S=>S.kind!=="skip").map(S=>S.element);return O.length&&(h=O),{score:Ga(h),analysis:za(h)}},g=0,m=!1,_=0,b=0,x=0,y=0,w=new Set,v=Math.max(1,Math.min(80,e.maxGroups??80));for(;g<v&&y<25;){if(this._stop(n))return{outcome:"error",reason:"已停止"};let E=this.v3Parser.collectGroups(t),I=o.select(t,E);if(I===null)return{outcome:"error",reason:"任务范围越界"};let O=-1,S=0,C=!1;for(let T of I){let L=Eo[T.type];if(L&&gs.has(L)&&(O+=1),T.kind==="skip")continue;let P=this.v3Parser.groupKey(T.element,T.type);if(this.v3Parser.groupSubmitted(T.element)&&w.add(P),this._processedGroups.has(P)||this.v3Parser.groupSubmitted(T.element)){this._processedGroups.add(P);continue}if(T.kind==="upload"){this._log(`需要手动上传附件的题目组：${T.type}`,"warning"),_+=1,this._processedGroups.add(P);continue}if(T.kind==="ai_oral"){this._log("AI 口语对话需要在平台内完成","warning"),_+=1,this._processedGroups.add(P);continue}if(T.kind==="record"&&ll(T.type,this.config.skip_record_mode)===!0){this._log("命中 skip_record_mode，跳过录音题组","warning"),b+=1,this._processedGroups.add(P);continue}if(T.kind==="unknown"){this._log(`暂不支持自动作答的题型：${T.type}`,"warning"),_+=1,this._processedGroups.add(P);continue}S+=1,await this._revealGroup(T.element);let A=this.v3Parser.parseGroup(T);if(!A.length&&!String(T.element.textContent??"").trim()&&l>0){let V=this.now();for(;!this._stop(n)&&this.now()-V<l;){await this.sleepFn(50);let Y=this.v3Parser.collectGroups(t).find(ge=>this.v3Parser.groupKey(ge.element,ge.type)===P);if(Y&&(T.element=Y.element),!!String(T.element.textContent??"").trim()&&(A=this.v3Parser.parseGroup(T),A.length))break}}if(!A.length){this._log(`题组没有解析出题目：${T.type}`,"warning"),x+=1,this._processedGroups.add(P);continue}if(T.kind!=="link_match"){let V=In(T.element);if(V.length&&A.length!==V.length)return this._log(`小题数不符：${T.type}（${A.length}/${V.length}），不提交`,"error"),{outcome:"error",reason:"小题数不符",groups:g,rejected:m}}if(T.kind==="record"&&A.every(V=>bn(V,this.config.skip_record_mode))){this._log("命中 skip_record_mode，跳过录音题组","warning"),b+=1,this._processedGroups.add(P);continue}let M=this.v3Parser.groupDirection(T.element);T.kind==="link_match"&&(await this.v3Parser.waitLinkNodes(T.element,e.linkNodeTimeoutMs??12e3,e.linkNodePollMs??300,n)||this._log("连线题节点文本未在超时内全部渲染，保留空节点占位继续","warning")),T.kind==="dropdown"&&await this._peekDropdownInto(A,T.element);let N=[],B=!1,W=!1,ae=T.kind==="record",X=ae?"":String(T.element.id||He(T.element,"data-group-id")||"").trim(),H=!1;if(X&&this.answerProvider&&this.answerProvider.enabled!==!1&&!this.answerProvider.abandoned&&typeof this.answerProvider.fetchGroupAnswers=="function"){this._applyProviderOpenId(this.answerProvider,e.openId);let V=this._answerCandidates(t,this._documentHref(t),e.urlCandidates),Y=await this.answerProvider.fetchGroupAnswers(X,V);if(Y&&Y.items.length>0){H=!0;for(let ge of Y.items){let ie=mr(ge);if(!Yi(ie)&&!Ts(ie))continue;let pe=ks(A,ie);if(pe){N=pe,B=!0,this._log(`官方答案按题组 ID 命中：${Y.node}（${pe.length} 题），跳过 AI`,"success");break}}}}if(!N.length&&!H&&!ae){let V=await this._prepareProvider(t,void 0,e.urlCandidates,e.openId);if(V&&!V.abandoned){let Y=Zi(V,A,O);if(Y){let[ge,ie]=Y;N=ie,B=!0,V.consume?.(ge)}else V.markFallback?.()}}if(!N.length&&T.kind==="record"){let V=await this._prepareGroupMedia(T.element,{scope:o,skipTranscription:!1,signal:n,mediaTimeoutMs:e.mediaTimeoutMs,mediaPollMs:e.mediaPollMs});if(V)return{outcome:"error",reason:V,rejected:m};let Y=T.type==="vocabulary_group"&&this.config.vocab_record_enabled===!1;if(!Y&&A.some(ie=>ie.needs_speech_script===!0)&&!this._aiEnabled())return this._log("主观口语题需要 AI 写稿，但未配置 AI 接口，跳过该任务","warning"),{outcome:"skipped_no_ai",groups:g,rejected:m};N=[];for(let ie of A){if(Y||ie.needs_speech_script!==!0){N.push("");continue}if(this._stop(n))return{outcome:"error",reason:"已停止"};let pe=ie.speaking_intent==="unknown",Ee=Kt(ie.element??T.element,"")??Kt(T.element,M),Ae=T.type==="oral_sentence_scoop_group"?this._buildOralScoopPrompt(ie,M):this.promptBuilder.buildSpeakingScript(ie,M,Us(Ee,90),pe);pe&&(Ae+=`
【题目音频】${ie.sample_audio?.length?"有":"未发现"}`);let Re=await this.aiClient?.ask(this._withRetryHint(Ae,r),{stopRequested:()=>this._stop(n),screenshot:ie.screenshot});if(pe){let ce=Hs(Re??"",ie.text);if(!ce)return{outcome:"error",reason:"无法确认录音意图",rejected:m};if(ie.speaking_intent=ce.mode,ie.needs_speech_script=ce.mode==="answer",this._log(`口语意图 AI 判断：${ce.mode==="read"?"跟读":"自主回答"}`),ce.mode==="read"){N.push("");continue}Re=ce.script}else ie.speaking_intent==="answer"&&(Re=Cr(Re??"",ie.text));if(!Re||!String(Re).trim())return this._log("口语题 AI 未返回可朗读稿件，保留未完成","error"),{outcome:"error",reason:"AI 未返回口语稿",rejected:m};N.push(String(Re).trim())}if(!Y&&this.config.skip_record_mode==="follow_aloud"){let ie=A.map(pe=>!bn(pe,"follow_aloud"));if(W=ie.includes(!1),A=A.filter((pe,Ee)=>ie[Ee]),N=N.filter((pe,Ee)=>ie[Ee]),W&&(b+=1),!A.length){this._processedGroups.add(P);continue}}}else if(N.length){if(T.kind!=="record"){let V=await this._prepareGroupMedia(T.element,{scope:o,skipTranscription:!0,signal:n,mediaTimeoutMs:e.mediaTimeoutMs,mediaPollMs:e.mediaPollMs});if(V)return{outcome:"error",reason:V,rejected:m}}}else{if(!this._aiEnabled())return this._log("未配置 AI 接口，跳过该任务","warning"),{outcome:"skipped_no_ai",groups:g,rejected:m};let V=await this._prepareGroupMedia(T.element,{scope:o,skipTranscription:e.skipTranscription===!0,signal:n,mediaTimeoutMs:e.mediaTimeoutMs,mediaPollMs:e.mediaPollMs});if(V)return{outcome:"error",reason:V,rejected:m};let Y=this._withRetryHint(this.promptBuilder.buildGroupPrompt(A,M,T.type,T.kind,{materialCount:this._materialCount(r)}),r),ge=await this.aiClient?.ask(Y,{stopRequested:()=>this._stop(n)});if(!ge)return{outcome:"error",reason:"AI 未返回答案",rejected:m};N=zr(A,ge).map(([,pe])=>pe)}if(this.accuracy.enabled&&N.length&&(N=this.accuracy.applyToItems(A.map((Y,ge)=>[Y,N[ge]??""]),{enforceSubmitFloor:!0})[0]),!await this.v3Executor.executeGroup(T,A,N,{exactOfficialMode:B,signal:n}))return{outcome:"error",reason:"题组作答失败",rejected:m};if((e.autoSubmit??this.config.auto_submit!==!1)&&!W){Pi(t)&&this._log("提交前已关闭已知弹窗");let Y=this.v3Parser.collectGroups(t).find(Ee=>this.v3Parser.groupKey(Ee.element,Ee.type)===P);Y&&(T.element=Y.element);let ge=this.v3Executor.findSubmitButton,ie=this.v3Executor.submitAndWaitGraded;if(!(ge?ge.call(this.v3Executor,T.element):null))return this._log("未找到题组提交按钮","error"),{outcome:"error",reason:"未找到提交按钮",groups:g,rejected:m};if(ie){let Ee=await ie.call(this.v3Executor,T.element,t,{signal:n,resolver:()=>this.v3Parser.collectGroups(t).find(Re=>this.v3Parser.groupKey(Re.element,Re.type)===P)?.element??null});if(Ee==="rejected"){m=!0,this._processedGroups.add(P);continue}if(Ee==="failed")return{...ta(t.defaultView),rejected:m};if(T.kind==="record"){let Ae=Mi(T.element);Ae!==null&&this._log(`v3 录音题组评分：${Ae} 分`)}}}this._processedGroups.add(P),g+=1,C=!0}if(S===0){if(I.length===0&&y===0&&o.startAnchor){let P=this._findScopeAnchor(t,o.startAnchor);try{P?.scrollIntoView({block:"start"})}catch{}}let T=[...I].at(-1);try{T?.element.scrollIntoView({block:"end"})}catch{}await this.sleepFn(1200);let L=o.select(t,this.v3Parser.collectGroups(t));if(L===null)return{outcome:"error",reason:"任务范围越界"};if(!L.some(P=>P.kind!=="skip"&&!this._processedGroups.has(this.v3Parser.groupKey(P.element,P.type))))break;y=C?0:y+1;continue}if(C&&(y=0),!C||g>=v)break}let k=_+x;return m?{outcome:"rejected",groups:g,rejected:!0,reason:k?`另有 ${k} 个题目组未自动完成，保留未完成`:"部分题目组因正确率不足被平台拒绝提交"}:b>0&&k===0?{outcome:"skipped_record",groups:g,rejected:!1,reason:"录音题组已跳过"}:g===0?u&&k===0?{outcome:"done",groups:0,...f()}:w.size>0&&k===0&&b===0?(this._log("当前任务题组均已提交，跳过重复作答","info"),{outcome:"already_done",groups:0,...f()}):{outcome:"error",groups:0,reason:"当前任务未找到可处理的题目组"+(k?`（另有 ${k} 个题目组未自动完成）`:"")}:k>0?{outcome:"error",groups:g,rejected:!1,reason:`另有 ${k} 个题目组未自动完成，保留未完成`}:{outcome:"done",groups:g,...f()}}_quizIframes(e){return[...e.querySelectorAll('iframe[src*="/learner/testing/"]')]}_quizIframe(e){let t=this._quizIframes(e),n=e.defaultView??this._win;return t.find(r=>F(r,n))??t[0]??null}_extractQuizIdentifiers(e){let t=String(e??"").trim(),n=[],r=[];if(!t)return{paperIds:n,taskIds:r};let i=l=>{let u=l.trim().toLowerCase();u&&!n.includes(u)&&n.push(u)},o=l=>{let u=l.trim().toLowerCase();u&&!r.includes(u)&&r.push(u)},a=/\/learner\/testing\/(?:paper|exam|quiz|test)?\/?([a-z0-9_-]+)/i.exec(t);a?.[1]&&!/^(?:index|paper|exam|quiz|test|html)$/i.test(a[1])&&i(a[1]);try{let l=new URL(t,"https://ucontent.unipus.cn");for(let d of["paperId","paper_id","examId","exam_id","quizId","quiz_id","testId","test_id"]){let p=l.searchParams.get(d);p&&i(p)}for(let d of["taskId","task_id","resourceId","resource_id"]){let p=l.searchParams.get(d);p&&o(p)}let c=l.pathname.split("/").filter(Boolean).at(-1)??"";c&&!/\.(?:html?|js|css)$/i.test(c)&&!/^(?:testing|learner|paper|exam|quiz)$/i.test(c)&&i(c)}catch{/^[a-z0-9_-]{1,64}$/i.test(t)&&i(t)}return{paperIds:n,taskIds:r}}_quizLinkIdentifiers(e){let t=[],n=[],r=[],i=p=>{let h=p.trim();h&&!t.includes(h)&&t.push(h)},o=p=>{let h=p.trim().toLowerCase();h&&!n.includes(h)&&n.push(h)},a=p=>{let h=p.trim().toLowerCase();h&&!r.includes(h)&&r.push(h)},l=["data-paper-id","data-quiz-id","data-exam-id","data-test-id"],u=["data-task-id","data-resource-id"],c=["data-url","data-href","data-src","href","src"],d=[e,...e.querySelectorAll("a[href], [data-paper-id], [data-quiz-id], [data-exam-id], [data-test-id], [data-task-id], [data-resource-id], [data-url], [data-href]")];for(let p of d){for(let h of l){let f=He(p,h);f&&o(f)}for(let h of u){let f=He(p,h);f&&a(f)}for(let h of c){let f=He(p,h);if(!f)continue;f.includes("/learner/testing/")&&i(f);let g=this._extractQuizIdentifiers(f);for(let m of g.paperIds)o(m);for(let m of g.taskIds)a(m)}}return{urls:t,paperIds:n,taskIds:r}}_normalizeQuizUrl(e,t){let n=String(e??"").trim();if(!n)return"";try{let r=new URL(n,t||"https://ipub.unipus.cn"),i=r.pathname.replace(/\/+$/,"")||"/",o=[...r.searchParams.entries()].sort(([l,u],[c,d])=>l.localeCompare(c)||u.localeCompare(d)),a=o.length?`?${o.map(([l,u])=>`${encodeURIComponent(l)}=${encodeURIComponent(u)}`).join("&")}`:"";return`${r.origin.toLowerCase()}${i}${a}`}catch{return""}}_quizIframeOwnership(e,t){let n=String(e.getAttribute("src")??"").trim();if(!t)return"unknown";let r=this._documentHref(e.ownerDocument)||"https://ipub.unipus.cn",{urls:i,paperIds:o,taskIds:a}=this._quizLinkIdentifiers(t),l=this._extractQuizIdentifiers(n),u=this._normalizeQuizUrl(n,r);if(i.length||o.length||a.length){if(o.length&&l.paperIds.length&&!o.some(p=>l.paperIds.includes(p)))return"conflict";if(!!u&&i.some(d=>{let p=this._normalizeQuizUrl(d,r);return!!p&&u===p}))return"owned";if(o.length&&l.paperIds.length)return a.length>0&&l.taskIds.length>0&&!a.some(p=>l.taskIds.includes(p))?"conflict":"owned";if(a.length&&l.taskIds.length)return!a.some(p=>l.taskIds.includes(p))||i.length&&u&&!i.some(h=>{try{let f=new URL(h,r),g=new URL(n,r);return f.origin.toLowerCase()===g.origin.toLowerCase()&&f.pathname.replace(/\/+$/,"")===g.pathname.replace(/\/+$/,"")}catch{return!1}})?"conflict":"owned";if(n)return"conflict"}return t.contains(e)?"owned":"unknown"}_findOwnedQuizIframe(e,t){let n=e.defaultView??this._win,r=this._quizIframes(e).filter(o=>F(o,n));if(!r.length)return null;let i=t.links??[];if(t.publishQuiz&&!i.length)return r[0]??null;if(i.length===1){for(let o of r)if(this._quizIframeOwnership(o,i[0])==="owned")return o}return null}_quizBodyText(e){return e?.body?String(e.body.innerText??e.body.textContent??""):""}async _openQuizDocument(e,t,n){if(n.quizDocument)return n.quizDocument;let r=n.signal??this._signal,i=Math.max(20,Math.trunc(n.quizPollMs??100)),o=Math.max(0,n.ackTimeoutMs??15e3),a=Math.max(0,n.iframeTimeoutMs??15e3),l=Math.max(0,n.groupsTimeoutMs??2e4),u=e.defaultView??this._win,c=new Map(this._quizIframes(e).map(k=>[k,String(k.getAttribute("src")??"").trim()])),p=this._findOwnedQuizIframe(e,{links:t?[t]:[],publishQuiz:n.publishQuiz}),h=()=>{let k=this._quizIframes(e);for(let E of k){let I=String(E.getAttribute("src")??"").trim(),O=this._quizIframeOwnership(E,t);if(O!=="conflict"&&(O==="owned"||!c.has(E)||c.get(E)!==I))return E}if(!n.scope&&t&&e.querySelectorAll('[data-lexical-node-type="quiz-paper-link"]').length===1){let E=k.find(I=>this._quizIframeOwnership(I,t)!=="conflict");if(E)return E}return null};if(!p){if(!t)return null;let k=()=>{let A=t.querySelector('[class*="coverContainer"]')??t;try{A.scrollIntoView?.({block:"center"})}catch{}U(A,u)};k();let E=1,I=this.now(),O=this.now(),S=Math.max(1,Math.ceil(o/i)+1),C=-1/0,T=!1;for(let A=0;;A+=1){if(this._stop(r))return null;if(h())break;let N=e.querySelector('[class*="acknowledge_btn__"]');if(N){let B=this.now();(!T||B-C>=500)&&(U(N,u),T=!0,C=B);break}if(!T&&E<5&&this.now()-I>=2500&&(k(),E+=1,I=this.now()),A>=S||this.now()-O>=o)break;try{await this.sleepFn(i)}catch{return null}}let L=this.now(),P=Math.max(1,Math.ceil(a/i)+1);for(let A=0;;A+=1){if(this._stop(r))return null;if(p=h(),p)break;let M=e.querySelector('[class*="acknowledge_btn__"]');if(M&&this.now()-C>=500?(U(M,u),T=!0,C=this.now()):!T&&E<6&&this.now()-I>=2500&&(k(),E+=1,I=this.now()),A>=P||this.now()-L>=a)break;try{await this.sleepFn(i)}catch{return null}}if(!p)return this._log(`单元测试 iframe 未在预期时间内出现（ackClicked=${T}），保留未完成`,"error"),null}let f=()=>{let k=p&&p.isConnected?p:h()??this._quizIframe(e)??p,E=null,I=null;try{E=k.contentDocument}catch{E=null}try{I=k.contentWindow}catch{I=null}return{doc:E,win:I}},g=async k=>{if(k&&n.onCrossOriginQuizFrame){this._log("单元测试 iframe 跨域，切换到 FrameBridge 通道");try{if(await n.onCrossOriginQuizFrame(k))return this._quizFrameHandled=!0,null}catch(E){this._log(`跨域单元测试桥接失败：${E instanceof Error?E.message:String(E)}`,"error")}return null}return this._log("单元测试 iframe 跨域且未提供桥接通路，保留未完成","error"),null},m=f();if(!m.doc)return g(m.win);let _=m.doc,b=this.now(),x=Math.max(1,Math.ceil(l/i)+1),y=-1,w=0,v=0;for(let k=0;;k+=1){if(this._stop(r))return _;let E=f();if(!E.doc)return g(E.win);_=E.doc;let I=this._quizBodyText(_);if(/最终得分|再次作答/.test(I))return _;let O=_.querySelectorAll("[data-ipublish-question-group-type]").length;if(O>0){let S=/答题卡共计\s*\d+\s*题/.test(I);if(!Ne(_.defaultView))return _;let C=!!_.querySelector(".ant-spin-spinning"),T=_.querySelector('[data-ipublish-question-group-type]:not([data-ipublish-question-group-type="rich_text_read_group"])'),L=!C&&!!T?.querySelector('[data-option-value], [class*="strongItem"], [class*="answer_option"], input:not([type="hidden"]), textarea, [data-dig-empty-id], [role="radio"], [role="combobox"]');y<0&&(y=this.now()),O===w?v+=1:(w=O,v=1);let P=this.now()-y;if(S&&L&&v>=2||P>=4500)return _}if(k>=x||this.now()-b>=l)return O>0||this._log("单元测试题组未在预期时间内渲染，继续按当前内容处理","warning"),_;try{await this.sleepFn(i)}catch{return _}}}_isQuizButtonDisabled(e){if(e.disabled||e.getAttribute("aria-disabled")==="true")return!0;let t=String(e.getAttribute("class")??"");return/(?:^|[\s_-])disabled(?:$|[\s_-])|ant-btn-disabled/i.test(t)}_findVisibleQuizButtons(e,t,n={}){if(!e)return[];let i=(e.nodeType===9?e:e.ownerDocument)?.defaultView??this._win;try{let o=[...e.querySelectorAll('button, [role="button"], a, span, div')].filter(u=>{if(!t.test(Ac(u))||n.excludeQuestionGroups&&u.closest("[data-ipublish-question-group-type]")||!F(u,i)||this._isQuizButtonDisabled(u))return!1;let c=u.closest('button, [role="button"], a');return!(c&&c!==u&&this._isQuizButtonDisabled(c))}),a=[],l=new Set;for(let u of o){let c=u.closest('button, [role="button"], a');if(c&&c!==u&&t.test(Ac(c))&&F(c,i)&&!this._isQuizButtonDisabled(c)){l.has(c)||(l.add(c),a.push(c));continue}let d=u.tagName.toLowerCase();d!=="button"&&d!=="a"&&u.getAttribute("role")!=="button"&&o.some(p=>p!==u&&u.contains(p))||l.has(u)||(l.add(u),a.push(u))}return a}catch{return[]}}_quizConfirmButton(e){if(!e)return null;let t=e.defaultView??this._win;try{let n=e.querySelectorAll('.ant-modal-footer, .ant-modal-confirm-btns, .ant-modal, [role="dialog"]');for(let i of n){if(!F(i,t))continue;let o=this._findVisibleQuizButtons(i,/^(?:确定|确认提交)$/);if(o.length)return o[0]}return this._findVisibleQuizButtons(e,/^确定$/,{excludeQuestionGroups:!0})[0]??null}catch{return null}}async _confirmQuizSubmit(e,t){let n=Math.max(0,t.confirmTimeoutMs??1e4),r=Math.max(20,Math.trunc(t.quizPollMs??100)),i=Math.max(1,Math.ceil(n/r)+1),o=this.now(),a=null;try{a=e.defaultView?.parent?.document??null}catch{a=null}for(let l=0;;l+=1){if(/最终得分/.test(this._quizBodyText(e)))return!0;for(let u of[e,a,this._doc]){let c=this._quizConfirmButton(u);if(c){U(c,u?.defaultView??this._win);try{await this.sleepFn(r)}catch{return!0}return!0}}if(t.confirmInParent)try{if(await t.confirmInParent())return!0}catch{}if(l>=i||this.now()-o>=n)return!1;try{await this.sleepFn(r)}catch{return!1}}}_quizGroups(e,t){let n=this.v3Parser.collectGroups(e);return t?t.select(e,n)??[]:n}async solvePublishQuizInDocument(e={}){this.lastQuizOutcome=null,this._quizFrameHandled=!1,this._playedMediaElements.clear(),this._transcribedMediaUrls.clear();let t=this._retryHintFor(e),n=ee(e.doc??this._doc,e.win??this._win);if(!n)return this.lastQuizOutcome="failed",!1;let r=e.signal??this._signal,i=(()=>{let A=[...n.querySelectorAll('[data-lexical-node-type="quiz-paper-link"]')];if(!e.scope)return A;let M=e.scope.select(n,A.map(N=>({element:N})));return M===null?[]:M.map(N=>N.element)})(),a=!!this._findOwnedQuizIframe(n,{links:i,publishQuiz:e.publishQuiz});if(!i.length&&!e.publishQuiz&&!a)return this._log("当前任务没有单元测试链接"),!1;if(i.length>1&&!a)return this._log("当前任务包含多个测试，请手动处理","warning"),!1;if(!this._aiEnabled())return this._log("单元测试需要 AI 作答，但未配置 AI 接口，跳过该任务","warning"),this.lastQuizOutcome="skipped_no_ai",!1;let l=!!e.quizDocument||e.publishQuiz&&!i.length&&!a,u=l?e.quizDocument??n:await this._openQuizDocument(n,i[0]??null,e);if(!u)return this._quizFrameHandled?(this._log("跨域单元测试已由子 iframe 完成","success"),this.lastQuizOutcome="done",!0):(this._log("无法进入单元测试 iframe，保留未完成","error"),this.lastQuizOutcome="failed",!1);let c=u===n,d=u.defaultView??this._win,p=!c&&!this._customV3Parser&&u.defaultView?new Ct({win:u.defaultView,doc:u,log:this._log,sleepFn:this.sleepFn,now:this.now}):this.v3Parser,h=!c&&!this._customV3Executor&&u.defaultView?new Ln({win:u.defaultView,doc:u,log:this._log,sleepFn:this.sleepFn,now:this.now,signal:this._signal,config:this.config,synthesizer:this.synthesizer}):this.v3Executor;this._populateVocabulary(u);let f=this._quizBodyText(u);if(/最终得分|再次作答/.test(f))return this._log("单元测试已有成绩，保留现状"),!0;let g=l||!c?p.collectGroups(u):this._quizGroups(u,e.scope);if(!g.length)return this._log("单元测试未找到可解析的题组，保留未完成","error"),this.lastQuizOutcome="failed",!1;let m=Math.max(80,Math.min(250,Math.trunc(e.quizPollMs??200))),_=0;for(let A of g){if(A.kind==="skip")continue;if(!Tc.has(A.kind))return this._log(`单元测试暂不支持题型：${A.type}`,"warning"),!1;let M=p.parseGroup(A);if(A.kind!=="link_match"){let N=()=>In(A.element).length,B=N();if(B&&M.length!==B){try{A.element.scrollIntoView?.({block:"center"})}catch{}if(await this._revealGroup(A.element,h),M=p.parseGroup(A),B=N(),B&&M.length!==B&&Ne(d)){let W=this.now();for(;!this._stop(r)&&this.now()-W<3e3;){try{await this.sleepFn(m)}catch{break}try{A.element.scrollIntoView?.({block:"center"})}catch{}if(M=p.parseGroup(A),B=N(),!B||M.length===B)break}}}if(B&&M.length!==B){let W=A.element.querySelectorAll("[data-dig-empty-id]").length,ae=A.element.querySelectorAll('input:not([type="hidden"]), textarea').length,X=A.element.querySelectorAll("[data-option-value]").length;return this._log(`小题数不符：${A.type}（${M.length}/${B}，digEmpty=${W}, inputs=${ae}, options=${X}）`,"warning"),!1}}if(A.kind==="fill")for(let N of M){let B=N.banked_blanks?.length??0,W=N.actual_inputs??0;if(B&&W&&B!==W)return this._log(`空位数不符：${A.type}（${B}/${W}）`,"warning"),!1}if(p.hasExistingAnswer(A.element,A.kind))return this._log(`单元测试题组已有作答，停止：${A.type}`,"warning"),!1;_+=M.length}let b=[],x=Math.max(1,Math.min(80,e.maxGroups??80)),y=0,w=0;for(let A of g){if(this._stop(r))return!1;if(A.kind==="skip"){if(A.type==="translation_group")b=[];else{let ue=p.collectPassages([A]);ue.length&&(b=ue)}continue}if(!Tc.has(A.kind))return!1;A.type==="translation_group"&&(b=[]);try{A.element.scrollIntoView?.({block:"center"})}catch{}await this._revealGroup(A.element,h),A.kind==="link_match"&&(await p.waitLinkNodes(A.element,e.linkNodeTimeoutMs??12e3,e.linkNodePollMs??300,r)||this._log("连线题节点文本未在超时内全部渲染，保留空节点占位继续","warning"));let M=p.parseGroup(A);if(!M.length)continue;if(y>=x)break;this.aiClient?.forceReset?.("单元测试题组");for(let ue of b)this.aiClient?.addPassageIfNew?.(ue);let N=p.groupDirection(A.element);A.kind==="dropdown"&&await this._peekDropdownInto(M,A.element,h);let B=await this._prepareGroupMedia(A.element,{skipTranscription:!1,signal:r});if(B)return this._log(B,"error"),!1;let W=this._withRetryHint(this.promptBuilder.buildGroupPrompt(M,N,A.type,A.kind,{materialCount:this._materialCount(t)}),t),ae=await this.aiClient?.ask(W,{stopRequested:()=>this._stop(r)});if(!ae)return!1;let H=zr(M,ae).map(([,ue])=>ue);if(this.accuracy.enabled&&(H=this.accuracy.applyToItems(M.map((V,Y)=>[V,H[Y]??""]),{enforceSubmitFloor:!0})[0]),!await h.executeGroup(A,M,H,{signal:r}))return!1;w+=M.length,y+=1}try{u.activeElement?.blur?.()}catch{}let v=()=>{let A=String(u.body?.innerText??u.body?.textContent??""),M=/答题卡共计\s*(\d+)\s*题\s*(\d+)\s*\/\s*(\d+)/.exec(A);return M?{total:Number(M[1]),done:Number(M[2]),expected:Number(M[3])}:null},k=A=>!!(A&&A.total>0&&A.total===A.done&&A.done===A.expected),E=v();if(E&&!k(E)&&Ne(d)){let A=Math.max(100,Math.min(300,Math.trunc(e.quizPollMs??250))),M=this.now();for(;!this._stop(r)&&this.now()-M<3e3&&(await this.sleepFn(A),E=v(),!k(E)););}if(E){if(!k(E))return this._log(`答题卡未完成（${E.done}/${E.total}），不提交`,"error"),!1}else if(y>0&&_>0&&w>=_)this._log(`未检测到答题卡汇总，已核对执行题数（${w}/${_}），继续提交`);else return this._log("无法确认答题卡完成情况，不提交","error"),this.lastQuizOutcome="failed",!1;let I=this._findVisibleQuizButtons(u,/^提交$/,{excludeQuestionGroups:!0}),S=(I.length?I:this._findVisibleQuizButtons(u,/^提交$/)).at(-1);if(!S)return this._log("未找到单元测试提交按钮","error"),!1;if(U(S,d),!await this._confirmQuizSubmit(u,e)&&!/最终得分/.test(this._quizBodyText(u)))return this._log("单元测试提交后未找到确认按钮，保留未完成","error"),this.lastQuizOutcome="failed",!1;let T=Math.max(100,e.quizTimeoutMs??3e4),L=Math.max(20,Math.trunc(e.quizPollMs??100)),P=this.now();for(;;){if(this._stop(r))return!1;if(this._quizBodyText(u).includes("最终得分"))return this._log("单元测试提交完成","success"),this.lastQuizOutcome="done",!0;if(this.now()-P>=T)return this._log("单元测试等待最终得分超时，保留未完成","error"),!1;await this.sleepFn(L)}}_buildOralScoopPrompt(e,t=""){return["【口语逐句口述】请根据题目中的中文括注/要求，写出一句可以直接朗读的英文。",`【题目】${String(e.text??"").trim().slice(0,900)}`,t?`【题目指示】${String(t).trim().slice(0,400)}`:"","【输出要求】只输出英文句子，不要中文、不要引号、不要序号、不要 markdown。","句子要短、口语化，句首大写，结尾带标点。"].filter(Boolean).join(`
`)}};function Ac(s){return String(s.textContent??"").replace(/\s+/g,"").trim()}var d_="unipus.session.v1";var p_=6*60*60*1e3,h_=.18,f_=45e3,g_=12*6e4,m_=200,ft="__current__";function es(s){let e=Number(s?.totalMs),t=Math.max(1,Math.round(Number.isFinite(e)?e:0)),n=s?.muteMedia!==!1,r=s?.rng??Math.random;if(s?.kind==="current")return{kind:"current",ids:[ft],segments:[{taskId:ft,targetMs:t,elapsedMs:0}],currentIndex:0,totalMs:t,elapsedMs:0,paused:!1,muteMedia:n,...s.currentTitle?{currentTitle:s.currentTitle}:{}};let i=Math.max(0,Math.min(1,Number(s?.jitterRatio??h_))),o=Math.max(1,Math.round(Number(s?.minSegmentMs??f_))),a=Math.max(o,Math.round(Number(s?.maxSegmentMs??g_))),l=Array.isArray(s?.ids)?s.ids:[],u=[],c=new Set;for(let b of l){let x=String(b??"").trim();!x||c.has(x)||(c.add(x),u.push(x))}let d=u;if(d.length>1&&t>=o&&t/d.length<o){let b=Math.max(1,Math.floor(t/o)),x=[];for(let y=0;y<b;y+=1){let w=Math.min(d.length-1,Math.floor(y*d.length/b));x.includes(d[w])||x.push(d[w])}d=x.length?x:[d[0]]}let p=[...d];if(d.length>0&&t/d.length>a){let b=Math.min(Math.ceil(t/(d.length*a)),Math.max(1,Math.floor(m_/d.length))),x=[];for(let y=0;y<Math.max(1,b);y+=1)x.push(...d);p=x}if(!p.length)return{kind:"batch",ids:[],segments:[],currentIndex:0,totalMs:t,elapsedMs:0,paused:!1,muteMedia:n};let h=p.map(()=>Math.max(.2,1+(r()*2-1)*i)),f=h.reduce((b,x)=>b+x,0)||1,g=h.map(b=>Math.max(1,Math.round(t*b/f))),m=g.length-1;g[m]=Math.max(1,g[m]+(t-g.reduce((b,x)=>b+x,0)));let _=t-g.reduce((b,x)=>b+x,0);return _!==0&&g.length>1&&(g[0]=Math.max(1,g[0]+_)),{kind:"batch",ids:[...d],segments:p.map((b,x)=>({taskId:b,targetMs:g[x],elapsedMs:0})),currentIndex:0,totalMs:t,elapsedMs:0,paused:!1,muteMedia:n}}function ts(s){if(!s||!Array.isArray(s.segments))return null;let e=Math.max(0,Math.trunc(Number(s.currentIndex)||0));return s.segments[e]??null}function Mc(s){let e=ts(s);return e?Math.max(0,e.targetMs-e.elapsedMs):0}function Cc(s,e){let t=Array.isArray(s?.segments)?s.segments:[];if(!t.length){let i=Array.isArray(s?.ids)?s.ids.length:0;return Math.round(s.totalMs*e/Math.max(1,i))}let n=Math.min(Math.max(0,Math.trunc(e)),t.length),r=0;for(let i=0;i<n;i+=1)r+=Math.max(0,t[i].targetMs);return r}function na(){return{tasks:[],selectedIds:[],excludeUngraded:!1,running:!1,mode:null,study:null,directoryUrl:"",activeTaskId:"",activeTaskRetries:0,activeTaskRetryHint:"",completedCount:0,totalCount:0,updatedAt:0,pendingScanUnitOnly:null,ownerTabId:"",ownerHeartbeat:0,failedIds:[]}}function di(s){return s&&typeof s=="object"&&!Array.isArray(s)?s:null}function Jr(s,e=""){return typeof s=="string"?s:e}function pi(s,e=!1){return typeof s=="boolean"?s:e}function yt(s,e=0){return typeof s=="number"&&Number.isFinite(s)?s:e}function __(s,e){let t=di(s);if(!t)return null;let n={...t};return n.id||(n.id=`task-${e}`),n.section||(n.section=""),n.status||(n.status="unknown"),n._element===void 0&&(n._element=null),n}function b_(s){let e=di(s);if(!e)return null;let t=yt(e.totalMs);if(!(t>0))return null;let n=Math.max(1,Math.round(t)),r=pi(e.paused),i=e.kind==="current"?"current":"batch",o=e.muteMedia===void 0?!0:pi(e.muteMedia,!0),a=typeof e.currentTitle=="string"?e.currentTitle:"",l=Array.isArray(e.ids)?e.ids.filter(f=>typeof f=="string"):[],u=Math.min(n,Math.max(0,Math.round(yt(e.elapsedMs)))),c=Array.isArray(e.segments)?e.segments:null;if(c&&c.length){let f=[];for(let g of c){let m=di(g);if(!m)continue;let _=Jr(m.taskId).trim();if(!_)continue;let b=Math.max(0,Math.round(yt(m.targetMs))),x={taskId:_,targetMs:b,elapsedMs:Math.min(b,Math.max(0,Math.round(yt(m.elapsedMs))))};m.skipped===!0&&(x.skipped=!0),f.push(x)}return f.length?{kind:i,ids:l.length?l:[...new Set(f.map(g=>g.taskId))],segments:f,currentIndex:Math.min(Math.max(0,Math.trunc(yt(e.currentIndex))),f.length),totalMs:n,elapsedMs:u,paused:r,muteMedia:o,...a?{currentTitle:a}:{}}:null}if(!l.length)return null;let d={ids:l,totalMs:n,elapsedMs:u,paused:r},p=[];for(let f=0;f<l.length;f+=1){let g=Cc(d,f+1),m=Cc(d,f),_=Math.max(0,g-m);p.push({taskId:l[f],targetMs:_,elapsedMs:Math.min(_,Math.max(0,u-m))})}let h=p.findIndex(f=>f.elapsedMs<f.targetMs);return h<0&&(h=p.length),{kind:"batch",ids:l,segments:p,currentIndex:h,totalMs:n,elapsedMs:u,paused:r,muteMedia:!0}}function y_(s){let e=di(s);if(!e)return na();let n=(Array.isArray(e.tasks)?e.tasks:[]).map((u,c)=>__(u,c)).filter(u=>u!==null),r=Array.isArray(e.selectedIds)?[...new Set(e.selectedIds.filter(u=>typeof u=="string"))]:[],i=e.mode==="batch"||e.mode==="quick"?e.mode:null,o=b_(e.study),a=typeof e.pendingScanUnitOnly=="boolean"?e.pendingScanUnitOnly:null,l=Array.isArray(e.failedIds)?[...new Set(e.failedIds.filter(u=>typeof u=="string"))]:[];return{tasks:n,selectedIds:r,excludeUngraded:pi(e.excludeUngraded),running:pi(e.running),mode:i,study:o,directoryUrl:Jr(e.directoryUrl),activeTaskId:Jr(e.activeTaskId),activeTaskRetries:Math.max(0,Math.trunc(yt(e.activeTaskRetries))),activeTaskRetryHint:Jr(e.activeTaskRetryHint),completedCount:Math.max(0,Math.trunc(yt(e.completedCount))),totalCount:Math.max(0,Math.trunc(yt(e.totalCount))),updatedAt:Math.max(0,yt(e.updatedAt)),pendingScanUnitOnly:a,ownerTabId:Jr(e.ownerTabId),ownerHeartbeat:Math.max(0,yt(e.ownerHeartbeat)),failedIds:l}}var hi=class{storageKey;nowFn;_state;constructor(e={}){this.storageKey=e.storageKey??d_,this.nowFn=e.now??(()=>Date.now()),this._state=na(),e.autoLoad!==!1&&this.load()}get state(){return this._state}get snapshot(){return this._state}get tasks(){return this._state.tasks}get selectedIds(){return this._state.selectedIds}get running(){return this._state.running}get mode(){return this._state.mode}get now(){return this.nowFn()}get stateValue(){return this._state}load(){let e=new Map;for(let i of this._state.tasks)e.set(String(i.id),i);let t=Ze(this.storageKey,null),n=t;if(typeof t=="string")try{n=JSON.parse(t)}catch{n=null}let r=y_(n);return e.size&&(r.tasks=r.tasks.map(i=>{let o=e.get(String(i.id));if(!o)return i;let a=o._element??null;return Object.assign(o,i,{_element:a}),o})),this._state=r,this._state}_mutate(e){this.load();let t=e(this._state);return this.save(),t}save(){let e={...this._state,tasks:this._state.tasks.map(t=>({...t,_element:null})),updatedAt:this.nowFn()};this._state.updatedAt=e.updatedAt,Xe(this.storageKey,e)}emptyDirectory(){return{...na(),excludeUngraded:this._state.excludeUngraded,pendingScanUnitOnly:this._state.pendingScanUnitOnly}}clearDirectory(e){this._mutate(t=>{t.directoryUrl===e&&Object.assign(t,this.emptyDirectory())})}setTasks(e){return this._mutate(t=>(t.failedIds=[],t.completedCount=0,t.totalCount=0,t.tasks=e.map((n,r)=>(n.id||(n.id=`task-${r}`),n)),t.selectedIds=[],t))}setSelection(e,t){return Array.isArray(e)?this._mutate(n=>{let r=new Set(e.map(a=>String(a))),i=new Set(n.tasks.filter(a=>!t||Ji(a,n.excludeUngraded)).map(a=>String(a.id))),o=new Set(n.selectedIds);for(let a of r)i.has(a)&&(t?o.add(a):o.delete(a));return n.selectedIds=[...o],n}):this._state}selectTasks(e,t){return e!=="all"&&e!=="required"&&e!=="pending"&&e!=="none"||!Array.isArray(t)?this._state:this._mutate(n=>{let r=new Set(t.map(o=>String(o))),i=new Set(n.selectedIds);for(let o of r)i.delete(o);if(e!=="none")for(let o of n.tasks){let a=String(o.id);r.has(a)&&Ji(o,n.excludeUngraded)&&(e!=="all"&&!o.is_compulsory||e==="pending"&&o.status==="done"||i.add(a))}return n.selectedIds=[...i],n})}setExcludeUngraded(e){return this._mutate(t=>{if(t.excludeUngraded=!!e,t.excludeUngraded){let n=new Set(t.tasks.filter(r=>r.is_scored===!1).map(r=>String(r.id)));t.selectedIds=t.selectedIds.filter(r=>!n.has(r))}return t})}startBatch(e,t=null){return this._mutate(n=>(n.running=!0,n.mode="batch",n.study=t,n.directoryUrl=String(e??""),n.activeTaskId="",n.activeTaskRetries=0,n.activeTaskRetryHint="",n.completedCount=t?t.currentIndex:0,n.totalCount=t?t.segments.length:n.selectedIds.length,n.pendingScanUnitOnly=null,n.failedIds=[],n))}startCurrentStudy(e){return this._mutate(t=>(t.running=!0,t.mode="quick",t.study=e,t.activeTaskId=ft,t.activeTaskRetries=0,t.activeTaskRetryHint="",t.completedCount=0,t.totalCount=1,t.pendingScanUnitOnly=null,t.failedIds=[],t))}startQuick(){return this._mutate(e=>(e.running=!0,e.mode="quick",e.study=null,e.activeTaskId="",e.activeTaskRetries=0,e.activeTaskRetryHint="",e.completedCount=0,e.totalCount=0,e.pendingScanUnitOnly=null,e))}setStudyPaused(e){this._mutate(t=>(t.study&&t.running&&(t.study.paused=!!e),t))}recordStudyTime(e,t,n){return this._mutate(r=>{let i=r.study;if(!r.running||!i||i.paused||r.ownerTabId!==t)return{segmentDone:!1,planDone:!1};if(i.kind!=="current"&&r.activeTaskId!==e)return{segmentDone:!1,planDone:!1};let o=i.segments[i.currentIndex];if(!o)return{segmentDone:!1,planDone:!0};let a=Math.max(0,Math.round(Number(n)||0)),l=Math.min(Math.max(0,o.targetMs-o.elapsedMs),a);return o.elapsedMs+=l,i.elapsedMs=Math.min(i.totalMs,i.elapsedMs+l),o.elapsedMs>=o.targetMs?(i.currentIndex+=1,r.completedCount=i.currentIndex,r.activeTaskId="",{segmentDone:!0,planDone:i.currentIndex>=i.segments.length||i.elapsedMs>=i.totalMs}):{segmentDone:!1,planDone:!1}})}skipCurrentStudySegment(e){return this._mutate(t=>{let n=t.study;if(!n)return{hasNext:!1,remainingSegments:0,redistributedMs:0};let r=0,i=n.segments[n.currentIndex];i&&(i.skipped=!0,r+=Math.max(0,i.targetMs-i.elapsedMs),i.targetMs=i.elapsedMs,n.currentIndex+=1);let o=String(e??"");o&&(n.segments=n.segments.filter((l,u)=>u<n.currentIndex||l.taskId!==o?!0:(r+=Math.max(0,l.targetMs-l.elapsedMs),!1)));let a=n.segments.slice(n.currentIndex);if(a.length>0&&r>0){let l=a.reduce((d,p)=>d+Math.max(0,p.targetMs),0)||a.length,u=0;for(let d=0;d<a.length-1;d+=1){let p=Math.max(0,a[d].targetMs)||1,h=Math.round(r*p/l);a[d].targetMs=Math.max(0,a[d].targetMs+h),u+=h}let c=a[a.length-1];c.targetMs=Math.max(0,c.targetMs+(r-u))}return t.activeTaskId="",t.completedCount=n.currentIndex,t.totalCount=n.segments.length,{hasNext:a.length>0,remainingSegments:a.length,redistributedMs:r}})}resumeStudyPlan(e){return this._mutate(t=>{let n=t.study;return!n||n.elapsedMs>=n.totalMs||n.currentIndex>=n.segments.length?!1:(t.running=!0,t.mode=n.kind==="current"?"quick":"batch",n.paused=!1,t.activeTaskId=n.kind==="current"?ft:"",t.completedCount=n.currentIndex,t.totalCount=n.segments.length,t.failedIds=[],e&&(t.directoryUrl=String(e)),!0)})}clearStudyPlan(){this._mutate(e=>(e.running||(e.study=null),e))}requestPendingScan(e){return this._mutate(t=>(t.pendingScanUnitOnly=!!e,t))}setDirectoryUrl(e){return this._mutate(t=>(t.directoryUrl=String(e??""),t))}stop(){return this._mutate(e=>(e.running=!1,e.mode=null,e.activeTaskId="",e.activeTaskRetries=0,e.activeTaskRetryHint="",e.pendingScanUnitOnly=null,e.ownerTabId="",e.ownerHeartbeat=0,e))}handoff(e){let t=String(e??"").trim();return this._mutate(n=>(t&&n.ownerTabId&&n.ownerTabId!==t||(n.ownerTabId="",n.ownerHeartbeat=0),n))}claimOwnership(e,t=15e3){let n=String(e??"").trim();if(!n)return!1;let r=Math.max(1e3,Math.trunc(t));return this._mutate(i=>{let o=this.nowFn(),a=i.ownerTabId,l=i.ownerHeartbeat,u=!a||!l||o-l>r;return a&&a!==n&&!u?!1:(i.ownerTabId=n,i.ownerHeartbeat=o,!0)})}touchOwnership(e){let t=String(e??"").trim();return!t||(this.load(),this._state.ownerTabId!==t)?!1:(this._state.ownerHeartbeat=this.nowFn(),this.save(),!0)}releaseOwnership(e){let t=String(e??"").trim();t&&(this.load(),this._state.ownerTabId===t&&(this._state.ownerTabId="",this._state.ownerHeartbeat=0,this.save()))}isOwnedBy(e,t=15e3){let n=String(e??"").trim();if(!n||this._state.ownerTabId!==n)return!1;let r=this._state.ownerHeartbeat;return!!r&&this.nowFn()-r<=Math.max(1e3,t)}setActiveTask(e,t=0,n=""){return this._mutate(r=>(r.activeTaskId=String(e??""),r.activeTaskRetries=Math.max(0,Math.trunc(t)),r.activeTaskRetryHint=String(n??""),r))}markTaskDone(e,t,n){let r=String(e??"");return this._mutate(i=>{let o=i.tasks.find(l=>String(l.id)===r);return!o||!i.selectedIds.includes(r)&&o.status==="done"||(i.selectedIds=i.selectedIds.filter(l=>l!==r),o.status="done",t!==void 0?(o.session_score=t,o.score_abnormal=!!n):n&&(o.score_abnormal=!0),i.completedCount+=1,i.failedIds=i.failedIds.filter(l=>l!==r),i.activeTaskId===r&&(i.activeTaskId="",i.activeTaskRetries=0,i.activeTaskRetryHint="")),i})}markTaskSkipped(e,t=""){let n=String(e??"");return this._mutate(r=>{let i=r.tasks.find(a=>String(a.id)===n);return!i||!r.selectedIds.includes(n)&&(i.status==="done"||i.skip_reason)||(r.selectedIds=r.selectedIds.filter(a=>a!==n),i.skip_reason=String(t??""),r.completedCount+=1,r.failedIds=r.failedIds.filter(a=>a!==n),r.activeTaskId===n&&(r.activeTaskId="",r.activeTaskRetries=0,r.activeTaskRetryHint="")),r})}markTaskFailed(e){let t=String(e??"");return this._mutate(n=>(n.tasks.some(r=>String(r.id)===t)&&(n.failedIds.includes(t)||n.failedIds.push(t)),n))}clearFailedIds(){return this._mutate(e=>(e.failedIds=[],e))}clearPendingScan(){return this._mutate(e=>(e.pendingScanUnitOnly=null,e))}getNextSelectedTask(){let e=new Set(this._state.selectedIds);return this._state.tasks.find(t=>e.has(String(t.id)))??null}get failedIds(){return this._state.failedIds}isSessionFresh(e=p_){if(!this._state.updatedAt)return!1;let t=this.nowFn()-this._state.updatedAt;return t>=0&&t<=Math.max(0,e)}};var ra="__unipus_tab_id__:",Ic="__unipusTabInstanceId",w_=1200,x_=5e3,S_=15e3,k_=2e3,v_=9e4,T_=3e4,E_=300,A_=2e4,C_=1200,M_=400,gi=30*60*1e3,I_=5e3,R_=1e3,P_=5e3,L_=1e4,O_=3e4,D_=25e3,N_=45e3,fi={sso:"单点登录页",ucloud_home:"U 校园云平台",ucloud_directory:"课程目录",player_v2:"v2 播放器",player_v3_shell:"v3 播放器外壳",player_v3_frame:"v3 内容页",player_v3_quiz_frame:"v3 单元测试页",other:"其他页面"},Rt=new Set(["player_v2","player_v3_shell","player_v3_frame","player_v3_quiz_frame"]),ia="https://uai.unipus.cn",Bc="https://ucloud.unipus.cn";function Fc(s){let e=String(s??"").trim();if(!e)return"";try{return new URL(e).origin}catch{return""}}function Rc(s){let e=String(s??"").trim();for(let t=0;t<4&&e;t+=1){let n;try{n=new URL(e,Bc)}catch{return""}let r=(n.searchParams.get("sourceCallBackUrl")??"").trim();if(!r)return"";if(Fc(r)===ia)return r;e=r}return""}function Pc(s,...e){for(let t of e)if(Fc(t)===ia)return`${ia}/app/cmgt/resource-detail/${s}`;return`${Bc}/app/cmgt/resource-detail/${s}`}function aa(s){return s==="ucloud_directory"||s==="sso"||Rt.has(s)}function $_(){try{return"0.2.0"}catch{return"0.2.0"}}function Uc(s){return s||(typeof window<"u"?window:null)}function Hc(s,e){if(s)return s;try{return e?.document??null}catch{return null}}function xe(s){try{return String(s?.location?.href??"")}catch{return""}}function Pt(s){return s&&typeof s=="object"&&!Array.isArray(s)?s:null}function Ye(s){return s instanceof Error?s.message:String(s)}function B_(s){let e=Pt(s);return!!(e&&typeof e.message=="string"&&typeof e.level=="string"&&typeof e.time=="string")}function F_(){return`tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`}function U_(s,e){if(e)return e;let t="";try{t=String(s?.name??"")}catch{t=""}if(t.startsWith(ra)){let r=t.slice(ra.length).trim();if(r)return r}let n=F_();if(!t.trim()){try{s&&(s.name=`${ra}${n}`)}catch{}return n}return H_(s)}function H_(s){let e=s;if(e){let r=e[Ic];if(typeof r=="string"&&r)return r}let t="";try{let r=Number(s?.performance?.timeOrigin??0);Number.isFinite(r)&&r>0&&(t=Math.trunc(r).toString(36))}catch{t=""}let n=`tab-inst-${t||Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`;try{e&&(e[Ic]=n)}catch{}return n}function q_(s){return{documentUrl:s.documentUrl,startAnchor:s.startAnchor,endAnchor:s.endAnchor,title:s.title,blockOnly:s.blockOnly}}function V_(s,e,t){let n=Pt(s);return!n||!(typeof n.startAnchor=="string"&&n.startAnchor.trim().length>0)?null:new _t({documentUrl:String(n.documentUrl??""),startAnchor:String(n.startAnchor??""),endAnchor:String(n.endAnchor??""),title:String(n.title??""),blockOnly:!!n.blockOnly})}var W_='.ant-modal-footer, .ant-modal-confirm-btns, [role="dialog"]',Lc='button, [role="button"], span';function G_(s){return String(s.textContent??"").replace(/\s+/g,"").trim()}function qc(s){let e=s.defaultView??null,t=n=>!(!/^确定$/.test(G_(n))||!F(n,e)||n.disabled);try{for(let n of s.querySelectorAll(W_)){if(!F(n,e))continue;let r=[...n.querySelectorAll(Lc)].find(t);if(r)return r}return[...s.querySelectorAll(Lc)].find(t)??null}catch{return null}}var z_=1e4,j_=250;function Q_(s){let e=String(s??""),t=e.indexOf("#");if(t<0)return"";let n=e.slice(t+1).split("?")[0];try{return decodeURIComponent(n)}catch{return n}}function K_(s){let e=String(s?.getAttribute?.("src")??"");return Q_(e)}function Oc(s){return String(s??"").replace(/\s+/g," ").trim().toLocaleLowerCase("en-US")}function Y_(s,e){let t=_t.captureVisible(s),n=new Ct({win:e}).collectGroups(s),r=t.select(s,n);if(!r||!r.length)throw new Error("当前可见题块尚未加载出题目组");return t}function Z_(s,e){let t=_t.capture(s,e.anchor||void 0);if(e.anchor&&!t.startAnchor)throw new Error("新版任务没有明确的正文锚点");if(e.taskName&&t.title&&Oc(e.taskName)!==Oc(t.title))throw new Error(`打开的任务“${t.title}”与勾选的“${e.taskName}”不一致`);return t}function Dc(s,e,t){return t.mode==="visible"?Y_(s,e):Z_(s,t)}function Nc(s){let e=s instanceof Error?s.message:String(s??"");return!(e.includes("与勾选的")||e.includes("没有明确的正文锚点"))}async function oa(s,e,t,n){let r=null;try{return Dc(s,e,t)}catch(l){if(r=l,!Nc(l))throw l}let i=n.now??Date.now,o=Math.max(0,n.timeoutMs??z_),a=i();for(;i()-a<o;){await n.sleepFn(j_);try{return Dc(s,e,t)}catch(l){if(r=l,!Nc(l))throw l}}throw r instanceof Error?r:new Error(String(r??"无法确认当前任务范围"))}function rn(s){try{return Nt(Dt(s))??""}catch{return""}}function sr(s){let e=[];for(let t of s){let n=typeof t=="string"?t.trim():"";n&&!e.includes(n)&&e.push(n)}return e}function X_(s){try{return String(s?.location?.href??"")}catch{return""}}function $c(s,e){return _t.capture(s)}function Vc(s){return new Xr({config:s.config,logger:s.logger,doc:s.doc,win:s.win,signal:s.signal,aiClient:s.aiClient,answerProvider:s.answerProvider,accuracy:s.accuracy,vocabStore:s.vocabStore??void 0,retryHint:s.retryHint})}var mi=class{version;tabId;_win;_doc;_sleepFn;_scanFn;_openTaskFn;_navigateFn;_orchestratorFactory;_aiClientFactory;_aiClientOverride;_playerReadyDelayMs;_heartbeatMs;_ownershipTtlMs;_relayPollMs;_relayWatchdogMs;_scorePollAttempts;_scorePollIntervalMs;_iframeWaitMs;_iframePollMs;_bridgeReadyTimeoutMs;_bridgePingTimeoutMs;_bridgePingPollMs;_bridgeHostOption;_nowFn;_studyTickMs;_studyFlushMs;_studyMaxDeltaMs;_studyWaitTimeoutMs;_studyKeepAliveMinMs;_studyKeepAliveMaxMs;_studyRng;_session;_logger;_unsubscribeLogger;_listeners=new Set;_config;_apiTesting=!1;_apiStatus;_apiOk=!1;_apiFail=!1;_status="就绪";_operation=null;_error="";_pageKind;_disposed=!1;_stopRequested=!1;_refreshingPageKind=!1;_foreignDirectory=!1;_notifying=!1;_abort=null;_heartbeatTimer=null;_relayTimer=null;_relayBusy=!1;_retryNavigationPending=!1;_pendingStudyTaskId="";_pendingStudyMs=0;_lastStudyFlushAt=0;_studySkipRequested=!1;_studyLoopActive=!1;_pageReadyKey="";_pageReadyBusy=!1;_aiClient;_answerCache;_answerProvider;_accuracy;_vocabStore;_bridgeHost=null;_bridgeLogOff=null;_activeFrameWindow=null;constructor(e={}){this._win=Uc(e.win),this._doc=Hc(e.doc,this._win),this._sleepFn=e.sleepFn??(n=>n>0?oe(n):Promise.resolve()),this._scanFn=e.scanFn??(n=>nu(n)),this._openTaskFn=e.openTaskFn??((n,r)=>bu(n,{doc:r.doc,win:r.win,signal:r.signal,logger:r.logger})),this._navigateFn=e.navigate??null,this._orchestratorFactory=e.orchestratorFactory??Vc,this._aiClientFactory=e.aiClientFactory??null,this._aiClientOverride=e.aiClient,this._playerReadyDelayMs=Math.max(0,Math.trunc(e.playerReadyDelayMs??w_)),this._heartbeatMs=Math.max(0,Math.trunc(e.heartbeatMs??x_)),this._ownershipTtlMs=Math.max(1e3,Math.trunc(e.ownershipTtlMs??S_)),this._relayPollMs=Math.max(0,Math.trunc(e.relayPollMs??k_)),this._relayWatchdogMs=Math.max(0,Math.trunc(e.relayWatchdogMs??v_)),this._scorePollAttempts=Math.max(0,Math.trunc(e.scorePollAttempts??15)),this._scorePollIntervalMs=Math.max(0,Math.trunc(e.scorePollIntervalMs??2e3)),this._iframeWaitMs=Math.max(0,Math.trunc(e.iframeWaitMs??T_)),this._iframePollMs=Math.max(1,Math.trunc(e.iframePollMs??E_)),this._bridgeReadyTimeoutMs=Math.max(0,Math.trunc(e.bridgeReadyTimeoutMs??A_)),this._bridgePingTimeoutMs=Math.max(1,Math.trunc(e.bridgePingTimeoutMs??C_)),this._bridgePingPollMs=Math.max(1,Math.trunc(e.bridgePingPollMs??M_)),this._bridgeHostOption=e.bridgeHost,this._nowFn=e.now??(()=>Date.now()),this._studyTickMs=Math.max(1,Math.trunc(e.studyTickMs??R_)),this._studyFlushMs=Math.max(0,Math.trunc(e.studyFlushMs??P_)),this._studyMaxDeltaMs=Math.max(1,Math.trunc(e.studyMaxDeltaMs??L_)),this._studyWaitTimeoutMs=Math.max(0,Math.trunc(e.studyWaitTimeoutMs??O_)),this._studyKeepAliveMinMs=Math.max(0,Math.trunc(e.studyKeepAliveMinMs??D_)),this._studyKeepAliveMaxMs=Math.max(this._studyKeepAliveMinMs,Math.trunc(e.studyKeepAliveMaxMs??N_)),this._studyRng=e.studyRng??Math.random,this.version=e.version??$_(),this._config=ze(e.config??fr());let t=e.now;this.tabId=U_(this._win,e.tabId),this._session=e.session??new hi({now:t,autoLoad:!0}),e.session||this._session.load(),this._config.exclude_ungraded=this._session.state.excludeUngraded,this._logger=e.logger??new vn({config:this._config,debugMode:this._config.debug_mode,persist:e.persistLogs!==!1,persistScope:this.tabId,now:t}),this._logger.setConfig(this._config),this._unsubscribeLogger=this._logger.subscribe(()=>this.notify()),this._answerCache=e.answerCache??new wn({enabled:this._config.answer_api_cache}),this._answerProvider=new xn(this._config,{cache:this._answerCache,log:n=>this._logger.log(n),document:this._doc,win:this._win,openId:rn(this._win)}),this._accuracy=gn.fromConfigValue(this._config.target_accuracy),this._vocabStore=new Sn,this._vocabStore.loadFromStorage(),this._aiClient=this._aiClientOverride!==void 0?this._aiClientOverride:this._createAiClient(this._config),this._apiStatus=this._aiClient&&lt(this._config)?"未检测":"未配置 API",this._pageKind=kt(xe(this._win),this._doc),(this._pageKind==="player_v3_shell"||this._pageKind==="player_v2")&&this._ensureBridgeHost()}get logger(){return this._logger}get session(){return this._session}get config(){return{...this._config}}get pageKind(){return this._pageKind}async exportPageStructure(){let e=this._snapshotSecrets(),t=Qs({doc:this._doc,win:this._win,pageKind:this._pageKind,logs:this._logger.snapshot(),officialAnswer:this._officialAnswerSnapshot(),secrets:e}),n=this._pageKind==="player_v3_shell"?Be(this._doc):this._pageKind==="player_v2"?En(this._doc):null;if(!n)return t;let r=null;try{r=n.contentWindow}catch{r=null}let i=this._ensureBridgeHost();if(i&&r)try{let o=await i.call(r,"dumpPageStructure",null,{timeoutMs:I_});if(o&&typeof o=="object")return o.v3&&(t.v3=o.v3),o.sanitizedHtml&&(t.sanitizedHtml=o.sanitizedHtml),o.v2&&(!t.v2||t.v2.questions.length===0)&&(t.v2=o.v2),t}catch(o){this._logger.warn(`子页面结构快照获取失败（可能跨域或未挂载），仅导出外壳：${Ye(o)}`)}try{let o=n.contentDocument;if(o){let a=Qs({doc:o,win:r,pageKind:"player_v3_frame",logs:[],secrets:e});a.v3&&(t.v3=a.v3),a.sanitizedHtml&&(t.sanitizedHtml=a.sanitizedHtml),!t.v2&&a.v2&&(t.v2=a.v2)}}catch{}return t}_snapshotSecrets(){return Es(this._config)}_officialAnswerSnapshot(){let e=this._answerProvider;if(!e||typeof e.snapshot!="function")return null;try{return e.snapshot()}catch{return null}}refreshPageKind(){if(this._disposed)return this._pageKind;if(this._refreshingPageKind)return this._pageKind;this._refreshingPageKind=!0;try{let e=xe(this._win),t=kt(e,this._doc),n=t!==this._pageKind;this._pageKind=t;let r=t==="ucloud_directory"?Tn(e):"",i=this._foreignDirectory;if(this._foreignDirectory=!1,this._differentDirectory(r)){if(this._session.load(),this._differentDirectory(r)&&(this._foreignDirectory=this._ownedByOtherTab(),!this._foreignDirectory)){let a=this._session.state.directoryUrl;this._operation==="run"&&this.stop(),this._session.clearDirectory(a),this._error="",this._status!=="等待登录"&&(this._status="就绪")}n=n||!i}n=n||i!==this._foreignDirectory,t==="player_v3_shell"&&this._ensureBridgeHost();let o=this._recoverFromWaitingLogin(!1);(n||o)&&!this._notifying&&this.notify()}catch{}finally{this._refreshingPageKind=!1}return this._pageKind}_differentDirectory(e){if(!e)return!1;let t=Tn(this._session.state.directoryUrl);return!!(t&&t!==e)}_recoverFromWaitingLogin(e){if(this._status!=="等待登录"||this._pageKind==="sso")return!1;if(!e){let t="";try{t=Dt(this._win)}catch{t=""}if(!t)return!1}return this._status="就绪",this._error="",this._logger.info("检测到登录态已就绪，已自动恢复工作台状态"),!0}snapshot(){this.refreshPageKind();let e=this._foreignDirectory?this._session.emptyDirectory():this._session.state,t=e.tasks.find(i=>String(i.id)===e.activeTaskId),n=this._studySnapshotPlan(e.study),r=!!(e.running&&e.study);return{version:this.version,study:n,studyRunning:r,studyCanResume:!!(!r&&n&&n.elapsedMs>0&&n.elapsedMs<n.totalMs&&n.currentIndex<n.segments.length),pageKind:this._pageKind,status:this._status,busy:this._operation!==null,operation:this._operation,error:this._error,tasks:e.tasks.map(i=>({...i,_element:null})),selectedIds:[...e.selectedIds],excludeUngraded:e.excludeUngraded,progress:{completed:e.completedCount,total:e.totalCount},logs:this._logger.snapshot(),config:{...this._config},apiConfigured:lt(this._config),apiTesting:this._apiTesting,apiStatus:this._apiStatus,apiOk:this._apiOk,apiFail:this._apiFail,activeTaskId:e.activeTaskId,activeTaskTitle:t?String(t.l1_title||t.display||""):""}}subscribe(e){this._listeners.add(e);try{e(this.snapshot())}catch{}return()=>{this._listeners.delete(e)}}notify(){if(!this._disposed&&!this._notifying){this._notifying=!0;try{let e=this.snapshot();for(let t of[...this._listeners])try{t(e)}catch{}}finally{this._notifying=!1}}}setStatus(e,t=""){this._status=e,this._error=String(t??""),this.notify()}_studySnapshotPlan(e){if(!e)return null;let t={...e,ids:[...e.ids],segments:e.segments.map(o=>({...o}))},n=Math.max(0,Math.trunc(this._pendingStudyMs));if(n<=0)return t;let r=t.segments[t.currentIndex];if(!r)return t;let i=Math.min(n,Math.max(0,r.targetMs-r.elapsedMs),Math.max(0,t.totalMs-t.elapsedMs));return r.elapsedMs+=i,t.elapsedMs=Math.min(t.totalMs,t.elapsedMs+i),t}_accumulateStudyTime(e,t){let n=Math.max(0,Math.round(Number(t)||0));n<=0||(this._pendingStudyTaskId&&this._pendingStudyTaskId!==e&&this._flushPendingStudyTime(),this._pendingStudyMs===0&&(this._lastStudyFlushAt=this._nowFn()),this._pendingStudyTaskId=e,this._pendingStudyMs+=n)}_flushPendingStudyTime(){let e=this._pendingStudyMs,t=this._pendingStudyTaskId;return this._pendingStudyMs=0,this._pendingStudyTaskId="",this._lastStudyFlushAt=this._nowFn(),e<=0||!t?{segmentDone:!1,planDone:!1}:this._session.recordStudyTime(t,this.tabId,e)}_nextStudyKeepAliveDelay(){let e=Math.max(0,this._studyKeepAliveMaxMs-this._studyKeepAliveMinMs);return this._studyKeepAliveMinMs+Math.round(this._studyRng()*e)}_taskTitle(e){if(e===ft)return String(this._session.state.study?.currentTitle||"当前页面");let t=this._session.state.tasks.find(n=>String(n.id)===e);return String(t?.l1_title||t?.display||e)}async onPageReady(){if(this._disposed)return;this._session.load(),this.refreshPageKind();let e=`${this._pageKind}|${xe(this._win)}|${String(this._session.state.activeTaskId??"")}`;if(this._pageReadyBusy||e===this._pageReadyKey){this._logger.log(`页面就绪已处理，跳过重复初始化（${e}）`,"debug");return}this._pageReadyBusy=!0,this._pageReadyKey=e;try{await this._handlePageReady()}finally{this._pageReadyBusy=!1}}async _handlePageReady(){if(this._disposed||(this._session.load(),this.refreshPageKind(),this._foreignDirectory))return;let e=fi[this._pageKind]??"页面";if(this._logger.info(`页面就绪：${e}`),this._pageKind==="sso"){this._session.running&&this._session.state.study&&(this._session.setStudyPaused(!0),this._logger.warn("检测到登录页，学习时长已自动暂停，重新登录后可继续")),this.setStatus("等待登录");return}if(this._session.running&&!this._session.isSessionFresh()&&(this._logger.warn("上次批量会话已过期，已重置运行态"),this._session.stop()),this._pageKind==="ucloud_directory"){let t=this._session.state.pendingScanUnitOnly;if(t!==null){this._logger.info(`从播放器返回目录，自动执行${t?"本单元":"全部"}扫描`);let n=await this.scan(!!t);n.ok||n.error==="已停止"?this._session.clearPendingScan():this._session.requestPendingScan(!!t)}if(this._session.running&&this._session.mode==="batch"){if(this._session.state.study?.paused){this._ownedByOtherTab()||(this._claimOwnership(),this._ensureRunOperation(),this._status="正在处理",this._logger.warn("学习时长当前处于暂停状态，点击「继续计时」恢复"),this.notify());return}if(this._ownedByOtherTab()){this._logger.info("检测到其他标签页持有批量执行权，本页仅同步状态"),this.notify();return}await this._resumeFromDirectory()}return}if(Rt.has(this._pageKind)){let t=this._session.state.study;if(this._session.running&&t?.kind==="current"){if(!this._claimOwnership()){this._logger.info("学习时长执行权在其他标签页，本页仅同步状态"),this.notify();return}this._ensureRunOperation(),this._status="正在处理",this.notify(),Le(this._win,!1),await this._studyCurrentTask(ft);return}if(this._session.running&&this._session.mode==="batch"){let n=this._session.state;if(n.activeTaskId){await this._runActiveBatchTask();return}let r=this._nextBatchTask(),i=n.directoryUrl;this._logger.warn("批量会话正在运行，但当前任务标记（activeTaskId）为空"+(r?`；返回课程目录恢复并继续：${r.l1_title||r.display}`:"；且没有待处理任务，请返回目录重新扫描或检查已选任务")),r&&i&&(this._logger.info(`返回课程目录恢复批量任务：${i}`),this._navigate(i))}return}}async scan(e=!1){if(this._disposed)return{ok:!1,error:"工作台已关闭"};if(this.refreshPageKind(),this._session.load(),this._recoverFromWaitingLogin(!0),this._operation==="run"||this._ownedByOtherTab())return this._logger.warn("批量处理进行中，请先停止后再重新扫描"),{ok:!1,error:"批量处理进行中"};this._session.running&&(this._logger.warn("检测到上次批量会话残留的运行态（无活跃标签页持有执行权），已自动清理后继续扫描"),this._session.stop());let t=e?"scan_unit":"scan";if(!this._begin(t))return{ok:!1,error:"当前操作进行中"};let n=this._abort?.signal;try{if(this._pageKind==="sso")throw new Error("当前页面需要先登录，请完成登录后再扫描课程目录");if(Rt.has(this._pageKind)){let a=xe(this._win),[l]=br(a);if(l){this._session.requestPendingScan(e);let u=Pc(l,this._session.state.directoryUrl,Rc(a));return this._logger.info(`即将返回课程目录并重新扫描：${u}`),this._navigate(u),this._status="就绪",{ok:!0}}}let r=xe(this._win),i=await this._scanFn({currentUnitOnly:e,doc:this._doc,win:this._win,signal:n,logger:this._logger});if(n?.aborted)return this._logger.warn("扫描已停止"),{ok:!1,error:"已停止"};let o=Tn(r);if(o&&o!==Tn(xe(this._win)))return{ok:!1,error:"教材已切换，请重新扫描"};if(!i.length){let a=fi[this._pageKind]??this._pageKind,u=`没有找到课程任务，请先确认课程目录已加载完成（当前页面：${xe(this._win)||"(空)"}，页面类型：${a}）`;return this._error=u,this._status="需要检查",this._logger.error(u),{ok:!1,error:u}}return this._session.setTasks(i),this._session.setDirectoryUrl(xe(this._win)),this._session.setActiveTask(""),this._logger.success(`扫描完成，共发现 ${i.length} 项任务`),this._status="就绪",{ok:!0,tasks:i.map(a=>({...a}))}}catch(r){if(n?.aborted)return this._status="已停止",this._logger.warn("扫描已停止"),{ok:!1,error:"已停止"};let i=Ye(r);return this._error=i,this._status="需要检查",this._logger.error("扫描课程任务失败",r),{ok:!1,error:i}}finally{this._finishOperation()}}async quickSolve(){if(this._disposed)return{ok:!1,error:"工作台已关闭"};if(this.refreshPageKind(),this._recoverFromWaitingLogin(!0),!Rt.has(this._pageKind)){let t="当前页面不支持「处理当前页」，请进入播放器 / 内容页后再试";return this._logger.warn(t),{ok:!1,error:t}}if(this._session.running){let t="批量处理进行中，请先停止后再单独处理当前页";return this._logger.warn(t),{ok:!1,error:t}}if(!this._begin("quick"))return{ok:!1,error:"当前操作进行中"};let e=this._abort?.signal;this._session.startQuick(),Le(this._win,!1),this._logger.info("开始处理当前页面…");try{let t=await this._solveCurrentPage(e);if(e?.aborted)return this._status="已停止",this._logger.warn("已停止当前页面处理"),{ok:!1,error:"已停止"};if(t.outcome==="done"){let r=typeof t.score=="number"?`，得分 ${t.score}`:"，本次未读到成绩";return this._logger.success(`当前页面处理完成${r}`),this._status="就绪",{ok:!0}}if(t.outcome==="already_done")return this._logger.success("当前页面已提交（解析视图），无需重复处理"),this._status="就绪",{ok:!0};if(String(t.outcome).startsWith("skipped"))return this._logger.warn(`当前页面已跳过（${t.reason||t.outcome}）`),this._status="就绪",{ok:!0,error:t.reason};let n=t.reason||"当前页面未处理完成";return this._error=n,this._status="需要检查",this._logger.error(`当前页面处理失败：${n}`),{ok:!1,error:n}}catch(t){if(e?.aborted)return this._status="已停止",{ok:!1,error:"已停止"};let n=Ye(t);return this._error=n,this._status="需要检查",this._logger.error("处理当前页面异常",t),{ok:!1,error:n}}finally{this._session.stop(),Le(this._win,!0),this._finishOperation()}}async startBatch(){if(this._disposed)return{ok:!1,error:"工作台已关闭"};if(this.refreshPageKind(),this._pageKind==="sso")return this.setStatus("等待登录"),{ok:!1,error:"请先完成登录，登录后会继续当前任务"};if(this._recoverFromWaitingLogin(!0),this._operation||this._session.running&&this._session.state.study)return{ok:!1,error:"当前操作进行中"};if(!this._session.selectedIds.length){let i="请先选择至少一项任务";return this._logger.warn(i),{ok:!1,error:i}}if(!this._claimOwnership()){let i="另一个标签页正在执行批量任务，请等待其完成或关闭该标签页";return this._logger.warn(i),{ok:!1,error:i}}let e=this._directoryUrl();if(!e){this._session.releaseOwnership(this.tabId);let i="无法定位课程目录地址，请先扫描任务或从目录页开始";return this._logger.error(i),this._status="需要检查",this._error=i,this.notify(),{ok:!1,error:i}}let t=new Map(this._session.tasks.map(i=>[String(i.id),i])),n=[],r=[];for(let i of this._session.selectedIds){let o=t.get(String(i));o&&o.status==="done"?n.push(String(i)):r.push(String(i))}return n.length>0&&r.length>0&&(this._session.setSelection(n,!1),this._logger.info(`已自动跳过 ${n.length} 项已完成任务，从第 1 项未完成任务开始`)),this._session.startBatch(e),this._ensureRunOperation(),this._status="正在处理",this._error="",this._logger.info(`开始批量处理，已选 ${this._session.selectedIds.length} 项任务`),this.notify(),this._pageKind==="ucloud_directory"?await this._resumeFromDirectory():(this._logger.info(`返回课程目录继续执行：${e}`),this._navigate(e)),{ok:!0}}stop(){if(this._disposed)return{ok:!0};this._stopRequested=!0,this._operation&&(this._status="正在停止",this.notify());try{this._abort?.abort()}catch{}this._flushPendingStudyTime();let e=this._activeFrameWindow;return this._bridgeHost&&e&&this._bridgeHost.call(e,"stop",null,1200).catch(()=>{}),this._session.stop(),this._stopHeartbeat(),this._stopRelay(),Le(this._win,!0),this._operation=null,this._abort=null,this._status="已停止",this._logger.warn("已请求停止当前操作"),this.notify(),{ok:!0}}async startStudy(e,t,n){if(this._disposed)return{ok:!1,error:"工作台已关闭"};if(this.refreshPageKind(),this._pageKind==="sso")return this.setStatus("等待登录"),{ok:!1,error:"请先完成登录，登录后可开始学习时长"};this._recoverFromWaitingLogin(!0);let r=this._session.load();if(this._operation||r.running)return{ok:!1,error:"当前操作进行中"};let i=Math.round(Number(e)*6e4);if(!Number.isSafeInteger(i)||i<1e3){let g="请填写有效的学习时长（至少 1 分钟）";return this._logger.warn(g),{ok:!1,error:g}}this._error="",this._stopRequested=!1,this._studySkipRequested=!1,this._pendingStudyMs=0,this._pendingStudyTaskId="";let o=n?.muteMedia!==!1;if(n?.currentPageOnly){if(!Rt.has(this._pageKind)){let m="当前页面不支持「仅挂当前页」，请先进入题目播放器页面";return this._logger.warn(m),{ok:!1,error:m}}let g=es({kind:"current",ids:[ft],totalMs:i,muteMedia:o,currentTitle:String(this._doc?.title??"").trim()||fi[this._pageKind]||"当前页面"});if(!this._claimOwnership()){let m="另一个标签页正在执行，请稍后重试";return this._logger.warn(m),{ok:!1,error:m}}return this._session.startCurrentStudy(g),this._ensureRunOperation(),this._status="正在处理",this._logger.info(`开始学习时长（仅挂当前页）：共 ${Math.round(g.totalMs/6e4)} 分钟`),this.notify(),Le(this._win,!1),await this._studyCurrentTask(ft),{ok:!0}}let a=t?.length?t:r.selectedIds,l=new Set(a.map(g=>String(g))),u=r.tasks.filter(g=>l.has(String(g.id))).map(g=>String(g.id));if(!u.length){let g="请先选择至少一项任务";return this._logger.warn(g),{ok:!1,error:g}}let c=this._directoryUrl();if(!c){let g="无法定位课程目录地址，请先扫描任务或从目录页开始";return this._logger.error(g),this._status="需要检查",this._error=g,this.notify(),{ok:!1,error:g}}let d=es({kind:"batch",ids:u,totalMs:i,muteMedia:o,rng:this._studyRng});if(!this._claimOwnership()){let g="另一个标签页正在执行，请稍后重试";return this._logger.warn(g),{ok:!1,error:g}}this._session.startBatch(c,d),this._ensureRunOperation(),this._status="正在处理";let p=new Set(d.segments.map(g=>g.taskId)).size,h=p?Math.max(1,Math.round(d.segments.length/p)):1,f=d.segments.length>u.length?`（时长较长，分 ${h} 轮轮播）`:p<u.length?`（题目较多，已均匀抽取 ${p} 题）`:"";return this._logger.info(`开始学习时长计划：共 ${Math.round(d.totalMs/6e4)} 分钟，${d.segments.length} 段${f}`),this.notify(),this._pageKind==="ucloud_directory"?await this._resumeFromDirectory():(this._logger.info(`返回课程目录开始学习时长：${c}`),this._navigate(c)),{ok:!0}}async resumeStudy(){if(this._disposed)return{ok:!1,error:"工作台已关闭"};let e=this._session.load();if(this._operation||e.running)return{ok:!1,error:"当前操作进行中"};let t=e.study;if(!t||t.elapsedMs>=t.totalMs||t.currentIndex>=t.segments.length)return{ok:!1,error:"没有可以继续的学习时长进度"};if(this.refreshPageKind(),this._pageKind==="sso")return this.setStatus("等待登录"),{ok:!1,error:"请先完成登录，登录后可继续学习时长"};if(this._error="",this._stopRequested=!1,this._studySkipRequested=!1,this._pendingStudyMs=0,this._pendingStudyTaskId="",t.kind==="current"){if(!Rt.has(this._pageKind)){let r="请先进入题目播放器页面再继续当前页计时";return this._logger.warn(r),{ok:!1,error:r}}if(!this._claimOwnership()){let r="另一个标签页正在执行，请稍后重试";return this._logger.warn(r),{ok:!1,error:r}}return this._session.resumeStudyPlan(),this._ensureRunOperation(),this._status="正在处理",this._logger.info("继续上次学习时长（仅挂当前页）"),this.notify(),Le(this._win,!1),await this._studyCurrentTask(ft),{ok:!0}}let n=e.directoryUrl||this._directoryUrl();if(!n){let r="无法定位课程目录地址，请先扫描任务或从目录页开始";return this._logger.error(r),{ok:!1,error:r}}if(!this._claimOwnership()){let r="另一个标签页正在执行，请稍后重试";return this._logger.warn(r),{ok:!1,error:r}}return this._session.resumeStudyPlan(n),this._ensureRunOperation(),this._status="正在处理",this._logger.info(`继续上次学习时长：剩余 ${t.segments.length-t.currentIndex} 段`),this.notify(),this._pageKind==="ucloud_directory"?await this._resumeFromDirectory():this._navigate(n),{ok:!0}}pauseStudy(e){if(!this._disposed){if(this._flushPendingStudyTime(),this._session.setStudyPaused(e),e?this._logger.warn("学习时长已暂停"):this._logger.info("学习时长已继续"),!e&&this._session.running&&this._session.state.study&&!this._studyLoopActive){this.refreshPageKind();let t=this._session.state.study;t.kind==="current"&&Rt.has(this._pageKind)?this._claimOwnership()&&(this._ensureRunOperation(),this._status="正在处理",Le(this._win,!1),this._studyCurrentTask(ft)):t.kind==="batch"&&this._pageKind==="ucloud_directory"?this._resumeFromDirectory():t.kind==="batch"&&Rt.has(this._pageKind)&&this._session.state.activeTaskId&&this._runActiveBatchTask()}this.notify()}}skipStudyTask(){if(this._disposed)return{ok:!1,error:"工作台已关闭"};if(this._session.load(),!this._session.running||!this._session.state.study)return{ok:!1,error:"学习时长计划未在运行"};let e=ts(this._session.state.study);this._flushPendingStudyTime();let t=this._session.skipCurrentStudySegment();if(this._logger.warn(`已跳过当前题目，剩余 ${t.remainingSegments} 段，重新分摊 ${Math.round(t.redistributedMs/1e3)} 秒`),e&&this._logger.log(`跳过：${this._taskTitle(e.taskId)}`,"info"),this._studyLoopActive)this._studySkipRequested=!0;else if(t.hasNext)this._pageKind==="ucloud_directory"&&this._resumeFromDirectory();else return this._finishBatch("学习时长计划完成"),{ok:!0};return this.notify(),{ok:!0}}clearStudyPlan(){this._disposed||this._session.running||(this._session.clearStudyPlan(),this.notify())}_ensureRunOperation(){this._operation||(this._operation="run",this._abort=new AbortController),this._startHeartbeat()}async _resumeFromDirectory(){if(!(this._disposed||!this._session.running)&&!this._relayBusy){if(!this._claimOwnership()){this._logger.warn("另一个标签页正在执行批量任务，本页暂不自动续跑"),this._operation||(this._operation="run"),this._status="正在处理",this._startRelay(),this.notify();return}this._ensureRunOperation(),this._operation!=="run"&&(this._operation="run"),this._status="正在处理",this.notify(),this._relayBusy=!0;try{let e=this._abort?.signal,t=!1;for(;!this._disposed&&!e?.aborted;){let n=this._nextBatchTask();if(!n)break;let r=String(n.id),i=this._session.state,o=i.activeTaskId===r&&i.activeTaskRetries>0;this._session.setActiveTask(r,o?i.activeTaskRetries:0,o?i.activeTaskRetryHint:""),this._logger.info(`准备处理：${n.l1_title||n.display}`);let a="skipped";try{a=await this._openTaskFn(n,{config:this._config,logger:this._logger,doc:this._doc,win:this._win,signal:e})}catch(l){this._logger.error(`打开任务异常：${n.l1_title||n.display}`,l)}if(this._disposed)return;if(a==="opened"){t=!0,this._logger.info(`已打开任务：${n.l1_title||n.display}`);break}if(this._session.state.study&&!e?.aborted){if(a==="not_ready"){this._session.setStudyPaused(!0);let u="课程目录未加载完成，已保留学习时长进度，请等待加载后点击继续";this._error=u,this._status="需要检查",this._logger.error(u),this._stopHeartbeat(),this._stopRelay(),this._session.stop(),this._operation=null,this._abort=null,this._stopRequested=!1,Le(this._win,!0),this.notify();return}let l=this._session.skipCurrentStudySegment(r);if(this._logger.warn("学习时长模式无法打开任务，已跳过并将剩余时长分摊给后续题目："+(n.l1_title||n.display)),l.hasNext)continue;this._finishBatch("学习时长计划中断：剩余题目均无法打开","error");return}if(a==="not_ready"){this._session.setActiveTask("");let l="课程目录未加载完成，已保留已选任务，请等待页面加载后重试";this._error=l,this._status="需要检查",this._logger.error(l),this._stopHeartbeat(),this._stopRelay(),this._session.stop(),this._operation=null,this._abort=null,this._stopRequested=!1,this.notify();return}if(e?.aborted||this._stopRequested){if(this._disposed)return;this._session.setActiveTask("");break}if(this._session.setActiveTask(""),a==="locked"){this._session.markTaskFailed(r),this._logger.warn(`任务仍未解锁，请先完成前置学习任务，已保留勾选：${n.l1_title||n.display}`);continue}if(a==="not_opened"){this._session.markTaskFailed(r),this._logger.warn(`点击后页面没有打开任务，已记失败并继续下一个：${n.l1_title||n.display}`);continue}this._session.markTaskSkipped(r,"open_failed"),this._logger.warn(`打开任务失败，已跳过：${n.l1_title||n.display}`)}if(e?.aborted||this._stopRequested){this._operation=null,this._status="已停止",this.notify();return}if(!t){this._finishBatch("全部已选任务处理完成");return}this._session.releaseOwnership(this.tabId),this._stopHeartbeat(),this._startRelay(),this.notify()}finally{this._relayBusy=!1}}}_nextBatchTask(){let e=this._session.state;if(e.study){let i=ts(e.study);return i?e.tasks.find(o=>String(o.id)===i.taskId)??null:null}let t=new Set(e.selectedIds),n=new Set(e.failedIds),r=e.tasks.filter(i=>{let o=String(i.id);return t.has(o)&&!n.has(o)});return r.length?r.find(i=>i.status!=="done")??r[0]:null}_ownedByOtherTab(){let e=this._session.state.ownerTabId;return!e||e===this.tabId?!1:this._session.isOwnedBy(e,this._ownershipTtlMs)}_startRelay(){this._relayTimer!==null||this._relayPollMs<=0||(this._relayTimer=setInterval(()=>{if(this._disposed){this._stopRelay();return}if(this._session.load(),!this._session.running||this._session.mode!=="batch"){this._stopRelay(),this._stopHeartbeat(),this._status==="正在处理"&&(this._status="就绪",this._error=""),this.notify();return}if(this._ownedByOtherTab()){this._logger.info("执行权已交给其他标签页，本页停止接力"),this._stopRelay(),this._stopHeartbeat(),this.notify();return}if(this._relayBusy||this._operation!=="run")return;let e=this._session.state;if(e.activeTaskId){let t=e.tasks.find(i=>String(i.id)===e.activeTaskId),n=e.study?ts(e.study)?.taskId===e.activeTaskId:!1;if((!!t&&e.selectedIds.includes(e.activeTaskId)||n)&&!e.failedIds.includes(e.activeTaskId)){if(!(this._relayWatchdogMs>0&&this._session.now-e.updatedAt>this._relayWatchdogMs))return;this._logger.warn("当前任务长时间无进展，重新尝试打开"),this._session.setActiveTask("")}}this._claimOwnership()&&this._resumeFromDirectory()},this._relayPollMs))}_stopRelay(){this._relayTimer!==null&&(clearInterval(this._relayTimer),this._relayTimer=null)}async _runActiveBatchTask(){let e=this._activeTask();if(!e){this._logger.warn("批量会话中的当前任务已不存在，已清理运行态"),this._session.setActiveTask(""),this._session.stop(),this.notify();return}if(!this._session.state.study&&!this._session.selectedIds.includes(String(e.id))){this._logger.warn("当前任务已完成或未勾选，跳过并继续下一项"),this._session.setActiveTask(""),this._ensureRunOperation(),this._continueAfterTask();return}let t=this._claimOwnership();if(!t)for(let r=0;r<4&&!t;r+=1){if(await this._sleepFn(250),this._disposed)return;t=this._claimOwnership()}if(!t)for(let r=0;r<2&&!t;r+=1){if(await this._sleepFn(250),this._disposed)return;if(this._session.load(),!this._session.running){this._status="就绪",this._stopHeartbeat(),this._logger.info("批量会话已由其他标签页结束，本页同步为就绪"),this.notify();return}t=this._claimOwnership()}if(!t){let r=this._ownedByOtherTab()?`另一个标签页（${this._session.state.ownerTabId||"未知"}）正在执行该批量任务，本页不重复执行`:"未能取得批量执行权，本页不重复执行";this._logger.warn(`${r}；若该标签页已关闭，请回到课程目录点击「开始处理」重新接力`),this._error=r,this._status="需要检查",this._stopHeartbeat(),this.notify();return}if(this._ensureRunOperation(),this._status="正在处理",this.notify(),this._session.state.study){Le(this._win,!1),await this._studyCurrentTask(String(e.id));return}Le(this._win,!1);let n=this._abort?.signal;try{this._playerReadyDelayMs>0&&(this._logger.info(`${this._playerReadyDelayMs} ms 后开始处理播放器任务…`),await this._sleepFn(this._playerReadyDelayMs)),await this._executeAndRecord(e,n)}catch(r){n?.aborted||(this._logger.error(`处理任务异常：${e.l1_title||e.display}`,r),this._session.markTaskFailed(String(e.id)),this._session.setActiveTask(""))}finally{if(n?.aborted||this._stopRequested){this._operation=null,this._status="已停止",this._stopHeartbeat(),this.notify();return}if(this._retryNavigationPending){this._retryNavigationPending=!1;return}this._continueAfterTask()}}async _executeAndRecord(e,t){let n=String(e.id);for(this._logger.info(`开始处理：${e.l1_title||e.display}`);!t?.aborted&&!this._disposed;){let r=await this._solveCurrentPage(t);if(t?.aborted||this._stopRequested)return;if(r.outcome==="rate_limited"){this._error=r.reason||"平台限制提交频率",this._stopRequested=!0,this._finishBatch(`${this._error}。批量任务已停止，已保留勾选，稍后点击「开始处理」继续`,"warning");return}if(r.outcome==="done"){let i=r.question_types??[],a=(this._pageKind==="player_v3_frame"||this._pageKind==="player_v3_shell")&&r.score!==void 0,l;typeof r.score=="number"&&Number.isFinite(r.score)?l=r.score:a?l=null:l=We(this._analysisDoc());let u=i.some(m=>["RECORD","ORAL_ALOUD","MY_VOICE_TEXT"].includes(String(m).toUpperCase())),c=i.length===0&&this._pageHasRecordQuestion(this._analysisDoc());l===null&&!a&&(u||c)&&(l=await this._pollRecordScore(t)),a&&l===null||(l=this._effectiveScore(l,this._analysisDoc()));let d=new Set(["VIDEO","AUDIO","VOCABULARY_FLASHCARD","DISCUSSION_BOARD","SELF_CHECK"]),h=e.is_scored===!1||e.is_scored!==!0&&i.length>0&&i.every(m=>d.has(m))?!1:this._isScoreAbnormal(l,i),f=this._session.state.activeTaskRetries;if(h&&f<3){let m=r.analysis||Bn(this._analysisDoc());this._session.setActiveTask(n,f+1,m),this._logger.warn(`得分 ${l??"未知"} 低于目标，读取答案解析后重做（第 ${f+1}/3 次）`),m&&this._logger.info(`重做参考：${m.slice(0,160)}`);let _=this._session.state.directoryUrl||this._directoryUrl();if(!_){this._logger.warn("无法定位课程目录，无法返回重做；按当前成绩记录异常"),this._session.markTaskDone(n,l,h),this._logger.log(`已完成：${e.l1_title||e.display}，得分 ${l}（红标：得分异常）`,"warning"),this.notify();return}this._logger.info(`返回课程目录重新进入该任务重做：${_}`),this._operation=null,this._abort=null,this._retryNavigationPending=!0,this._session.releaseOwnership(this.tabId),this._stopHeartbeat(),this.notify(),this._navigate(_);return}this._session.markTaskDone(n,l,h);let g=typeof l=="number"?`，得分 ${l}`:"，本次未读到成绩";this._logger.log(`已完成：${e.l1_title||e.display}${g}${h?"（红标：得分异常）":""}`,h?"warning":"success"),this.notify();return}if(r.outcome==="already_done"){let o=this._pageKind==="player_v3_frame"||this._pageKind==="player_v3_shell"?typeof r.score=="number"&&Number.isFinite(r.score)?r.score:null:We(this._analysisDoc());this._session.markTaskDone(n,o,!1),this._logger.success(`已跳过已作答任务：${e.l1_title||e.display}`),this.notify();return}if(String(r.outcome).startsWith("skipped")){this._session.markTaskSkipped(n,String(r.outcome)),this._logger.warn(`已跳过：${e.l1_title||e.display}（${r.reason||r.outcome}）`),this.notify();return}this._session.markTaskFailed(n),this._session.setActiveTask(""),this._logger.error(`未确认完成，已保留勾选：${e.l1_title||e.display}${r.reason?`（${r.reason}）`:""}`),this.notify();return}}async _studyCurrentTask(e){this._studyLoopActive=!0;let t=null,n=null,r=this._nowFn()+this._nextStudyKeepAliveDelay();try{for(;!this._disposed&&!this._abort?.signal.aborted;){let i=this._session.load(),o=i.study;if(!i.running||!o||i.ownerTabId!==this.tabId)return;if(this._studySkipRequested){this._studySkipRequested=!1,this._flushPendingStudyTime(),this._advanceStudyPlan();return}if(!o.paused&&i.activeTaskId!==e){this._flushPendingStudyTime(),this._advanceStudyPlan();return}if(o.paused){this._flushPendingStudyTime(),t=null,n=null,r=0,this.notify(),await this._sleepFn(this._studyTickMs);continue}let a="waiting",l=this.refreshPageKind();if(Rt.has(l)){let c=this._nowFn();r===0&&(r=c+this._nextStudyKeepAliveDelay());let d=c>=r,p={muteMedia:o.muteMedia,keepAlive:d};if(a=Li(this._doc,p),a==="ready"&&l==="player_v3_shell"){let h=Be(this._doc);if(a="waiting",h?.contentWindow)try{a=await this._ensureBridgeHost()?.call(h.contentWindow,"studyPage",p,{timeoutMs:1600})??"waiting"}catch{}}a==="ready"&&d&&(r=this._nowFn()+this._nextStudyKeepAliveDelay())}if(this._disposed||this._abort?.signal.aborted)return;if(a==="confirm"){this._flushPendingStudyTime(),t=null,n=null,this._session.setStudyPaused(!0),this._logger.warn("页面出现确认弹窗，学习时长已自动暂停，请处理后点击继续计时"),this.notify(),await this._sleepFn(this._studyTickMs);continue}let u=this._nowFn();if(a==="ready"){if(n=null,t!==null){let c=u-t;c>this._studyMaxDeltaMs?this._logger.warn("检测到系统休眠或页面冻结，已跳过挂起时段"):c>0&&this._accumulateStudyTime(e,c)}if(t=u,(u-this._lastStudyFlushAt>=this._studyFlushMs||Mc(o)-this._pendingStudyMs<=0)&&this._flushPendingStudyTime().segmentDone){this._logger.success(`本题停留完成：${this._taskTitle(e)}`),this._advanceStudyPlan();return}}else if(t=null,n===null&&(n=u),o.kind==="batch"&&n!==null&&u-n>=this._studyWaitTimeoutMs){this._flushPendingStudyTime();let c=this._session.skipCurrentStudySegment();if(this._logger.warn("当前页面加载超时，已跳过并分摊剩余时长"),!c.hasNext){this._finishBatch("学习时长计划中断：页面加载超时","error");return}this._advanceStudyPlan();return}this.notify(),await this._sleepFn(this._studyTickMs)}}finally{this._studyLoopActive=!1,this._flushPendingStudyTime()}}_advanceStudyPlan(){if(!this._session.running){this._operation=null,this._abort=null,this._stopHeartbeat(),Le(this._win,!0),this.notify();return}if(!this._nextBatchTask()){this._finishBatch("学习时长计划完成");return}this._continueAfterTask()}_continueAfterTask(){if(!this._session.running){this._operation=null,this._status="已停止",this._stopHeartbeat(),this.notify();return}let e=this._nextBatchTask();if(!e){this._finishBatch("全部已选任务处理完成");return}let t=this._session.state.directoryUrl||this._directoryUrl();if(!t){this._stopRequested=!0,this._finishBatch("无法定位课程目录，批量处理已结束","error");return}this._logger.info(`返回课程目录继续下一项：${e.l1_title||e.display}`),this._operation=null,this._abort=null,this._session.handoff(this.tabId),this._stopHeartbeat(),Le(this._win,!0),this.notify(),this._navigate(t)}_finishBatch(e,t="success"){this._stopHeartbeat(),this._stopRelay(),Le(this._win,!0);let n=this._session.failedIds.length;this._session.stop(),this._operation=null,this._abort=null,this._status=this._stopRequested?"已停止":"就绪",this._stopRequested=!1,this._logger.log(e,t),n&&this._logger.warn(`${n} 项任务未确认完成，勾选已保留；再次点击「开始处理」即可续跑`),this.notify()}setSelection(e,t){return this._operation?{ok:!1,error:"请先停止当前操作，再调整任务"}:(this._session.setSelection(e,t),this.notify(),{ok:!0})}selectTasks(e,t){return this._operation?{ok:!1,error:"请先停止当前操作，再调整任务"}:(this._session.selectTasks(e,t),this.notify(),{ok:!0})}setExcludeUngraded(e){if(this._operation)return{ok:!1,error:"请先停止当前操作，再调整任务"};this._session.setExcludeUngraded(e),this._config.exclude_ungraded=!!e;try{Wi(this._config)}catch{}return this.notify(),{ok:!0}}updateConfig(e){let t;try{t=ze({...this._config,...e}),t.answer_api_host&&Wn(t.answer_api_host)}catch(r){let i=Ye(r);return this._logger.error("配置校验失败",r),this.notify(),{ok:!1,error:i}}try{Wi(t)}catch(r){let i=Ye(r);return this._logger.error("配置保存失败",r),this.notify(),{ok:!1,error:i}}let n=t.answer_api_cache!==this._config.answer_api_cache;return this._config=t,this._logger.setConfig(t),this._aiClient=this._aiClientOverride!==void 0?this._aiClientOverride:this._createAiClient(t),n&&(this._answerCache=new wn({enabled:t.answer_api_cache})),this._answerProvider=new xn(t,{cache:this._answerCache,log:r=>this._logger.log(r),document:this._doc,win:this._win,openId:rn(this._win)}),this._accuracy=gn.fromConfigValue(t.target_accuracy),this._session.state.excludeUngraded!==t.exclude_ungraded&&this._session.setExcludeUngraded(t.exclude_ungraded),this._notifyIframeConfig(t),lt(t)?this._apiStatus==="未配置 API"&&(this._apiStatus="未检测",this._apiOk=!1,this._apiFail=!1):(this._apiStatus="未配置 API",this._apiOk=!1,this._apiFail=!1),this._logger.success("配置已保存并即时生效"),this.notify(),{ok:!0}}async testApiConnection(){if(this._apiTesting)return{ok:!1,apiOk:this._apiOk,apiFail:this._apiFail,apiStatus:"检测中…",error:"正在检测接口，请稍候"};let e=this._aiClient;if(!e||!lt(this._config))return this._apiStatus="未配置 API",this._apiOk=!1,this._apiFail=!1,this._logger.info("模型接口检测：未配置 API，跳过检测"),this.notify(),{ok:!0,apiOk:!1,apiFail:!1,apiStatus:this._apiStatus};this._apiTesting=!0,this._apiStatus="检测中…",this._apiOk=!1,this._apiFail=!1,this.notify();try{let t=await e.testConnection(15);return this._apiStatus=t.apiStatus,this._apiOk=t.apiOk,this._apiFail=t.apiFail,this._logger.log(`模型接口检测：${t.apiStatus}`,t.apiOk?"success":t.apiFail?"warning":"info"),t}catch(t){return this._apiStatus=`接口连不上 · ${t instanceof Error?t.name:"Error"}`,this._apiOk=!1,this._apiFail=!0,this._logger.error("模型接口检测异常",t),{ok:!1,apiOk:!1,apiFail:!0,apiStatus:this._apiStatus,error:Ye(t)}}finally{this._apiTesting=!1,this.notify()}}async fetchApiModels(e){let t=this._aiClient??new kn({config:{...this._config,...e},log:r=>this._logger.log(r)}),n;try{n=t.fetchModels?await t.fetchModels(e):{ok:!1,models:[],status:"当前版本不支持拉取模型清单"}}catch(r){n={ok:!1,models:[],status:`拉取失败：接口连不上（${r instanceof Error?r.name:"Error"}）`,error:Ye(r)}}return this._logger.log(`模型清单：${n.status}`,n.ok?"success":"warning"),n}clearAnswerCache(){let e=this._answerCache.clear();if(!e){let t=this._answerCache.storageKey;e=new wn({enabled:!0,storageKey:t}).clear()}return this._logger.log(e?"已清除官方答案缓存":"答案缓存为空或不可用",e?"success":"info"),this.notify(),e}clearLogs(){this._logger.clear(),this.notify()}dispose(){if(!this._disposed){this._disposed=!0,this._stopRequested=!0;try{this._abort?.abort()}catch{}this._flushPendingStudyTime(),this._stopHeartbeat(),this._stopRelay(),Le(this._win,!0),this._session.mode==="quick"&&!this._session.state.study?this._session.stop():this._session.releaseOwnership(this.tabId),this._bridgeLogOff?.(),this._bridgeLogOff=null,this._bridgeHost?.dispose(),this._bridgeHost=null,this._unsubscribeLogger(),this._listeners.clear(),this._operation=null,this._abort=null}}_begin(e){return this._disposed?!1:this._operation?(this._logger.warn("当前操作进行中，请先停止或等待完成"),!1):(this._operation=e,this._error="",this._status=e==="scan"||e==="scan_unit"?"正在扫描":"正在处理",this._stopRequested=!1,this._abort=new AbortController,this.notify(),!0)}_finishOperation(){let e=this._stopRequested;this._operation=null,this._abort=null,this._stopRequested=!1,this._status!=="需要检查"&&(this._status=e?"已停止":"就绪"),this.notify()}_activeTask(){let e=this._session.state;return e.tasks.find(t=>String(t.id)===e.activeTaskId)??null}_directoryUrl(){let e=xe(this._win);if(e&&(Ms.test(e)||_r(this._doc)))return e;let t=this._session.state.directoryUrl,[n]=br(e);if(n)return Pc(n,t,Rc(e));if(t)return t;let r=this._session.state.tasks.find(i=>i._directory_url)?._directory_url;return typeof r=="string"?r:""}_navigate(e){let t=String(e??"").trim();if(t)try{if(this._navigateFn){this._navigateFn(t);return}this._win?.location?.assign(t)}catch(n){this._logger.error(`页面跳转失败：${t}`,n),this._error=Ye(n),this._status="需要检查"}}_claimOwnership(){return this._session.claimOwnership(this.tabId,this._ownershipTtlMs)}_startHeartbeat(){this._heartbeatMs<=0||this._heartbeatTimer!==null||(this._heartbeatTimer=setInterval(()=>{if(this._disposed){this._stopHeartbeat();return}if(!this._session.running&&!this._operation){this._stopHeartbeat();return}this._session.touchOwnership(this.tabId)||(this._logger.warn("批量执行权已转移到其他标签页，本页停止自动续跑"),this._stopHeartbeat())},this._heartbeatMs))}_stopHeartbeat(){this._heartbeatTimer!==null&&(clearInterval(this._heartbeatTimer),this._heartbeatTimer=null)}async _solveCurrentPage(e){switch(this._pageKind){case"player_v2":return this._solveV2(e);case"player_v3_shell":return this._solveV3Shell(e);case"player_v3_frame":case"player_v3_quiz_frame":{let t=this._doc;return t?this._solveV3Document(t,this._win,e):{outcome:"error",reason:"无法定位当前文档"}}default:return{outcome:"error",reason:`当前页面（${fi[this._pageKind]??this._pageKind}）不支持作答`}}}async _solveV2(e){let t=this._doc;if(!t)return{outcome:"error",reason:"无法定位当前文档"};let n=this._createOrchestrator(t,this._win,e),r=xe(this._win),i=await n.solveV2Task({doc:t,win:this._win,url:r,urlCandidates:sr([r]),openId:rn(this._win),signal:e,autoSubmit:this._config.auto_submit,retryHint:this._session.state.activeTaskRetryHint,onUnitTestFrame:async a=>{let l=null;try{l=a.contentWindow}catch{l=null}if(!l)return null;let u=this._ensureBridgeHost();if(!u)return null;if(this._logger.info("检测到单元测试试卷 iframe，正在连接子页面执行器…"),!await this._waitBridgeReady(l,e,25e3))return{outcome:"error",reason:"单元测试子页面通信桥未就绪"};let d=u.call(l,"solveUnitTest",{config:{...this._config},urlCandidates:sr([r,a.getAttribute("src")??""]),openId:rn(this._win),autoSubmit:this._config.auto_submit,retryHint:this._session.state.activeTaskRetryHint},{timeoutMs:gi,signal:e}),p=!1,h=()=>({avg:ln(t),pageScore:We(t),hasCompelet:!!t.querySelector('[class*="circleTabsBox"] a.selected.compelet'),submitInfo:t.querySelector('[class*="submit-bar-pc--submit-info"], [class*="objective-report-info"]')?.textContent?.trim()??""}),f=h(),g=()=>{let y=h();return!!(y.avg!==null&&y.avg!==f.avg||y.pageScore!==null&&y.pageScore>0&&y.pageScore!==f.pageScore||y.hasCompelet&&!f.hasCompelet||/(?:首次提交时间|最近提交时间|最后提交|提交次数)\s*[:：]/.test(y.submitInfo)&&y.submitInfo!==f.submitInfo)},m=!1,_=d.finally(()=>{m=!0}),b=(async()=>{for(;!m&&!this._disposed&&!e?.aborted;){if(await this._sleepFn(400),m)return null;if(!a.isConnected)return await this._sleepFn(300),m?null:(p=!0,g()?{ok:!0,outcome:"done",score:ln(t)??We(t),question_types:["UNIT_TEST"]}:{ok:!1,outcome:"error",reason:"单元测试弹窗已关闭，未确认提交完成",question_types:["UNIT_TEST"]})}return null})(),x;try{x=await Promise.race([_,b.then(y=>y??_)])}finally{m=!0}return p&&this._logger.log(x?.outcome==="done"?"单元测试弹窗已关闭（已确认提交成绩/完成状态）":"单元测试弹窗已关闭，但未检测到提交回执或成绩，保留未完成",x?.outcome==="done"?"info":"warning"),{outcome:x?.outcome??(x?.ok?"done":"error"),score:x?.score??null,reason:x?.reason,question_types:x?.question_types??[]}}}),o=i.outcome==="done"?this._effectiveScore(i.score??We(t),t):i.score??null;return{outcome:i.outcome,score:o,reason:i.reason,question_types:i.question_types??[],analysis:i.outcome==="done"?Bn(t):""}}_scopePlanFor(e){if(this._session.mode!=="batch")return{mode:"visible",anchor:"",taskName:""};let t=this._activeTask(),n=t?String(t.l1_title||t.display||""):"";return{mode:"anchor",anchor:K_(e),taskName:n}}_v3UrlCandidates(e,t){return sr([xe(this._win),String(e?.getAttribute?.("src")??""),X_(t??null)])}_assertAnchorPlan(e,t=""){let n=xe(this._win);return e.mode!=="anchor"||e.anchor?"":/\/course-v3:/.test(n)||/\/course-v3:/.test(t)?"新版任务没有明确的正文锚点":""}async _solveV3Shell(e){let t=this._doc;if(!t)return{outcome:"error",reason:"无法定位当前文档"};let n=await this._waitPublishIframe(e);if(!n){if(!this._shellHasGroups(t)){let c="v3 内容 iframe 未加载完成";return this._logger.error(`无法确认当前任务范围：${c}`),{outcome:"error",reason:c}}return this._solveV3Document(t,this._win,e,{plan:this._scopePlanFor(null)})}let r=this._scopePlanFor(n),i=this._assertAnchorPlan(r,String(n.getAttribute("src")??""));if(i)return this._logger.error(`无法确认当前任务范围：${i}`),{outcome:"error",reason:i};let o=null,a=null;try{o=n.contentDocument,a=n.contentWindow}catch{o=null,a=null}let l=this._v3UrlCandidates(n,a),u=rn(this._win);return o&&this._isFrameDocReady(o)?this._solveV3Document(o,a,e,{frame:n,plan:r,urlCandidates:l,openId:u}):a?this._solveV3ThroughBridge(a,e,{plan:r,urlCandidates:l,openId:u}):(this._logger.warn("无法读取 v3 内容 iframe，也未拿到可通信窗口"),{outcome:"error",reason:"v3 内容 iframe 未加载完成"})}_isFrameDocReady(e){return!!e.body&&e.readyState!=="loading"}_shellHasGroups(e){try{return!!e.querySelector("[data-ipublish-question-group-type]")}catch{return!1}}async _waitPublishIframe(e,t=this._iframeWaitMs){let n=Date.now();for(;;){let r=Be(this._doc);if(r&&this._frameDocLooksReady(r))return r;if(this._disposed||e?.aborted)return null;if(Date.now()-n>=t)return r?this._logger.warn("v3 内容 iframe 已挂载但文档仍在加载，已放弃等待"):this._logger.warn(`等待 v3 内容 iframe 超时（${t} ms）`),null;await this._sleepFn(this._iframePollMs)}}_frameDocLooksReady(e){let t=String(e.getAttribute("src")??"").trim().toLowerCase();if(!t||t==="about:blank")return!1;let n=null;try{n=e.contentDocument}catch{n=null}if(!n)return!0;let r=String(n.readyState??"").toLowerCase();return r==="loading"||r==="uninitialized"||!n.body?!1:String(n.URL??"").toLowerCase()==="about:blank"?n.body.children.length>0:!0}async _waitBridgeReady(e,t,n=this._bridgeReadyTimeoutMs){let r=this._ensureBridgeHost();if(!r)return!1;let i=Date.now();for(;;){if(this._disposed||t?.aborted)return!1;try{return await r.call(e,"ping",null,{timeoutMs:this._bridgePingTimeoutMs,signal:t}),!0}catch{}if(this._disposed||t?.aborted||Date.now()-i>=n)return!1;await this._sleepFn(this._bridgePingPollMs)}}async _solveV3ThroughBridge(e,t,n={}){let r=this._ensureBridgeHost();if(!r)return{outcome:"error",reason:"无法建立 iframe 通信桥"};let i=n.plan??this._scopePlanFor(null),o=n.urlCandidates??this._v3UrlCandidates(null,e);this._activeFrameWindow=e;try{if(!await this._waitBridgeReady(e,t)){let u="内容 iframe 通信桥未就绪";return this._logger.error(`无法与内容 iframe 通信：${u}`),{outcome:"error",reason:u}}this._logger.info("通过 FrameBridge 向内容 iframe 下发作答任务");let l=await r.call(e,"solvePublishTask",{config:{...this._config},autoSubmit:this._config.auto_submit,publishQuiz:!1,scopeMode:i.mode,scopeAnchor:i.anchor,taskName:i.taskName,urlCandidates:o,openId:n.openId??rn(this._win),retryHint:this._session.state.activeTaskRetryHint},{timeoutMs:gi,signal:t});return{outcome:l.outcome??"error",score:l.score??null,reason:l.reason,question_types:l.question_types??[],analysis:l.analysis}}finally{this._activeFrameWindow=null}}async _solveQuizFrameThroughBridge(e,t){let n=this._ensureBridgeHost();if(!n)return!1;let r=this._scopePlanFor(Be(this._doc));try{let i=await n.call(e,"solvePublishQuiz",{config:{...this._config},scopeMode:r.mode,scopeAnchor:r.anchor,taskName:r.taskName,urlCandidates:this._v3UrlCandidates(null,e),openId:rn(this._win),retryHint:this._session.state.activeTaskRetryHint},{timeoutMs:gi,signal:t});return i?.ok===!0||i?.outcome==="done"}catch(i){return this._logger.warn(`跨域单元测试子页面调用失败：${Ye(i)}`),!1}}async _confirmQuizInShell(){let e=[];this._doc&&e.push(this._doc);let t=Be(this._doc);if(t)try{t.contentDocument&&e.push(t.contentDocument)}catch{}for(let n of e)try{let r=qc(n);if(r&&U(r,this._win))return!0}catch{}return!1}async _solveV3Document(e,t,n,r={}){let i=r.plan??this._scopePlanFor(r.frame??null),o=this._assertAnchorPlan(i,String(r.frame?.getAttribute?.("src")??""));if(o)return this._logger.error(`无法确认当前任务范围：${o}`),{outcome:"error",reason:o};let a;try{a=await oa(e,t,i,{sleepFn:this._sleepFn})}catch(p){let h=Ye(p);return this._logger.error(`无法确认当前任务范围：${h}`),{outcome:"error",reason:h}}let u=await this._createOrchestrator(e,t,n).solveV3InDocument({doc:e,win:t,scope:a,signal:n,autoSubmit:this._config.auto_submit,retryHint:this._session.state.activeTaskRetryHint,onCrossOriginQuizFrame:p=>this._solveQuizFrameThroughBridge(p,n),confirmInParent:()=>this._confirmQuizInShell(),urlCandidates:r.urlCandidates&&r.urlCandidates.length?r.urlCandidates:this._v3UrlCandidates(r.frame??null),openId:r.openId??rn(this._win)}),c=u.outcome==="done"?u.score!==void 0?u.score:We(e):u.score??null,d=u.analysis!==void 0?u.analysis:u.outcome==="done"?Bn(e):"";return{outcome:u.outcome,score:c,reason:u.reason,question_types:[],analysis:d}}_createOrchestrator(e,t,n){return this._orchestratorFactory({config:{...this._config},logger:this._logger,doc:e,win:t,signal:n,aiClient:this._aiClient,answerProvider:this._answerProvider,accuracy:this._accuracy,vocabStore:this._vocabStore,retryHint:this._session.state.activeTaskRetryHint})}_createAiClient(e){return this._aiClientFactory?this._aiClientFactory(e,this._logger):lt(e)?new kn({config:e,log:t=>this._logger.log(t)}):null}_effectiveScore(e,t){let n=e!==null&&Number.isFinite(Number(e))?Number(e):null;if(n!==null&&n>0)return e;let r=ln(t);return r===null?e:n===null||r>n?r:e}_isScoreAbnormal(e,t){if(e==null||!Number.isFinite(Number(e)))return!1;let n=t.some(i=>i==="RECORD"||i==="ORAL_ALOUD"||i==="MY_VOICE_TEXT"),r=_s(Number(this._config.score_threshold),this._accuracy.targetRange,{isRecordOrSubjective:n,recordScoreThreshold:Number(this._config.record_score_threshold)});return Number(e)<r}_pageHasRecordQuestion(e){if(!e)return!1;try{return!!e.querySelector('.p-oral-aloud, .oral-study-sentence, .vocabulary-wrapper, [data-ipublish-question-type="record"], [class*="i-record_record"], [class*="oral-personal-state"], [class*="oral-sentence-scoop"]')}catch{return!1}}async _pollRecordScore(e){for(let t=0;t<this._scorePollAttempts;t+=1){if(e?.aborted||this._disposed)return null;if(this._scorePollIntervalMs>0)try{await this._sleepFn(this._scorePollIntervalMs)}catch{return null}let n=We(this._analysisDoc());if(n!==null)return n}return null}_analysisDoc(){if(this._pageKind==="player_v3_shell"){let e=Be(this._doc);if(e)try{let t=e.contentDocument;if(t)return t}catch{}}return this._doc}_notifyIframeConfig(e){let t=this._bridgeHost;if(!t&&this._pageKind==="player_v3_shell"&&(t=this._ensureBridgeHost()),!t)return;let n=this._activeFrameWindow;if(!n)try{n=Be(this._doc)?.contentWindow??null}catch{n=null}n&&t.call(n,"configChanged",{config:{...e}},1500).catch(()=>{})}_ensureBridgeHost(){if(this._bridgeHost)return this._bridgeHost;if(this._bridgeHostOption)this._bridgeHost=this._bridgeHostOption;else if(this._win)this._bridgeHost=new xr({win:this._win});else return null;return this._bridgeLogOff=this._bridgeHost.onNotification("logEvent",e=>{if(!B_(e))return;let t=e.level;this._logger.log(`[子页面] ${e.message}`,t)}),this._bridgeHost}},sa=new WeakMap;function Wc(s,e,t={}){let n=Uc(s),r=Hc(e,n);if(n){let y=sa.get(n);if(y)return t.config&&y.updateConfig(t.config),y}let i=ze(t.config??fr()),o=i,a=t.logger??new vn({config:i,debugMode:i.debug_mode});a.setConfig(i);let l=new Rs({win:n,parent:t.parent??n?.parent??null}),u=t.orchestratorFactory??Vc,c=new Sn;c.loadFromStorage();let d=new AbortController,p=null,h=a.subscribe(y=>{l.notifyParent("logEvent",y)}),f=kt(xe(n),r),g=t.sleepFn??(y=>oe(y)),m={bridge:l,logger:a,pageKind:f,updateConfig(y){try{let w=ze(y);o=w,a.setConfig(w),m.pageKind=kt(xe(n),r)}catch(w){a.warn(`子页面配置刷新失败：${Ye(w)}`)}},dispose(){try{d.abort()}catch{}h(),l.dispose(),p?.dispose(),p=null,n&&sa.delete(n)}},_=y=>{let w=Pt(y);if(w&&w.config!==void 0)try{let v=ze(w.config);return o=v,a.setConfig(v),v}catch(v){throw new Error(`子页面收到的配置不合法：${Ye(v)}`)}return o},b=async y=>{if(!r)return null;let w=Pt(y),v=V_(w?.scope,r,n);if(v)return v;let k=String(w?.scopeMode??"").trim(),E=String(w?.scopeAnchor??"").trim(),I=String(w?.taskName??"").trim();if(k==="visible")return oa(r,n,{mode:"visible",anchor:"",taskName:I},{sleepFn:g});if(E)return oa(r,n,{mode:"anchor",anchor:E,taskName:I},{sleepFn:g});if(k==="anchor"&&/\/course-v3:/.test(xe(n)))throw new Error("新版任务没有明确的正文锚点");return $c(r,n)},x=async(y,w)=>{if(!r)throw new Error("子页面无法定位当前文档");let v=_(y),k=Pt(y),E=w?null:await b(y);if(!w&&!E)throw new Error("无法捕获当前任务范围");let I=(()=>{let P=k?.urlCandidates;return Array.isArray(P)?sr(P.map(A=>typeof A=="string"?A:"")):[]})(),O=typeof k?.openId=="string"?k.openId.trim():"";d.abort(),d=new AbortController;let S=d.signal,C=()=>p||(n?(p=new xr({win:n}),p):null),T=async P=>{let A=C();if(!A)return!1;try{let M=await A.call(P,"solvePublishQuiz",{config:{...v},scopeMode:"visible",scopeAnchor:"",taskName:"",urlCandidates:I,openId:O,retryHint:typeof k?.retryHint=="string"?k.retryHint:""},{timeoutMs:gi,signal:S});return M?.ok===!0||M?.outcome==="done"}catch(M){return a.warn(`跨域单元测试子页面调用失败：${Ye(M)}`),!1}},L=async()=>{let P=[];r&&P.push(r);try{let A=n?.parent?.document;A&&P.push(A)}catch{}for(let A of P)try{let M=qc(A);if(M&&U(M,n))return!0}catch{}return!1};try{let P=u({config:v,logger:a,doc:r,win:n,signal:S,vocabStore:c,retryHint:typeof k?.retryHint=="string"?k.retryHint:""});if(w){let W=await P.solvePublishQuizInDocument({doc:r,win:n,scope:E??void 0,quizDocument:r,publishQuiz:!0,signal:S,onCrossOriginQuizFrame:T,confirmInParent:L,retryHint:typeof k?.retryHint=="string"?k.retryHint:""});return{ok:W,outcome:W?"done":"error",score:We(r),analysis:W?Bn(r):""}}let A=typeof k?.autoSubmit=="boolean"?k.autoSubmit:v.auto_submit,M=await P.solveV3InDocument({doc:r,win:n,scope:E,signal:S,autoSubmit:A,publishQuiz:!!k?.publishQuiz,retryHint:typeof k?.retryHint=="string"?k.retryHint:"",onCrossOriginQuizFrame:T,confirmInParent:L,urlCandidates:I.length?I:sr([xe(n)]),openId:O}),N="score"in M&&M.score!==void 0,B="analysis"in M&&M.analysis!==void 0;return{outcome:M.outcome,reason:M.reason,score:N?M.score:M.outcome==="done"?We(r):null,analysis:B?M.analysis:M.outcome==="done"?Bn(r):""}}catch(P){throw a.error("子页面作答异常",P),P}};return l.registerHandler("ping",()=>(m.pageKind=kt(xe(n),r),{pong:!0,url:xe(n),pageKind:m.pageKind,ready:!0})),l.registerHandler("captureScope",()=>{if(!r)throw new Error("无法定位当前文档");return q_($c(r,n))}),l.registerHandler("studyPage",y=>{let w=Pt(y),v={muteMedia:w?.muteMedia===!0,keepAlive:w?.keepAlive===!0};return Li(r,v)}),l.registerHandler("dumpPageStructure",()=>Qs({doc:r,win:n,pageKind:kt(xe(n),r),logs:a.snapshot(),secrets:Es(o)})),l.registerHandler("configChanged",y=>{let w=Pt(y);return w?.config!==void 0&&m.updateConfig(w.config),{ok:!0}}),l.registerHandler("solvePublishTask",y=>x(y,!1)),l.registerHandler("solvePublishQuiz",y=>x(y,!0)),l.registerHandler("solveUnitTest",async y=>{if(!r)throw new Error("子页面无法定位当前文档");let w=_(y),v=Pt(y),k=(()=>{let C=v?.urlCandidates;return Array.isArray(C)?sr(C.map(T=>typeof T=="string"?T:"")):[]})(),E=typeof v?.openId=="string"?v.openId.trim():"";d.abort(),d=new AbortController;let I=d.signal,S=await new Xr({config:w,doc:r,win:n,log:(C,T="info")=>a.log(C,T),sleepFn:g,signal:I}).solveV2Task({doc:r,win:n,url:xe(n),urlCandidates:k,openId:E,signal:I,autoSubmit:typeof v?.autoSubmit=="boolean"?v.autoSubmit:w.auto_submit!==!1,retryHint:typeof v?.retryHint=="string"?v.retryHint:""});return{ok:S.outcome==="done",outcome:S.outcome,score:S.score??null,reason:S.reason,question_types:S.question_types??[]}}),l.registerHandler("stop",()=>{try{d.abort()}catch{}return d=new AbortController,a.warn("收到顶层停止指令"),{ok:!0}}),l.registerHandler("loadMicAudio",async y=>{let w=Pt(y),v=typeof w?.url=="string"?w.url.trim():"";if(!v)throw new Error("loadMicAudio 缺少音频地址");let k=dr(n);if(!k)throw new Error("当前页面不支持虚拟麦克风");let E=await Sa(v,{timeout:typeof w?.timeout=="number"?w.timeout:void 0}),I=typeof w?.pad=="number"?w.pad:void 0,O=typeof w?.maxDur=="number"?w.maxDur:void 0;return k.loadAudioBytes(E,I,O)}),n&&sa.set(n,m),m}var J_=500,eb=12;function Gc(s,e,t){let n=s,r=n[e];if(typeof r!="function")return()=>{};let i=r;if(i.__unipusRouted)return()=>{};let o=function(...l){let u=i.apply(this,l);try{t()}catch{}return u};o.__unipusRouted=!0;try{n[e]=o}catch{return()=>{}}return()=>{try{n[e]=i}catch{}}}function zc(s,e,t={}){let n=[],r=Math.max(50,Math.trunc(t.recheckIntervalMs??J_)),i=Math.max(0,Math.trunc(t.recheckAttempts??eb)),o=!1,a=null,l=0,u=e.pageKind,c=()=>{a!==null&&(clearInterval(a),a=null),l=0},d=g=>{u=g,e.onPageReady()},p=()=>{try{let g=e.refreshPageKind();if(g!==u&&aa(g)){d(g),c();return}}catch{}l-=1,l<=0&&c()},h=()=>{if(!(i<=0)){if(a!==null){l=i;return}l=i;try{a=setInterval(p,r)}catch{a=null}}},f=()=>{if(!o){o=!0;try{let g=e.pageKind,m=e.refreshPageKind();m!==g&&aa(m)&&d(m)}catch{}finally{o=!1}h()}};for(let g of["popstate","hashchange"])try{s.addEventListener(g,f),n.push(()=>{try{s.removeEventListener(g,f)}catch{}})}catch{}try{let g=s.history;g&&(n.push(Gc(g,"pushState",f)),n.push(Gc(g,"replaceState",f)))}catch{}return{check:f,dispose(){c();for(let g of n)try{g()}catch{}n.length=0}}}var jc=String.raw`
:host {
  all: initial;
  color-scheme: light;
  --ink: #1d1d1f;
  --muted: #626772;
  --accent: #075fcc;
  --success: #187438;
  --danger: #c12821;
  --surface: #fff;
  --tint: #f6f7fa;
  --line: rgba(50, 57, 73, 0.13);
  --spring: cubic-bezier(.2, .85, .25, 1.12);
  position: fixed;
  letter-spacing: 0;
  z-index: 2147483640;
  top: 72px;
  left: 16px;
  font-family: -apple-system, BlinkMacSystemFont, "HarmonyOS Sans SC", "HarmonyOS Sans",
    "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC",
    sans-serif;
  font-size: 12.5px;
  line-height: 1.4;
  color: var(--ink);
  text-align: left;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  contain: layout style;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

[hidden] {
  display: none !important;
}

/* -------------------------------------------------------------------- shell */

.uph-panel {
  display: flex;
  flex-direction: column;
  width: 410px;
  max-width: calc(100vw - 16px);
  /* 三页共用同一高度：切 Tab 时外框不再跳动 */
  height: min(76vh, 636px);
  min-height: min(56vh, 480px);
  max-height: min(84vh, 720px);
  overflow: hidden;
  border-radius: 18px;
  background: rgba(246, 246, 248, 0.90);
  backdrop-filter: blur(28px) saturate(1.85);
  -webkit-backdrop-filter: blur(28px) saturate(1.85);
  box-shadow:
    0 24px 60px -12px rgba(0, 0, 0, 0.18),
    0 6px 20px -6px rgba(0, 0, 0, 0.08),
    0 0 0 0.5px rgba(0, 0, 0, 0.12),
    0 1px 0 0 rgba(255, 255, 255, 0.92) inset;
  color: var(--ink);
  font-size: 12.5px;
  user-select: none;
  transform-origin: top right;
  animation: uph-open 260ms var(--spring);
  transition: border-radius 220ms ease, background 180ms ease;
}

@keyframes uph-open {
  from { opacity: 0; transform: translateY(-6px) scale(.97); }
}

@keyframes uph-in {
  from { opacity: 0; transform: translateY(5px); }
}

/* 折叠态：白色磨砂胶囊 */
.uph-panel.is-collapsed {
  animation: uph-compact 220ms var(--spring);
  width: auto;
  height: auto;
  min-height: 0;
  max-height: none;
  min-width: 224px;
  max-width: min(320px, calc(100vw - 16px));
  border-radius: 999px;
  background: rgba(252, 252, 253, 0.86);
  backdrop-filter: blur(24px) saturate(1.8);
  -webkit-backdrop-filter: blur(24px) saturate(1.8);
  box-shadow:
    0 14px 36px -12px rgba(0, 0, 0, 0.22),
    0 0 0 0.5px rgba(0, 0, 0, 0.1),
    0 1px 0 0 rgba(255, 255, 255, 0.95) inset;
}

.uph-panel.is-collapsed .uph-body,
.uph-panel.is-collapsed .uph-settings-footer {
  display: none !important;
}

@keyframes uph-compact {
  from { transform: scaleX(1.08) scaleY(.9); }
}

/* ------------------------------------------------------------------- header */

.uph-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  flex: 0 0 auto;
  min-height: 40px;
  padding: 6px 10px 6px 12px;
  background: linear-gradient(
    180deg,
    rgba(255, 255, 255, 0.76),
    rgba(246, 246, 248, 0.24)
  );
  border-bottom: 0.5px solid var(--line);
  cursor: grab;
  touch-action: none;
}

.uph-header:active {
  cursor: grabbing;
}

.uph-panel.is-collapsed .uph-header {
  flex-wrap: nowrap;
  padding: 8px 10px 8px 12px;
  border-bottom: 0;
  background: transparent;
}

.uph-header-status {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 6px;
  min-width: 0;
}

.uph-header-status:not(:has(> :not([hidden]))) {
  display: none;
}

.uph-panel:not(.is-collapsed) .uph-header-status {
  order: 1;
  flex: 0 0 100%;
}

.uph-brand {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: nowrap;
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
}

/* 品牌 Squircle：20×20 黑曜石渐变 + 纯白一笔 U✓ + 冰蓝点 */
.uph-brand-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  background: linear-gradient(145deg, #1f2937, #090d16);
  color: #ffffff;
  box-shadow:
    0 1px 3px rgba(9, 13, 22, 0.36),
    0 0 0 0.5px rgba(255, 255, 255, 0.14) inset;
}

.uph-brand-icon svg {
  display: block;
  width: 15px;
  height: 15px;
  overflow: visible;
}

.uph-brand-title {
  flex: 0 1 auto;
  min-width: 48px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 650;
  color: var(--ink);
}

.uph-panel.is-collapsed .uph-brand-title {
  font-size: 12px;
}

/* 版本微标签：贴在标题旁的低调小胶囊，不占整行高度 */
.uph-version-badge {
  flex: 0 0 auto;
  font-size: 10px;
  font-weight: 550;
  font-variant-numeric: tabular-nums;
  color: var(--muted);
  background: rgba(118, 118, 128, 0.10);
  padding: 1px 5px;
  border-radius: 5px;
  line-height: 1.4;
  white-space: nowrap;
}

.uph-panel.is-collapsed .uph-version-badge {
  display: none;
}

/* GitHub 徽标：图标 + 文案的细胶囊（Apple HIG 小控件） */
.uph-github-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: 0 0 auto;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: rgba(118, 118, 128, 0.10);
  color: var(--muted);
  font-size: 10.5px;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  transition: background 0.15s ease, color 0.15s ease;
}

.uph-github-link:hover,
.uph-github-link:focus-visible {
  background: rgba(0, 122, 255, 0.12);
  color: var(--accent);
  outline: none;
}

.uph-github-link svg {
  display: block;
  width: 12px;
  height: 12px;
}

.uph-github-text {
  white-space: nowrap;
}

.uph-panel.is-collapsed .uph-github-link {
  display: none;
}

.uph-status-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11.5px;
  color: var(--muted);
}

.uph-brand-sep {
  flex: 0 0 auto;
  color: var(--muted);
}

.uph-panel.is-collapsed .uph-brand-sep,
.uph-panel.is-collapsed .uph-status-text {
  display: none;
}

.uph-status-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: #34c759;
  box-shadow: 0 0 0 3px rgba(52, 199, 89, 0.16);
}

.uph-status-dot.is-busy {
  background: #007aff;
  box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.18);
  animation: uph-pulse 1.4s ease-in-out infinite;
}

.uph-status-dot.is-warning {
  background: #ff9500;
  box-shadow: 0 0 0 3px rgba(255, 149, 0, 0.16);
}

.uph-status-dot.is-error {
  background: #ff3b30;
  box-shadow: 0 0 0 3px rgba(255, 59, 48, 0.18);
}

.uph-status-dot.is-idle {
  background: #8e8e93;
  box-shadow: 0 0 0 3px rgba(142, 142, 147, 0.16);
}

@keyframes uph-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.55; transform: scale(0.84); }
}

.uph-progress-text {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  padding: 0 6px;
  border-radius: 999px;
  border: 0;
  background: rgba(0, 122, 255, 0.12);
  color: var(--accent);
  font-size: 10px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  line-height: 1.5;
}

.uph-header-meta {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}

.uph-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: rgba(118, 118, 128, 0.10);
  color: var(--muted);
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.uph-icon-btn:hover {
  background: rgba(118, 118, 128, 0.20);
  color: var(--ink);
}

.uph-panel.is-collapsed .uph-icon-btn.is-collapse {
  background: rgba(0, 122, 255, 0.14);
  color: var(--accent);
  font-weight: 600;
}

.uph-icon-btn:focus-visible,
.uph-btn:focus-visible,
.uph-tab:focus-visible,
.uph-mode-btn:focus-visible,
.uph-study-chip:focus-visible,
.uph-input:focus-visible,
.uph-select:focus-visible,
.uph-textarea:focus-visible,
.uph-check input:focus-visible,
.uph-switch input:focus-visible,
.uph-group-summary:focus-visible {
  outline: 2px solid rgba(0, 122, 255, 0.55);
  outline-offset: 1px;
}

/* -------------------------------------------------------------------- body */

.uph-body {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1 1 auto;
  background: transparent;
}

/* 原生分段控件（Segmented Control） */
.uph-tabs,
.uph-mode-switch {
  --segments: 3;
  position: relative;
  display: grid;
  grid-template-columns: repeat(var(--segments), minmax(0, 1fr));
  flex: 0 0 auto;
  margin: 8px 10px 0;
  padding: 2px;
  border-radius: 9px;
  border: 0;
  background: rgba(118, 118, 128, 0.12);
}

.uph-mode-switch {
  --segments: 2;
  margin: 7px 8px 0;
}

.uph-tabs::before,
.uph-mode-switch::before {
  content: "";
  position: absolute;
  inset: 2px auto 2px 2px;
  width: calc((100% - 4px) / var(--segments));
  border-radius: 7px;
  background: var(--surface);
  box-shadow: 0 1px 4px #0002, 0 0 0 .5px #0001;
  transition: transform 280ms var(--spring);
}

:is(.uph-tabs, .uph-mode-switch):has(> :nth-child(2).is-active)::before { transform: translateX(100%); }
.uph-tabs:has(> :nth-child(3).is-active)::before { transform: translateX(200%); }

.uph-tab,
.uph-mode-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 5px 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: color 160ms ease;
}

.uph-mode-btn {
  padding: 4px 8px;
  font-size: 11.5px;
}

:is(.uph-tab, .uph-mode-btn):is(:hover, .is-active) {
  color: var(--ink);
  font-weight: 600;
}

.uph-tab-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 15px;
  height: 15px;
  padding: 0 5px;
  border-radius: 999px;
  background: rgba(0, 122, 255, 0.12);
  color: var(--accent);
  font-size: 10px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.uph-tab.is-active .uph-tab-count {
  background: rgba(0, 122, 255, 0.14);
  color: var(--accent);
}

.uph-tab-panel {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  padding: 8px 10px 10px;
  gap: 8px;
  overflow-y: auto;
  animation: uph-in 180ms ease-out;
}

/* ------------------------------------------------------------------ buttons */

.uph-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 28px;
  padding: 4px 10px;
  border: 0;
  border-radius: 8px;
  background: rgba(118, 118, 128, 0.10);
  color: var(--ink);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 550;
  line-height: 1.2;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, color 0.15s ease, transform 0.08s ease,
    filter 0.15s ease;
}

.uph-btn:hover:not(:disabled) {
  background: rgba(118, 118, 128, 0.17);
  color: var(--ink);
}

.uph-btn:active:not(:disabled) {
  transform: scale(0.97);
}

/* 按钮内小图标：继承 currentColor，不参与收缩 / 不撑开按钮 */
.uph-btn-icon {
  display: block;
  flex: 0 0 auto;
  width: 12px;
  height: 12px;
  overflow: visible;
}

.uph-btn-label {
  flex: 0 0 auto;
  white-space: nowrap;
}

.uph-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.uph-btn.is-primary {
  background: #007aff;
  color: #ffffff;
  box-shadow: 0 2px 8px rgba(0, 122, 255, 0.25);
}

.uph-btn.is-primary:hover:not(:disabled) {
  background: #007aff;
  filter: brightness(0.95);
  color: #ffffff;
}

.uph-btn.is-danger {
  background: rgba(255, 59, 48, 0.12);
  color: var(--danger);
}

.uph-btn.is-danger:hover:not(:disabled) {
  background: rgba(255, 59, 48, 0.18);
  color: var(--danger);
}

.uph-btn.is-ghost {
  background: transparent;
  color: var(--accent);
}

.uph-btn.is-ghost:hover:not(:disabled) {
  background: rgba(0, 122, 255, 0.10);
  color: var(--accent);
}

.uph-btn.is-small {
  min-height: 24px;
  padding: 2px 9px;
  font-size: 11px;
  border-radius: 7px;
}

.uph-btn.is-compact {
  min-height: 30px;
  padding: 4px 8px;
  font-size: 11.5px;
}

.uph-btn.is-wide {
  width: 100%;
}

/* ------------------------------------------------------------ hero & actions */

.uph-hero-card {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 0 0 auto;
  overflow: hidden;
  border: 0;
  border-radius: 12px;
  background: var(--surface);
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.04),
    0 0 0 0.5px var(--line);
}

.uph-mode-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* ------------------------------------------------------------ 学习时长面板 */

.uph-study-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 0 0 auto;
  padding: 10px;
}

.uph-study-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.uph-study-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 46px;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: rgba(118, 118, 128, 0.10);
  color: var(--muted);
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
}

.uph-study-chip:hover {
  background: rgba(118, 118, 128, 0.17);
  color: var(--ink);
}

.uph-study-chip.is-active {
  background: #007aff;
  color: #ffffff;
  font-weight: 600;
  box-shadow: 0 2px 6px rgba(0, 122, 255, 0.24);
}

.uph-study-input-wrap {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  color: var(--muted);
  font-size: 10.5px;
}

.uph-study-input-wrap .uph-input {
  width: 66px;
  height: 26px;
  padding: 0 8px;
  border-radius: 8px;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.uph-study-unit {
  flex: 0 0 auto;
  white-space: nowrap;
}

.uph-study-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.uph-study-meta-text {
  flex: 1 1 140px;
  min-width: 0;
  color: var(--muted);
  font-size: 10.5px;
  line-height: 1.35;
}

.uph-study-mute {
  flex: 0 0 auto;
  margin-left: auto;
  color: var(--muted);
  font-size: 10.5px;
}

.uph-study-resume {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 6px 8px;
  border-radius: 9px;
  background: rgba(255, 149, 0, 0.10);
  color: #a05a00;
  font-size: 10.5px;
}

.uph-study-resume-text {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.uph-study-resume .uph-btn {
  flex: 0 0 auto;
}

.uph-study-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.uph-study-actions .uph-btn.is-hero {
  width: 100%;
  height: 36px;
  min-height: 36px;
  padding: 0 12px;
  border-radius: 10px;
  background: #007aff;
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  box-shadow: 0 2px 8px rgba(0, 122, 255, 0.25);
}

.uph-study-actions .uph-btn.is-hero:hover:not(:disabled) {
  background: #007aff;
  filter: brightness(0.95);
  color: #ffffff;
}

.uph-study-actions .uph-btn.is-hero:disabled {
  background: rgba(118, 118, 128, 0.14);
  color: var(--muted);
  box-shadow: none;
  opacity: 1;
}

.uph-study-secondary {
  display: grid;
  /* 只给可见按钮均分宽度：2 枚各 50%，3 枚各 1/3，不会留尾部空格 */
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 6px;
}

.uph-study-secondary .uph-btn {
  height: 28px;
  min-height: 28px;
  padding: 0 6px;
  font-size: 11px;
}

.uph-study-secondary .uph-btn[hidden] {
  display: none;
}

.uph-study-run-actions {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 6px;
}

.uph-study-run-actions .uph-btn {
  height: 30px;
  min-height: 30px;
  padding: 0 6px;
  font-size: 11.5px;
}

.uph-study-run-actions .uph-btn[hidden] {
  display: none;
}

.uph-activity-dot.is-paused {
  background: #ff9500;
  box-shadow: 0 0 0 3px rgba(255, 149, 0, 0.18);
  animation: none;
}

.uph-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  flex: 0 0 auto;
  padding: 7px 8px;
}

.uph-actions .uph-btn {
  height: 27px;
  min-height: 27px;
  padding: 0 6px;
  border: 0;
  border-radius: 8px;
  background: rgba(118, 118, 128, 0.10);
  color: var(--ink);
  font-size: 11.5px;
  font-weight: 550;
  box-shadow: none;
}

.uph-actions .uph-btn:hover:not(:disabled) {
  background: rgba(118, 118, 128, 0.17);
  color: var(--ink);
}

/* 蓝色染色的「陪伴动作」 */
.uph-actions .uph-btn.is-tinted {
  background: rgba(0, 122, 255, 0.10);
  color: var(--accent);
}

.uph-actions .uph-btn.is-tinted:hover:not(:disabled) {
  background: rgba(0, 122, 255, 0.17);
  color: var(--accent);
}

/* 英雄按钮：整行占满、蓝色（或忙碌红色）实心 */
.uph-actions .uph-btn.is-hero {
  grid-column: 1 / -1;
  order: -1;
  height: 33px;
  min-height: 33px;
  padding: 0 12px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  background: rgba(118, 118, 128, 0.10);
  color: var(--ink);
  box-shadow: none;
}

.uph-actions .uph-btn.is-primary.is-hero {
  background: linear-gradient(#1677ef, #0862d2);
  color: #ffffff;
  box-shadow: 0 2px 8px rgba(0, 122, 255, 0.25);
}

.uph-actions .uph-btn.is-primary.is-hero:hover:not(:disabled) {
  background: #007aff;
  filter: brightness(0.95);
  color: #ffffff;
}

.uph-actions .uph-btn.is-danger.is-hero {
  background: #ff3b30;
  color: #ffffff;
  box-shadow: 0 2px 8px rgba(255, 59, 48, 0.25);
}

.uph-actions .uph-btn.is-danger.is-hero:hover:not(:disabled) {
  background: #ff3b30;
  filter: brightness(0.95);
  color: #ffffff;
}

/* ------------------------------------------------- 三指标条（细线分隔） */

.uph-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0;
  flex: 0 0 auto;
  border-top: 0.5px solid var(--line);
  background: var(--tint);
}

.uph-stat {
  position: relative;
  display: flex;
  flex-direction: row-reverse;
  justify-content: center;
  align-items: center;
  gap: 6px;
  padding: 6px 4px;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.uph-stat + .uph-stat::before {
  content: "";
  position: absolute;
  left: 0;
  top: 18%;
  bottom: 18%;
  width: 0.5px;
  background: var(--line);
}

.uph-stat-value {
  animation: uph-in 180ms ease-out;
  font-size: 14px;
  font-weight: 650;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}

.uph-stat-label {
  font-size: 11px;
  font-weight: 500;
  color: var(--muted);
}

.uph-stat.is-selected .uph-stat-value {
  color: var(--accent);
}

.uph-stat.is-pending .uph-stat-value {
  color: #ae5800;
}

.uph-stat.is-done .uph-stat-value {
  color: var(--success);
}

.uph-stat.is-empty .uph-stat-value {
  color: var(--ink);
}

/* ----------------------------------------------------------------- activity */

.uph-activity {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 0 0 auto;
  padding: 9px 11px;
  border: 0;
  border-radius: 12px;
  background: rgba(0, 122, 255, 0.08);
  box-shadow: none;
}

.uph-activity-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.uph-activity-count {
  flex: 0 0 auto;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}

.uph-activity-title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--accent);
  font-size: 11.5px;
  font-weight: 550;
}

.uph-activity-title span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.uph-activity-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: #007aff;
  box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.16);
  animation: uph-pulse 1.4s ease-in-out infinite;
}

.uph-progress {
  position: relative;
  height: 4px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(0, 122, 255, 0.16);
}

.uph-progress-bar {
  height: 100%;
  width: 0;
  border-radius: inherit;
  background: #007aff;
  transition: width 0.28s ease;
}

.uph-progress.is-indeterminate .uph-progress-bar {
  animation: uph-indeterminate 1.4s ease-in-out infinite;
}

@keyframes uph-indeterminate {
  0% { transform: translateX(-110%); }
  100% { transform: translateX(290%); }
}

/* ------------------------------------------------------ 筛选 / 快捷选择 */

.uph-filter-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 0 0 auto;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.uph-filters {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
}

.uph-input,
.uph-select {
  width: 100%;
  min-width: 0;
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: 9px;
  background: rgba(118, 118, 128, 0.12);
  color: var(--ink);
  font-family: inherit;
  font-size: 12px;
  line-height: 1.35;
  user-select: text;
  transition: background 0.16s ease, box-shadow 0.16s ease, color 0.16s ease;
}

.uph-textarea {
  width: 100%;
  min-width: 0;
  padding: 7px 9px;
  border: 0;
  border-radius: 9px;
  background: rgba(118, 118, 128, 0.12);
  color: var(--ink);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 1.5;
  min-height: 84px;
  resize: vertical;
  user-select: text;
  transition: background 0.16s ease, box-shadow 0.16s ease;
}

.uph-input::placeholder,
.uph-textarea::placeholder {
  color: var(--muted);
}

.uph-input:focus,
.uph-select:focus,
.uph-textarea:focus {
  outline: none;
  background: var(--surface);
  box-shadow: 0 0 0 2.5px rgba(0, 122, 255, 0.28);
}

.uph-select {
  cursor: pointer;
}

.uph-filters .uph-input {
  flex: 1 1 auto;
}

.uph-filters .uph-select {
  width: auto;
  flex: 0 0 auto;
  max-width: 44%;
}

.uph-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 4px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
}

.uph-check input {
  width: 13px;
  height: 13px;
  margin: 0;
  accent-color: #007aff;
  cursor: pointer;
}

/* ------------------------------------------------------------ quick select */

.uph-quick-select {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-wrap: wrap;
  flex: 0 0 auto;
}

.uph-quick-select .uph-btn {
  min-height: 0;
  height: 24px;
  padding: 3px 5px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--accent);
  font-size: 11px;
  font-weight: 500;
}

.uph-quick-select .uph-btn:hover:not(:disabled) {
  background: rgba(0, 122, 255, 0.10);
  color: var(--accent);
}

.uph-count {
  margin-left: auto;
  color: var(--muted);
  font-size: 10.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* --------------------------------------------- 分组任务列表（Inset Grouped） */

.uph-task-list {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 112px;
  scroll-padding-top: 31px;
  overflow-y: auto;
  border-radius: 12px;
  background: var(--surface);
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.04),
    0 0 0 0.5px var(--line);
  user-select: text;
}

/* 按单元分组时：列表本身只是透明的 flex 容器，每个单元各自是一张白卡 */
.uph-task-list.is-grouped {
  gap: 8px;
  background: transparent;
  box-shadow: none;
}

/* --------------------------------------------- 单元分组卡片（Inset Grouped） */

.uph-unit-group {
  display: flex;
  flex-direction: column;
  flex: 0 0 auto;
  overflow: clip;
  border-radius: 12px;
  background: var(--surface);
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.04),
    0 0 0 0.5px var(--line);
}

.uph-unit-header {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  background: var(--tint);
}

/* 仅展开时显示底部细分割线 */
.uph-unit-group:not(.is-collapsed) .uph-unit-header {
  border-bottom: 0.5px solid var(--line);
}

/* 单元级全选：与任务行一致的 Apple 圆形勾选框（半选显示白色横杠） */
.uph-unit-check,
.uph-task input[type="checkbox"] {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  width: 18px;
  height: 18px;
  margin: 0;
  flex: 0 0 auto;
  border: 1.5px solid rgba(60, 60, 67, 0.28);
  border-radius: 50%;
  background: var(--surface);
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.uph-unit-check:checked,
.uph-unit-check:indeterminate,
.uph-task input[type="checkbox"]:checked {
  border-color: #007aff;
  background: #007aff;
}

.uph-unit-check:checked::after,
.uph-task input[type="checkbox"]:checked::after {
  animation: uph-check 210ms var(--spring);
  content: "";
  position: absolute;
  left: 5px;
  top: 2px;
  width: 4.5px;
  height: 8.5px;
  border: solid #ffffff;
  border-width: 0 1.8px 1.8px 0;
  transform: rotate(45deg);
}

.uph-unit-header input[type="checkbox"].uph-unit-check:indeterminate::after {
  content: "";
  position: absolute;
  left: 4px;
  top: 7.5px;
  width: 7px;
  height: 1.8px;
  border-radius: 1px;
  background: #ffffff;
}

@keyframes uph-check {
  from { transform: rotate(45deg) scale(.25); opacity: 0; }
  70% { transform: rotate(45deg) scale(1.2); }
}

.uph-unit-check:disabled,
.uph-task input[type="checkbox"]:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.uph-unit-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: opacity 0.12s ease;
}

.uph-unit-toggle:hover {
  opacity: 0.75;
}

.uph-unit-chevron {
  flex: 0 0 auto;
  display: inline-block;
  width: 10px;
  color: var(--muted);
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  transform: rotate(0deg);
  transform-origin: 50% 50%;
  transition: transform 0.18s ease;
}

.uph-unit-group:not(.is-collapsed) .uph-unit-chevron {
  transform: rotate(90deg);
}

.uph-unit-title {
  flex: 0 0 auto;
  max-width: 65%;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
}

.uph-unit-subtitle {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10.5px;
  font-weight: 400;
  color: var(--muted);
}

.uph-unit-meta {
  flex: 0 0 auto;
  font-size: 10px;
  font-weight: 550;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.uph-unit-meta.is-selected {
  color: var(--accent);
}

.uph-unit-meta.is-done {
  color: var(--success);
}

.uph-unit-meta.is-muted {
  color: var(--muted);
}

.uph-unit-items {
  display: flex;
  flex-direction: column;
  animation: uph-in 180ms ease-out;
}

.uph-unit-items[hidden] {
  display: none;
}

.uph-task {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 12px;
  flex: 0 0 auto;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  cursor: pointer;
  transition: background 0.12s ease;
}

/* 内缩 0.5px 细线分隔（左侧留出勾选框宽度） */
.uph-task + .uph-task::before {
  content: "";
  position: absolute;
  top: 0;
  left: 40px;
  right: 0;
  height: 0.5px;
  background: var(--line);
}

.uph-task:hover {
  background: rgba(118, 118, 128, 0.06);
}

.uph-task.is-selected {
  background: rgba(0, 122, 255, 0.06);
}

.uph-task.is-active {
  background: rgba(0, 122, 255, 0.11);
}

.uph-task.is-active::after {
  content: "";
  position: absolute;
  left: 0;
  top: 6px;
  bottom: 6px;
  width: 2.5px;
  border-radius: 0 2px 2px 0;
  background: #007aff;
}

.uph-task-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 auto;
}

/* 轴线 1：必修 / 选修 微徽标 + 标题（同一 flex 行） */
.uph-task-head {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.uph-req-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  height: 16px;
  padding: 0 5px;
  border-radius: 5px;
  font-size: 10.5px;
  line-height: 1;
  white-space: nowrap;
}

.uph-req-badge.is-required {
  background: rgba(0, 122, 255, 0.09);
  color: var(--accent);
  font-weight: 600;
}

.uph-req-badge.is-elective {
  background: transparent;
  color: var(--muted);
  border: 1px solid rgba(60, 60, 67, 0.22);
  font-weight: 500;
}

.uph-task-title {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink);
}

/* 选修 + 不计分：整行降权，必修 / 计分任务视觉上先被看到 */
.uph-task.is-low-priority .uph-task-title {
  color: rgba(29, 29, 31, 0.62);
}

/* 轴线 2：计分胶囊 + 副标题（同一 flex 行） */
.uph-task-meta-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.uph-task-sub {
  min-width: 0;
  flex: 0 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--muted);
  font-size: 10.5px;
}

.uph-task-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  flex: 0 0 auto;
}

/* 轴线 3：右列只放执行进度 / 得分（中性石板色，永不与金色计分胶囊撞色） */
.uph-task-status {
  display: inline-flex;
  align-items: center;
  height: 16px;
  padding: 0 5px;
  border-radius: 5px;
  font-size: 10.5px;
  font-weight: 550;
  line-height: 1;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  background: rgba(118, 118, 128, 0.09);
  color: #48484a;
}

/* 已完成 / 正常得分：Apple 绿 */
.uph-task-status.is-done,
.uph-task-status.is-score {
  background: rgba(52, 199, 89, 0.14);
  color: var(--success);
}

.uph-task-status.is-done {
  font-weight: 600;
}

.uph-task-status.is-score {
  font-weight: 650;
}

.uph-task-side.is-updated {
  animation: uph-in 200ms ease-out;
}

/* 低分异常：实心 Apple 红 */
.uph-task-status.is-abnormal {
  background: #ff3b30;
  color: #ffffff;
  font-weight: 650;
}

.uph-task-status.is-doing {
  background: rgba(0, 122, 255, 0.13);
  color: var(--accent);
  font-weight: 600;
}

/* 未完成 / 未开始：中性石板色描边圈（刻意不用橙色，避免像「计分」） */
.uph-task-status.is-todo {
  background: rgba(118, 118, 128, 0.09);
  color: #48484a;
  border: 0.5px solid rgba(60, 60, 67, 0.18);
}

.uph-task-status.is-unknown {
  background: rgba(118, 118, 128, 0.08);
  color: var(--muted);
  font-weight: 500;
}

/* 计分 / 不计分 / 计分未知 胶囊 */
.uph-task-scoring {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  height: 16px;
  padding: 0 5px;
  border-radius: 5px;
  font-size: 10.5px;
  line-height: 1;
  white-space: nowrap;
}

/* 计分：暖金（“影响成绩”） */
.uph-task-scoring.is-scored {
  background: rgba(255, 159, 10, 0.14);
  color: #b25000;
  border: 0.5px solid rgba(255, 159, 10, 0.34);
  font-weight: 600;
}

/* 不计分：安静灰虚线框 */
.uph-task-scoring.is-ungraded {
  background: rgba(118, 118, 128, 0.07);
  color: var(--muted);
  border: 0.5px dashed rgba(60, 60, 67, 0.22);
}

/* 计分未知：极简弱化文字 */
.uph-task-scoring.is-unknown {
  padding: 0;
  color: var(--muted);
}

.uph-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 28px 16px;
  border: 0;
  border-radius: 0;
  background: transparent;
  text-align: center;
}

.uph-empty-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.uph-empty-hint {
  max-width: 260px;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.55;
}

/* ----------------------------------------------------- 日志（macOS Console） */

.uph-btn.uph-log-latest {
  flex: 0 0 auto;
  align-self: center;
  padding: 6px 12px;
  animation: uph-in 160ms ease-out;
}

.uph-log-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  flex-wrap: wrap;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.uph-log-toolbar .uph-select {
  width: auto;
  flex: 0 0 auto;
  height: 26px;
  font-size: 11px;
  color: var(--muted);
}

.uph-log-toolbar .uph-btn {
  height: 26px;
  min-height: 26px;
  padding: 0 9px;
  font-size: 11px;
}

.uph-log-toolbar .uph-btn-icon {
  width: 11px;
  height: 11px;
}

.uph-spacer {
  flex: 1 1 auto;
}

.uph-log-view {
  overflow-anchor: none;
  display: flex;
  flex-direction: column;
  gap: 0;
  flex: 1 1 auto;
  min-height: 180px;
  overflow-y: auto;
  padding: 10px 11px;
  border-radius: 12px;
  border: 0;
  background: #1c1c1e;
  color: #e5e5ea;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: 11px;
  line-height: 1.55;
  box-shadow:
    0 6px 18px -14px rgba(0, 0, 0, 0.7),
    0 0 0 0.5px rgba(60, 60, 67, 0.20);
  user-select: text;
}

.uph-log-view .uph-empty {
  border: 0;
  background: transparent;
  padding: 12px 4px;
  color: #8e8e93;
  font-family: inherit;
  align-items: flex-start;
  text-align: left;
}

.uph-log-line {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
  padding: 1.5px 0;
  border-radius: 4px;
  word-break: break-word;
}

.uph-log-line:last-child,
.uph-activity,
.uph-group[open] > .uph-group-body {
  animation: uph-in 180ms ease-out;
}

.uph-log-line:hover {
  background: rgba(255, 255, 255, 0.05);
}

.uph-log-time {
  flex: 0 0 auto;
  color: #8e8e93;
  font-variant-numeric: tabular-nums;
}

.uph-log-msg {
  min-width: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.uph-log-line[data-level="success"] .uph-log-msg { color: #30d158; }
.uph-log-line[data-level="warning"] .uph-log-msg { color: #ffd60a; }
.uph-log-line[data-level="error"] .uph-log-msg { color: #ff453a; }
.uph-log-line[data-level="debug"] .uph-log-msg { color: #64d2ff; }
.uph-log-line[data-level="info"] .uph-log-msg { color: #e5e5ea; }

/* ------------------------------------------------ 设置（iOS Inset Grouped） */

.uph-settings {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-right: 2px;
  padding-bottom: 6px;
  user-select: text;
}

/* 卡片不参与 flex 收缩，否则会裁掉行内容 */
.uph-settings > * {
  flex: 0 0 auto;
}

.uph-section-cap {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  padding: 0 6px;
  margin: 2px 0 -3px;
}

.uph-group {
  display: block;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 12px;
  background: var(--surface);
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.04),
    0 0 0 0.5px var(--line);
}

/* 进阶选项：4 个披露行共用一张白卡 */
.uph-group-stack > .uph-group.is-collapsible {
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.uph-group-stack > .uph-group.is-collapsible + .uph-group.is-collapsible {
  border-top: 0.5px solid var(--line);
}

/* 披露行（Disclosure Row） */
.uph-group-summary {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 12px;
  cursor: pointer;
  list-style: none;
  user-select: none;
  transition: background 0.15s ease;
}

.uph-group-summary::-webkit-details-marker {
  display: none;
}

.uph-group-summary::marker {
  content: "";
}

.uph-group-summary:hover {
  background: rgba(118, 118, 128, 0.05);
}

.uph-group-title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  min-width: 0;
  color: var(--ink);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.uph-group-badge {
  flex: 0 0 auto;
  margin-left: auto;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--muted);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.5;
  white-space: nowrap;
}

.uph-group-badge.is-on {
  border: 0;
  background: transparent;
  color: var(--accent);
}

.uph-chevron {
  flex: 0 0 auto;
  color: var(--muted);
  font-size: 13px;
  line-height: 1;
  transition: transform 0.18s ease;
}

.uph-group[open] > .uph-group-summary .uph-chevron {
  transform: rotate(90deg);
}

.uph-group-body {
  display: block;
  padding: 0 0 2px;
  border-top: 0.5px solid var(--line);
  background: var(--tint);
}

/* api-more：大模型 API 白卡内部的披露行 */
.uph-sub-collapse {
  display: block;
  border-top: 0.5px solid var(--line);
  background: transparent;
}

.uph-sub-collapse > .uph-group-body {
  border-top: 0.5px solid var(--line);
}

.uph-sub-collapse[open] > .uph-group-summary .uph-chevron {
  transform: rotate(90deg);
}

/* 设置行：左标签 + 右输入（内缩细线分隔） */
.uph-field {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
}

.uph-field + .uph-field::before {
  content: "";
  position: absolute;
  top: 0;
  left: 12px;
  right: 0;
  height: 0.5px;
  background: var(--line);
}

.uph-field.is-stacked {
  align-items: stretch;
  flex-direction: column;
  gap: 4px;
}

.uph-field-label {
  flex: 0 0 auto;
  max-width: 52%;
  color: var(--ink);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.uph-field-hint {
  flex: 1 0 100%;
  margin-top: -1px;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.35;
}

.uph-field-control {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
}

.uph-field-control .uph-input {
  flex: 1 1 auto;
  width: auto;
  height: 24px;
  padding: 0 2px;
  text-align: right;
  background: transparent;
  color: var(--muted);
  font-size: 12px;
  box-shadow: none;
}

.uph-field-control .uph-input:focus {
  padding: 0 6px;
  border-radius: 6px;
  background: rgba(118, 118, 128, 0.10);
  color: var(--accent);
  box-shadow: 0 0 0 2px rgba(0, 122, 255, 0.24);
}

.uph-field-control .uph-select {
  flex: 0 0 auto;
  width: auto;
  height: 24px;
  padding: 0 6px;
  border-radius: 6px;
  background: rgba(118, 118, 128, 0.10);
  color: var(--ink);
  font-size: 11.5px;
}

.uph-field-control .uph-btn.is-small {
  height: 24px;
  min-height: 24px;
  font-size: 11px;
  flex: 0 0 auto;
}

/* 密钥行：输入框 + 显示 / 隐藏按钮共用一行 */
.uph-secret-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
}

.uph-secret-row .uph-input {
  flex: 1 1 auto;
}

/* Apple 绿色开关 */
.uph-switch {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex: 0 0 auto;
  color: var(--muted);
  font-size: 11px;
  cursor: pointer;
}

.uph-switch > span {
  display: none;
}

.uph-switch input[type="checkbox"] {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  width: 36px;
  height: 21px;
  flex: 0 0 auto;
  margin: 0;
  border: 0;
  border-radius: 999px;
  background: rgba(120, 120, 128, 0.24);
  cursor: pointer;
  transition: background 0.2s ease;
}

.uph-switch input[type="checkbox"]::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
  transition: transform 0.2s cubic-bezier(0.32, 0.72, 0, 1);
}

.uph-switch input[type="checkbox"]:checked {
  background: #34c759;
}

.uph-switch input[type="checkbox"]:checked::after {
  transform: translateX(15px);
}

.uph-form-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 8px 10px;
  border: 0;
  border-radius: 10px;
  background: rgba(255, 59, 48, 0.10);
  color: var(--danger);
  font-size: 11px;
  line-height: 1.45;
  white-space: pre-wrap;
}

.uph-form-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 8px 10px;
  border: 0;
  border-radius: 10px;
  background: rgba(52, 199, 89, 0.12);
  color: var(--success);
  font-size: 11px;
  line-height: 1.45;
}

.uph-api-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(142, 142, 147, 0.14);
  color: var(--muted);
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
}

.uph-api-status.is-ok {
  background: rgba(52, 199, 89, 0.14);
  color: var(--success);
}

.uph-api-status.is-fail {
  background: rgba(255, 59, 48, 0.12);
  color: var(--danger);
}

.uph-api-status.is-testing {
  background: rgba(0, 122, 255, 0.12);
  color: var(--accent);
}

.uph-group-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 12px;
}

.uph-group-body > .uph-group-actions:first-child {
  padding-top: 8px;
}

.uph-import-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 8px 8px;
  padding: 8px;
  border: 0;
  border-radius: 10px;
  background: rgba(0, 122, 255, 0.06);
}

/* 粘性底部保存栏（磨砂） */
.uph-settings-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
  margin: 0 -10px -10px;
  padding: 8px 10px 10px;
  border-top: 0.5px solid var(--line);
  background: var(--tint);
  backdrop-filter: blur(18px) saturate(1.6);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  box-shadow: 0 -6px 16px -14px rgba(0, 0, 0, 0.45);
}

.uph-settings-footer .uph-btn {
  min-height: 34px;
  flex: 1 1 0;
}

.uph-btn.is-save {
  height: 34px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
}

.uph-dirty-hint {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #c96a00;
  font-size: 11px;
  font-weight: 550;
  white-space: nowrap;
}

.uph-dirty-hint::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #ff9500;
}

/* ------------------------------------------------------------------- toast */

.uph-toast {
  position: absolute;
  left: 50%;
  bottom: 12px;
  z-index: 2;
  max-width: calc(100% - 24px);
  padding: 7px 12px;
  border-radius: 10px;
  background: rgba(28, 28, 30, 0.90);
  backdrop-filter: blur(14px) saturate(1.6);
  -webkit-backdrop-filter: blur(14px) saturate(1.6);
  color: #f2f2f7;
  font-size: 11px;
  line-height: 1.35;
  box-shadow:
    0 10px 24px -10px rgba(0, 0, 0, 0.55),
    0 0 0 0.5px rgba(255, 255, 255, 0.10) inset;
  opacity: 0;
  transform: translate(-50%, 6px);
  pointer-events: none;
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.uph-toast.is-visible {
  opacity: 1;
  transform: translate(-50%, 0);
}

.uph-toast.is-error {
  background: rgba(215, 0, 21, 0.94);
}

.uph-toast.is-success {
  background: rgba(36, 138, 61, 0.94);
}

/* --------------------------------------------------------------- scrollbar */

:is(.uph-tab-panel, .uph-task-list, .uph-settings, .uph-log-view) {
  overflow-x: hidden;
  scrollbar-width: none;
}

:is(.uph-tab-panel, .uph-task-list, .uph-settings, .uph-log-view)::-webkit-scrollbar {
  display: none;
}

:host([data-dark]) {
  color-scheme: dark;
  --ink: #f5f5f7;
  --muted: #b7bac3;
  --accent: #80beff;
  --success: #71e597;
  --danger: #ff918c;
  --surface: #303035;
  --tint: #28282c;
  --line: #ffffff20;
}

:host([data-dark]) .uph-panel {
  background: rgba(29, 29, 32, .94);
  box-shadow: 0 14px 50px #0005, 0 0 0 1px var(--line) inset;
}
:host([data-dark]) .uph-header { background: transparent; }
:host([data-dark]) :is(.uph-tabs, .uph-mode-switch) { background: #11111470; }
:host([data-dark]) :is(.uph-tabs, .uph-mode-switch)::before { background: #49494f; }
:host([data-dark]) :is(.uph-task-status.is-todo, .uph-task.is-low-priority .uph-task-title) { color: var(--muted); }
:host([data-dark]) .uph-task-status.is-abnormal { color: white; background: #bf2727; }
:host([data-dark]) :is(.uph-task-scoring.is-scored, .uph-stat.is-pending .uph-stat-value,
  .uph-study-resume, .uph-dirty-hint) { color: #ffc370; }
:host([data-dark]) .uph-task.is-selected { background: #007aff30; }
:host([data-dark]) :is(.uph-unit-check:not(:checked):not(:indeterminate), .uph-task input:not(:checked),
  .uph-req-badge.is-elective, .uph-task-scoring.is-ungraded) { border-color: #ffffff54; }
:host([data-dark]) .uph-select option { color: var(--ink); background: var(--surface); }

/* ------------------------------------------------------------- small screen */

@media (max-width: 395px) {
  .uph-github-text { display: none; }
  .uph-quick-select { justify-content: space-between; }
  .uph-count { position: absolute; clip-path: inset(50%); }
  .uph-quick-select .uph-btn { padding-inline: 3px; }
  .uph-actions .uph-btn:not(.is-hero) { gap: 3px; padding-inline: 2px; }
  .uph-activity-head { flex-wrap: wrap; }
}

@media (max-width: 460px) {
  .uph-panel {
    width: calc(100vw - 16px);
  }

  .uph-field {
    align-items: stretch;
    flex-direction: column;
    gap: 4px;
  }

  .uph-field-label {
    max-width: 100%;
  }

  .uph-field-control {
    justify-content: flex-start;
  }

  .uph-field-control .uph-input {
    text-align: left;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
  }
}
`;var tb=[15,30,60,120],ns=1,rs=24*60,nb=30;function sn(s){let e=Math.max(0,Math.round((Number(s)||0)/1e3)),t=Math.floor(e/3600),n=Math.floor(e%3600/60),r=e%60,i=String(n).padStart(2,"0"),o=String(r).padStart(2,"0");return t>0?`${t}:${i}:${o}`:`${i}:${o}`}function rb(s){let e=Math.max(0,Math.round((Number(s)||0)/1e3)),t=Math.floor(e/60),n=e%60;return t>0?`${t}分${n}秒`:`${n}秒`}var sb="unipus.panel.v1",Qc="unipus-ai-helper-host",ib="https://github.com/YSJohnson/UnipusAI-Helper",_i="http://www.w3.org/2000/svg",ob="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.012 8.012 0 0 0 16 8c0-4.42-3.58-8-8-8Z",Kc=410,Yc=320,Zc=180,ab=40,lb={tasks:"任务",logs:"日志",settings:"设置"},la=new Set(["player_v2","player_v3_shell","player_v3_frame","player_v3_quiz_frame"]),ua=[{id:"deepseek",label:"DeepSeek",base_url:"https://api.deepseek.com/v1",match:"api.deepseek.com"},{id:"openai",label:"OpenAI",base_url:"https://api.openai.com/v1",match:"api.openai.com"},{id:"openrouter",label:"OpenRouter",base_url:"https://openrouter.ai/api/v1",match:"openrouter.ai"},{id:"aliyun",label:"阿里云百炼 DashScope",base_url:"https://dashscope.aliyuncs.com/compatible-mode/v1",match:"dashscope.aliyuncs.com"},{id:"siliconflow",label:"硅基流动 SiliconFlow",base_url:"https://api.siliconflow.cn/v1",match:"api.siliconflow.cn"}];function ub(s){return s||(typeof window<"u"?window:null)}function cb(s,e){if(s)return s;try{return e?.document??null}catch{return null}}function Xc(s){return!!s&&typeof s=="object"&&!Array.isArray(s)}function db(s){switch(s){case"doing":return"进行中";case"todo":return"未完成";case"done":return"已完成";default:return"未知"}}function pb(s){return s.is_scored===!0?{text:"● 计分",className:"is-scored"}:s.is_scored===!1?{text:"不计分",className:"is-ungraded"}:{text:"计分未知",className:"is-unknown"}}var hb={done:"✓",doing:"◐",todo:"○",unknown:"?"};function fb(s,e){let t=hb[e]??"?",n=String(s.status_text||db(String(s.status??"unknown"))).trim();return n.startsWith(t)?n:`${t} ${n}`}function gb(s){return String(s.l1_title||s.display||"未命名任务")}function mb(s,e=!0){return[e&&(s.unit_label||s.unit_name)||"",s.section||s.l2_title||""].map(n=>String(n??"").trim()).filter(Boolean).join(" · ")}function Jc(s){return String(s._unit_id||s.unit_label||s.unit_name||"__ungrouped__").trim()}function _b(s){return[s._unit_id,s.unit_label,s.unit_name].some(e=>String(e??"").trim()!=="")}function ed(s){return String(s??"").replace(/\s+/g," ").trim()}function Lt(s){return s instanceof Error?s.message:String(s)}function ca(s){try{mn(s.target_accuracy)}catch(t){return Lt(t)}if(!Number.isFinite(s.max_tokens)||s.max_tokens<=0)return"max_tokens 必须是大于 0 的整数";if(!Number.isFinite(s.temperature)||s.temperature<0||s.temperature>2)return"temperature 必须在 0–2 之间";if(!Number.isFinite(s.score_threshold)||s.score_threshold<0||s.score_threshold>100)return"目标分数阈值必须在 0–100 之间";if(!Number.isFinite(s.record_score_threshold)||s.record_score_threshold<0||s.record_score_threshold>100)return"录音/口语阈值必须在 0–100 之间";if(!Number.isFinite(s.answer_api_timeout)||s.answer_api_timeout<5||s.answer_api_timeout>120)return"答案接口超时必须在 5–120 秒之间";if(!Number.isFinite(s.video_playback_rate)||s.video_playback_rate<.25||s.video_playback_rate>4)return"视频倍速必须在 0.25–4 之间";let e=String(s.answer_api_host??"").trim();if(e)try{Wn(e)}catch(t){return`官方答案接口地址无效：${Lt(t)}`}for(let[t,n]of[["base_url","大模型 base_url"],["stt_base_url","STT base_url"],["tts_base_url","TTS base_url"],["tts_custom_url","自定义 TTS 地址"]]){let r=String(s[t]??"").trim();if(r){if(!/^https?:\/\//i.test(r))return`${n} 必须以 http:// 或 https:// 开头`;try{new URL(r)}catch{return`${n} 不是合法 URL`}}}try{ze(s)}catch(t){return Lt(t)}return""}var bi=class{_runner;_win;_doc;_storageKey;_host=null;_shadow=null;_panel=null;_layout;_snapshot=null;_unsubscribe=null;_mounted=!1;_menuRegistered=!1;_settingsDirty=!1;_settingsConfig=null;_actionState="";_jumpToLatest=null;_renderedLogs=[];_visibleRows=[];_totalTasks=-1;_taskRows=new Map;_unitUpdates=[];_selected=new Set;_activeId="";_tasksBusy=!1;_toastTimer=null;_dragCleanup=null;_wasExecutingTask=!1;_autoSwitchedToLogs=!1;_query="";_statusFilter="all";_collapsedUnits=new Set;_logFilter="all";_fields=new Map;_statusDot=null;_statusText=null;_statusSep=null;_progressText=null;_brandTitle=null;_versionBadge=null;_tabTaskCount=null;_stats=new Map;_dirtyHint=null;_discardBtn=null;_speechBadge=null;_thresholdBadge=null;_advancedDetails=null;_collapseBtn=null;_hideBtn=null;_batchBtn=null;_batchLabel=null;_batchIcon=null;_activity=null;_logActivity=null;_taskList=null;_countLabel=null;_modeButtons=[];_actions=null;_studyPanel=null;_studyPresets=null;_studyMinutesInput=null;_studyMeta=null;_studyMetaText=null;_studySelectAll=null;_studyMute=null;_studyResume=null;_studyResumeText=null;_studyStart=null;_studyStartLabel=null;_studyCurrent=null;_studyActions=null;_studyRunActions=null;_studyPause=null;_studySkip=null;_logView=null;_apiStatus=null;_modelList=null;_modelListRow=null;_formError=null;_formNote=null;_importBox=null;_importArea=null;_toast=null;_tabButtons=new Map;_tabPanels=new Map;constructor(e){this._runner=e.runner,this._win=ub(e.win),this._doc=cb(e.doc,this._win),this._storageKey=e.storageKey??sb,this._layout=this._loadLayout();let t=this._win;if(!(!t||!this._doc)){try{if(t.top!==t.self)return}catch{return}this._build(),this._mounted=!0,this._applyVisibility(),this._collapseVisual(),this._setTab(this._layout.activeTab,!1),this._unsubscribe=this._runner.subscribe(n=>this._render(n)),this._snapshot||this._render(this._runner.snapshot()),t.addEventListener("resize",this._onResize),this._clampPosition()}}get mounted(){return this._mounted}get host(){return this._host}get shadowRoot(){return this._shadow}get layout(){return{...this._layout}}toggleVisible(){return this._mounted?(this._layout.hidden=!this._layout.hidden,this._applyVisibility(),!this._layout.hidden&&this._snapshot&&this._render(this._snapshot),this._saveLayout(),!this._layout.hidden):!1}resetPosition(){if(!this._mounted)return;let e=this._defaultPosition();this._layout.x=e.x,this._layout.y=e.y,this._clampPosition(),this._saveLayout(),this._toastMessage("面板位置已重置","success")}setCollapsed(e){this._mounted&&(this._layout.collapsed=!!e,this._collapseVisual(),!e&&this._snapshot&&this._render(this._snapshot),this._saveLayout())}registerMenuCommands(){this._menuRegistered||(this._menuRegistered=!0,on("显示 / 隐藏 U校园 AI 工作台",()=>{this.toggleVisible()}),on("折叠 / 展开 U校园 AI 工作台",()=>{this.setCollapsed(!this._layout.collapsed)}),on("重置工作台位置",()=>{this.resetPosition()}),on("快速处理当前页",()=>{this._runner.quickSolve()}),on("清除官方答案缓存",()=>{let e=this._runner.clearAnswerCache();this._toastMessage(e?"官方答案缓存已清除":"缓存清除失败",e?"success":"error")}),on("导出当前页面结构快照",()=>{this._exportStructure()}))}exportConfigJson(){if(!this._mounted)return"";let e=this._collectSettings(),t=ca(e);if(t)return this._showFormError(t),this._toastMessage(t,"error"),"";let n=ze(e),r=JSON.stringify(n,null,2);if(this._importBox&&this._importArea){this._openAdvancedGroup(),this._importBox.hidden=!1,this._importArea.value=r,this._importArea.focus();try{this._importArea.select()}catch{}}return this._downloadJson(r),this._toastMessage("已生成配置 JSON","success"),r}importConfigFromJson(e){if(!this._mounted)return!1;let t;try{let i=JSON.parse(String(e??""));t=ze(i)}catch(i){let o=`配置 JSON 无效：${Lt(i)}`;return this._showFormError(o),this._toastMessage(o,"error"),!1}let n=ca(t);if(n)return this._showFormError(n),this._toastMessage(n,"error"),!1;let r=this._runner.updateConfig(t);if(!r.ok){let i=r.error??"导入配置失败";return this._showFormError(i),this._toastMessage(i,"error"),!1}return this._settingsDirty=!1,this._syncDirtyHint(),this._populateSettings(this._runner.snapshot().config),this._showFormError(""),this._showFormNote("配置已导入并保存"),this._importBox&&(this._importBox.hidden=!0),this._toastMessage("配置已导入","success"),!0}destroy(){this._dragCleanup&&(this._dragCleanup(),this._dragCleanup=null),this._win?.removeEventListener("resize",this._onResize),this._toastTimer!==null&&(clearTimeout(this._toastTimer),this._toastTimer=null),this._unsubscribe?.(),this._unsubscribe=null,this._host?.remove(),this._host=null,this._shadow=null,this._panel=null,this._mounted=!1}_el(e,t,n){let r=this._doc.createElement(e);return t&&(r.className=t),n!==void 0&&(r.textContent=n),r}_button(e,t,n="uph-btn"){let r=this._el("button",n,e);return r.type="button",r.dataset.action=t,r}_build(){let e=this._doc,t=e.getElementById(Qc);t&&t.remove();let n=e.createElement("div");n.id=Qc,n.toggleAttribute("data-dark",this._layout.darkMode);let r=n.attachShadow({mode:"open"}),i=e.createElement("style");i.textContent=jc,r.appendChild(i);let o=this._el("section","uph-panel");o.setAttribute("role","region"),o.setAttribute("aria-label","UnipusAI-Helper 工作台"),o.appendChild(this._buildHeader()),o.appendChild(this._buildBody());let a=this._el("div","uph-toast");a.dataset.role="toast",o.appendChild(a),r.appendChild(o),e.documentElement.appendChild(n),this._host=n,this._shadow=r,this._panel=o,this._toast=a,o.addEventListener("click",l=>this._onClick(l)),o.addEventListener("input",l=>this._onPanelsChange(l)),o.addEventListener("change",l=>this._onPanelsChange(l)),this._attachDrag()}_buildHeader(){let e=this._el("header","uph-header");e.dataset.role="drag-handle";let t=this._el("div","uph-brand");t.appendChild(this._brandIcon()),this._brandTitle=this._el("span","uph-brand-title","UnipusAI-Helper"),t.appendChild(this._brandTitle),this._versionBadge=this._el("span","uph-version-badge",""),this._versionBadge.dataset.role="version-badge",this._versionBadge.hidden=!0,t.appendChild(this._versionBadge),t.appendChild(this._repoLink()),this._statusDot=this._el("span","uph-status-dot"),this._statusDot.hidden=!0,this._statusText=this._el("span","uph-status-text",""),this._statusText.hidden=!0,this._statusSep=this._el("span","uph-brand-sep","·"),this._statusSep.hidden=!0,this._progressText=this._el("span","uph-progress-text",""),this._progressText.hidden=!0;let n=this._el("div","uph-header-status");n.append(this._statusDot,this._statusText,this._statusSep,this._progressText),e.append(t,n);let r=this._el("div","uph-header-meta"),i=this._button("−","collapse","uph-icon-btn is-collapse");i.title="折叠",i.setAttribute("aria-label","折叠工作台"),this._collapseBtn=i;let o=this._button("×","hide","uph-icon-btn is-hide");return o.title="隐藏工作台",o.setAttribute("aria-label","隐藏工作台"),this._hideBtn=o,r.append(i,o),e.appendChild(r),e}_repoLink(){let e=this._el("a","uph-github-link");return e.href=ib,e.target="_blank",e.rel="noopener noreferrer",e.title="访问 GitHub 仓库",e.setAttribute("aria-label","GitHub 仓库"),e.dataset.role="repo-link",e.appendChild(this._githubIcon()),e.appendChild(this._el("span","uph-github-text","Github仓库")),e}_githubIcon(){let e=this._doc,t=e.createElementNS(_i,"svg");t.setAttribute("viewBox","0 0 16 16"),t.setAttribute("width","12"),t.setAttribute("height","12"),t.setAttribute("fill","currentColor"),t.setAttribute("aria-hidden","true"),t.setAttribute("focusable","false");let n=e.createElementNS(_i,"path");return n.setAttribute("d",ob),n.setAttribute("fill","currentColor"),t.appendChild(n),t}_icon(e,t="uph-btn-icon",n=12){let r=this._doc,i=r.createElementNS(_i,"svg");i.setAttribute("viewBox","0 0 24 24"),i.setAttribute("width",String(n)),i.setAttribute("height",String(n)),i.setAttribute("fill","none"),i.setAttribute("stroke","currentColor"),i.setAttribute("stroke-width","2"),i.setAttribute("stroke-linecap","round"),i.setAttribute("stroke-linejoin","round"),i.setAttribute("aria-hidden","true"),i.setAttribute("focusable","false"),t&&i.setAttribute("class",t);for(let[o,a]of e){let l=r.createElementNS(_i,o);for(let[u,c]of Object.entries(a))l.setAttribute(u,c);i.appendChild(l)}return i}_brandIcon(){let e=this._el("span","uph-brand-icon");return e.dataset.role="brand-icon",e.setAttribute("aria-hidden","true"),e.appendChild(this._icon([["path",{d:"M5.5 7v6.2a4.8 4.8 0 0 0 4.8 4.8c2 0 3.7-1.2 4.4-3l3.8-8","stroke-width":"2.8"}],["circle",{cx:"11.4",cy:"7.6",r:"1.8",fill:"#38BDF8",stroke:"none"}]],"",15)),e}_iconPlay(){return this._icon([["path",{d:"M8.5 5.2v13.6L20 12 8.5 5.2Z",fill:"currentColor",stroke:"none"}]])}_iconStop(){return this._icon([["rect",{x:"5.5",y:"5.5",width:"13",height:"13",rx:"3",fill:"currentColor",stroke:"none"}]])}_iconZap(){return this._icon([["path",{d:"M13 2 3 14h7l-1 8 10-12h-7l1-8Z"}]])}_iconScan(){return this._icon([["path",{d:"M3 7V5a2 2 0 0 1 2-2h2"}],["path",{d:"M17 3h2a2 2 0 0 1 2 2v2"}],["path",{d:"M21 17v2a2 2 0 0 1-2 2h-2"}],["path",{d:"M7 21H5a2 2 0 0 1-2-2v-2"}],["path",{d:"M7 12h10"}]])}_iconLayers(){return this._icon([["path",{d:"m12 2 9 5-9 5-9-5 9-5Z"}],["path",{d:"m3 12 9 5 9-5"}],["path",{d:"m3 17 9 5 9-5"}]])}_iconCopy(){return this._icon([["rect",{x:"9",y:"9",width:"12",height:"12",rx:"2"}],["path",{d:"M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"}]],"uph-btn-icon",11)}_iconDownload(){return this._icon([["path",{d:"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}],["path",{d:"m7 10 5 5 5-5"}],["path",{d:"M12 15V3"}]],"uph-btn-icon",11)}_iconCode(){return this._icon([["path",{d:"m16 18 6-6-6-6"}],["path",{d:"m8 6-6 6 6 6"}]],"uph-btn-icon",11)}_iconTrash(){return this._icon([["path",{d:"M3 6h18"}],["path",{d:"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"}],["path",{d:"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"}],["path",{d:"M10 11v6"}],["path",{d:"M14 11v6"}]],"uph-btn-icon",11)}_iconButton(e,t,n,r){let i=this._el("button",n);return i.type="button",i.dataset.action=t,i.append(r,this._el("span","uph-btn-label",e)),i}_setBatchIcon(e){if(!this._batchIcon||this._batchBtn?.classList.contains("is-danger")===e)return;let t=e?this._iconStop():this._iconPlay();this._batchIcon.replaceWith(t),this._batchIcon=t}_buildBody(){let e=this._el("div","uph-body"),t=this._el("nav","uph-tabs");t.setAttribute("role","tablist");for(let o of["tasks","logs","settings"]){let a=this._el("button","uph-tab");if(a.type="button",a.dataset.tab=o,a.setAttribute("role","tab"),a.appendChild(this._el("span","uph-tab-label",lb[o])),o==="tasks"){let l=this._el("span","uph-tab-count","");l.dataset.role="tab-tasks-count",l.hidden=!0,this._tabTaskCount=l,a.appendChild(l)}this._tabButtons.set(o,a),t.appendChild(a)}e.appendChild(t);let n=this._buildTasksPanel(),r=this._buildLogsPanel(),i=this._buildSettingsPanel();return this._tabPanels.set("tasks",n),this._tabPanels.set("logs",r),this._tabPanels.set("settings",i),e.append(n,r,i),e}_buildTasksPanel(){let e=this._el("div","uph-tab-panel");e.dataset.panel="tasks";let t=this._el("div","uph-hero-card");t.appendChild(this._buildModeSwitch());let n=this._el("div","uph-actions");this._actions=n;let r=this._el("button","uph-btn");r.type="button",r.dataset.action="batch";let i=this._iconPlay(),o=this._el("span","uph-btn-label","批量处理勾选");r.append(i,o),this._batchBtn=r,this._batchIcon=i,this._batchLabel=o,n.append(r,this._iconButton("处理当前页","quick","uph-btn",this._iconZap()),this._iconButton("扫描全部","scan","uph-btn",this._iconScan()),this._iconButton("扫描本单元","scan-unit","uph-btn",this._iconLayers())),t.append(n,this._buildStudyPanel(),this._buildStatsStrip()),e.appendChild(t),this._activity=this._createActivityBanner(),e.appendChild(this._activity.root);let a=this._el("div","uph-filter-card"),l=this._el("div","uph-filters"),u=this._el("input","uph-input");u.type="search",u.placeholder="搜索任务 / 单元 / 章节",u.dataset.role="task-search",u.value=this._query;let c=this._el("select","uph-select");c.dataset.role="task-status-filter";for(let[f,g]of[["all","全部状态"],["pending","未完成"],["doing","进行中"],["done","已完成"],["unknown","未知"]]){let m=this._el("option",void 0,g);m.value=f,c.appendChild(m)}c.value=this._statusFilter,l.append(u,c),a.appendChild(l);let d=this._el("div","uph-quick-select");for(let[f,g]of[["pending","未完成必修"],["required","全部必修"],["all","全选"],["none","清空"]]){let m=this._button(g,"select","uph-btn is-ghost is-small");m.dataset.select=f,d.appendChild(m)}let p=this._el("label","uph-check"),h=this._el("input");return h.type="checkbox",h.dataset.role="exclude-ungraded",p.append(h,this._el("span",void 0,"排除不计分")),d.appendChild(p),this._countLabel=this._el("span","uph-count","已选 0 / 共 0"),d.appendChild(this._countLabel),a.appendChild(d),e.appendChild(a),this._taskList=this._el("div","uph-task-list"),this._taskList.tabIndex=0,e.appendChild(this._taskList),e}_buildModeSwitch(){let e=this._el("div","uph-mode-switch");e.setAttribute("role","tablist"),e.setAttribute("aria-label","工作模式");for(let[t,n]of[["solve","自动作答"],["study","学习时长"]]){let r=this._el("button","uph-mode-btn",n);r.type="button",r.dataset.workMode=t,r.setAttribute("role","tab"),r.classList.toggle("is-active",this._layout.workMode===t),r.setAttribute("aria-selected",this._layout.workMode===t?"true":"false"),this._modeButtons.push(r),e.appendChild(r)}return e}_buildStudyPanel(){let e=this._el("div","uph-study-panel");e.hidden=this._layout.workMode!=="study",this._studyPanel=e;let t=this._el("div","uph-study-presets");this._studyPresets=t;for(let y of tb){let w=this._el("button","uph-study-chip",`${y}分`);w.type="button",w.dataset.studyPreset=String(y),w.classList.toggle("is-active",this._layout.studyMinutes===y),t.appendChild(w)}let n=this._el("label","uph-study-input-wrap"),r=this._el("input","uph-input");this._studyMinutesInput=r,r.type="number",r.min=String(ns),r.max=String(rs),r.step="1",r.value=String(this._layout.studyMinutes),r.setAttribute("aria-label","学习时长（分钟）"),r.dataset.role="study-minutes",r.addEventListener("input",()=>{let y=Math.round(r.valueAsNumber);Number.isFinite(y)&&y>0&&(this._layout.studyMinutes=Math.min(rs,Math.max(ns,y)),this._saveLayout()),this._syncStudyPreview()}),r.addEventListener("blur",()=>{let y=this._liveStudyMinutes();y!==null&&r.value.trim()!==String(y)&&(r.value=String(y))}),n.append(r,this._el("span","uph-study-unit","分钟")),t.appendChild(n),e.appendChild(t);let i=this._el("div","uph-study-meta");this._studyMeta=i,this._studyMetaText=this._el("span","uph-study-meta-text","");let o=this._el("button","uph-btn is-ghost is-small","一键全选");o.type="button",o.dataset.action="study-select-all",o.hidden=!0,this._studySelectAll=o;let a=this._el("label","uph-check uph-study-mute"),l=this._el("input");this._studyMute=l,l.type="checkbox",l.dataset.role="study-mute",l.checked=this._layout.studyMuteMedia,l.addEventListener("change",()=>{this._layout.studyMuteMedia=l.checked,this._saveLayout()}),a.append(l,this._el("span",void 0,"自动静音")),i.append(this._studyMetaText,o,a),e.appendChild(i);let u=this._el("div","uph-study-resume");u.hidden=!0,this._studyResume=u,this._studyResumeText=this._el("span","uph-study-resume-text","");let c=this._button("继续上次","study-resume","uph-btn is-small is-primary"),d=this._button("×","study-clear","uph-btn is-small is-ghost");d.setAttribute("aria-label","清除上次学习时长进度"),u.append(this._studyResumeText,c,d),e.appendChild(u);let p=this._el("div","uph-study-actions");this._studyActions=p;let h=this._el("button","uph-btn is-primary is-hero");h.type="button",h.dataset.action="study-start",this._studyStartLabel=this._el("span","uph-btn-label","开始学习时长"),h.append(this._studyStartLabel),this._studyStart=h;let f=this._el("div","uph-study-secondary"),g=this._iconButton("仅挂当前页","study-current","uph-btn",this._iconZap());g.hidden=!0,this._studyCurrent=g,f.append(g,this._iconButton("扫描全部","scan","uph-btn",this._iconScan()),this._iconButton("扫描本单元","scan-unit","uph-btn",this._iconLayers())),p.append(h,f),e.appendChild(p);let m=this._el("div","uph-study-run-actions");m.hidden=!0,this._studyRunActions=m;let _=this._el("button","uph-btn is-tinted","暂停计时");_.type="button",_.dataset.action="study-pause",this._studyPause=_;let b=this._el("button","uph-btn","跳过本题");b.type="button",b.dataset.action="study-skip",this._studySkip=b;let x=this._el("button","uph-btn is-danger","停止处理");return x.type="button",x.dataset.action="stop-running",m.append(_,b,x),e.appendChild(m),e}_liveStudyMinutes(){if(!this._studyMinutesInput)return this._layout.studyMinutes;let e=this._studyMinutesInput.value.trim();if(!e)return null;let t=Number(e);return!Number.isFinite(t)||t<=0?null:Math.min(rs,Math.max(ns,Math.round(t)))}_studyPreviewText(e,t){let n=e.selectedIds.length;if(!n)return e.tasks.length?"还没选择题目，可一键全选后开始学习时长":"先扫描课程目录，再选择要挂时长的题目";if(!(t>0))return"请填写有效的学习时长";let r=es({kind:"batch",ids:e.selectedIds,totalMs:Math.round(t*6e4),jitterRatio:0,rng:()=>.5}),i=r.segments.length;if(!i)return"请选择要挂时长的题目";let o=new Set(r.segments.map(l=>l.taskId)).size,a=rb(Math.round(r.totalMs/i));return i>n?`时长较长，将分 ${o?Math.max(1,Math.round(i/o)):1} 轮轮播（每段约 ${a}）`:i<n?`题目较多，将均匀抽取 ${o} 题（每题约 ${a}）`:`已选 ${n} 题 · 每题约 ${a}（自然波动）`}_syncStudyPreview(){let e=this._snapshot??this._runner.snapshot();this._renderStudy(e)}_createActivityBanner(e){let t=this._el("div","uph-activity");t.hidden=!0,e&&(t.dataset.role=e);let n=this._el("div","uph-activity-head"),r=this._el("div","uph-activity-title"),i=this._el("span","uph-activity-dot");r.appendChild(i);let o=this._el("span","uph-activity-text","");r.appendChild(o);let a=this._el("span","uph-activity-count","");a.hidden=!0,n.append(r,a);let l=this._el("div","uph-progress"),u=this._el("div","uph-progress-bar");return l.appendChild(u),t.append(n,l),{root:t,dot:i,title:o,count:a,track:l,bar:u}}_renderActivity(e){let t=e.study??null,n=!!(e.studyRunning&&t),r=n||!!e.activeTaskTitle||e.busy,i=e.activeTaskTitle?`正在处理：${e.activeTaskTitle}`:`${e.status}…`,{completed:o,total:a}=e.progress,l=a<=0&&e.busy,u=a>0?Math.min(100,o/a*100):0,c=a>0?`${o}/${a}`:"";if(n&&t){let p=t.segments[t.currentIndex]??null,h=p?Math.max(0,p.targetMs-p.elapsedMs):0;i=(t.paused?"已暂停：":"正在停留：")+(e.activeTaskTitle||t.currentTitle||"正在切换题目"),c=`${sn(t.elapsedMs)} / ${sn(t.totalMs)} · 本题剩 ${sn(h)}`+(t.kind==="batch"?` · ${Math.min(t.currentIndex+1,t.segments.length)}/${t.segments.length}`:""),l=!1,u=Math.min(100,t.elapsedMs/Math.max(1,t.totalMs)*100)}let d=!!(n&&t?.paused);for(let p of[this._activity,this._logActivity])p&&(p.root.hidden=!r,p.title.textContent=i,p.title.title=i,p.count.textContent=c,p.count.hidden=!c,p.track.classList.toggle("is-indeterminate",l),p.bar.style.width=l?"35%":`${u}%`,p.dot.classList.toggle("is-paused",d))}_buildStatsStrip(){let e=this._el("div","uph-stats");e.dataset.role="task-stats";for(let[t,n]of[["selected","已选"],["pending","待完成"],["done","已完成"]]){let r=this._el("div",`uph-stat is-${t}`);r.dataset.role=`stat-${t}`;let i=this._el("span","uph-stat-value","0"),o=this._el("span","uph-stat-label",n);r.append(i,o),this._stats.set(t,{tile:r,value:i}),e.appendChild(r)}return e}_buildLogsPanel(){let e=this._el("div","uph-tab-panel");e.dataset.panel="logs",e.hidden=!0,this._logActivity=this._createActivityBanner("log-activity"),e.appendChild(this._logActivity.root);let t=this._el("div","uph-log-toolbar"),n=this._el("select","uph-select");n.dataset.role="log-filter";for(let[a,l]of[["all","全部级别"],["success","成功"],["warning","警告"],["error","错误"]]){let u=this._el("option",void 0,l);u.value=a,n.appendChild(u)}n.value="all";let r=this._iconButton("停止处理","stop-running","uph-btn is-small is-danger",this._iconStop());r.hidden=!0,t.append(n,r,this._el("span","uph-spacer"),this._iconButton("复制","copy-logs","uph-btn is-small",this._iconCopy()),this._iconButton("导出","export-logs","uph-btn is-small",this._iconDownload()),this._iconButton("导出结构","export-structure","uph-btn is-small",this._iconCode()),this._iconButton("清空","clear-logs","uph-btn is-small is-ghost",this._iconTrash())),e.appendChild(t);let i=this._el("div","uph-log-view");this._logView=i,i.tabIndex=0,i.dataset.role="log-view";let o=this._button("↓ 回到最新","log-latest","uph-btn is-primary uph-log-latest");return this._jumpToLatest=o,o.hidden=!0,o.title="回到底部并自动跟随新日志",o.addEventListener("click",()=>{o.hidden=!0,i.scrollTop=i.scrollHeight,i.focus({preventScroll:!0})}),i.addEventListener("scroll",()=>{i.clientHeight&&(o.hidden=i.scrollHeight-i.scrollTop-i.clientHeight<=2)}),e.append(i,o),e}_buildSettingsPanel(){let e=this._el("div","uph-tab-panel");e.dataset.panel="settings",e.hidden=!0;let t=this._el("div","uph-settings");t.tabIndex=0,this._formError=this._el("div","uph-form-error"),this._formError.dataset.role="form-error",this._formError.hidden=!0,this._formNote=this._el("div","uph-form-note"),this._formNote.dataset.role="form-note",this._formNote.hidden=!0,t.append(this._formError,this._formNote);let n=this._sectionCap("大模型 API"),r=this._el("label","uph-switch","深色模式"),i=this._el("input");i.type="checkbox",i.setAttribute("role","switch"),i.dataset.role="dark-mode",i.checked=this._layout.darkMode,r.appendChild(i),n.appendChild(r),t.appendChild(n),t.appendChild(this._buildApiGroup()),t.appendChild(this._sectionCap("常用作答策略")),t.appendChild(this._buildCommonGroup()),t.appendChild(this._sectionCap("进阶选项"));let o=this._el("div","uph-group uph-group-stack");o.append(this._buildAnswerApiAdvancedGroup(),this._buildThresholdsVideoGroup(),this._buildSpeechGroup(),this._buildAdvancedGroup()),t.appendChild(o),e.appendChild(t);let a=this._el("div","uph-settings-footer");return this._dirtyHint=this._el("span","uph-dirty-hint","有未保存更改"),this._dirtyHint.dataset.role="dirty-hint",this._dirtyHint.hidden=!0,this._discardBtn=this._button("放弃修改","discard-config","uph-btn"),this._discardBtn.hidden=!0,a.append(this._dirtyHint,this._discardBtn,this._button("保存配置","save-config","uph-btn is-primary is-save")),e.appendChild(a),e}_sectionCap(e){return this._el("div","uph-section-cap",e)}_group(e){let t=this._el("div","uph-group");return t.dataset.group=e,t}_foldGroup(e,t,n="",r="uph-group is-collapsible"){let i=this._el("details",r);i.dataset.group=t;let o=this._el("summary","uph-group-summary");o.appendChild(this._el("span","uph-group-title",e));let a=this._el("span","uph-group-badge",n);a.hidden=!n,o.append(a,this._el("span","uph-chevron","›")),i.appendChild(o);let l=this._el("div","uph-group-body");return i.appendChild(l),{details:i,body:l,badge:a}}_field(e,t,n,r,i={}){let o=this._el("div",`uph-field${i.stacked?" is-stacked":""}`),a=this._el("label","uph-field-label",t);a.setAttribute("for",`uph-${n}`);let l=this._el("div","uph-field-control");l.appendChild(r),o.append(a,l),i.hint&&o.appendChild(this._el("div","uph-field-hint",i.hint)),e.appendChild(o)}_textInput(e,t="text"){let n=this._el("input","uph-input");return n.id=`uph-${e}`,n.type=t,n.dataset.field=e,t==="number"&&(n.step="any"),this._fields.set(e,n),n}_checkboxInput(e){let t=this._el("input");return t.id=`uph-${e}`,t.type="checkbox",t.dataset.field=e,this._fields.set(e,t),t}_selectInput(e,t){let n=this._el("select","uph-select");n.id=`uph-${e}`,n.dataset.field=e;for(let[r,i]of t){let o=this._el("option",void 0,i);o.value=r,n.appendChild(o)}return this._fields.set(e,n),n}_secretRow(e,t,n,r){let i=this._textInput(n,"password"),o=this._button("显示","toggle-secret","uph-btn is-small is-ghost");o.dataset.target=n;let a=this._el("div","uph-secret-row");a.append(i,o),this._field(e,t,n,a,r?{hint:r}:{})}_textWithPlaceholder(e,t,n="text"){let r=this._textInput(e,n);return r.placeholder=t,r}_switchRow(e,t,n,r,i){let o=this._checkboxInput(n),a=this._el("label","uph-switch");a.append(o,this._el("span",void 0,r)),this._field(e,t,n,a,i?{hint:i}:{})}_buildApiGroup(){let e=this._group("api"),t=this._el("select","uph-select");t.dataset.role="ai-preset";for(let[d,p]of[["custom","自定义 OpenAI 兼容接口"],...ua.map(h=>[h.id,h.label])]){let h=this._el("option",void 0,p);h.value=d,t.appendChild(h)}let n=this._el("div","uph-field");n.appendChild(this._el("label","uph-field-label","选择提供商"));let r=this._el("div","uph-field-control");r.appendChild(t),n.appendChild(r),e.appendChild(n),this._field(e,"接口地址","base_url",this._textWithPlaceholder("base_url","https://api.openai.com/v1")),this._secretRow(e,"API Key","api_key"),this._field(e,"模型名称","model",this._textWithPlaceholder("model","填写模型 ID，或点击「拉取模型清单」选择"));let i=this._el("select","uph-select");i.dataset.role="model-list",i.hidden=!0;let o=this._el("div","uph-field");o.appendChild(this._el("label","uph-field-label","可选模型"));let a=this._el("div","uph-field-control");a.appendChild(i),o.appendChild(a),o.hidden=!0,this._modelList=i,this._modelListRow=o,e.appendChild(o);let l=this._el("div","uph-field");l.appendChild(this._el("label","uph-field-label","接口状态"));let u=this._el("div","uph-field-control");this._apiStatus=this._el("span","uph-api-status","未检测"),this._apiStatus.dataset.role="api-status",u.append(this._apiStatus,this._button("测试接口","test-api","uph-btn is-small"),this._button("拉取模型清单","fetch-models","uph-btn is-small")),l.appendChild(u),e.appendChild(l);let c=this._foldGroup("更多模型参数","api-more","Token · 温度 · 截图","uph-sub-collapse");return this._field(c.body,"最大 Token","max_tokens",this._textInput("max_tokens","number")),this._field(c.body,"采样温度","temperature",this._textInput("temperature","number"),{hint:"0–2，越高越发散"}),this._switchRow(c.body,"题目截图答题","screenshot","截图辅助作答"),e.appendChild(c.details),e}_buildCommonGroup(){let e=this._group("common");return this._switchRow(e,"官方答案接口","answer_api_enabled","启用官方答案接口"),this._switchRow(e,"自动提交","auto_submit","作答完成后自动提交"),this._switchRow(e,"排除不计分","exclude_ungraded","扫描 / 批量时排除不计分任务"),this._switchRow(e,"词汇题录音","vocab_record_enabled","逐词跟读录音","开启时逐词跟读录音；关闭时直接翻到最后一词（不录音）"),this._field(e,"跳过录音模式","skip_record_mode",this._selectInput("skip_record_mode",[["off","关闭"],["follow_aloud","仅跟读"],["all","全部录音"]])),this._field(e,"目标正确率","target_accuracy",this._textWithPlaceholder("target_accuracy","100 或 80-90"),{hint:"0–100：低于目标的题会重做"}),e}_buildAnswerApiAdvancedGroup(){let e=this._foldGroup("官方答案进阶","answer-api-advanced","默认官方地址"),t=e.body;this._switchRow(t,"答案缓存","answer_api_cache","启用答案缓存"),this._field(t,"接口 Host","answer_api_host",this._textWithPlaceholder("answer_api_host","留空默认 https://ucontent.unipus.cn")),this._secretRow(t,"签名 Secret","answer_api_secret"),this._field(t,"自定义 open_id","answer_api_open_id",this._textWithPlaceholder("answer_api_open_id","留空自动读取登录态")),this._field(t,"请求超时 (秒)","answer_api_timeout",this._textInput("answer_api_timeout","number"));let n=this._el("div","uph-group-actions");return n.appendChild(this._button("清除答案缓存","clear-cache","uph-btn is-small is-danger")),t.appendChild(n),e.details}_buildThresholdsVideoGroup(){let e=this._foldGroup("重做阈值与视频倍速","thresholds-video","");return this._thresholdBadge=e.badge,this._field(e.body,"目标分数阈值","score_threshold",this._textInput("score_threshold","number"),{hint:"低于该分数会重做（0–100）"}),this._field(e.body,"录音分数阈值","record_score_threshold",this._textInput("record_score_threshold","number")),this._field(e.body,"视频播放倍速","video_playback_rate",this._textInput("video_playback_rate","number"),{hint:"0.25–4 倍速"}),e.details}_buildSpeechGroup(){let e=this._foldGroup("语音识别与合成 (STT / TTS)","speech");this._speechBadge=e.badge;let t=e.body,n=this._el("select","uph-select");n.dataset.role="stt-preset";for(let[u,c]of[["","选择 STT 方案..."],["cloud_tencent","腾讯云 ASR（推荐，支持防盗链音频）"],["cloud_siliconflow","硅基流动 SiliconFlow"],["cloud_openai","OpenAI"],["cloud_groq","Groq"],["off","关闭 STT"]]){let d=this._el("option",void 0,c);d.value=u,n.appendChild(d)}let r=this._el("div","uph-field");r.appendChild(this._el("label","uph-field-label","STT 预设"));let i=this._el("div","uph-field-control");i.appendChild(n),r.appendChild(i),t.appendChild(r);let o=this._el("select","uph-select");o.dataset.role="tts-preset";for(let[u,c]of[["","选择 TTS 方案..."],["cloud_siliconflow","硅基流动 SiliconFlow"],["cloud_openai","OpenAI"],["cloud_custom","自定义 HTTP 网关"],["off","关闭 TTS"]]){let d=this._el("option",void 0,c);d.value=u,o.appendChild(d)}let a=this._el("div","uph-field");a.appendChild(this._el("label","uph-field-label","TTS 预设"));let l=this._el("div","uph-field-control");return l.appendChild(o),a.appendChild(l),t.appendChild(a),this._switchRow(t,"启用 STT","stt_enabled","语音转写（STT）"),this._field(t,"STT 引擎","stt_engine",this._selectInput("stt_engine",[["openai","OpenAI 兼容 (Whisper)"],["tencent","腾讯云语音识别 (ASR)"]])),this._field(t,"STT 地址","stt_base_url",this._textWithPlaceholder("stt_base_url","https://api.example.com/v1")),this._secretRow(t,"STT Key","stt_api_key"),this._field(t,"STT 模型","stt_model",this._textWithPlaceholder("stt_model","whisper-1")),this._field(t,"腾讯云 AppID","stt_tencent_app_id",this._textWithPlaceholder("stt_tencent_app_id","防盗链回退极速版时必填，如 1250000000")),this._field(t,"腾讯云 SecretId","stt_tencent_secret_id",this._textWithPlaceholder("stt_tencent_secret_id","AKID...")),this._secretRow(t,"腾讯云 SecretKey","stt_tencent_secret_key"),this._field(t,"腾讯云引擎","stt_tencent_engine_type",this._textWithPlaceholder("stt_tencent_engine_type","16k_en（英语）或 16k_zh")),this._field(t,"TTS 引擎","tts_engine",this._selectInput("tts_engine",[["off","关闭"],["openai","OpenAI 兼容"],["custom","自定义 HTTP"]])),this._field(t,"TTS 地址","tts_base_url",this._textWithPlaceholder("tts_base_url","https://api.example.com/v1")),this._secretRow(t,"TTS Key","tts_api_key"),this._field(t,"TTS 模型","tts_model",this._textWithPlaceholder("tts_model","tts-1")),this._field(t,"TTS 音色","tts_voice",this._textWithPlaceholder("tts_voice","alloy")),this._field(t,"自定义 TTS 地址","tts_custom_url",this._textWithPlaceholder("tts_custom_url","https://api.example.com/tts")),e.details}_buildAdvancedGroup(){let e=this._foldGroup("调试与配置导入导出","advanced","调试 · 导入导出");this._advancedDetails=e.details;let t=e.body;this._switchRow(t,"调试日志","debug_mode","显示调试日志");let n=this._el("div","uph-group-actions");n.append(this._button("导出 JSON","export-config","uph-btn is-small"),this._button("导入 JSON","import-config","uph-btn is-small"),this._button("恢复默认","reset-config","uph-btn is-small is-danger")),t.appendChild(n);let r=this._el("div","uph-import-box");r.dataset.role="import-box",r.hidden=!0;let i=this._el("textarea","uph-textarea");i.dataset.role="import-json",i.placeholder="粘贴配置 JSON 后点击「应用导入」",this._importArea=i;let o=this._el("div","uph-group-actions");return o.append(this._button("应用导入","apply-import","uph-btn is-primary is-small"),this._button("取消","cancel-import","uph-btn is-small is-ghost")),r.append(i,o),this._importBox=r,t.appendChild(r),e.details}_isExecutingTask(e){return!!(e.busy&&(e.operation==="run"||e.operation==="quick"))}_syncAutoTab(e){let t=!e.studyRunning&&this._isExecutingTask(e);!this._wasExecutingTask&&t?this._layout.activeTab!=="logs"&&(this._setTab("logs",!1),this._autoSwitchedToLogs=!0):this._wasExecutingTask&&!t&&(this._autoSwitchedToLogs&&this._layout.activeTab==="logs"&&this._setTab("tasks",!1),this._autoSwitchedToLogs=!1),this._wasExecutingTask=t}_render(e){if(!this._mounted||(this._snapshot=e,this._syncAutoTab(e),this._layout.hidden)||(this._renderHeader(e),this._layout.collapsed))return;this._renderActions(e);let t=e.tasks.length,n=t?String(t):"";this._tabTaskCount&&this._tabTaskCount.textContent!==n&&(this._tabTaskCount.textContent=n,this._tabTaskCount.hidden=!t),this._layout.activeTab==="tasks"&&this._renderTasks(e),this._renderStudy(e),this._renderActivity(e),this._layout.activeTab==="logs"&&this._renderLogs(e);let r=this._settingsConfig;!this._settingsDirty&&(!r||Object.keys(e.config).some(i=>r[i]!==e.config[i]))&&this._populateSettings(e.config),this._renderApiStatus(e)}_renderStudy(e){let t=e.study??null,n=!!e.studyRunning,r=this._layout.workMode==="study"||n?"study":"solve";for(let c of this._modeButtons){let d=c.dataset.workMode===r;c.classList.toggle("is-active",d),c.setAttribute("aria-selected",d?"true":"false"),c.disabled=!!(e.busy||e.studyRunning)}if(this._actions&&(this._actions.hidden=r==="study"),!this._studyPanel||(this._studyPanel.hidden=r==="solve",r==="solve"))return;let i=this._liveStudyMinutes(),o=String(e.pageKind??""),a=la.has(o),l=e.selectedIds.length;if(this._studyPresets)for(let c of this._studyPresets.querySelectorAll("[data-study-preset]"))c.classList.toggle("is-active",i!==null&&Number(c.dataset.studyPreset)===i);this._studyMute&&(this._studyMute.checked=this._layout.studyMuteMedia);let u=!n;if(this._studyPresets&&(this._studyPresets.hidden=!u),this._studyMeta&&(this._studyMeta.hidden=!u),this._studyActions&&(this._studyActions.hidden=!u),this._studyResume&&(this._studyResume.hidden=!u||!e.studyCanResume),this._studyRunActions&&(this._studyRunActions.hidden=u),!u){this._studyPause&&(this._studyPause.textContent=t?.paused?"继续计时":"暂停计时"),this._studySkip&&(this._studySkip.hidden=t?.kind==="current");return}if(this._studyMetaText&&(this._studyMetaText.textContent=this._studyPreviewText(e,i??0)),this._studySelectAll){let c=l===0&&e.tasks.length>0;this._studySelectAll.hidden=!c,c&&(this._studySelectAll.textContent=`一键全选（${e.tasks.length} 题）`)}if(this._studyResumeText&&e.studyCanResume&&t){let c=Math.max(0,t.totalMs-t.elapsedMs);this._studyResumeText.textContent=`上次进度 ${sn(t.elapsedMs)} / ${sn(t.totalMs)}（剩 ${sn(c)}）`}this._studyStart&&this._studyStartLabel&&(l>0?(this._studyStartLabel.textContent=i===null?"开始学习时长":`开始学习时长（${i} 分钟 · ${l} 题）`,this._studyStart.disabled=i===null||e.busy||o!=="ucloud_directory"&&!a):a?(this._studyStartLabel.textContent=i===null?"开始学习时长":`仅挂当前页（${i} 分钟）`,this._studyStart.disabled=i===null||e.busy):(this._studyStartLabel.textContent="开始学习时长",this._studyStart.disabled=!0)),this._studyCurrent&&(this._studyCurrent.hidden=!(a&&l>0));for(let c of this._studyPanel.querySelectorAll('[data-action="scan"], [data-action="scan-unit"], [data-action="study-current"]'))c.disabled=e.busy||c.dataset.action==="study-current"&&i===null}_renderHeader(e){let t=e.error?`${e.status} · ${e.error}`:e.status,n=!!e.error||!!e.status&&e.status!=="就绪";this._statusText&&(this._statusText.textContent=n?t:"",this._statusText.title=n?t:"",this._statusText.hidden=!n),this._statusDot&&(this._statusDot.className="uph-status-dot",this._statusDot.hidden=!n,e.status==="需要检查"?this._statusDot.classList.add("is-error"):e.status==="等待登录"?this._statusDot.classList.add("is-warning"):e.status==="已停止"?this._statusDot.classList.add("is-idle"):(e.busy||e.status.startsWith("正在"))&&this._statusDot.classList.add("is-busy"));let r="";if(this._progressText){let i=e.study;if(e.studyRunning&&i)r=`${sn(i.elapsedMs)}/${sn(i.totalMs)}`;else{let{completed:o,total:a}=e.progress;r=a>0?`${o}/${a}`:e.busy?"处理中":""}this._progressText.textContent=r,this._progressText.hidden=!r}if(this._statusSep&&(this._statusSep.hidden=!(n&&r)),this._brandTitle){let i=String(e.version??"").trim().replace(/^v/i,"");this._versionBadge&&(this._versionBadge.textContent=i?"v"+i:"",this._versionBadge.hidden=!i),this._brandTitle.title=i?`UnipusAI-Helper v${i}`:"UnipusAI-Helper"}}_renderActions(e){let t=this._panel;if(!t||!this._actions)return;let n=`${e.busy}:${e.studyRunning}:${e.pageKind}:${e.tasks.length>0}`;if(this._actionState===n)return;this._actionState=n;let r=la.has(String(e.pageKind??"")),i=r?"quick":e.tasks.length?"batch":"scan",o=r?"batch":"quick";this._setBatchIcon(e.busy),this._batchLabel&&(this._batchLabel.textContent=e.busy?"停止处理":"批量处理勾选");for(let l of this._actions.querySelectorAll("[data-action]")){let u=l.dataset.action,c=e.busy&&u==="batch",d=!e.busy&&u===i;l.disabled=e.busy&&!c,l.classList.toggle("is-danger",c),l.classList.toggle("is-primary",d),l.classList.toggle("is-hero",c||d),l.classList.toggle("is-tinted",!e.busy&&u===o)}let a=!!(e.busy||e.studyRunning);for(let l of t.querySelectorAll('[data-action="stop-running"]'))l.hidden=!a;t.querySelectorAll("[data-select]").forEach(l=>{l.disabled=e.busy})}_visibleTasks(e){let t=this._query.trim().toLowerCase();return e.tasks.filter(n=>{if(e.excludeUngraded&&n.is_scored===!1)return!1;let r=String(n.status??"unknown");return this._statusFilter==="pending"&&r!=="todo"||this._statusFilter==="doing"&&r!=="doing"||this._statusFilter==="done"&&r!=="done"||this._statusFilter==="unknown"&&r!=="unknown"?!1:t?[n.l1_title,n.l2_title,n.display,n.unit_label,n.unit_name,n.section].map(o=>String(o??"").toLowerCase()).join(" ").includes(t):!0})}_renderTasks(e){if(!this._taskList)return;let t=e.tasks.length;this._countLabel&&(t!==this._totalTasks||e.selectedIds.length!==this._selected.size)&&(this._countLabel.textContent=`已选 ${e.selectedIds.length} / 共 ${e.tasks.length}`),this._renderStats(e);let n=this._panel?.querySelector('[data-role="exclude-ungraded"]');n&&(n.checked=e.excludeUngraded);let r=this._visibleTasks(e),i=new Set(e.selectedIds),o=e.operation==="run"?e.activeTaskId:"",a=this._totalTasks<0||!r.length&&t!==this._totalTasks||r.length!==this._visibleRows.length||r.some((l,u)=>{let c=this._visibleRows[u];return l.id!==c.id||l._unit_id!==c._unit_id||l.unit_label!==c.unit_label||l.unit_name!==c.unit_name||l.l1_title!==c.l1_title||l.display!==c.display||l.section!==c.section||l.l2_title!==c.l2_title||l.is_compulsory!==c.is_compulsory||l.is_scored!==c.is_scored});this._totalTasks=t,a&&(this._visibleRows=r.map(l=>({...l})),this._taskRows.clear(),this._unitUpdates=[],this._buildTaskList(this._visibleRows,t>0));for(let[l,u]of r.entries()){let c=String(u.id),d=this._taskRows.get(c),p=this._visibleRows[l];if(u.status!==p.status||u.status_text!==p.status_text||(u.session_score??u.score)!==(p.session_score??p.score)||u.score_abnormal!==p.score_abnormal){let f=d.parentElement;f.classList.remove(`is-${this._rowStatus(p)}`);let g=this._rowStatus(u);f.classList.add(`is-${g}`);let m=this._buildTaskSide(u,g);m.classList.add("is-updated"),f.lastElementChild.replaceWith(m),p.status=u.status,p.status_text=u.status_text,p.session_score=u.session_score,p.score=u.score,p.score_abnormal=u.score_abnormal}let h=i.has(c);(a||h!==this._selected.has(c))&&(d.checked=h,d.parentElement.classList.toggle("is-selected",h)),(a||this._tasksBusy!==e.busy)&&(d.disabled=e.busy),(a||c===o!=(c===this._activeId))&&d.parentElement.classList.toggle("is-active",c===o)}this._activeId=o,this._tasksBusy=e.busy,this._selected=i;for(let l of this._unitUpdates)l(i,o,e.busy)}_buildTaskList(e,t){let n=this._groupByUnit(e),r=this._taskList,i=r.scrollTop;if(r.classList.toggle("is-grouped",!!n),!e.length){r.replaceChildren(this._emptyState(t));return}r.replaceChildren(...n?n.map(o=>this._buildUnitGroup(o)):e.map(o=>this._buildTaskRow(o,!1))),r.scrollTop=i}_groupByUnit(e){if(!e.some(_b))return null;let t=new Map;for(let n of e){let r=Jc(n),i=ed(n.unit_label),o=ed(n.unit_name),a=i&&o&&i!==o?o:"",l=t.get(r);if(l){!l.subtitle&&a&&(l.subtitle=a),l.tasks.push(n);continue}t.set(r,{key:r,title:i||o||"未分组",subtitle:a,tasks:[n]})}return[...t.values()]}_buildUnitGroup(e){let t=this._el("div","uph-unit-group");t.dataset.unitGroup=e.key;let n=this._el("div","uph-unit-header"),r=this._el("input","uph-unit-check");r.type="checkbox",r.dataset.unitCheck=e.key,r.setAttribute("aria-label",`${e.title} 全选`),r.addEventListener("click",f=>f.stopPropagation()),n.appendChild(r);let i=this._el("button","uph-unit-toggle");i.type="button",i.dataset.action="toggle-unit",i.dataset.unitKey=e.key;let o=this._el("span","uph-unit-chevron","›");o.setAttribute("aria-hidden","true");let a=this._el("span","uph-unit-title",e.title);if(a.title=e.title,i.append(o,a),e.subtitle){let f=this._el("span","uph-unit-subtitle",e.subtitle);f.title=e.subtitle,i.appendChild(f)}n.appendChild(i);let l=this._el("span","uph-unit-meta"),u=e.tasks.length;n.appendChild(l),t.appendChild(n);let c=this._el("div","uph-unit-items");c.append(...e.tasks.map(f=>this._buildTaskRow(f,!0))),t.appendChild(c);let d=e.tasks.map(f=>String(f.id)),p=-1,h=-1;return this._unitUpdates.push((f,g,m)=>{let _=d.reduce((y,w)=>y+Number(f.has(w)),0),b=e.tasks.reduce((y,w)=>y+ +(w.status==="done"),0);(_!==p||b!==h)&&(r.checked=_===u,r.indeterminate=_>0&&_<u,l.textContent=_?`已选 ${_}/${u}`:`${b}/${u}`,l.className=`uph-unit-meta ${_?"is-selected":b===u?"is-done":"is-muted"}`,p=_,h=b),r.disabled!==m&&(r.disabled=m);let x=this._collapsedUnits.has(e.key)&&!this._query.trim()&&!d.includes(g);(c.hidden!==x||!i.hasAttribute("aria-expanded"))&&(i.setAttribute("aria-expanded",String(!x)),t.classList.toggle("is-collapsed",x),c.hidden=x)}),t}_rowStatus(e){let t=String(e.status??"unknown");return t==="todo"||t==="doing"||t==="done"?t:"unknown"}_buildTaskRow(e,t){let n=String(e.id),r=this._rowStatus(e),i=this._el("label",`uph-task is-${r}`);i.dataset.taskId=n,!e.is_compulsory&&e.is_scored===!1&&i.classList.add("is-low-priority");let o=this._el("input");o.type="checkbox",o.dataset.taskCheck=n,this._taskRows.set(n,o),i.appendChild(o);let a=this._el("div","uph-task-main"),l=this._el("div","uph-task-head");l.appendChild(this._el("span",`uph-req-badge ${e.is_compulsory?"is-required":"is-elective"}`,e.is_compulsory?"必修":"选修"));let u=gb(e),c=this._el("div","uph-task-title",u);c.title=u,l.appendChild(c),a.appendChild(l);let d=this._el("div","uph-task-meta-row"),p=pb(e);d.appendChild(this._el("span",`uph-task-scoring ${p.className}`,p.text));let h=mb(e,!t);if(h){let f=this._el("div","uph-task-sub",h);f.title=h,d.appendChild(f)}return a.appendChild(d),i.appendChild(a),i.appendChild(this._buildTaskSide(e,r)),i}_buildTaskSide(e,t){let n=this._el("div","uph-task-side"),r=e.session_score??e.score;if(typeof r=="number"&&Number.isFinite(r)){let i=!!e.score_abnormal,o=this._el("span",`uph-task-status ${i?"is-abnormal":"is-score"}`,`${i?"⚠":"✓"} ${r} 分`);return o.title=i?"得分异常（低于目标正确率）":"得分",n.appendChild(o),n}return n.appendChild(this._el("span",`uph-task-status is-${t}`,fb(e,t))),n}_renderStats(e){let t=0,n=0;for(let i of e.tasks){let o=String(i.status??"unknown");o==="done"?n+=1:(o==="todo"||o==="doing")&&(t+=1)}let r={selected:e.selectedIds.length,pending:t,done:n};for(let[i,o]of Object.entries(r)){let a=this._stats.get(i);if(a){if(a.value.textContent!==String(o)){let l=this._el("span","uph-stat-value",String(o));a.value.replaceWith(l),a.value=l}a.tile.classList.toggle("is-empty",o<=0)}}}_emptyState(e){let t=this._el("div","uph-empty");return t.appendChild(this._el("div","uph-empty-title",e?"没有符合条件的任务":"暂无任务")),t.appendChild(this._el("div","uph-empty-hint","点击上方「扫描全部」获取课程目录，或在题目页直接点「处理当前页」")),t}_renderLogs(e){if(!this._logView||!this._jumpToLatest)return;let t=e.logs.filter(c=>this._logFilter==="all"||c.level===this._logFilter),n=this._logView;if(!t.length){this._jumpToLatest.hidden=!0,(!n.firstChild||this._renderedLogs.length)&&n.replaceChildren(this._el("div","uph-empty","暂无日志")),this._renderedLogs=[];return}let r=this._renderedLogs,i=r.findIndex(c=>c.id===t[0].id),o=0;for(;i>=0&&o<t.length&&i+o<r.length;){let c=r[i+o],d=t[o];if(c.id!==d.id||c.level!==d.level||c.time!==d.time||c.message!==d.message)break;o++}if(o===r.length&&o===t.length)return;let a=this._jumpToLatest.hidden,l=n.scrollTop;if(!a&&o&&i>0&&(l-=n.children[i].offsetTop-n.firstElementChild.offsetTop),!o)n.replaceChildren();else{for(let c=0;c<i;c++)n.firstChild.remove();for(;n.childElementCount>o;)n.lastChild.remove()}let u=t.slice(o);n.append(...u.map(c=>this._logLine(c))),this._renderedLogs=r.slice(i,i+o).concat(u.map(c=>({...c}))),n.scrollTop=a?n.scrollHeight:Math.max(0,l)}_logLine(e){let t=this._el("div","uph-log-line");t.dataset.level=e.level,t.appendChild(this._el("span","uph-log-time",e.time||""));let n=this._el("span","uph-log-msg",e.message);return t.appendChild(n),t}_renderApiStatus(e){if(!this._apiStatus)return;this._apiStatus.textContent=e.apiStatus||"未检测",this._apiStatus.className="uph-api-status",e.apiTesting?this._apiStatus.classList.add("is-testing"):e.apiOk?this._apiStatus.classList.add("is-ok"):e.apiFail&&this._apiStatus.classList.add("is-fail");let t=this._apiStatus.parentElement?.querySelector('[data-action="test-api"]');t&&(t.disabled=e.apiTesting)}_fieldValue(e){let t=this._fields.get(e);return t?String(t.value??""):""}_populateSettings(e){this._settingsConfig={...e},this._fillSettings(e)}_fillSettings(e,t=this._fields.keys()){for(let n of t){let r=this._fields.get(n);if(!r)continue;let i=e[n];r.type==="checkbox"?r.checked=!!i:r.value=String(i??"")}this._renderGroupBadges(e),this._syncSpeechFieldVisibility(),this._syncPresetSelections(e)}_matchAiProvider(e){let t=String(e??"").toLowerCase();return ua.find(n=>t.includes(n.match))?.id??"custom"}_syncPresetSelections(e){let t=this._shadow;if(!t)return;let n=t.querySelector('[data-role="ai-preset"]');n&&(n.value=this._matchAiProvider(e.base_url));let r=t.querySelector('[data-role="stt-preset"]');if(r){let o=String(e.stt_base_url??"").toLowerCase();r.value=e.stt_enabled?e.stt_engine==="tencent"?"cloud_tencent":o.includes("api.openai.com")?"cloud_openai":o.includes("api.siliconflow.cn")?"cloud_siliconflow":o.includes("api.groq.com")?"cloud_groq":"":"off"}let i=t.querySelector('[data-role="tts-preset"]');if(i){let o=String(e.tts_base_url??"").toLowerCase();i.value=e.tts_engine==="off"?"off":e.tts_engine==="custom"?"cloud_custom":o.includes("api.openai.com")?"cloud_openai":o.includes("api.siliconflow.cn")?"cloud_siliconflow":""}}_setFieldRowVisible(e,t){let n=this._fields.get(e)?.closest(".uph-field");n&&(n.hidden=!t)}_syncSpeechFieldVisibility(){let e=this._fields.get("stt_engine")?.value??"openai",t=this._fields.get("tts_engine")?.value??"off",n=e==="tencent";for(let o of["stt_base_url","stt_api_key","stt_model"])this._setFieldRowVisible(o,!n);for(let o of["stt_tencent_app_id","stt_tencent_secret_id","stt_tencent_secret_key","stt_tencent_engine_type"])this._setFieldRowVisible(o,n);let r=t==="openai",i=t==="custom";for(let o of["tts_base_url","tts_api_key","tts_model","tts_voice"])this._setFieldRowVisible(o,r);this._setFieldRowVisible("tts_custom_url",i)}_renderGroupBadges(e){if(this._thresholdBadge){let i=Number(e.score_threshold),o=Number(e.video_playback_rate),a=[Number.isFinite(i)?`${i} 分`:"",Number.isFinite(o)?`${o}×`:""].filter(Boolean);this._thresholdBadge.textContent=a.join(" · "),this._thresholdBadge.hidden=!a.length}if(!this._speechBadge)return;let t=!!e.stt_enabled,n=String(e.tts_engine??"off")!=="off",r="STT 关 · TTS 关";t&&n?r="已启用":t?r="仅 STT":n&&(r="仅 TTS"),this._speechBadge.textContent=r,this._speechBadge.hidden=!1,this._speechBadge.classList.toggle("is-on",t||n)}_syncDirtyHint(){this._discardBtn&&(this._discardBtn.hidden=!this._settingsDirty),this._dirtyHint&&(this._dirtyHint.hidden=!this._settingsDirty,this._dirtyHint.classList.toggle("is-dirty",this._settingsDirty))}_openAdvancedGroup(){this._advancedDetails&&(this._advancedDetails.open=!0)}_collectSettings(){let t={...this._snapshot?.config??q};for(let[n,r]of this._fields){let i=r.tagName.toLowerCase(),o=t[n];if(i==="input"){let a=r;if(a.type==="checkbox"){t[n]=a.checked;continue}let l=a.value.trim();a.type==="number"?t[n]=l===""?o:Number(l):t[n]=l;continue}t[n]=r.value}return t}_saveSettings(){let e=this._collectSettings(),t=ca(e);if(t){this._showFormError(t),this._toastMessage(t,"error");return}let n=this._runner.updateConfig(e);if(!n.ok){let r=n.error??"保存配置失败";this._showFormError(r),this._toastMessage(r,"error");return}this._settingsDirty=!1,this._syncDirtyHint(),this._showFormError(""),this._showFormNote("配置已保存并即时生效"),this._populateSettings(this._runner.snapshot().config),this._toastMessage("配置已保存","success")}_resetSettings(){let e=this._runner.updateConfig({...q});if(!e.ok){this._showFormError(e.error??"恢复默认配置失败"),this._toastMessage(e.error??"恢复默认配置失败","error");return}this._settingsDirty=!1,this._syncDirtyHint(),this._populateSettings(this._runner.snapshot().config),this._showFormError(""),this._showFormNote("已恢复默认配置"),this._toastMessage("已恢复默认配置","success")}_applyConfigPatch(e,t){this._fillSettings({...this._collectSettings(),...e},Object.keys(e)),this._showFormError(""),this._showFormNote(t)}_originChanged(e,t){let n=o=>{let a=String(o??"").trim();if(!a)return"";try{return new URL(a).origin.toLowerCase()}catch{return a.toLowerCase()}},r=n(e),i=n(t);return!r||!i||r!==i}_applyAiPreset(e){if(e==="custom"){let i=this._collectSettings();this._matchAiProvider(i.base_url)!=="custom"&&(this._resetModelList(),this._applyConfigPatch({base_url:"",api_key:"",model:""},"已切换为自定义 OpenAI 兼容接口，请填写接口地址、API Key 和模型名"),this._fields.get("base_url")?.focus());return}let t=ua.find(i=>i.id===e);if(!t)return;let n=this._collectSettings(),r={base_url:t.base_url};this._originChanged(n.base_url,t.base_url)&&(r.api_key="",r.model="",this._resetModelList()),this._applyConfigPatch(r,`已填入 ${t.label} 接口地址，请填写 API Key 后点击「拉取模型清单」或手动输入模型名`)}_applySttPreset(e){let n={cloud_tencent:{patch:{stt_enabled:!0,stt_engine:"tencent",stt_tencent_engine_type:"16k_en"},note:"已切换腾讯云 ASR（请填写 AppID / SecretId / SecretKey）"},cloud_siliconflow:{patch:{stt_enabled:!0,stt_engine:"openai",stt_base_url:"https://api.siliconflow.cn/v1",stt_model:"FunAudioLLM/SenseVoiceSmall"},note:"已应用硅基流动 SenseVoice STT（请填写 STT Key）"},cloud_openai:{patch:{stt_enabled:!0,stt_engine:"openai",stt_base_url:"https://api.openai.com/v1",stt_model:"gpt-4o-mini-transcribe"},note:"已应用 OpenAI STT (gpt-4o-mini-transcribe，请填写 STT Key)"},cloud_groq:{patch:{stt_enabled:!0,stt_engine:"openai",stt_base_url:"https://api.groq.com/openai/v1",stt_model:"whisper-large-v3-turbo"},note:"已应用 Groq Whisper STT（请填写 STT Key）"},off:{patch:{stt_enabled:!1},note:"已关闭 STT"}}[e];if(!n)return;let r=this._collectSettings(),i={...n.patch};i.stt_api_key===void 0&&(i.stt_base_url!==void 0&&this._originChanged(r.stt_base_url,i.stt_base_url)||i.stt_engine&&i.stt_engine!==r.stt_engine)&&(i.stt_api_key=""),this._applyConfigPatch(i,n.note)}_applyTtsPreset(e){let n={cloud_openai:{patch:{tts_engine:"openai",tts_base_url:"https://api.openai.com/v1",tts_model:"gpt-4o-mini-tts",tts_voice:"coral"},note:"已应用 OpenAI TTS (gpt-4o-mini-tts，请填写 TTS Key)"},cloud_siliconflow:{patch:{tts_engine:"openai",tts_base_url:"https://api.siliconflow.cn/v1",tts_model:"FunAudioLLM/CosyVoice2-0.5B",tts_voice:"FunAudioLLM/CosyVoice2-0.5B:alex"},note:"已应用硅基流动 CosyVoice TTS（请填写 TTS Key）"},cloud_custom:{patch:{tts_engine:"custom"},note:"已切换自定义 HTTP TTS（兼容阿里云 / 火山引擎网关）"},off:{patch:{tts_engine:"off"},note:"已关闭 TTS"}}[e];if(!n)return;let r=this._collectSettings(),i={...n.patch};i.tts_api_key===void 0&&(i.tts_base_url!==void 0&&this._originChanged(r.tts_base_url,i.tts_base_url)||i.tts_engine&&i.tts_engine!==r.tts_engine)&&(i.tts_api_key=""),this._applyConfigPatch(i,n.note)}_showFormError(e){this._formError&&(this._formError.textContent=String(e??""),this._formError.hidden=!e,e&&this._formNote&&(this._formNote.hidden=!0))}_showFormNote(e){this._formNote&&(this._formNote.textContent=String(e??""),this._formNote.hidden=!e,e&&this._formError&&(this._formError.hidden=!0))}_onClick(e){let t=e.target;if(!t)return;let n=t.closest("[data-tab]");if(n){let u=n.dataset.tab;(u==="tasks"||u==="logs"||u==="settings")&&(this._autoSwitchedToLogs=!1,this._setTab(u));return}let r=t.closest("[data-select]");if(r&&this._snapshot){let u=r.dataset.select;if(u==="all"||u==="required"||u==="pending"||u==="none"){let c=this._visibleTasks(this._snapshot).map(d=>String(d.id));this._runSync(()=>this._runner.selectTasks(u,c))}return}let i=t.closest("[data-work-mode]");if(i){if(this._snapshot?.busy||this._snapshot?.studyRunning||i.disabled)return;let u=i.dataset.workMode;(u==="solve"||u==="study")&&(this._layout.workMode=u,this._saveLayout(),this._render(this._runner.snapshot()));return}let o=t.closest("[data-study-preset]");if(o){let u=Number(o.dataset.studyPreset);Number.isFinite(u)&&u>0&&(this._layout.studyMinutes=Math.min(rs,Math.max(ns,Math.round(u))),this._studyMinutesInput&&(this._studyMinutesInput.value=String(this._layout.studyMinutes)),this._saveLayout(),this._render(this._runner.snapshot()));return}let a=t.closest("[data-action]");if(!a)return;switch(a.dataset.action){case"collapse":this.setCollapsed(!this._layout.collapsed);break;case"hide":this.toggleVisible();break;case"scan":this._runAsync(()=>this._runner.scan(!1));break;case"scan-unit":this._runAsync(()=>this._runner.scan(!0));break;case"toggle-unit":{let u=a.dataset.unitKey??"";if(!u||!this._snapshot)break;this._collapsedUnits.has(u)?this._collapsedUnits.delete(u):this._collapsedUnits.add(u),this._renderTasks(this._snapshot);break}case"quick":this._runAsync(()=>this._runner.quickSolve());break;case"batch":this._snapshot?.busy?this._runSync(()=>this._runner.stop()):this._runAsync(()=>this._runner.startBatch());break;case"stop-running":this._runSync(()=>this._runner.stop());break;case"study-start":{let u=this._snapshot,c=this._runner;if(!u||!c.startStudy)break;let d=this._liveStudyMinutes();if(d===null)break;let p=this._layout.studyMuteMedia;if(u.selectedIds.length>0){let h=[...u.selectedIds];this._runAsync(()=>c.startStudy(d,h,{muteMedia:p}))}else la.has(String(u.pageKind??""))&&this._runAsync(()=>c.startStudy(d,[],{muteMedia:p,currentPageOnly:!0}));break}case"study-current":{let u=this._runner;if(!u.startStudy)break;let c=this._liveStudyMinutes();if(c===null)break;let d=this._layout.studyMuteMedia;this._runAsync(()=>u.startStudy(c,[],{muteMedia:d,currentPageOnly:!0}));break}case"study-resume":this._runner.resumeStudy&&this._runAsync(()=>this._runner.resumeStudy());break;case"study-clear":this._runner.clearStudyPlan?.(),this._render(this._runner.snapshot());break;case"study-pause":{let u=this._snapshot?.study;this._runner.pauseStudy?.(!u?.paused),this._render(this._runner.snapshot());break}case"study-skip":{let u=this._runner;if(!u.skipStudyTask)break;this._runSync(()=>u.skipStudyTask());break}case"study-select-all":{let u=this._snapshot;if(!u)break;let c=u.tasks.map(d=>String(d.id));this._runSync(()=>this._runner.selectTasks("all",c));break}case"copy-logs":this._copyLogs();break;case"export-logs":this._exportLogs();break;case"export-structure":this._exportStructure();break;case"clear-logs":this._runner.clearLogs(),this._render(this._runner.snapshot()),this._toastMessage("日志已清空","success");break;case"discard-config":this._settingsDirty=!1,this._syncDirtyHint(),this._resetModelList(),this._populateSettings(this._runner.snapshot().config),this._showFormError(""),this._showFormNote(""),this._importArea&&(this._importArea.value=""),this._importBox&&(this._importBox.hidden=!0),this._toast?.classList.remove("is-visible");break;case"save-config":this._saveSettings();break;case"export-config":this.exportConfigJson();break;case"import-config":this._importBox&&(this._importBox.hidden=!this._importBox.hidden,this._importBox.hidden||(this._openAdvancedGroup(),this._importArea?.focus()));break;case"apply-import":this._importArea&&this.importConfigFromJson(this._importArea.value);break;case"cancel-import":this._importBox&&(this._importBox.hidden=!0);break;case"reset-config":this._resetSettings();break;case"test-api":this._testApi();break;case"fetch-models":this._fetchModels();break;case"clear-cache":{let u=this._runner.clearAnswerCache();this._toastMessage(u?"答案缓存已清除":"答案缓存未启用",u?"success":"error");break}case"toggle-secret":{let u=a.dataset.target,c=u?this._fields.get(u):null;if(c&&c.tagName.toLowerCase()==="input"){let d=c;d.type=d.type==="password"?"text":"password",a.textContent=d.type==="password"?"显示":"隐藏"}break}default:break}}_onPanelsChange(e){let t=e.target;if(!t||!this._snapshot)return;if(t.dataset.role==="dark-mode"){e.type==="change"&&(this._layout.darkMode=t.checked,this._host?.toggleAttribute("data-dark",this._layout.darkMode),this._saveLayout());return}!this._settingsDirty&&t.closest('[data-panel="settings"]')&&(this._settingsDirty=!0,this._syncDirtyHint());let n=t.dataset.taskCheck;if(n){let o=!!t.checked;this._runSync(()=>this._runner.setSelection([n],o));return}let r=t.dataset.unitCheck;if(r){let o=!!t.checked,a=this._visibleTasks(this._snapshot).filter(l=>Jc(l)===r).map(l=>String(l.id));a.length&&this._runSync(()=>this._runner.setSelection(a,o));return}let i=t.dataset.role;if(!(t.tagName==="SELECT"&&e.type==="input"&&t.closest('[data-panel="settings"]'))){if(i==="task-search"){this._query=t.value,this._renderTasks(this._snapshot);return}if(i==="task-status-filter"){this._statusFilter=t.value,this._renderTasks(this._snapshot);return}if(i==="exclude-ungraded"){let o=!!t.checked;this._runSync(()=>this._runner.setExcludeUngraded(o));return}if(i==="model-list"){t.value&&this._applyConfigPatch({model:t.value},`已选择模型 ${t.value}`);return}if(i==="ai-preset"){this._applyAiPreset(t.value);return}if(i==="stt-preset"){t.value&&this._applySttPreset(t.value);return}if(i==="tts-preset"){t.value&&this._applyTtsPreset(t.value);return}if(t.dataset.field==="stt_engine"||t.dataset.field==="tts_engine"){this._syncSpeechFieldVisibility();return}i==="log-filter"&&(this._logFilter=t.value??"all",this._jumpToLatest&&(this._jumpToLatest.hidden=!0),this._logView?.replaceChildren(),this._renderedLogs=[],this._renderLogs(this._snapshot))}}_setTab(e,t=!0){this._layout.activeTab=e;for(let[n,r]of this._tabButtons){let i=n===e;r.classList.toggle("is-active",i),r.setAttribute("aria-selected",String(i))}for(let[n,r]of this._tabPanels)r.hidden=n!==e;t&&this._snapshot&&(e==="logs"&&this._renderLogs(this._snapshot),e==="tasks"&&this._renderTasks(this._snapshot)),t&&this._saveLayout()}async _runAsync(e){try{let t=await e();t&&!t.ok&&t.error&&this._toastMessage(t.error,"error")}catch(t){this._toastMessage(Lt(t),"error")}this._render(this._runner.snapshot())}_runSync(e){try{let t=e();t&&!t.ok&&t.error&&this._toastMessage(t.error,"error")}catch(t){this._toastMessage(Lt(t),"error")}this._render(this._runner.snapshot())}async _testApi(){this._apiStatus&&(this._apiStatus.textContent="检测中…",this._apiStatus.className="uph-api-status is-testing");let e=this._panel?.querySelector('[data-action="test-api"]');e&&(e.disabled=!0);try{let t=await this._runner.testApiConnection();this._renderApiStatus(this._runner.snapshot()),t.apiOk?this._toastMessage(t.apiStatus||"接口正常","success"):t.apiFail?this._toastMessage(t.apiStatus||"接口异常","error"):this._toastMessage(t.apiStatus||"未配置 API","error")}catch(t){this._toastMessage(Lt(t),"error")}finally{e&&(e.disabled=!1),this._renderApiStatus(this._runner.snapshot())}}async _fetchModels(){let e=this._panel?.querySelector('[data-action="fetch-models"]'),t=this._fieldValue("base_url").trim();if(!t){this._toastMessage("请先填写接口地址","error");return}let n=e?.textContent??"拉取模型清单";e&&(e.disabled=!0,e.textContent="拉取中…");try{let r=await this._runner.fetchApiModels?.({base_url:t,api_key:this._fieldValue("api_key")});if(!r){this._resetModelList(),this._toastMessage("当前版本不支持拉取模型清单","error");return}if(r.ok&&r.models.length){this._fillModelList(r.models),this._toastMessage(`已拉取 ${r.models.length} 个模型，请从下拉列表选择`,"success");return}this._resetModelList(),this._toastMessage(r.status||"拉取模型清单失败","error")}catch(r){this._resetModelList(),this._toastMessage(Lt(r),"error")}finally{e&&(e.disabled=!1,e.textContent=n)}}_fillModelList(e){let t=this._modelList;if(!t)return;t.textContent="";let n=this._el("option",void 0,`选择已拉取的模型（共 ${e.length} 个）...`);n.value="",t.appendChild(n);for(let i of e){let o=this._el("option",void 0,i);o.value=i,t.appendChild(o)}let r=this._fieldValue("model");t.value=e.includes(r)?r:"",t.hidden=!1,this._modelListRow&&(this._modelListRow.hidden=!1)}_resetModelList(){let e=this._modelList;e&&(e.textContent="",e.hidden=!0),this._modelListRow&&(this._modelListRow.hidden=!0)}async _copyLogs(){if(!this._snapshot)return;let e=this._snapshot.logs.filter(n=>this._logFilter==="all"||n.level===this._logFilter),t=e.map(n=>`${n.time} ${n.message}`).join(`
`);try{let n=this._win?.navigator?.clipboard;if(!n||typeof n.writeText!="function")throw new Error("当前环境不支持剪贴板");await n.writeText(t),this._toastMessage(`已复制 ${e.length} 条日志`,"success")}catch{this._toastMessage("复制失败，请手动选择日志文本","error")}}_exportLogs(){if(!this._snapshot)return;let e=this._snapshot.logs;if(!e.length){this._toastMessage("暂无可导出的日志","error");return}let t=this._stampDate(),n=e.map(i=>`[${i.date||t} ${i.time}] [${String(i.level).toUpperCase()}] ${i.message}`).join(`
`);if(!this._downloadFile(`${n}
`,`unipus-logs-${this._stampCompact()}.txt`,"text/plain;charset=utf-8")){this._toastMessage("导出失败，请手动选择日志文本","error");return}this._toastMessage(`已导出 ${e.length} 条日志`,"success")}async _exportStructure(){let e=this._runner.exportPageStructure;if(typeof e!="function"){this._toastMessage("当前运行器不支持导出页面结构","error");return}try{let t=await e.call(this._runner);if(!t){this._toastMessage("页面结构快照为空","error");return}let n=JSON.stringify(t,null,2);if(!this._downloadFile(n,`unipus-page-structure-${this._stampCompact()}.json`,"application/json;charset=utf-8")){this._toastMessage("导出失败：当前环境不支持文件下载","error");return}this._toastMessage("已导出页面结构快照","success")}catch(t){this._toastMessage(`导出页面结构失败：${Lt(t)}`,"error")}}_stampDate(e=new Date){let t=n=>String(n).padStart(2,"0");return`${e.getFullYear()}-${t(e.getMonth()+1)}-${t(e.getDate())}`}_stampCompact(e=new Date){let t=i=>String(i).padStart(2,"0"),n=`${e.getFullYear()}${t(e.getMonth()+1)}${t(e.getDate())}`,r=`${t(e.getHours())}${t(e.getMinutes())}${t(e.getSeconds())}`;return`${n}-${r}`}_downloadFile(e,t,n){try{let r=this._win?.URL??(typeof URL<"u"?URL:null),i=this._win?.Blob??(typeof Blob<"u"?Blob:null);if(!r||typeof r.createObjectURL!="function"||!i)return!1;let o=this._doc;if(!o)return!1;let a=new i([e],{type:n}),l=r.createObjectURL(a),u=o.createElement("a");return u.href=l,u.download=t,o.body?.appendChild(u),u.click(),u.remove(),r.revokeObjectURL(l),!0}catch{return!1}}_loadLayout(){let e=this._defaultPosition(),t=Ze(this._storageKey,null),n=null;if(Xc(t))n=t;else if(typeof t=="string")try{let c=JSON.parse(t);n=Xc(c)?c:null}catch{n=null}let r=(c,d)=>typeof c=="number"&&Number.isFinite(c)?c:d,i=n?.activeTab,o=i==="logs"||i==="settings"||i==="tasks"?i:"tasks",a=n?.workMode==="study"?"study":"solve",l=r(n?.studyMinutes,nb),u=Math.min(rs,Math.max(ns,Math.round(l)));return{x:r(n?.x,e.x),y:r(n?.y,e.y),collapsed:n?.collapsed===!0,hidden:n?.hidden===!0,darkMode:n?.darkMode===!0,activeTab:o,workMode:a,studyMinutes:u,studyMuteMedia:n?.studyMuteMedia!==!1}}_saveLayout(){Xe(this._storageKey,{x:Math.round(this._layout.x),y:Math.round(this._layout.y),collapsed:this._layout.collapsed,hidden:this._layout.hidden,darkMode:this._layout.darkMode,activeTab:this._layout.activeTab,workMode:this._layout.workMode,studyMinutes:this._layout.studyMinutes,studyMuteMedia:this._layout.studyMuteMedia})}_defaultPosition(){let e=this._win?.innerWidth||1024,t=this._win?.innerHeight||768,n=Math.max(Kc,Zc),r=Yc;return{x:Math.max(8,e-n-12),y:Math.max(8,Math.min(72,t-r-12))}}_applyVisibility(){this._host&&(this._host.style.display=this._layout.hidden?"none":"")}_applyPosition(){this._host&&(this._host.style.left=`${Math.round(this._layout.x)}px`,this._host.style.top=`${Math.round(this._layout.y)}px`)}_collapseVisual(){this._panel&&(this._panel.classList.toggle("is-collapsed",this._layout.collapsed),this._collapseBtn&&(this._collapseBtn.textContent=this._layout.collapsed?"+":"−",this._collapseBtn.title=this._layout.collapsed?"展开":"折叠",this._collapseBtn.setAttribute("aria-label",this._layout.collapsed?"展开工作台":"折叠工作台")),this._hideBtn&&(this._hideBtn.hidden=this._layout.collapsed),this._clampPosition())}_measure(){let e=!!this._layout?.collapsed,t=this._host?.getBoundingClientRect(),n=Math.max(Number(t?.width)||0,e?Zc:Kc),r=Math.max(Number(t?.height)||0,e?ab:Yc);return{width:Math.max(1,Math.round(n)),height:Math.max(1,Math.round(r))}}_clampPosition(e=this._measure()){let{width:t,height:n}=e,r=this._win?.innerWidth||this._doc?.documentElement?.clientWidth||1024,i=this._win?.innerHeight||this._doc?.documentElement?.clientHeight||768,o=Math.max(8,r-t-12),a=Math.max(8,i-n-12);this._layout.x=Math.min(Math.max(8,this._layout.x),o),this._layout.y=Math.min(Math.max(8,this._layout.y),a),this._dragCleanup||this._applyPosition()}_onResize=()=>{this._clampPosition(),this._saveLayout()};_attachDrag(){let e=this._panel,t=e?.querySelector('[data-role="drag-handle"]'),n=this._win;if(!e||!t||!n)return;let r=i=>{if(i.target?.closest("button, input, select, textarea, a")||this._dragCleanup)return;let a=this._measure(),l=i,u=Number(l.clientX)||0,c=Number(l.clientY)||0,d=this._layout.x,p=this._layout.y,h=!1,f=0,g=()=>{f=0,this._host&&(this._host.style.transform=`translate3d(${this._layout.x-d}px, ${this._layout.y-p}px, 0)`)},m=x=>{let y=x,w=(Number(y.clientX)||0)-u,v=(Number(y.clientY)||0)-c;!h&&Math.abs(w)+Math.abs(v)<3||(h=!0,this._layout.x=d+w,this._layout.y=p+v,this._clampPosition(a),f||(f=n.requestAnimationFrame(g)),y.preventDefault?.())},_=()=>{n.removeEventListener("pointermove",m),n.removeEventListener("pointerup",b),n.removeEventListener("pointercancel",b),f&&n.cancelAnimationFrame(f),this._dragCleanup=null,h&&(this._host?.style.removeProperty("transform"),this._applyPosition(),this._saveLayout())},b=()=>{_()};n.addEventListener("pointermove",m),n.addEventListener("pointerup",b),n.addEventListener("pointercancel",b),this._dragCleanup=_,l.preventDefault?.()};t.addEventListener("pointerdown",r)}_toastMessage(e,t="success"){this._toast&&(this._toast.textContent=String(e??""),this._toast.className=`uph-toast is-visible${t==="error"?" is-error":" is-success"}`,this._toastTimer!==null&&clearTimeout(this._toastTimer),this._toastTimer=setTimeout(()=>{this._toast&&(this._toast.className="uph-toast"),this._toastTimer=null},2400))}_downloadJson(e){this._downloadFile(e,"unipus-ai-helper-config.json","application/json;charset=utf-8")}refresh(){this._mounted&&this._render(this._runner.snapshot())}};var ss=(()=>{try{return"0.2.0"}catch{return"0.2.0"}})();Za(Pe());function rd(s){try{return s?.document??(typeof document<"u"?document:null)}catch{return null}}function td(s,e){let t=Object.freeze(e);try{Object.defineProperty(s,"__unipusHelper",{configurable:!0,enumerable:!1,get:()=>t})}catch{s.__unipusHelper=t}}function nd(){let s=Pe(),e=rd(s);if(!s||!e||s.__unipusHelperInitialized)return;s.__unipusHelperInitialized=!0;let t=fr(),n=null;try{n=Ca(s,t.token_full)}catch{n=null}let r=!0;try{r=s.self===s.top}catch{r=!1}if(!r){let u=Wc(s,e,{config:t});u.logger.info(`UnipusAI-Helper v${ss} 子页面执行器已就绪（${u.pageKind}）`),td(s,{version:ss,mode:"iframe",worker:u,logs:()=>u.logger.entries}),s.addEventListener("pagehide",()=>{u.dispose()},{once:!0});return}let i=new mi({win:s,doc:e,config:t,version:ss}),o=new bi({runner:i,win:s,doc:e});o.registerMenuCommands();let a=zc(s,i);n?.jwt||i.setStatus("等待登录");let l=`UnipusAI-Helper v${ss} 工作台已就绪`;i.logger.entries.some(u=>u.message===l)||i.logger.info(l),i.onPageReady(),td(s,{version:ss,mode:"top",runner:i,ui:o,snapshot:()=>i.snapshot(),logs:()=>i.logger.entries}),s.addEventListener("pagehide",()=>{a.dispose(),o.destroy(),i.dispose()},{once:!0})}function bb(){let s=Pe(),e=rd(s);e&&(e.readyState==="loading"?e.addEventListener("DOMContentLoaded",()=>nd(),{once:!0}):nd())}bb();})();

/* ===== 补丁：剥离写进 textarea/input 的 HTML 标签 ===== */
(function () {
  if (window.__unipusPlainTextFixer) return;
  window.__unipusPlainTextFixer = true;

  var TAG_RE = /<\/?(?:p|br|div|span|strong|em|b|i|u|ul|ol|li|h[1-6])\b[^>]*>/i;

  function stripTags(s) {
    return String(s)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function fixOne(el) {
    var v = el.value;
    if (!v || !TAG_RE.test(v)) return;
    var clean = stripTags(v);
    if (!clean) return;
    var proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    try {
      var desc = Object.getOwnPropertyDescriptor(proto, "value");
      if (desc && desc.set) desc.set.call(el, clean);
      else el.value = clean;
    } catch (e) {
      try { el.value = clean; } catch (e2) { return; }
    }
    // React 受控组件：把旧值塞进 tracker，让框架认为值变了
    if (el._valueTracker && typeof el._valueTracker.setValue === "function") {
      try { el._valueTracker.setValue(v); } catch (e) {}
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    console.log("[U校园·补丁] 已剥离答案中的 HTML 标签（" + v.length + " -> " + clean.length + " 字符）");
  }

  function sweep() {
    var list = document.querySelectorAll('textarea, input[type="text"]');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.readOnly || el.disabled) continue;
      if (!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)) continue;
      fixOne(el);
    }
  }

  setInterval(sweep, 800);
  document.addEventListener("DOMContentLoaded", sweep, { once: true });
  console.log("[U校园·补丁] 纯文本修正器已装载");
})();

/* ===== 诊断器：列出页面所有可见输入控件与题干容器 ===== */
(function () {
  if (window.__unipusDiag) return;
  window.__unipusDiag = function () {
    var pathOf = function (el, n) {
      var o = [], c = el;
      for (var k = 0; k < n && c; k++) {
        o.unshift(c.tagName.toLowerCase() + (c.className ? "." + String(c.className).split(/\s+/).slice(0, 2).join(".") : "") + (c.id ? "#" + c.id : ""));
        c = c.parentElement;
      }
      return o.join(" > ");
    };
    var rows = [];
    var sel = 'textarea, input:not([type=hidden]), [contenteditable="true"], [contenteditable=""]';
    document.querySelectorAll(sel).forEach(function (el, i) {
      var box = el.getBoundingClientRect();
      rows.push({
        i: i,
        tag: el.tagName,
        type: el.getAttribute("type"),
        cls: String(el.className || "").slice(0, 60),
        id: el.id || "",
        ce: el.getAttribute("contenteditable"),
        vis: !!(el.offsetWidth || el.offsetHeight),
        box: [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)],
        val: String(el.value != null ? el.value : el.innerText || "").slice(0, 40),
        path: pathOf(el, 4),
        nearText: String((el.closest("[class*=question],[class*=Question],li,tr,div") || {}).innerText || "").replace(/\s+/g, " ").slice(0, 90),
      });
    });
    console.log("[U校园·诊断] 可见/全部输入控件 " + rows.length + " 个");
    rows.forEach(function (r) {
      console.log("[U校园·诊断] #" + r.i + " " + r.tag + (r.type ? "[" + r.type + "]" : "") +
        (r.ce !== null ? "[ce=" + r.ce + "]" : "") + " vis=" + r.vis +
        " cls=" + r.cls + " path=" + r.path + " | val=" + JSON.stringify(r.val) + " | near=" + JSON.stringify(r.nearText));
    });
    // 顺带报告题干容器候选
    var qc = document.querySelectorAll('[class*="question"],[class*="Question"],[class*="TiMu"],[class*="item"]');
    console.log("[U校园·诊断] 疑似题目容器 " + qc.length + " 个，前 6 个 class: " +
      Array.prototype.slice.call(qc, 0, 6).map(function (e) { return String(e.className).slice(0, 40); }).join(" || "));
    return rows;
  };
  try {
    window.GM_registerMenuCommand && window.GM_registerMenuCommand("诊断：列出输入框", function () { window.__unipusDiag(); });
  } catch (e) {}
  console.log("[U校园·诊断] 已就绪：控制台 __unipusDiag() 或面板菜单「诊断：列出输入框」");
})();

/* ===== fill-blank adapter ===== */
/* ============================================================
 * U校园 填空题适配器（fill-blank-reply）
 *
 * 真实 DOM（2026-12 实测）：
 *   <div class="question-common-abs-question-container">
 *     <div class="question-wrap"> …题干 / 表格… </div>
 *     <div class="question-common-abs-reply">
 *       <div class="question-common-abs-scoop comp-scoop-reply fill-blank-reply">
 *         <span class="scoop-input-wrapper">
 *           <div class="comp-abs-input input-user-answer"><input></div>
 *
 * 上游脚本盯的是 .question-inputbox / textarea / contenteditable，
 * 这套 .fill-blank-reply 里的裸 <input>（无 type）它没覆盖，于是"识别不了填哪里"。
 * 实测：往这些 input 写值可以保留（React 受控但原生 setter + input 事件生效）。
 * ============================================================ */
(function () {
  if (window.__unipusBlankAdapter) return;
  window.__unipusBlankAdapter = true;

  var TAG = "[U校园·填空适配]";
  var running = false;

  function log(m) { console.log(TAG + " " + m); }

  function cfg() {
    try { return window.GM_getValue ? (window.GM_getValue("unipus.config.v1", {}) || {}) : {}; } catch (e) { return {}; }
  }
  function chatUrl() {
    var c = cfg();
    var b = String(c.base_url || "").replace(/\/+$/, "");
    if (!b) return "";
    return /\/chat\/completions$/i.test(b) ? b : b + "/chat/completions";
  }
  function ready() {
    var c = cfg();
    return !!(String(c.api_key || "").trim() && String(c.model || "").trim() && chatUrl());
  }

  async function ask(prompt) {
    var c = cfg();
    var key = String(c.api_key || "").trim();
    var url = chatUrl();
    if (!key || !url) throw new Error("AI 未配置（base_url / api_key / model 三者都要有）");
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 90000);
    try {
      var r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
        body: JSON.stringify({
          model: c.model,
          messages: [
            { role: "system", content: "你是英语课程答题助手。只输出答案本身，多个空用 | 分隔，不要解释、不要编号。" },
            { role: "user", content: prompt },
          ],
          stream: false, max_tokens: 900, temperature: 0.1,
        }),
        signal: ctrl.signal,
      });
      var txt = await r.text();
      if (!r.ok) throw new Error("HTTP " + r.status + " " + txt.slice(0, 120));
      return JSON.parse(txt).choices[0].message.content.trim();
    } finally { clearTimeout(timer); }
  }

  function setVal(el, v) {
    var old = el.value;
    try {
      var proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var d = Object.getOwnPropertyDescriptor(proto, "value");
      if (d && d.set) d.set.call(el, v); else el.value = v;
    } catch (e) { try { el.value = v; } catch (e2) { return false; } }
    if (el._valueTracker && el._valueTracker.setValue) { try { el._valueTracker.setValue(old); } catch (e) {} }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
    return el.value === v;
  }

  function blocks() {
    var out = [];
    var replies = document.querySelectorAll(".fill-blank-reply");
    for (var i = 0; i < replies.length; i++) {
      var reply = replies[i];
      var inputs = Array.prototype.filter.call(
        reply.querySelectorAll('input:not([type=hidden]), textarea, [contenteditable="true"]'),
        function (el) { return el.offsetWidth || el.offsetHeight || el.getClientRects().length; }
      );
      if (!inputs.length) continue;
      var root = reply.closest(".question-common-abs-question-container") || reply.closest(".question-wrap") || reply.parentElement;
      var qtext = String((root && root.innerText) || "").replace(/\s+/g, " ").trim();
      out.push({ reply: reply, root: root, inputs: inputs, qtext: qtext });
    }
    return out;
  }

  // 量表题（1..7 打分）题干里带 "1 = Strongly disagree"，此时要求输出数字
  function isScale(qtext) {
    return /\b1\s*=\s*(Strongly|Not|Very)\b/i.test(qtext) || /\bscale\b/i.test(qtext);
  }

  function buildPrompt(b, idx, total) {
    var n = b.inputs.length;
    var lines = ["题目（第 " + (idx + 1) + "/" + total + " 组）：", b.qtext.slice(0, 1200), ""];
    if (isScale(b.qtext)) {
      lines.push("这是评分量表题，共 " + n + " 条陈述，每条从选项里选一个分值。");
      lines.push("请对每条给出一个数字分值，按陈述顺序用 | 分隔，共 " + n + " 个。");
    } else {
      lines.push("这题有 " + n + " 个空，请按顺序给出 " + n + " 个答案，用 | 分隔。");
      lines.push("如果是选词/短语填空，只输出要填的词或短语本身。");
    }
    return lines.join("\n");
  }

  function splitAns(ans, n) {
    var parts = String(ans || "").split(/[|｜]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length === 1 && n > 1) {
      var alt = String(ans).split(/[、,，;；\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (alt.length >= n) parts = alt;
    }
    if (isScaleFromParts(parts)) {
      var nums = String(ans).match(/\b[1-7]\b/g);
      if (nums && nums.length >= n) parts = nums;
    }
    return parts;
  }
  function isScaleFromParts(parts) {
    return parts.length && parts.every(function (p) { return /^[1-7]$/.test(p); });
  }

  async function run(force) {
    if (running) return { skipped: "running" };
    running = true;
    try {
      var list = blocks();
      if (!list.length) { log("本页没有 .fill-blank-reply 填空块"); return { blocks: 0 }; }
      if (!ready()) { log("AI 未配置，先在工作台设置里填 base_url / api_key / model"); return { error: "no-ai" }; }

      log("发现 " + list.length + " 个填空块，共 " + list.reduce(function (a, b) { return a + b.inputs.length; }, 0) + " 空");
      var ok = 0, fail = 0;
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        // force=false 时跳过已填过的组
        var filled = b.inputs.filter(function (el) { return String(el.value || "").trim(); }).length;
        if (!force && filled === b.inputs.length) { log("第 " + (i + 1) + " 组已填满，跳过"); continue; }
        try {
          var ans = await ask(buildPrompt(b, i, list.length));
          var parts = splitAns(ans, b.inputs.length);
          var wrote = 0;
          for (var k = 0; k < b.inputs.length; k++) {
            var v = parts[k] != null ? parts[k] : (parts[0] || "");
            if (!v) continue;
            if (setVal(b.inputs[k], v)) wrote++;
          }
          if (wrote) { ok++; log("第 " + (i + 1) + " 组填入 " + wrote + "/" + b.inputs.length + " 空 -> " + parts.slice(0, b.inputs.length).join(" | ")); }
          else { fail++; log("第 " + (i + 1) + " 组写入 0 空（AI 返回：" + String(ans).slice(0, 60) + "）"); }
        } catch (e) {
          fail++;
          log("第 " + (i + 1) + " 组失败：" + String(e.message || e).slice(0, 100));
        }
      }
      log("完成：成功 " + ok + " 组，失败 " + fail + " 组");
      return { ok: ok, fail: fail };
    } finally { running = false; }
  }

  window.__unipusFillBlank = function () { return run(true); };
  try {
    window.GM_registerMenuCommand && window.GM_registerMenuCommand("填空：填充当前页", function () { run(true); });
  } catch (e) {}

  // 自动：页面出现未填的填空块时，等 3 秒自动跑一次（只跑一次，避免和上游抢）
  var autoDone = false;
  setTimeout(function () {
    if (autoDone) return;
    var list = blocks();
    if (!list.length) return;
    var need = list.some(function (b) { return b.inputs.some(function (el) { return !String(el.value || "").trim(); }); });
    if (need) { autoDone = true; log("检测到未填写的填空块，自动处理"); run(false); }
  }, 3000);
  console.log(TAG + " 已就绪：__unipusFillBlank() 或面板菜单「填空：填充当前页」");
})();
/* ===== auto flow ===== */
/* ============================================================
 * U校园 自动连做（一键批量）
 *
 * 上游工作台其实已经内置了「扫描全部 → 一键全选 → 批量处理勾选」的批量能力，
 * 做完一题会自动切下一个任务；只是要手动点三下。这里把它包成一条命令：
 *   控制台 __unipusAutoFlow()  或  面板菜单「连做：扫描全部并批量处理」
 *
 * 面板在 #unipus-ai-helper-host 的 shadowRoot 里，所有按钮都要从 shadowRoot 取。
 * ============================================================ */
(function () {
  if (window.__unipusAutoFlowReady) return;
  window.__unipusAutoFlowReady = true;

  var TAG = "[U校园·连做]";
  var HOST_ID = "unipus-ai-helper-host";
  var running = false;

  function log(m) { console.log(TAG + " " + m); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function shadow() {
    var h = document.getElementById(HOST_ID);
    return h && h.shadowRoot ? h.shadowRoot : null;
  }

  function findBtn(pattern) {
    var s = shadow();
    if (!s) return null;
    var re = new RegExp(pattern);
    return Array.prototype.find.call(s.querySelectorAll("button"), function (b) {
      return re.test(String((b.innerText || "").trim()));
    }) || null;
  }

  function click(pattern, label) {
    var b = findBtn(pattern);
    if (!b) { log("没找到按钮「" + label + "」"); return false; }
    b.click();
    log("已点击「" + label + "」");
    return true;
  }

  // 只勾未完成任务：label.uph-task 里 class 带 is-todo/is-doing 的是未完成，
  // is-done/is-finish/is-complete 或文本含「已完成」的是已完成
  function checkUndone() {
    var s = shadow();
    if (!s) return { checked: 0, skippedDone: 0 };
    var rows = s.querySelectorAll("label.uph-task, [class*='uph-task']");
    var checked = 0, skippedDone = 0;
    Array.prototype.forEach.call(rows, function (row) {
      var cb = row.querySelector('input[type="checkbox"]');
      if (!cb) return;
      var cls = String(row.className || "");
      var txt = String(row.innerText || "");
      var done = /is-done|is-finished|is-complete|is-passed/i.test(cls) || /已完成/.test(txt);
      if (done) {
        if (cb.checked) { cb.click(); }
        skippedDone++;
        return;
      }
      if (!cb.checked) { cb.click(); }
      checked++;
    });
    return { checked: checked, skippedDone: skippedDone };
  }

  function stats() {
    var s = shadow();
    if (!s) return null;
    var boxes = Array.prototype.slice.call(s.querySelectorAll('input[type="checkbox"]'));
    return { total: boxes.length, checked: boxes.filter(function (b) { return b.checked; }).length };
  }

  async function run(opts) {
    opts = opts || {};
    if (running) { log("已经在跑了"); return { skipped: true }; }
    running = true;
    try {
      if (!shadow()) { log("面板还没出来：先点开工作台（或刷新页面）"); return { err: "no-panel" }; }

      log("第 1 步：扫描全部任务");
      if (!click("扫描全部", "扫描全部")) return { err: "no-scan" };
      for (var i = 0; i < 10; i++) {
        await sleep(1000);
        var st = stats();
        if (st && st.total > 0) { log("扫描到 " + st.total + " 个任务"); break; }
      }

      // 第 2 步：勾选策略
      //  a) 用户已经手动勾过 → 尊重他的选择，不再动复选框
      //  b) 没勾过 → 只勾「未完成」的任务，已完成的绝对不碰（避免重做）
      var st2 = stats();
      var preChecked = st2 ? st2.checked : 0;
      var preTotal = st2 ? st2.total : 0;

      if (preChecked > 0 && preChecked < preTotal) {
        log("第 2 步：检测到你已手动勾选 " + preChecked + "/" + preTotal + " 个，按你的选择批量处理");
      } else {
        log("第 2 步：按状态勾选未完成任务（跳过已完成）");
        var marked = checkUndone();
        log("已勾选未完成 " + marked.checked + " 个，取消勾选已完成 " + marked.skippedDone + " 个");
        st2 = stats();
      }

      log("第 3 步：批量处理勾选（之后由工作台自动切下一题）");
      if (!click("批量处理勾选", "批量处理勾选")) return { err: "no-batch" };

      await sleep(2500);
      log("已启动。工作台会按顺序处理，做完一题自动跳下一个；随时可以点「停止处理」");
      return { ok: true, tasks: st2 ? st2.total : null };
    } finally {
      running = false;
    }
  }

  window.__unipusAutoFlow = function () { return run(); };
  try {
    window.GM_registerMenuCommand && window.GM_registerMenuCommand("连做：扫描全部并批量处理", function () { run(); });
  } catch (e) {}

  console.log(TAG + " 已就绪：__unipusAutoFlow() 或面板菜单「连做：扫描全部并批量处理」");
})();
/* ------------------------------------------------------------
 * 内容页自驱 v2（可跳过）
 *
 * ucontent 是新标签页，和 uai 没有父子关系，上游的 postMessage(parent)
 * 批量通道在这里断掉 —— 表现就是「批量勾选后跳到题目页就不管用了」。
 * 所以内容页自己驱动：检测新任务 -> 点「处理当前页」-> 完成页点「继续学习」。
 *
 * v2 补掉的两个死等点（2026-12-15 实测）：
 *  1) 写作/翻译题走 Iwrite 评测，点「提交」会弹「本单元仅记录第一次作答的得分，
 *     确定提交吗？」，没人点「确定」-> 一直 评测中 -> 永不前进。
 *     现每轮先扫这个 ant-modal，自动点「确定」。
 *  2) 前端轮询 grade/content 拿到 GradeStatus:0 就不再变化（服务端评测不返回），
 *     spinner 永远转。旧逻辑 `if (isEvaluating()) return;` 直接死等。
 *     现给硬超时（默认 90s），超时后点左侧目录的下一个节点，直接跳过本题。
 *
 * 可调：__unipusSetStuckMs(60000)  或 localStorage['unipus:autoflow.v2']
 * 手动：__unipusSkipTask() 立即跳过当前题
 * ------------------------------------------------------------ */
(function () {
  if (!/ucontent\.unipus\.cn$/i.test(location.hostname)) return;
  if (window.__unipusContentDriver) return;
  window.__unipusContentDriver = true;

  var TAG2 = "[U校园·内容页自驱]";

  /* ---------- 可调参数 ---------- */
  var DEF = {
    stuckMs: 15000,      // 评测中超过这么久 -> 重新点提交；再不行就跳过本题
    submitRetries: 2,    // 卡住时最多补点几次「提交」
    minGapMs: 9000,      // 两次「处理当前页」的最小间隔
    maxAttempts: 2,      // 同一任务最多处理几次
    navWaitMs: 6000,     // 点目录跳转后等页面切换的时间
    evalSubmitAfterMs: 20000 // 评测中多久后补点提交
  };
  var C = (function () {
    var d = {}, k;
    for (k in DEF) d[k] = DEF[k];
    try {
      var raw = localStorage.getItem("unipus:autoflow.v2");
      if (raw) {
        var o = JSON.parse(raw) || {};
        for (k in o) if (o[k] != null && o[k] !== "") d[k] = Number(o[k]) || d[k];
      }
    } catch (e) {}
    return d;
  })();
  window.__unipusAutoFlowCfg = C;
  window.__unipusSetStuckMs = function (ms) {
    C.stuckMs = Math.max(15000, Number(ms) || DEF.stuckMs);
    try { localStorage.setItem("unipus:autoflow.v2", JSON.stringify(C)); } catch (e) {}
    log2("评测卡死阈值 = " + Math.round(C.stuckMs / 1000) + "s");
    return C.stuckMs;
  };

  function log2(m) { console.log(TAG2 + " " + m); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function vis(e) { return !!(e && (e.offsetWidth || e.offsetHeight || e.getClientRects().length)); }
  function txt(e) { return String((e && e.innerText) || "").replace(/\s+/g, " ").trim(); }
  function shadow2() {
    var h = document.getElementById("unipus-ai-helper-host");
    return h && h.shadowRoot ? h.shadowRoot : null;
  }

  /* ---------- 状态 ---------- */
  var handledTask = "";     // 已处理过的任务标识（面包屑），同一任务只处理一次
  var attempts = {};        // taskKey -> 处理次数
  var lastRun = 0, lastNext = 0, lastSkip = 0, lastSubmit = 0, lastModal = 0, navAt = 0;
  var evalSince = 0, retries = 0;
  var skipped = {};         // taskKey -> 跳过原因（同一任务只跳一次，避免反复刷）

  /* ---------- 面板按钮 ---------- */
  function panelBtn(re) {
    var s = shadow2();
    if (!s) return null;
    return Array.prototype.find.call(s.querySelectorAll("button"), function (b) {
      return re.test(txt(b));
    }) || null;
  }
  function processBtn() { return panelBtn(/处理当前页/); }

  /* ---------- 页面上的按钮 ---------- */
  function pageSubmitBtn() {
    var list = document.querySelectorAll("a.btn, button, a[class*='btn']");
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!vis(e)) continue;
      if (/提\s*交|交\s*卷/.test(txt(e))) return e;
    }
    return null;
  }
  function nextBtn() {
    var list = document.querySelectorAll("a.btn, a[class*='btn'], button, [role='button']");
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!vis(e)) continue;
      if (/^(继续学习|下一题|下一个|下一节)$/.test(txt(e))) return e;
    }
    return null;
  }

  /* ---------- 提交确认弹窗：真正卡死一切的那一步 ---------- */
  function confirmModal() {
    var now = Date.now();
    if (now - lastModal < 3000) return false;
    var modals = document.querySelectorAll(".ant-modal, .ant-modal-confirm, [role='dialog']");
    for (var i = 0; i < modals.length; i++) {
      var m = modals[i];
      if (!vis(m)) continue;
      var body = txt(m);
      if (!/确定提交|仅记录第一次|提交吗|确认提交/.test(body)) continue;
      var btns = m.querySelectorAll("button, .ant-btn, a");
      for (var j = 0; j < btns.length; j++) {
        if (!vis(btns[j])) continue;
        if (/^确\s*定$|^确\s*认$|^好$/.test(txt(btns[j]))) {
          lastModal = now;
          btns[j].click();
          log2("已点「确定」确认提交弹窗");
          return true;
        }
      }
    }
    return false;
  }

  /* ---------- 状态判断 ---------- */
  function isEvaluating() {
    var spins = document.querySelectorAll(".ant-spin-spinning, [class*='ant-spin']");
    for (var i = 0; i < spins.length; i++) {
      if (!vis(spins[i])) continue;
      if (/评测中|提交中|保存中/.test(txt(spins[i]))) return true;
    }
    return false;
  }
  function isFinishedPage() {
    var t = document.body ? String(document.body.innerText || "") : "";
    return /答题小结|提交时间|提交平均分|答题情况/.test(t);
  }
  function hasEmptyInput() {
    var ins = document.querySelectorAll('.fill-blank-reply input, .question-inputbox-input, textarea');
    var empty = 0;
    for (var i = 0; i < ins.length; i++) {
      if (!vis(ins[i])) continue;
      if (!String(ins[i].value || "").trim()) empty++;
    }
    return empty;
  }

  /* ---------- 任务标识 / 目录跳转 ---------- */
  function crumbLast() {
    var crumb = document.querySelector('.ant-breadcrumb, [class*="breadcrumb"], [class*="Breadcrumb"]');
    if (!crumb) return "";
    var links = crumb.querySelectorAll("a, .ant-breadcrumb-link, span");
    var last = "";
    for (var i = 0; i < links.length; i++) {
      var t = txt(links[i]);
      if (t && !/^[>\/·]+$/.test(t)) last = t;
    }
    return last.replace(/\s+/g, "");
  }
  function taskKey() {
    var crumb = document.querySelector('.ant-breadcrumb, [class*="breadcrumb"], [class*="Breadcrumb"]');
    var t = crumb ? txt(crumb) : (document.title || "");
    t = String(t).replace(/\s+/g, "");
    if (!t) {
      var h = document.querySelector("h1,h2,[class*='title'],[class*='Title']");
      t = String((h && h.innerText) || "").replace(/\s+/g, "").slice(0, 80);
    }
    return t;
  }
  function nodeName(n) {
    var e = n.querySelector(".pc-menu-node-name") || n;
    return txt(e).replace(/\s+/g, "");
  }

  // 点左侧目录的下一个节点 —— 这是唯一可靠的「跳过本题」通道
  function skipToNextNode(reason) {
    var shown = document.querySelector(".pc-slier-menu-container.show");
    var scope = shown || document;
    var shownNodes = Array.prototype.slice.call(scope.querySelectorAll(".pc-slider-menu-micro"));
    if (!shownNodes.length) { log2("没找到左侧目录，无法跳过（" + reason + "）"); return false; }

    var want = crumbLast();
    var cur = null;
    for (var i = 0; i < shownNodes.length; i++) {
      if (nodeName(shownNodes[i]) === want) { cur = shownNodes[i]; break; }
    }

    var all = Array.prototype.slice.call(document.querySelectorAll(".pc-slider-menu-micro"));
    var idx = cur ? all.indexOf(cur) : -1;
    var next = idx >= 0 ? all[idx + 1] : null;

    // 本单元最后一个 -> 下一个单元的第一个
    if (!next && shown) {
      var containers = Array.prototype.slice.call(document.querySelectorAll(".pc-slier-menu-container"));
      var nc = containers[containers.indexOf(shown) + 1];
      next = nc ? nc.querySelector(".pc-slider-menu-micro") : null;
    }
    if (!next) { log2("已经是最后一个任务，无法继续跳（" + reason + "）"); return false; }

    var target = next.querySelector(".pc-menu-node-name") || next;
    var before = crumbLast();
    target.click();
    navAt = Date.now();
    handledTask = "";
    log2("跳过「" + (want || "当前题") + "」（" + reason + "）-> 下一个：" + nodeName(next));

    // 4.5s 后校验是否真的切走了；没切走就补一枪 pointer 事件
    setTimeout(function () {
      if (crumbLast() === before) {
        try {
          ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(function (ev) {
            target.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true, view: window }));
          });
          log2("目录点击没生效，已补发鼠标事件重试：" + nodeName(next));
        } catch (e) { log2("补发点击失败：" + String(e)); }
      }
    }, 4500);
    return true;
  }
  window.__unipusSkipTask = function () { return skipToNextNode("手动跳过"); };

  /* ---------- 主循环 ---------- */
  function tick() {
    var now = Date.now();
    if (now - navAt < C.navWaitMs) return;      // 刚点过目录，等它切页

    // 0) 提交确认弹窗：先点掉，否则一直「评测中」
    if (confirmModal()) return;

    // 1) 评测中
    if (isEvaluating()) {
      if (!evalSince) { evalSince = now; retries = 0; }

      // 1a) 页面上还有空的作答框 -> 说明根本没填，别傻等
      if (hasEmptyInput() > 0 && now - lastRun > C.minGapMs) {
        var pb = processBtn();
        if (pb) { pb.click(); lastRun = now; log2("评测中但仍有空作答框 -> 重新点「处理当前页」"); return; }
      }

      // 1b) 卡太久：补点「提交」（会弹出确认框，下一轮自动确定）
      if (now - evalSince > C.evalSubmitAfterMs && retries < C.submitRetries && now - lastSubmit > 20000) {
        var sb = pageSubmitBtn();
        if (sb) { sb.click(); lastSubmit = now; retries++; log2("评测超过 " + Math.round((now - evalSince) / 1000) + "s，补点「提交」（第 " + retries + " 次）"); return; }
      }

      // 1c) 还是不动 -> 硬超时，跳过本题
      if (now - evalSince > C.stuckMs && now - lastSkip > 15000) {
        var key0 = taskKey();
        if (key0) skipped[key0] = "评测卡死";
        lastSkip = now;
        evalSince = 0; retries = 0;
        if (!skipToNextNode("评测中超过 " + Math.round(C.stuckMs / 1000) + "s")) {
          log2("跳不过去，先点「停止处理」收手，避免死循环");
          var stop = panelBtn(/停止处理/);
          if (stop) stop.click();
        }
        return;
      }
      return;
    }
    evalSince = 0; retries = 0;

    // 2) 完成页 / 有「继续学习」-> 进下一题
    var nb = nextBtn();
    if (nb && now - lastNext > 15000) {
      lastNext = now;
      navAt = now;
      nb.click();
      log2("任务已完成 -> 点「" + txt(nb) + "」进入下一个");
      handledTask = "";
      return;
    }
    if (isFinishedPage()) return;

    // 3) 正常答题页
    var key = taskKey();
    if (!key) return;
    if (skipped[key]) return;                 // 已判定跳过的题：不再碰
    if (key === handledTask) return;
    if (now - lastRun < C.minGapMs) return;

    if ((attempts[key] || 0) >= C.maxAttempts) {
      if (now - lastSkip > 15000) {
        lastSkip = now;
        skipped[key] = "多次处理未完成";
        skipToNextNode("已处理 " + C.maxAttempts + " 次仍未完成");
      }
      return;
    }

    lastRun = now;
    handledTask = key;
    attempts[key] = (attempts[key] || 0) + 1;
    setTimeout(function () {
      var btn = processBtn();
      if (!btn) { handledTask = ""; log2("面板未就绪，等下一轮"); return; }
      btn.click();
      log2("新任务 -> 处理当前页（第 " + attempts[key] + " 次）");
    }, 2500);
  }

  setInterval(tick, 4000);
  log2("已启动 v2：处理当前页 / 自动确认提交弹窗 / 评测卡死 " +
    Math.round(C.stuckMs / 1000) + "s 后跳过本题（__unipusSkipTask() 可手动跳过）");
})();
