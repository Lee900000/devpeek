/* 官方 Excalidraw 编辑器页面（放在 iframe 里，点「编辑」时才加载）。
 * 只负责“载入 → 编辑 → 序列化”；读写文件由父页面处理。 */
import React from "react";
import { createRoot } from "react-dom/client";
import { Excalidraw, loadFromBlob, serializeAsJSON, getSceneVersion } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";

let api = null;
let saved = null; // 上次载入/保存时的场景指纹

function fingerprint() {
  const els = api.getSceneElementsIncludingDeleted();
  return [getSceneVersion(els), Object.keys(api.getFiles()).length, api.getAppState().viewBackgroundColor].join("|");
}

async function start() {
  const host = window.parent && window.parent.MDVEditorHost;
  const root = createRoot(document.getElementById("root"));
  if (!host) {
    root.render(<p style={{ padding: 24 }}>请在 Markdown Show 里打开 .excalidraw 文件后点击「编辑」。</p>);
    return;
  }
  try {
    const scene = await loadFromBlob(new Blob([host.text], { type: "application/json" }), null, null);
    root.render(
      <Excalidraw
        langCode="zh-CN"
        name={host.name.replace(/\.excalidraw$/i, "")}
        initialData={{ elements: scene.elements, appState: scene.appState, files: scene.files, scrollToContent: true }}
        excalidrawAPI={(a) => {
          api = a;
          // 等首帧完成（含字体加载引起的尺寸修正）后记录基线
          setTimeout(() => {
            saved = fingerprint();
            host.ready({
              serialize: () => serializeAsJSON(api.getSceneElements(), api.getAppState(), api.getFiles(), "local"),
              isDirty: () => fingerprint() !== saved,
              markSaved: () => {
                saved = fingerprint();
              },
            });
          }, 800);
        }}
      />
    );
  } catch (e) {
    host.fail(e && e.message ? e.message : String(e));
  }
}
start();
