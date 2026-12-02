const test = require("node:test");
const assert = require("node:assert/strict");
const { rewrite, resolveRef } = require("../extension/html-sandbox-host.js");

test("relative references are limited by type, hidden files and depth", () => {
  const base = "file:///u/a/b/c/d/p.html";
  assert.equal(resolveRef("assets/s.css", base, "style"), "file:///u/a/b/c/d/assets/s.css");
  assert.equal(resolveRef("../../_shared/x.js", base, "script"), "file:///u/a/b/_shared/x.js");
  for (const [rel, type] of [["../../../../x.js", "script"], ["notes.txt", "style"], ["id_rsa", "asset"], [".env.css", "style"], ["../.ssh/a.js", "script"], ["/etc/a.js", "script"], ["file:///x.js", "script"], ["a%2F..%2Fx.js", "script"]]) {
    assert.equal(resolveRef(rel, base, type), "", rel);
  }
});

test("stylesheet imports, fonts and images are inlined relative to their own file", async () => {
  const f = { "file:///a/fonts/fonts.css": '@import "more.css";@font-face{src:url(f.woff2?v=1) format("woff2")}', "file:///a/fonts/more.css": "i{}", "file:///a/fonts/f.woff2": "data:font/woff2;base64,AA", "file:///a/i.png": "data:image/png;base64,BB" };
  const r = await rewrite('<link rel="stylesheet" href="fonts/fonts.css"><img alt="" src="i.png">', "file:///a/p.html", (_, u) => (u in f ? Promise.resolve(f[u]) : Promise.reject(new Error("404"))));
  assert.match(r.html, /i\{\}/);
  assert.match(r.html, /url\("data:font\/woff2;base64,AA"\) format/);
  assert.match(r.html, /src="data:image\/png;base64,BB"/);
  assert.deepEqual(r.missing, []);
});

const files = { "lib/mermaid.min.js": "window.mermaid={};var s='</script><!--';var d='$&'", "file:///a/_shared/x.js": "X=1", "file:///a/s.css": "body{}" };
const load = (_, u) => (u in files ? Promise.resolve(files[u]) : Promise.reject(new Error("404")));

test("CDN libraries use bundled copies, local assets are inlined, others reported", async () => {
  const r = await rewrite('<head><link rel="stylesheet" href="s.css"><script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script></head><body><script src="_shared/x.js"></script><script src="https://example.com/t.js"></script><script src="no.js"></script></body>', "file:///a/p.html", load);
  assert.match(r.html, /window\.mermaid=\{\}/);
  assert.match(r.html, /<\\\/script><\\x21--/);
  assert.match(r.html, /d='\$&'/);
  assert.match(r.html, /X=1/);
  assert.match(r.html, /<style>body\{\}<\/style>/);
  assert.doesNotMatch(r.html, /\ssrc=/);
  assert.deepEqual([r.replaced, r.blocked, r.missing], [["mermaid"], ["https://example.com/t.js"], ["no.js"]]);
});

test("without a source path local assets are reported, and deferred scripts move to the end", async () => {
  const a = await rewrite('<script src="x.js"></script>', "", load);
  assert.deepEqual(a.missing, ["x.js"]);
  const b = await rewrite('<head><script defer src="_shared/x.js"></script></head><body><p>hi</p></body>', "file:///a/p.html", load);
  assert.ok(b.html.indexOf("X=1") > b.html.indexOf("<p>hi</p>"));
});
