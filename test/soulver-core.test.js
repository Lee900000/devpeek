const test = require("node:test");
const assert = require("node:assert/strict");
const sv = require("../lib/soulver-core.js");

const run = (...lines) => sv.evaluate(lines);
const shown = (...lines) => run(...lines).lines.map((l) => l.display);

test("arithmetic, precedence, full-width and unicode operators", () => {
  assert.deepEqual(shown("1 + 1  ", "2 + 3 × 4", "（ 10 − 4） ÷ 3", "100 × (1 −0.0006 × 500 )", "-2 ^ 2"), ["2", "14", "2", "70", "-4"]);
});

test("variables with Chinese names; total skips assignments", () => {
  const r = run("1 + 1  ", "变量1  = 100 ", "变量2 = 2", "", "变量1 + 变量2", "变量1 × 变量2", "变量1 / 变量2", "", "/ /  备注 禁止输出", "（ 变量1 × 变量2） + 变量1 ", "");
  assert.deepEqual(r.lines.map((l) => l.display), ["2", "100", "2", "", "102", "200", "50", "", "", "300", ""]);
  assert.equal(r.total, 654);
});

test("comments, headings, thousands separators and unit suffixes", () => {
  assert.deepEqual(shown("12,345.67 // 示例单价", "1,000 usdt // 示例金额", "20 倍", "## 标题 1+1", "5 + 5  # 说明"), ["12,345.67", "1,000", "20", "", "10"]);
});

test("percent and functions", () => {
  assert.deepEqual(shown("200 + 10%", "200 - 10%", "200 × 10%", "5%", "ceil(1.2) + floor(1.8)", "round(2.5)", "max(1, 2, 3)"), ["220", "180", "20", "0.05", "3", "3", "3"]);
});

test("prev refers to the previous result", () => {
  assert.deepEqual(shown("40", "prev + 2", "上一行 × 2"), ["40", "42", "84"]);
});

test("float noise is hidden and prose is never guessed", () => {
  assert.deepEqual(shown("0.1 + 0.2", "总额 = 手工填写", "12,000.50 1,000", "( 1 ) 1 × 0.3", "1 / 0", "示例参数 ："),["0.3", "", "", "", "", ""]);
});

test("rejects non-soulver input", () => {
  assert.throws(() => sv.parse("x"), /JSON/);
  assert.throws(() => sv.parse("{}"), /slvr/);
});

const file = JSON.stringify({ version: 4, localeID: "zh_CN", extra: 1, sections: [{ id: "s", lines: [
  { expression: "## 标题" },
  { expression: "12,000.50 1,000", rawResult: "1000", formattedResult: "1,000" },
  { expression: "2 × 3", rawResult: "6", formattedResult: "6", lineReference: { UID: "k" } },
] }] });

test("unsupported unchanged lines keep the saved result and are flagged", () => {
  const doc = sv.parse(file);
  const r = sv.evaluate(doc.text.split("\n"), doc.originals);
  assert.deepEqual([r.lines[1].display, r.lines[1].saved], ["1,000", true]);
  assert.equal(r.total, 1006);
});

test("serialize preserves unknown fields and untouched lines", () => {
  const doc = sv.parse(file);
  const same = JSON.parse(sv.serialize(doc, doc.text));
  assert.deepEqual(same, JSON.parse(file));
  const out = JSON.parse(sv.serialize(doc, "## 标题\n新行 = 5\n12,000.50 1,000\n2 × 4"));
  assert.equal(out.extra, 1);
  assert.equal(out.sections[0].id, "s");
  const l = out.sections[0].lines;
  assert.deepEqual(l[1], { expression: "新行 = 5", rawResult: "5", formattedResult: "5" });
  assert.equal(l[2].formattedResult, "1,000");
  assert.deepEqual(l[3], { expression: "2 × 4", rawResult: "8", formattedResult: "8", lineReference: { UID: "k" } });
});

test("a new empty document round-trips", () => {
  const doc = sv.parse(sv.blank());
  assert.equal(JSON.parse(sv.serialize(doc, "1+1")).sections[0].lines[0].formattedResult, "2");
});

test("rounding functions ignore binary float noise", () => {
  assert.deepEqual(shown("ceil(1.1 × 100)", "floor(0.57 × 100)", "( 3,000 + 1,000 )× 5 /( 1,000 × 5 / 800 + 3,000 × 5 / 120 )"), ["110", "57", "152.380952381"]);
});
