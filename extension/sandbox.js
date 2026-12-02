window.addEventListener("message", function once(e) {
  if (e.source !== window.parent || !e.data || e.data.type !== "mdv-html") return;
  window.removeEventListener("message", once);
  document.open();
  document.write(String(e.data.html));
  document.close();
  // 相对链接在沙箱里解析不到：交给查看器按原文件位置打开
  window.addEventListener("click", function (ev) {
    var a = ev.target && ev.target.closest && ev.target.closest("a[href]");
    if (!a || ev.defaultPrevented) return;
    var href = a.getAttribute("href");
    if (!href || href.charAt(0) === "#" || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) return;
    ev.preventDefault();
    window.parent.postMessage({ type: "mdv-link", href: href }, "*");
  });
});
