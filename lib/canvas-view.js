/* canvas-view.js — 类 excalidraw 的画布查看器：拖动平移、滚轮移动、Ctrl/⌘+滚轮或双指缩放。
 * 视图 { x, y, z }：内容左上角在视口中的位置与缩放比。改 <img> 的宽高而非 CSS scale，放大后仍清晰。
 *   浏览器：window.MDVCanvasView    Node：require 仅用纯函数 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MDVCanvasView = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MIN = 0.05, MAX = 30, STEP = 1.2, MARGIN = 20;

  function clamp(z) {
    return Math.min(MAX, Math.max(MIN, z));
  }
  function zoomAt(v, px, py, z) {
    z = clamp(z);
    var k = z / v.z;
    return { x: px - (px - v.x) * k, y: py - (py - v.y) * k, z: z };
  }
  function centerOn(box, vw, vh, z) {
    return { x: vw / 2 - (box.x + box.w / 2) * z, y: vh / 2 - (box.y + box.h / 2) * z, z: z };
  }
  function fit(w, h, vw, vh) {
    var z = clamp(Math.min(1, (vw - MARGIN * 2) / w, (vh - MARGIN * 2) / h));
    return centerOn({ x: 0, y: 0, w: w, h: h }, vw, vh, z);
  }

  // 定位到一个区域：缩放到宽度放得下（最大不超过 maxZ）；高度放不下时对齐开头，避免停在空白中段
  function focus(box, vw, vh, maxZ) {
    var z = clamp(Math.min(maxZ, (vw - MARGIN * 2) / Math.max(1, box.w)));
    var v = centerOn(box, vw, vh, z);
    if (box.h * z > vh - MARGIN * 2) v.y = MARGIN - box.y * z;
    return v;
  }

  var current = null; // 当前挂载的画布（键盘事件用）
  var bound = false;
  function bindGlobal() {
    if (bound) return;
    bound = true;
    document.addEventListener("keydown", function (e) {
      // 固定定位元素的 offsetParent 恒为 null，用 getClientRects 判断是否可见
      if (!current || !current.root.isConnected || !current.root.getClientRects().length || window.MDVEditorHost) return;
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
      if (current.key(e)) e.preventDefault();
    });
    window.addEventListener("resize", function () {
      if (current && current.root.isConnected) current.layout();
    });
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  // opts: { src, width, height, alt, view（上次视图，可空）, onView(v), texts:[{text,x,y,w,h}], note }
  function mount(host, opts) {
    var root = el("div", "mdv-canvas");
    var stage = el("div", "mdv-canvas-stage");
    var img = el("img", "mdv-canvas-img");
    img.alt = opts.alt || "";
    img.draggable = false;
    img.src = opts.src;
    stage.appendChild(img);
    root.appendChild(stage);
    host.appendChild(root);

    var view = opts.view || null;

    function size() {
      return { w: stage.clientWidth, h: stage.clientHeight };
    }
    function apply(v) {
      view = v;
      img.style.width = opts.width * v.z + "px";
      img.style.height = opts.height * v.z + "px";
      img.style.transform = "translate(" + v.x + "px," + v.y + "px)";
      pct.textContent = Math.round(v.z * 100) + "%";
      if (opts.onView) opts.onView(v);
    }
    function pan(dx, dy) {
      apply({ x: view.x + dx, y: view.y + dy, z: view.z });
    }
    function zoomCenter(z) {
      var s = size();
      apply(zoomAt(view, s.w / 2, s.h / 2, z));
    }
    function fitAll() {
      var s = size();
      apply(fit(opts.width, opts.height, s.w, s.h));
    }
    // 占满顶栏以下的整个窗口
    function layout() {
      var bar = document.getElementById("mdv-topbar") || document.querySelector("header");
      root.style.top = (document.fullscreenElement === root ? 0 : bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 56) + "px";
    }

    // ---- 控件 ----
    var tools = el("div", "mdv-canvas-tools");
    function button(label, title, fn) {
      var b = el("button", "mdv-canvas-btn", label);
      b.type = "button";
      b.title = title;
      b.addEventListener("click", function () {
        fn();
        b.blur();
      });
      tools.appendChild(b);
      return b;
    }
    button("−", "缩小（-）", function () { zoomCenter(view.z / STEP); });
    var pct = button("100%", "回到 100%（0）", function () { zoomCenter(1); });
    button("+", "放大（+）", function () { zoomCenter(view.z * STEP); });
    button("适应", "显示全部（Shift+1）", fitAll);
    button("全屏", "全屏 / 退出全屏（F）", toggleFull);
    function toggleFull() {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (root.requestFullscreen) root.requestFullscreen();
    }
    root.addEventListener("fullscreenchange", function () { setTimeout(layout, 0); });

    var side = null;
    if (opts.texts && opts.texts.length) {
      side = el("div", "mdv-canvas-side");
      side.hidden = true;
      var search = el("input", "mdv-canvas-search");
      search.type = "search";
      search.placeholder = "搜索图中文字，点击定位";
      var list = el("div", "mdv-canvas-list");
      side.appendChild(search);
      side.appendChild(list);
      var items = opts.texts.map(function (t) {
        var b = el("button", "mdv-canvas-item", t.text);
        b.type = "button";
        b.addEventListener("click", function () {
          var s = size();
          apply(focus(t, s.w - side.offsetWidth - 12, s.h, Math.max(view.z, 1)));
        });
        list.appendChild(b);
        return { node: b, key: t.text.toLowerCase() };
      });
      search.addEventListener("input", function () {
        var q = search.value.trim().toLowerCase();
        items.forEach(function (it) { it.node.hidden = it.key.indexOf(q) < 0; });
      });
      root.appendChild(side);
      button("文字", "图中文字列表", function () { side.hidden = !side.hidden; });
    }
    if (opts.onEdit) button("✏️ 编辑", "用官方 Excalidraw 编辑器打开", opts.onEdit);
    root.appendChild(tools);
    root.appendChild(el("div", "mdv-canvas-hint", "拖动或滚轮移动 · Ctrl/⌘+滚轮或双指捏合缩放" + (opts.note ? " · " + opts.note : "")));

    // ---- 手势 ----
    var pointers = {};
    function local(e) {
      var r = stage.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    stage.addEventListener("pointerdown", function (e) {
      if (e.button > 1) return;
      e.preventDefault();
      pointers[e.pointerId] = local(e);
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
      stage.classList.add("mdv-canvas-grabbing");
    });
    stage.addEventListener("pointermove", function (e) {
      var prev = pointers[e.pointerId];
      if (!prev) return;
      var now = local(e);
      var ids = Object.keys(pointers);
      if (ids.length === 1) {
        pan(now.x - prev.x, now.y - prev.y);
      } else {
        var other = pointers[ids[0] === String(e.pointerId) ? ids[1] : ids[0]];
        var d0 = Math.hypot(prev.x - other.x, prev.y - other.y);
        var d1 = Math.hypot(now.x - other.x, now.y - other.y);
        pan((now.x - prev.x) / 2, (now.y - prev.y) / 2);
        if (d0 > 0) apply(zoomAt(view, (now.x + other.x) / 2, (now.y + other.y) / 2, view.z * (d1 / d0)));
      }
      pointers[e.pointerId] = now;
    });
    function release(e) {
      delete pointers[e.pointerId];
      if (!Object.keys(pointers).length) stage.classList.remove("mdv-canvas-grabbing");
    }
    stage.addEventListener("pointerup", release);
    stage.addEventListener("pointercancel", release);
    stage.addEventListener("wheel", function (e) {
      e.preventDefault();
      var unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? stage.clientHeight : 1;
      var dx = e.deltaX * unit, dy = e.deltaY * unit;
      if (e.ctrlKey || e.metaKey) {
        // 触控板捏合的 delta 很小，鼠标滚轮一格很大：限幅后用指数缩放
        var p = local(e);
        apply(zoomAt(view, p.x, p.y, view.z * Math.exp(-Math.max(-30, Math.min(30, dy)) * 0.01)));
      } else if (e.shiftKey && !dx) {
        pan(-dy, 0);
      } else {
        pan(-dx, -dy);
      }
    }, { passive: false });
    // 不让点击冒泡到正文的图片弹窗逻辑
    root.addEventListener("click", function (e) { e.stopPropagation(); });

    current = {
      root: root,
      layout: layout,
      key: function (e) {
        var k = e.key;
        if (e.shiftKey && e.code === "Digit1") fitAll();
        else if (k === "+" || k === "=") zoomCenter(view.z * STEP);
        else if (k === "-") zoomCenter(view.z / STEP);
        else if (k === "0") zoomCenter(1);
        else if (k === "f" || k === "F") toggleFull();
        else if (k === "ArrowLeft") pan(80, 0);
        else if (k === "ArrowRight") pan(-80, 0);
        else if (k === "ArrowUp") pan(0, 80);
        else if (k === "ArrowDown") pan(0, -80);
        else return false;
        return true;
      },
    };
    bindGlobal();
    layout();
    if (view) apply(view);
    else fitAll();
  }

  return { zoomAt: zoomAt, fit: fit, centerOn: centerOn, focus: focus, mount: mount };
});
