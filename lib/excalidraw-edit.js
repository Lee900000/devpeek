/* excalidraw-edit.js — 编辑浮层：iframe 里放官方编辑器，本模块负责保存/另存为/关闭。
 * window.MDVExcalidrawEdit.open({ name, text, handle, lastModified, onSaved(file, handle), onSavedAs(handle) }) */
(function () {
  "use strict";

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function open(opts) {
    if (window.MDVEditorHost) return; // 已经开着
    var editor = null;
    var handle = opts.handle || null;
    var lastModified = opts.lastModified || 0;
    var confirmed = false; // 本次编辑是否已确认过覆盖原文件

    var box = el("div", "mdv-xedit");
    var bar = el("div", "mdv-xedit-bar");
    var title = el("span", "mdv-xedit-title", opts.name);
    var status = el("span", "mdv-xedit-status", "编辑器加载中…");
    bar.appendChild(title);
    bar.appendChild(status);
    function button(label, fn) {
      var b = el("button", "mdv-xedit-btn", label);
      b.type = "button";
      b.disabled = true;
      b.addEventListener("click", fn);
      bar.appendChild(b);
      return b;
    }
    var saveBtn = button("保存", save);
    var saveAsBtn = button("另存为", saveAs);
    var closeBtn = button("关闭", close);
    closeBtn.disabled = false;

    var frame = el("iframe", "mdv-xedit-frame");
    frame.title = "Excalidraw 编辑器";

    window.MDVEditorHost = {
      name: opts.name,
      text: opts.text,
      ready: function (api) {
        editor = api;
        saveAsBtn.disabled = false;
        saveBtn.disabled = !handle;
        saveBtn.title = handle ? "写回原文件（⌘/Ctrl+S）" : "这个文件没有写入权限句柄（比如经“拖入”打开），请用「另存为」";
        status.textContent = handle ? "" : "只能另存为";
        frame.contentWindow.addEventListener("keydown", onKey, true);
      },
      fail: function (msg) {
        status.textContent = "加载失败：" + msg;
      },
    };

    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && String(e.key).toLowerCase() === "s") {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey || !handle) saveAs();
        else save();
      }
    }
    function beforeUnload(e) {
      if (editor && editor.isDirty()) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    function fail(e) {
      if (e && e.name === "AbortError") return;
      status.textContent = "保存失败：" + (e && e.message ? e.message : e);
    }
    function write(target, text) {
      return target.createWritable().then(function (w) {
        return w.write(text).then(function () {
          return w.close();
        });
      });
    }
    function done(label) {
      editor.markSaved();
      status.textContent = label + " " + new Date().toLocaleTimeString();
    }

    function save() {
      if (!editor || !handle) return;
      if (!confirmed && !window.confirm("覆盖原文件「" + opts.name + "」？\n建议第一次先用「另存为」确认效果。")) return;
      confirmed = true;
      var text = editor.serialize();
      var perm = handle.requestPermission ? handle.requestPermission({ mode: "readwrite" }) : Promise.resolve("granted");
      perm
        .then(function (state) {
          if (state !== "granted") throw new Error("没有写入权限");
          return handle.getFile();
        })
        .then(function (f) {
          if (lastModified && f.lastModified !== lastModified && !window.confirm("原文件在打开编辑后被其他程序改过，仍要覆盖吗？")) {
            throw { name: "AbortError" };
          }
          return write(handle, text);
        })
        .then(function () {
          return handle.getFile();
        })
        .then(function (f) {
          lastModified = f.lastModified;
          done("已保存");
          if (opts.onSaved) opts.onSaved(f, handle);
        })
        .catch(fail);
    }

    function saveAs() {
      if (!editor) return;
      var text = editor.serialize();
      var suggested = opts.name.replace(/\.excalidraw$/i, "") + "-编辑.excalidraw";
      if (!window.showSaveFilePicker) {
        var a = el("a");
        a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
        a.download = suggested;
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
        done("已下载");
        return;
      }
      window
        .showSaveFilePicker({ suggestedName: suggested, types: [{ description: "Excalidraw", accept: { "application/json": [".excalidraw"] } }] })
        .then(function (target) {
          return write(target, text).then(function () {
            editor.markSaved();
            // 关掉编辑器、切到新文件标签：避免之后的「保存」仍指向旧文件
            close();
            if (opts.onSavedAs) opts.onSavedAs(target);
          });
        })
        .catch(fail);
    }

    function close() {
      if (editor && editor.isDirty() && !window.confirm("有未保存的修改，确定关闭吗？")) return;
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("keydown", onKey, true);
      delete window.MDVEditorHost;
      box.remove();
    }

    box.appendChild(bar);
    box.appendChild(frame);
    box.addEventListener("click", function (e) { e.stopPropagation(); });
    document.body.appendChild(box);
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("keydown", onKey, true);
    frame.src = "editor/index.html";
    frame.focus();
  }

  window.MDVExcalidrawEdit = { open: open };
})();
