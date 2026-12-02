/* 把本地 HTML 发给沙箱页渲染（沙箱页是独立的 opaque origin，拿不到扩展权限）。 */
window.MDVHtmlSandbox = {
  show: function (iframe, file) {
    iframe.addEventListener(
      "load",
      function () {
        file.text().then(function (html) {
          iframe.contentWindow.postMessage({ type: "mdv-html", html: html }, "*");
        });
      },
      { once: true }
    );
    iframe.src = "sandbox.html";
  },
};
