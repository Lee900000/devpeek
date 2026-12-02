/* soulver-core.js — 读写 .slvr（Soulver 导出的 JSON）并计算常用算式。纯逻辑，UMD，不使用 eval。
 * 只支持：四则/乘方、括号、变量赋值、百分比、常用函数、千分位、注释与标题、prev。
 * 看不懂的行不猜：保留文件里原有结果（标记 saved），编辑过则留空。
 *   浏览器：window.MDVSoulver    Node：require('./lib/soulver-core.js') */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MDVSoulver = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var FUNCS = {
    // 取整前先抹掉二进制浮点噪声（否则 ceil(1.1 × 100) 会得到 111）
    ceil: function (v) { return Math.ceil(clean(v)); }, floor: function (v) { return Math.floor(clean(v)); },
    abs: Math.abs, sqrt: Math.sqrt, min: Math.min, max: Math.max,
    round: function (v) { return Math.sign(v) * Math.round(Math.abs(v)); },
  };
  var PREV = { prev: true, "上一行": true };
  // 紧跟在数字后的单位词，只作标注
  var UNIT = /^(usdt|usdc|btc|eth|usd|cny|倍|元|张|个|份)(?![\p{L}\p{N}_])/iu;
  var NAME_START = /[\p{L}_]/u;
  var NAME_PART = /[\p{L}\p{N}_⃣️⺀-⻿]/u;

  function normalize(s) {
    return s
      .replace(/（/g, "(").replace(/）/g, ")").replace(/，/g, ",").replace(/％/g, "%").replace(/＝/g, "=")
      .replace(/[×✕]/g, "*").replace(/÷/g, "/").replace(/[−–—]/g, "-").replace(/＋/g, "+");
  }

  // 去掉注释；返回 { code, comment 起始下标 }
  function split(line) {
    if (/^\s*#/.test(line)) return { code: "", at: line.indexOf("#"), heading: true };
    var m = /\/\s?\/|\s#/.exec(line);
    return m ? { code: line.slice(0, m.index), at: m.index } : { code: line, at: -1 };
  }

  function tokenize(code) {
    var s = normalize(code), out = [], i = 0;
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      var num = /^(\d{1,3}(,\d{3})+(?!\d)|\d+)(\.\d+)?|^\.\d+/.exec(s.slice(i));
      if (num) {
        out.push({ t: "num", v: Number(num[0].replace(/,/g, "")) });
        i += num[0].length;
        var gap = /^\s*/.exec(s.slice(i))[0].length;
        var unit = UNIT.exec(s.slice(i + gap));
        if (unit) i += gap + unit[0].length;
        continue;
      }
      if (NAME_START.test(c)) {
        var j = i + 1;
        while (j < s.length && NAME_PART.test(s[j])) j++;
        out.push({ t: "name", v: s.slice(i, j) });
        i = j;
        continue;
      }
      if ("+-*/^()%,=".indexOf(c) >= 0) { out.push({ t: c }); i++; continue; }
      return null;
    }
    return out;
  }

  // 递归下降；失败抛异常
  function compute(tokens, vars, prev) {
    var p = 0;
    function peek() { return tokens[p] && tokens[p].t; }
    function eat(t) { if (peek() !== t) throw new Error("syntax"); return tokens[p++]; }
    function expr() {
      var v = term().v;
      while (peek() === "+" || peek() === "-") {
        var op = tokens[p++].t;
        var r = term();
        var d = r.percent ? v * r.v : r.v; // 200 + 10% = 220
        v = op === "+" ? v + d : v - d;
      }
      return v;
    }
    function term() {
      var f = unary(), v = f.v, percent = f.percent;
      while (peek() === "*" || peek() === "/") {
        var op = tokens[p++].t, r = unary().v;
        v = op === "*" ? v * r : v / r;
        percent = false;
      }
      return { v: v, percent: percent };
    }
    function unary() {
      if (peek() === "-") { p++; var u = unary(); return { v: -u.v, percent: u.percent }; }
      if (peek() === "+") { p++; return unary(); }
      var f = postfix();
      if (peek() === "^") { p++; return { v: Math.pow(f.v, unary().v) }; }
      return f;
    }
    function postfix() {
      var v = atom();
      if (peek() === "%") { p++; return { v: v / 100, percent: true }; }
      return { v: v };
    }
    function atom() {
      var tk = tokens[p];
      if (!tk) throw new Error("syntax");
      if (tk.t === "num") { p++; return tk.v; }
      if (tk.t === "(") { p++; var v = expr(); eat(")"); return v; }
      if (tk.t !== "name") throw new Error("syntax");
      p++;
      var key = tk.v.toLowerCase();
      if (peek() === "(" && Object.prototype.hasOwnProperty.call(FUNCS, key)) {
        p++;
        var args = [expr()];
        while (peek() === ",") { p++; args.push(expr()); }
        eat(")");
        return FUNCS[key].apply(null, args);
      }
      if (vars.has(tk.v)) return vars.get(tk.v);
      if (PREV[key] && prev !== null) return prev;
      throw new Error("unknown");
    }
    var out = expr();
    if (p !== tokens.length || !isFinite(out)) throw new Error("syntax");
    return out;
  }

  function clean(v) {
    var n = Number(v.toPrecision(15));
    return Object.is(n, -0) ? 0 : n;
  }
  // 最多 10 位小数；整数部分很大时按 15 位有效数字收敛
  function plain(v) {
    if (Math.abs(v) >= 1e21 || (v !== 0 && Math.abs(v) < 1e-10)) return String(clean(v));
    var n = Number(v.toFixed(10));
    return String(Math.abs(n) >= 1e5 ? clean(n) : n === 0 ? 0 : n);
  }
  function format(v) {
    var s = plain(v);
    if (/e/.test(s)) return s;
    var parts = s.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return parts.join(".");
  }

  function isAssignment(code) {
    return /^[^=＝]+[=＝]/.test(code.trim());
  }

  // originals: 与 lines 一一对应的原始行对象（未改动才传，否则该位置为 null）
  function evaluate(lines, originals) {
    var vars = new Map(), prev = null, total = 0, count = 0;
    var out = lines.map(function (line, i) {
      var s = split(line);
      var res = { value: null, display: "", assign: false, saved: false, heading: !!s.heading, commentAt: s.at, name: "" };
      var code = s.code.trim();
      if (code) {
        try {
          var tokens = tokenize(code);
          if (!tokens || !tokens.length) throw new Error("syntax");
          var name = "";
          if (tokens.length > 2 && tokens[0].t === "name" && tokens[1].t === "=") {
            name = tokens[0].v;
            tokens = tokens.slice(2);
          }
          var v = compute(tokens, vars, prev);
          if (name) vars.set(name, v);
          res.value = v;
          res.display = format(v);
          res.assign = !!name;
          res.name = name;
        } catch (e) {
          var o = originals && originals[i];
          if (o && o.formattedResult && o.expression === line) {
            var raw = Number(o.rawResult);
            res.display = o.formattedResult;
            res.saved = true;
            res.assign = isAssignment(code);
            if (isFinite(raw) && o.rawResult !== "") res.value = raw;
          }
        }
      }
      if (res.value !== null) {
        prev = res.value;
        if (!res.assign) { total += res.value; count++; }
      }
      return res;
    });
    return { lines: out, total: clean(total), totalDisplay: format(clean(total)), count: count, names: Array.from(vars.keys()) };
  }

  function parse(text) {
    var data;
    try {
      data = JSON.parse(String(text).replace(/^﻿/, ""));
    } catch (e) {
      throw new Error("不是有效的 JSON");
    }
    if (!data || !Array.isArray(data.sections) || !data.sections.every(function (s) { return s && Array.isArray(s.lines); })) {
      throw new Error("不是 .slvr 文件（缺少 sections）");
    }
    var originals = [].concat.apply([], data.sections.map(function (s) { return s.lines; }));
    return {
      data: data,
      originals: originals,
      text: originals.map(function (l) { return String(l.expression || ""); }).join("\n"),
      readonly: data.sections.length > 1, // 多分区的结构没有样本，不冒险改写
    };
  }

  // 编辑后的行对应回原始行：先按最长公共子序列锚定未改动的行，锚点之间的改动行按顺序配对
  function align(originals, lines) {
    var n = lines.length, m = originals.length, map = new Array(n).fill(null);
    var dp = [];
    for (var i = n; i >= 0; i--) {
      dp[i] = new Int32Array(m + 1);
      for (var j = m - 1; i < n && j >= 0; j--) {
        dp[i][j] = lines[i] === originals[j].expression ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    var a = 0, b = 0, gapA = 0, gapB = 0;
    function fill(endA, endB) {
      for (var k = 0; gapA + k < endA && gapB + k < endB; k++) map[gapA + k] = originals[gapB + k];
    }
    while (a < n && b < m) {
      if (lines[a] === originals[b].expression) {
        fill(a, b);
        map[a] = originals[b];
        gapA = ++a;
        gapB = ++b;
      } else if (dp[a + 1][b] >= dp[a][b + 1]) a++;
      else b++;
    }
    fill(n, m);
    return map;
  }

  function serialize(doc, text) {
    var lines = String(text).split("\n");
    var paired = align(doc.originals, lines);
    var result = evaluate(lines, paired);
    var original = evaluate(doc.originals.map(function (l) { return String(l.expression || ""); }), doc.originals);
    var out = lines.map(function (line, i) {
      var o = paired[i], r = result.lines[i];
      if (o && o.expression === line) {
        var before = original.lines[doc.originals.indexOf(o)];
        if (before.display === r.display) return o; // 内容和结果都没变：原样保留
      }
      var copy = Object.assign({}, o || {}, { expression: line });
      copy.rawResult = r.value === null ? "" : r.saved ? o.rawResult : plain(r.value);
      copy.formattedResult = r.display;
      return copy;
    });
    var data = Object.assign({}, doc.data);
    data.sections = [Object.assign({}, doc.data.sections[0] || {}, { lines: out })];
    return JSON.stringify(data);
  }

  function blank() {
    return JSON.stringify({ version: 4, localeID: "zh_CN", sections: [{ lines: [{ expression: "", rawResult: "", formattedResult: "" }] }] });
  }

  return { parse: parse, evaluate: evaluate, serialize: serialize, align: align, split: split, format: format, blank: blank };
});
