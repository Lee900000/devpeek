/* soulver-view.js — 计算本界面：左边写算式（带着色），右边逐行出结果，底部总数。
 * window.MDVSoulverView.mount(host, { doc: sv.parse() 的结果, text, name, onChange(text), onSave(), onSaveAs() }) */
(function () {
  "use strict";

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  // 按 变量名 / 数字 / 注释 着色；只用 textContent，不拼 HTML
  function paint(row, line, info, names) {
    if (info.heading) {
      row.appendChild(el("span", "mdv-calc-heading", line));
      return;
    }
    var code = info.commentAt >= 0 ? line.slice(0, info.commentAt) : line;
    var parts = [];
    if (names.length) parts.push(names.map(function (n) { return n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|"));
    var re = new RegExp("(" + (parts[0] || "(?!)") + ")|(\\d[\\d,]*(?:\\.\\d+)?%?)", "g");
    var last = 0, m;
    while ((m = re.exec(code))) {
      if (m.index > last) row.appendChild(document.createTextNode(code.slice(last, m.index)));
      row.appendChild(el("span", m[1] ? "mdv-calc-var" : "mdv-calc-num", m[0]));
      last = m.index + m[0].length;
    }
    row.appendChild(document.createTextNode(code.slice(last)));
    if (info.commentAt >= 0) row.appendChild(el("span", "mdv-calc-comment", line.slice(info.commentAt)));
  }

  function mount(host, opts) {
    var sv = window.MDVSoulver;
    var root = el("div", "mdv-calc");
    var bar = el("div", "mdv-calc-bar");
    function button(label, title, fn) {
      var b = el("button", "mdv-calc-btn", label);
      b.type = "button";
      b.title = title;
      b.addEventListener("click", fn);
      bar.appendChild(b);
      return b;
    }
    bar.appendChild(el("span", "mdv-calc-hint", opts.doc.readonly ? "多分区文件：只读" : "支持四则运算、变量、百分比、ceil / floor、prev；灰色结果为文件原值"));
    if (!opts.doc.readonly) {
      button("保存", "写回原文件（⌘/Ctrl+S）", opts.onSave);
      button("另存为", "存为新的 .slvr 文件", opts.onSaveAs);
    }

    var body = el("div", "mdv-calc-body");
    var editor = el("div", "mdv-calc-editor");
    var mirror = el("div", "mdv-calc-mirror");
    var input = el("textarea", "mdv-calc-input");
    input.spellcheck = false;
    input.value = opts.text;
    input.readOnly = !!opts.doc.readonly;
    input.setAttribute("aria-label", "算式");
    var results = el("div", "mdv-calc-results");
    editor.appendChild(mirror);
    editor.appendChild(input);
    body.appendChild(editor);
    body.appendChild(results);
    var foot = el("div", "mdv-calc-foot");
    var total = el("span", "mdv-calc-total");
    foot.appendChild(total);
    root.appendChild(bar);
    root.appendChild(body);
    root.appendChild(foot);
    host.appendChild(root);

    function update() {
      var lines = input.value.split("\n");
      var res = sv.evaluate(lines, sv.align(opts.doc.originals, lines));
      var names = res.names.slice().sort(function (a, b) { return b.length - a.length; });
      mirror.textContent = "";
      var rows = lines.map(function (line, i) {
        var row = el("div", "mdv-calc-line");
        paint(row, line, res.lines[i], names);
        if (!line) row.appendChild(document.createTextNode("\u200b"));
        mirror.appendChild(row);
        return row;
      });
      results.textContent = "";
      res.lines.forEach(function (r, i) {
        if (!r.display) return;
        var out = el("button", "mdv-calc-result" + (r.saved ? " mdv-calc-saved" : ""), r.display);
        out.type = "button";
        out.title = r.saved ? "无法计算此行，显示文件中保存的结果" : "点击复制";
        out.style.top = rows[i].offsetTop + "px";
        out.addEventListener("click", function () {
          if (navigator.clipboard) navigator.clipboard.writeText(r.display.replace(/,/g, ""));
        });
        results.appendChild(out);
      });
      total.textContent = "总数 " + res.totalDisplay;
    }
    input.addEventListener("input", function () {
      opts.onChange(input.value);
      update();
    });
    input.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && String(e.key).toLowerCase() === "s") {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) opts.onSaveAs();
        else opts.onSave();
      }
    });
    root.addEventListener("click", function (e) { e.stopPropagation(); });
    update();
    if (window.ResizeObserver) new ResizeObserver(update).observe(editor);
    return root;
  }

  window.MDVSoulverView = { mount: mount };
})();
