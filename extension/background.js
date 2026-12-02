/* 工具栏图标打开查看器；任何受支持的本地文件（拖进浏览器或在地址栏打开）都用查看器展示。 */
importScripts("lib/filetree-core.js"); // 与查看器共用同一份“支持的类型”判断

function viewerUrl(fileUrl) {
  return chrome.runtime.getURL("viewer.html") + (fileUrl ? "?file=" + encodeURIComponent(fileUrl) : "");
}

// 返回可用查看器打开的本地文件地址；目录、远程地址、不支持的类型返回 ""
function supported(url) {
  if (!/^file:\/\//i.test(url || "")) return "";
  var p = url.replace(/[?#].*$/, "");
  var name = p.split("/").pop();
  try {
    name = decodeURIComponent(name);
  } catch (e) {
    /* 保持原样 */
  }
  return name && self.MDVFileTreeCore.isOpenable(name) ? p : "";
}

// 没开「允许访问文件网址」时读不了文件，保持浏览器默认行为
function whenFileAccess(fn) {
  chrome.extension.isAllowedFileSchemeAccess(function (ok) {
    if (ok) fn();
  });
}

chrome.action.onClicked.addListener(function (tab) {
  var p = supported(tab && tab.url);
  if (p) chrome.tabs.update(tab.id, { url: viewerUrl(p) });
  else chrome.tabs.create({ url: viewerUrl() });
});

chrome.webNavigation.onBeforeNavigate.addListener(
  function (d) {
    var p = d.frameId === 0 && supported(d.url);
    if (p) {
      whenFileAccess(function () {
        chrome.tabs.update(d.tabId, { url: viewerUrl(p) });
      });
    }
  },
  { url: [{ schemes: ["file"] }] }
);
