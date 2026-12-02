const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const ex = require("../lib/excalidraw-core.js");

const base = { x: 0, y: 0, width: 100, height: 50, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", opacity: 100 };
const el = (o) => Object.assign({ id: Math.random().toString(36) }, base, o);
const doc = (elements, extra) => JSON.stringify(Object.assign({ type: "excalidraw", version: 2, elements }, extra));

test("rejects non-excalidraw input", () => {
  assert.throws(() => ex.parse("not json"), /JSON/);
  assert.throws(() => ex.parse('{"a":1}'), /excalidraw/);
});

test("draws shapes and skips deleted elements", () => {
  const r = ex.render(doc([el({ type: "rectangle" }), el({ type: "ellipse" }), el({ type: "diamond" }), el({ type: "rectangle", isDeleted: true, strokeColor: "#abcdef" })]));
  assert.match(r.svg, /^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(r.svg, /<rect/);
  assert.match(r.svg, /<ellipse/);
  assert.match(r.svg, /<polygon/);
  assert.doesNotMatch(r.svg, /#abcdef/);
  assert.equal(r.count, 3);
});

test("arrow gets a head, line does not; dashed style applied", () => {
  const pts = [[0, 0], [100, 0]];
  const a = ex.render(doc([el({ type: "arrow", points: pts, endArrowhead: "arrow", strokeStyle: "dashed" })])).svg;
  const l = ex.render(doc([el({ type: "line", points: pts })])).svg;
  assert.equal((a.match(/<path/g) || []).length, 2);
  assert.equal((l.match(/<path/g) || []).length, 1);
  assert.match(a, /stroke-dasharray/);
});

test("text is escaped, split into lines and collected", () => {
  const r = ex.render(doc([el({ type: "text", text: "<script>\n商户", fontSize: 20, lineHeight: 1.25 })]));
  assert.doesNotMatch(r.svg, /<script/);
  assert.match(r.svg, /&lt;script&gt;/);
  assert.deepEqual(r.texts, ["<script>\n商户"]);
  assert.deepEqual([r.textBoxes[0].x, r.textBoxes[0].y], [24, 24]);
});

test("only data:image urls are embedded; hostile colors are dropped", () => {
  const r = ex.render(doc([el({ type: "image", fileId: "a" }), el({ type: "image", fileId: "b" }), el({ type: "rectangle", strokeColor: 'red" onload="x' })], {
    files: { a: { dataURL: "data:image/png;base64,AAAA" }, b: { dataURL: "https://evil.test/x.png" } },
  }));
  assert.match(r.svg, /data:image\/png/);
  assert.doesNotMatch(r.svg, /evil\.test|onload/);
});

test("empty drawing still produces a valid svg", () => {
  assert.match(ex.render(doc([])).svg, /viewBox="-?\d+ -?\d+ \d+ \d+"/);
});

const dir = "/Users/karp/Code/架构图";
test("renders real local files", { skip: !fs.existsSync(dir) }, () => {
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".excalidraw"))) {
    const r = ex.render(fs.readFileSync(dir + "/" + f, "utf8"));
    assert.ok(r.count > 0, f);
    assert.doesNotMatch(r.svg.replace(/data:image[^"]*/g, ""), /NaN|undefined/, f);
  }
});
