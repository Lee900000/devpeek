/* excalidraw-core.js — 把 .excalidraw（JSON）转成静态 SVG（纯逻辑，UMD，无 DOM）。
 * 只做只读预览：不模拟手绘抖动，字体用系统字体。
 *   浏览器：window.MDVExcalidraw    Node：require('./lib/excalidraw-core.js') */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MDVExcalidraw = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var PAD = 24;
  var FONT = "-apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif";
  var MONO = "ui-monospace, Menlo, Consolas, monospace";
  var MONO_IDS = { 3: true, 8: true }; // Cascadia / Comic Shanns

  function num(v, d) {
    return typeof v === "number" && isFinite(v) ? v : d || 0;
  }
  function r2(v) {
    return Math.round(v * 100) / 100;
  }
  function esc(s) {
    return String(s)
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function color(v, d) {
    return typeof v === "string" && /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+|(rgb|hsl)a?\([\d.,%\s]+\))$/.test(v) ? v : d;
  }

  function parse(text) {
    var data;
    try {
      data = JSON.parse(String(text).replace(/^﻿/, ""));
    } catch (e) {
      throw new Error("不是有效的 JSON");
    }
    if (!data || !Array.isArray(data.elements)) throw new Error("不是 excalidraw 文件（缺少 elements）");
    return data;
  }

  function points(el) {
    var list = Array.isArray(el.points) ? el.points : [];
    return list.map(function (p) {
      return [num(el.x) + num(p && p[0]), num(el.y) + num(p && p[1])];
    });
  }

  // 元素的包围盒（含旋转）
  function bounds(el) {
    var xs, ys;
    var pts = points(el);
    if (pts.length) {
      xs = pts.map(function (p) { return p[0]; });
      ys = pts.map(function (p) { return p[1]; });
    } else {
      xs = [num(el.x), num(el.x) + num(el.width)];
      ys = [num(el.y), num(el.y) + num(el.height)];
    }
    var b = [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)];
    if (!num(el.angle)) return b;
    var cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    var c = Math.abs(Math.cos(el.angle)), s = Math.abs(Math.sin(el.angle));
    var hw = ((b[2] - b[0]) * c + (b[3] - b[1]) * s) / 2;
    var hh = ((b[2] - b[0]) * s + (b[3] - b[1]) * c) / 2;
    return [cx - hw, cy - hh, cx + hw, cy + hh];
  }

  function dash(el) {
    var w = num(el.strokeWidth, 1);
    if (el.strokeStyle === "dashed") return ' stroke-dasharray="8 ' + r2(8 + w) + '"';
    if (el.strokeStyle === "dotted") return ' stroke-dasharray="1.5 ' + r2(6 + w) + '"';
    return "";
  }

  function fillOf(el, patterns) {
    var bg = color(el.backgroundColor, "transparent");
    if (bg === "transparent") return "none";
    if (el.fillStyle !== "hachure" && el.fillStyle !== "cross-hatch") return bg;
    var key = el.fillStyle + "|" + bg;
    if (!patterns.ids[key]) {
      var id = "p" + patterns.defs.length;
      var lines = '<path d="M0 0V8" stroke="' + bg + '" stroke-width="3"/>';
      if (el.fillStyle === "cross-hatch") lines += '<path d="M0 0H8" stroke="' + bg + '" stroke-width="3"/>';
      patterns.defs.push('<pattern id="' + id + '" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' + lines + "</pattern>");
      patterns.ids[key] = id;
    }
    return "url(#" + patterns.ids[key] + ")";
  }

  function stroke(el) {
    return ' stroke="' + color(el.strokeColor, "#1e1e1e") + '" stroke-width="' + r2(num(el.strokeWidth, 1)) + '" stroke-linecap="round" stroke-linejoin="round"' + dash(el);
  }

  // 折线；带 roundness 且多于两个点时用 Catmull-Rom 画成平滑曲线
  function pathD(pts, curved) {
    var d = "M" + r2(pts[0][0]) + " " + r2(pts[0][1]);
    for (var i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1];
      if (!curved || pts.length < 3) {
        d += "L" + r2(b[0]) + " " + r2(b[1]);
        continue;
      }
      var p = pts[i - 1] || a, n = pts[i + 2] || b;
      d += "C" + [a[0] + (b[0] - p[0]) / 6, a[1] + (b[1] - p[1]) / 6, b[0] - (n[0] - a[0]) / 6, b[1] - (n[1] - a[1]) / 6, b[0], b[1]].map(r2).join(" ");
    }
    return d;
  }

  function arrowHead(el, tip, from, type) {
    var dx = tip[0] - from[0], dy = tip[1] - from[1];
    var len = Math.sqrt(dx * dx + dy * dy);
    if (!len) return "";
    var size = Math.min(18, len * 0.5);
    var ang = Math.atan2(dy, dx);
    var side = function (off) {
      return r2(tip[0] - size * Math.cos(ang + off)) + " " + r2(tip[1] - size * Math.sin(ang + off));
    };
    var c = color(el.strokeColor, "#1e1e1e");
    var solid = ' stroke="' + c + '" stroke-width="' + r2(num(el.strokeWidth, 1)) + '" stroke-linecap="round" stroke-linejoin="round"';
    if (type === "dot" || type === "circle") return '<circle cx="' + r2(tip[0]) + '" cy="' + r2(tip[1]) + '" r="' + r2(size / 4) + '" fill="' + c + '"/>';
    if (type === "bar") return '<path d="M' + side(Math.PI / 2) + "L" + side(-Math.PI / 2) + '" fill="none"' + solid + "/>";
    var d = "M" + side(0.45) + "L" + r2(tip[0]) + " " + r2(tip[1]) + "L" + side(-0.45);
    if (/^triangle/.test(type)) return '<path d="' + d + 'Z" fill="' + c + '"' + solid + "/>";
    return '<path d="' + d + '" fill="none"' + solid + "/>";
  }

  // 粗略估算文字宽度：中日韩全角按 1em，其余按 0.55em
  function estWidth(s, size) {
    var w = 0;
    for (var i = 0; i < s.length; i++) w += s.charCodeAt(i) > 0x2e7f ? 1 : 0.55;
    return w * size;
  }

  function textSvg(el, byId, bg) {
    var size = num(el.fontSize, 20);
    var lh = size * num(el.lineHeight, 1.25);
    var x = num(el.x), w = num(el.width);
    var anchor = "start";
    if (el.textAlign === "center") { anchor = "middle"; x += w / 2; }
    else if (el.textAlign === "right") { anchor = "end"; x += w; }
    var out = "";
    var host = el.containerId && byId[el.containerId];
    if (host && (host.type === "arrow" || host.type === "line")) {
      out += '<rect x="' + r2(num(el.x) - 4) + '" y="' + r2(num(el.y)) + '" width="' + r2(w + 8) + '" height="' + r2(num(el.height)) + '" fill="' + bg + '"/>';
    }
    out += '<text font-family="' + (MONO_IDS[el.fontFamily] ? MONO : FONT) + '" font-size="' + r2(size) + '" fill="' + color(el.strokeColor, "#1e1e1e") + '" text-anchor="' + anchor + '" xml:space="preserve">';
    String(el.text || "").split("\n").forEach(function (line, i) {
      // 系统字体比原字体宽时压缩到元素宽度内
      var fit = w > 0 && estWidth(line, size) > w * 1.02 ? ' textLength="' + r2(w) + '" lengthAdjust="spacingAndGlyphs"' : "";
      out += '<tspan x="' + r2(x) + '" y="' + r2(num(el.y) + i * lh + (lh - size) / 2 + size * 0.86) + '"' + fit + ">" + esc(line) + "</tspan>";
    });
    return out + "</text>";
  }

  function shape(el, ctx) {
    var x = num(el.x), y = num(el.y), w = num(el.width), h = num(el.height);
    var paint = function () { return ' fill="' + fillOf(el, ctx.patterns) + '"' + stroke(el); };
    switch (el.type) {
      case "rectangle": {
        var rx = el.roundness ? Math.min(32, Math.min(Math.abs(w), Math.abs(h)) * 0.25) : 0;
        return '<rect x="' + r2(x) + '" y="' + r2(y) + '" width="' + r2(Math.abs(w)) + '" height="' + r2(Math.abs(h)) + '" rx="' + r2(rx) + '"' + paint() + "/>";
      }
      case "ellipse":
        return '<ellipse cx="' + r2(x + w / 2) + '" cy="' + r2(y + h / 2) + '" rx="' + r2(Math.abs(w) / 2) + '" ry="' + r2(Math.abs(h) / 2) + '"' + paint() + "/>";
      case "diamond":
        return '<polygon points="' + [x + w / 2, y, x + w, y + h / 2, x + w / 2, y + h, x, y + h / 2].map(r2).join(" ") + '"' + paint() + "/>";
      case "line":
      case "arrow":
      case "freedraw": {
        var pts = points(el);
        if (pts.length < 2) return "";
        var curved = el.type !== "freedraw" && !!el.roundness && !el.elbowed;
        var first = pts[0], last = pts[pts.length - 1];
        var closed = el.type === "line" && pts.length > 2 && Math.abs(first[0] - last[0]) + Math.abs(first[1] - last[1]) < 2;
        var s = '<path d="' + pathD(pts, curved) + '" fill="' + (closed ? fillOf(el, ctx.patterns) : "none") + '"' + stroke(el) + "/>";
        if (el.endArrowhead) s += arrowHead(el, last, pts[pts.length - 2], el.endArrowhead);
        if (el.startArrowhead) s += arrowHead(el, first, pts[1], el.startArrowhead);
        return s;
      }
      case "text":
        return textSvg(el, ctx.byId, ctx.bg);
      case "image": {
        var f = ctx.files[el.fileId];
        if (!f || typeof f.dataURL !== "string" || !/^data:image\//.test(f.dataURL)) {
          return '<rect x="' + r2(x) + '" y="' + r2(y) + '" width="' + r2(w) + '" height="' + r2(h) + '" fill="#eee" stroke="#999"/>';
        }
        var flip = "";
        if (Array.isArray(el.scale) && (el.scale[0] < 0 || el.scale[1] < 0)) {
          var sx = el.scale[0] < 0 ? -1 : 1, sy = el.scale[1] < 0 ? -1 : 1;
          flip = ' transform="translate(' + r2(sx < 0 ? 2 * x + w : 0) + " " + r2(sy < 0 ? 2 * y + h : 0) + ") scale(" + sx + " " + sy + ')"';
        }
        return '<image x="' + r2(x) + '" y="' + r2(y) + '" width="' + r2(w) + '" height="' + r2(h) + '" preserveAspectRatio="none" href="' + esc(f.dataURL) + '"' + flip + "/>";
      }
      case "frame":
      case "magicframe":
        return '<rect x="' + r2(x) + '" y="' + r2(y) + '" width="' + r2(w) + '" height="' + r2(h) + '" rx="8" fill="none" stroke="#bbb"/>' +
          '<text x="' + r2(x) + '" y="' + r2(y - 6) + '" font-family="' + FONT + '" font-size="14" fill="#999">' + esc(el.name || "Frame") + "</text>";
      default:
        return "";
    }
  }

  // → { svg, width, height, count（画出的元素数）, skipped（未支持的类型）, texts }
  function render(text) {
    var data = parse(text);
    var els = data.elements.filter(function (e) { return e && !e.isDeleted; });
    var byId = {};
    els.forEach(function (e) { byId[e.id] = e; });
    var bg = color(data.appState && data.appState.viewBackgroundColor, "#ffffff");
    if (bg === "transparent") bg = "#ffffff";
    var ctx = { byId: byId, bg: bg, files: data.files || {}, patterns: { ids: {}, defs: [] } };
    var body = [], texts = [], textEls = [], skipped = [], box = null, count = 0;

    els.forEach(function (el) {
      var s = shape(el, ctx);
      if (!s) {
        if (skipped.indexOf(String(el.type)) < 0) skipped.push(String(el.type));
        return;
      }
      count++;
      if (el.type === "text" && String(el.text || "").trim()) {
        texts.push(String(el.text));
        textEls.push(el);
      }
      var b = bounds(el);
      box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b;
      var attrs = "";
      var op = num(el.opacity, 100);
      if (op < 100) attrs += ' opacity="' + r2(op / 100) + '"';
      if (num(el.angle)) {
        var own = bounds(Object.assign({}, el, { angle: 0 }));
        attrs += ' transform="rotate(' + r2((el.angle * 180) / Math.PI) + " " + r2((own[0] + own[2]) / 2) + " " + r2((own[1] + own[3]) / 2) + ')"';
      }
      body.push(attrs ? "<g" + attrs + ">" + s + "</g>" : s);
    });

    box = box || [0, 0, 200, 100];
    var vx = Math.floor(box[0] - PAD), vy = Math.floor(box[1] - PAD);
    var vw = Math.ceil(box[2] - box[0] + PAD * 2), vh = Math.ceil(box[3] - box[1] + PAD * 2);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + vw + '" height="' + vh + '" viewBox="' + [vx, vy, vw, vh].join(" ") + '">' +
      (ctx.patterns.defs.length ? "<defs>" + ctx.patterns.defs.join("") + "</defs>" : "") +
      '<rect x="' + vx + '" y="' + vy + '" width="' + vw + '" height="' + vh + '" fill="' + bg + '"/>' +
      body.join("") + "</svg>";
    // 文字在图内的位置（相对图片左上角），供定位用
    var textBoxes = textEls.map(function (el) {
      var b = bounds(el);
      return { text: String(el.text), x: b[0] - vx, y: b[1] - vy, w: b[2] - b[0], h: b[3] - b[1] };
    });
    return { svg: svg, width: vw, height: vh, count: count, skipped: skipped, texts: texts, textBoxes: textBoxes };
  }

  return { parse: parse, render: render };
});
