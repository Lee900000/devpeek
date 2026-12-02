/* 扩展查看器附加能力：按本地路径读取任意支持的文件，以及 ?file= 直达。
 * 需要在扩展详情页开启「允许访问文件网址」。 */
(function () {
  "use strict";

  var MIME = {
    pdf: "application/pdf", html: "text/html", htm: "text/html", svg: "image/svg+xml",
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
    bmp: "image/bmp", avif: "image/avif", ico: "image/x-icon",
  };

  function toFileUrl(p) {
    p = p.trim().replace(/^["']|["']$/g, ""); // 去掉粘贴带入的引号
    if (/^file:\/\//i.test(p)) return p;
    if (p.charAt(0) !== "/") return null;
    return "file://" + p.split("/").map(encodeURIComponent).join("/");
  }
  function baseName(url) {
    var last = url.replace(/[?#].*$/, "").split("/").pop() || "untitled.md";
    try {
      return decodeURIComponent(last);
    } catch (e) {
      return last;
    }
  }

  // 只读的“类文件句柄”：每次 getFile 都重新读盘，所以「刷新」能看到最新内容
  function pathHandle(url) {
    var name = baseName(url);
    var ext = name.split(".").pop().toLowerCase();
    return {
      kind: "file",
      name: name,
      getFile: function () {
        return fetch(url)
          .then(function (res) {
            return res.blob();
          })
          .then(function (blob) {
            var file = new File([blob], name, { type: MIME[ext] || "text/plain" });
            file.sourceUrl = url; // HTML 预览据此找同目录的脚本和样式
            return file;
          })
          .catch(function () {
            throw new Error("无法读取 " + name + "。请确认路径存在，并在扩展详情页开启「允许访问文件网址」");
          });
      },
    };
  }

  function loadPath(raw) {
    var url = toFileUrl(raw);
    if (!url) {
      window.MarkdownShow.showError("请输入以 / 开头的绝对路径，例如 /Users/you/doc.md");
      return;
    }
    window.MarkdownShow.loadHandle(pathHandle(url));
  }

  var input = document.getElementById("mdv-path-input");
  document.getElementById("mdv-path-go").addEventListener("click", function () {
    loadPath(input.value);
  });
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") loadPath(input.value);
  });

  window.MDVPathHandle = pathHandle; // HTML 预览里的相对链接按路径打开时用

  var f = new URLSearchParams(location.search).get("file");
  if (f) {
    input.value = f;
    loadPath(f);
  }
})();
