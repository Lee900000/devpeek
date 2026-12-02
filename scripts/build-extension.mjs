// 生成可加载的扩展目录 extension-dist/ = 网页版代码 + extension/ 里的扩展专有文件。
// 用法：node scripts/build-extension.mjs
import { cp, rm, mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "extension-dist");
const from = (p) => path.join(root, p);
const to = (p) => path.join(out, p);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const f of ["app.css", "app.js", "filemanager.js", "embed.js", "lib", "editor", "sample.md", "about.html", "help.html", "privacy.html", "pages.css", "store-assets"]) {
  await cp(from(f), to(f), { recursive: true, filter: (s) => !s.endsWith(".DS_Store") });
}
await cp(from("extension"), out, { recursive: true, filter: (s) => !s.endsWith(".DS_Store") });

// viewer.html 由网页版 index.html 派生，避免两份页面各自走样
let html = await readFile(from("index.html"), "utf8");
function swap(find, replace) {
  if (!html.includes(find)) throw new Error("index.html 结构已变化，找不到：" + find);
  html = html.replace(find, replace);
}
swap('<link rel="manifest" href="manifest.webmanifest" />', "");
swap("</head>", '  <link rel="stylesheet" href="viewer_extra.css" />\n  </head>');
swap('<div class="mdv-landing-actions">', '<div class="mdv-path-row">\n          <input id="mdv-path-input" type="text" spellcheck="false" placeholder="/Users/you/doc.md" />\n          <button id="mdv-path-go">展示</button>\n        </div>\n        <div class="mdv-landing-actions">');
swap('<script src="app.js', '<script src="html-sandbox-host.js"></script>\n    <script src="app.js');
swap("</body>", '  <script src="viewer_extra.js"></script>\n  </body>');
html = html.replace(/\?v=\d+/g, "");
await writeFile(to("viewer.html"), html);
// Chrome 加载内容脚本时拒绝含 Unicode 非字符（如 mermaid 里的 U+FFFF）的文件，认为“不是 UTF-8”。
// 这类字符只出现在字符串/正则字面量里，转成 \\uXXXX 写法语义不变。
const NONCHAR = /[\uFDD0-\uFDEF\uFFFE\uFFFF]/g;
for (const name of await readdir(to("lib"))) {
  if (!name.endsWith(".js")) continue;
  const code = await readFile(to("lib/" + name), "utf8");
  const safe = code.replace(NONCHAR, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  if (safe !== code) await writeFile(to("lib/" + name), safe);
}
console.log("已生成 " + out);
