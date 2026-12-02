/* 把本地 HTML 发给沙箱页渲染（沙箱页是独立的 opaque origin，拿不到扩展权限）。
 * 沙箱里解析不了相对路径，也不允许加载外部脚本，发送前先改写：
 *   常见库的 CDN 引用 → 扩展自带副本；相对的脚本 / 样式 / 图片 / 字体 → 内联；其余外部脚本移除并提示。
 * 相对资源的来源有两种：按路径打开时直接读 file://；拖入或「打开」时在已授权的文件夹里读。 */
(function (root) {
  "use strict";

  var BUNDLED = [
    [/\/mermaid(\.min)?\.js$/i, "lib/mermaid.min.js", "mermaid"],
    [/\/marked(\.min)?\.js$/i, "lib/marked.min.js", "marked"],
    [/\/purify(\.min)?\.js$/i, "lib/purify.min.js", "DOMPurify"],
    [/\/highlight(\.min)?\.js$/i, "lib/highlight.min.js", "highlight.js"],
  ];
  var CDN = /^(https?:)?\/\/(cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com)\//i;
  var SCRIPT = /<script\b([^>]*?)\ssrc\s*=\s*(["'])(.*?)\2([^>]*)>\s*<\/script\s*>/gi;
  var LINK = /<link\b[^>]*>/gi;
  var IMG = /(<img\b[^>]*?\ssrc\s*=\s*)(["'])(.*?)\2/gi;
  // 只允许按引用方式读取对应类型的文件：防止 HTML 借相对路径把别的文本读进页面
  var TYPES = {
    script: /\.(js|mjs|cjs)$/i,
    style: /\.css$/i,
    asset: /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico|woff2?|ttf|otf|eot)$/i,
    page: /\.(html?|md|markdown|pdf|png|jpe?g|gif|webp|svg|json|txt)$/i,
  };
  var MAX_UP = 3; // 最多向上三层

  function isRemote(u) {
    return /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(u);
  }

  // 解析相对引用；类型不符、隐藏文件、根路径、向上层数过多时返回 ""
  function resolveRef(rel, base, type) {
    if (!base || !rel || isRemote(rel) || rel.charAt(0) === "/" || rel.charAt(0) === "#" || rel.charAt(0) === "?") return "";
    var target, dir;
    try {
      target = new URL(rel, base);
      dir = new URL("./", base).pathname.split("/").filter(Boolean);
    } catch (e) {
      return "";
    }
    var parts = target.pathname.split("/").filter(Boolean);
    var same = 0;
    while (same < dir.length && same < parts.length && dir[same] === parts[same]) same++;
    if (dir.length - same > MAX_UP) return "";
    var tail = parts.slice(same).map(function (p) {
      try {
        return decodeURIComponent(p);
      } catch (e) {
        return p;
      }
    });
    if (!tail.length || tail.some(function (p) { return p.charAt(0) === "." || p.indexOf("/") >= 0; })) return "";
    if (!TYPES[type].test(tail[tail.length - 1])) return "";
    target.search = "";
    target.hash = "";
    return target.href;
  }

  // 内联脚本里不能出现会提前结束标签或进入注释状态的字面序列
  function safeScript(code) {
    return code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\x21--");
  }

  // load(kind, url) → Promise<string>；kind: "bundled" | "local"（文本）| "data"（data: URL）
  function rewrite(html, sourceUrl, load) {
    var jobs = [], blocked = [], replaced = [], missing = [], deferred = [];

    function plan(regex, handle) {
      html.replace(regex, function () {
        var m = arguments;
        var job = handle(m);
        if (job) jobs.push(job.then(function (text) { return [m[0], text]; }));
        return m[0];
      });
    }

    function fetchRef(rel, base, type, kind) {
      var url = resolveRef(rel, base, type);
      var fail = function () {
        if (missing.indexOf(rel) < 0) missing.push(rel);
        return null;
      };
      return url ? load(kind, url).then(function (v) { return { url: url, value: v }; }, fail) : Promise.resolve(fail());
    }

    // 样式里的 @import 与 url()：相对于样式文件自身解析
    function css(text, base, depth) {
      var re = /@import\s+(?:url\(\s*)?(["'])([^"']+)\1\s*\)?([^;]*);|url\(\s*(["']?)([^"')]+)\4\s*\)/gi;
      var tasks = [];
      text.replace(re, function (all, q1, imp, media, q2, ref) {
        var rel = imp || ref;
        if (isRemote(rel) || rel.charAt(0) === "#") return all;
        if (imp) {
          if (depth >= 3) return all;
          tasks.push(fetchRef(rel, base, "style", "local").then(function (r) {
            if (!r) return [all, ""];
            return css(r.value, r.url, depth + 1).then(function (inner) {
              return [all, media.trim() ? "@media " + media.trim() + "{" + inner + "}" : inner];
            });
          }));
        } else {
          tasks.push(fetchRef(rel.split(/[?#]/)[0], base, "asset", "data").then(function (r) {
            return [all, r ? 'url("' + r.value + '")' : all];
          }));
        }
        return all;
      });
      return Promise.all(tasks).then(function (pairs) {
        pairs.forEach(function (p) {
          text = text.split(p[0]).join(p[1]);
        });
        return text;
      });
    }

    plan(SCRIPT, function (m) {
      var attrs = m[1] + " " + m[4], src = m[3];
      var isModule = /type\s*=\s*["']module["']/i.test(attrs);
      var isDeferred = /\sdefer\b/i.test(attrs) || isModule;
      function inline(code) {
        var tag = "<script" + (isModule ? ' type="module"' : "") + ">" + safeScript(code) + "\n</script>";
        if (!isDeferred || isModule) return tag;
        deferred.push(tag); // defer 的内联脚本会立即执行，挪到末尾保持时机
        return "";
      }
      if (isRemote(src)) {
        var path = src.split(/[?#]/)[0];
        var hit = CDN.test(src) && BUNDLED.filter(function (b) { return b[0].test(path); })[0];
        if (!hit) {
          blocked.push(src);
          return Promise.resolve("");
        }
        return load("bundled", hit[1]).then(function (code) {
          replaced.push(hit[2]);
          return inline(code);
        });
      }
      return fetchRef(src, sourceUrl, "script", "local").then(function (r) {
        return r ? inline(r.value) : "";
      });
    });

    plan(LINK, function (m) {
      var href = /\shref\s*=\s*(["'])(.*?)\1/i.exec(m[0]);
      if (!href || !/rel\s*=\s*["']?stylesheet/i.test(m[0]) || isRemote(href[2])) return null;
      return fetchRef(href[2], sourceUrl, "style", "local").then(function (r) {
        if (!r) return ""; // 沙箱里相对路径解析不到，留着只会多一条报错
        return css(r.value, r.url, 0).then(function (text) {
          return "<style>" + text.replace(/<\/(style)/gi, "<\\/$1") + "</style>";
        });
      });
    });

    plan(IMG, function (m) {
      if (isRemote(m[3])) return null;
      return fetchRef(m[3], sourceUrl, "asset", "data").then(function (r) {
        return m[1] + m[2] + (r ? r.value : "data:,") + m[2]; // 读不到时占位，避免多一条报错
      });
    });

    return Promise.all(jobs).then(function (pairs) {
      var out = html;
      pairs.forEach(function (p) {
        out = out.replace(p[0], function () { return p[1]; }); // 用函数避免 $ 被当成替换记号
      });
      if (deferred.length) {
        var tail = deferred.join("\n");
        var at = out.search(/<\/body\s*>(?![\s\S]*<\/body\s*>)/i);
        out = at >= 0 ? out.slice(0, at) + tail + out.slice(at) : out + tail;
      }
      return { html: out, blocked: blocked, missing: missing, replaced: replaced };
    });
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { rewrite: rewrite, resolveRef: resolveRef };
    return;
  }

  // ---- 已授权文件夹里的相对资源：用虚拟地址 dir://r/…，复用同一套解析规则 -------
  var PAD = "_/_/_/_/_/_/_/_/"; // 垫层：越过授权根目录的引用能被识别出来
  function dirUrl(segments) {
    return "dir://r/" + PAD + segments.map(encodeURIComponent).join("/");
  }
  function fileIn(rootDir, url) {
    var path = new URL(url).pathname.slice(1);
    if (path.indexOf(PAD) !== 0) return Promise.reject(new Error("outside"));
    var parts = path.slice(PAD.length).split("/").map(decodeURIComponent);
    var name = parts.pop();
    return parts
      .reduce(function (p, seg) {
        return p.then(function (d) { return d.getDirectoryHandle(seg); });
      }, Promise.resolve(rootDir))
      .then(function (d) { return d.getFileHandle(name); });
  }

  function store(mode, fn) {
    return new Promise(function (resolve) {
      var req = indexedDB.open("mdv-filemanager", 1);
      req.onupgradeneeded = function () { req.result.createObjectStore("workspace"); };
      req.onerror = function () { resolve([]); };
      req.onsuccess = function () {
        var out = [];
        var tx = req.result.transaction("workspace", mode);
        fn(tx.objectStore("workspace"), out);
        tx.oncomplete = function () { resolve(out); };
        tx.onerror = function () { resolve(out); };
      };
    });
  }
  function savedRoots() {
    return store("readonly", function (st, out) {
      var cur = st.openCursor();
      cur.onsuccess = function () {
        var c = cur.result;
        if (!c) return;
        if (c.value && c.value.kind === "directory") out.push(c.value);
        c.continue();
      };
    });
  }

  // 在已授权的根目录中找包含该文件的那个，返回 { root, base }
  function locate(handle, roots) {
    if (!handle || !handle.getFile || !roots.length) return Promise.resolve(null);
    var dir = roots[0];
    var granted = dir.queryPermission ? dir.queryPermission({ mode: "read" }) : Promise.resolve("granted");
    return granted
      .then(function (state) {
        return state === "granted" ? dir.resolve(handle) : null;
      })
      .catch(function () { return null; })
      .then(function (segs) {
        return segs ? { root: dir, base: dirUrl(segs) } : locate(handle, roots.slice(1));
      });
  }

  // 没有句柄（只有文件快照）时按文件名和大小在所选目录里查找
  function search(dir, file) {
    var queue = [[dir, []]], visited = 0;
    function next() {
      if (!queue.length || visited++ > 400) return Promise.resolve(null);
      var item = queue.shift();
      return (async function () {
        for await (var entry of item[0].values()) {
          if (entry.kind === "file" && entry.name === file.name) {
            var f = await entry.getFile();
            if (f.size === file.size) return item[1].concat(entry.name);
          } else if (entry.kind === "directory" && entry.name.charAt(0) !== "." && entry.name !== "node_modules" && item[1].length < 6) {
            queue.push([entry, item[1].concat(entry.name)]);
          }
        }
        return null;
      })().then(function (found) { return found || next(); });
    }
    return next();
  }

  function dataUrl(blob) {
    return new Promise(function (resolve, reject) {
      if (blob.size > 8 * 1024 * 1024) return reject(new Error("too large"));
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }
  var MIME = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" };

  function loader(dir) {
    return function (kind, url) {
      var blob;
      if (/^dir:/.test(url)) {
        blob = fileIn(dir, url).then(function (h) { return h.getFile(); });
      } else {
        blob = fetch(url).then(function (r) { return r.blob(); });
      }
      return blob.then(function (b) {
        if (kind !== "data") return b.text();
        var ext = url.split(".").pop().toLowerCase();
        return dataUrl(new Blob([b], { type: MIME[ext] || b.type || "application/octet-stream" }));
      });
    };
  }

  // 页面里的相对链接：解析后在查看器里开新标签
  var active = null; // { frame, base, root }
  var lastOpen = 0;
  window.addEventListener("message", function (e) {
    if (!active || e.source !== active.frame.contentWindow || !e.data || e.data.type !== "mdv-link") return;
    if (Date.now() - lastOpen < 800) return;
    lastOpen = Date.now();
    var url = resolveRef(String(e.data.href).split(/[?#]/)[0], active.base, "page");
    if (!url) return;
    if (/^file:/.test(url)) {
      window.MarkdownShow.loadHandle(window.MDVPathHandle(url));
      return;
    }
    fileIn(active.root, url).then(window.MarkdownShow.loadHandle, function () {
      window.alert("在已授权的文件夹里找不到链接的文件：" + e.data.href);
    });
  });

  // 有被替换或加载不了的资源时，在角落说明并给出办法
  function notice(iframe, res, ctx) {
    var parts = [];
    if (res.replaced.length) parts.push("已用扩展自带版本替代：" + res.replaced.join("、") + "（版本可能与页面要求不同）");
    if (res.blocked.length) parts.push("扩展内无法加载 " + res.blocked.length + " 个外部脚本");
    if (res.missing.length) parts.push(ctx.base ? "未找到 " + res.missing.length + " 个本地资源" : "样式和脚本未加载：需要授权这个文件所在的文件夹");
    if (!parts.length || !iframe.parentNode) return;
    var box = document.createElement("div");
    box.className = "mdv-html-note";
    var text = document.createElement("span");
    text.textContent = parts.join("；");
    text.title = res.blocked.concat(res.missing).join("\n");
    box.appendChild(text);
    function button(label, fn) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.addEventListener("click", fn);
      box.appendChild(b);
    }
    if (res.missing.length && !/^file:/.test(ctx.base) && window.showDirectoryPicker) {
      button("授权所在文件夹", function () {
        window
          .showDirectoryPicker({ id: "mdv-html-assets" })
          .then(function (dir) {
            var found = ctx.handle ? dir.resolve(ctx.handle) : search(dir, ctx.file);
            return found.then(function (segs) {
              if (!segs) throw new Error("所选文件夹里没有这个文件，请选它所在的目录或上层目录");
              return store("readwrite", function (st) { st.put(dir, "root:" + dir.name); }).then(function () {
                box.remove();
                ctx.picked = { root: dir, base: dirUrl(segs) };
                render(iframe, ctx);
              });
            });
          })
          .catch(function (err) {
            if (err && err.name !== "AbortError") window.alert(err.message || String(err));
          });
      });
    }
    if (/^file:/.test(ctx.base)) {
      button("用浏览器原生打开", function () {
        chrome.tabs.create({ url: ctx.base });
      });
    }
    button("×", function () { box.remove(); });
    iframe.parentNode.appendChild(box);
  }

  function render(iframe, ctx) {
    var where = ctx.file.sourceUrl
      ? Promise.resolve({ root: null, base: ctx.file.sourceUrl })
      : ctx.picked
        ? Promise.resolve(ctx.picked)
        : savedRoots().then(function (roots) { return locate(ctx.handle, roots); });
    iframe.addEventListener(
      "load",
      function () {
        where.then(function (at) {
          ctx.base = at ? at.base : "";
          active = { frame: iframe, base: ctx.base, root: at && at.root };
          return ctx.file
            .text()
            .then(function (html) { return rewrite(html, ctx.base, loader(at && at.root)); })
            .then(function (res) {
              if (!iframe.isConnected) return;
              iframe.contentWindow.postMessage({ type: "mdv-html", html: res.html }, "*");
              notice(iframe, res, ctx);
            });
        });
      },
      { once: true }
    );
    iframe.src = "sandbox.html?" + Date.now(); // 重新渲染时强制整页重载
  }

  root.MDVHtmlSandbox = {
    show: function (iframe, file, handle) {
      render(iframe, { file: file, handle: handle || null, base: "", picked: null });
    },
  };
})(typeof self !== "undefined" ? self : this);
