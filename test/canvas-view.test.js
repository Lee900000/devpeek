const test = require("node:test");
const assert = require("node:assert/strict");
const cv = require("../lib/canvas-view.js");

test("zoomAt keeps the point under the cursor still", () => {
  const v = { x: 40, y: -20, z: 0.5 };
  const n = cv.zoomAt(v, 300, 200, 2);
  assert.equal((300 - n.x) / n.z, (300 - v.x) / v.z);
  assert.equal((200 - n.y) / n.z, (200 - v.y) / v.z);
  assert.equal(n.z, 2);
});

test("zoom is clamped to 5%..3000%", () => {
  assert.equal(cv.zoomAt({ x: 0, y: 0, z: 1 }, 0, 0, 999).z, 30);
  assert.equal(cv.zoomAt({ x: 0, y: 0, z: 1 }, 0, 0, 0).z, 0.05);
});

test("fit centers content and never enlarges beyond 100%", () => {
  const big = cv.fit(2000, 1000, 1040, 640);
  assert.equal(big.z, 0.5);
  assert.deepEqual([big.x, big.y], [20, 70]);
  assert.equal(cv.fit(100, 100, 1000, 800).z, 1);
});

test("centerOn puts a box in the middle of the viewport", () => {
  const v = cv.centerOn({ x: 100, y: 100, w: 20, h: 10 }, 800, 600, 1);
  assert.deepEqual(v, { x: 290, y: 195, z: 1 });
});

test("focus aligns tall boxes to their top instead of the empty middle", () => {
  const v = cv.focus({ x: 400, y: 3000, w: 800, h: 2600 }, 440, 600, 1);
  assert.equal(v.z, 0.5);
  assert.equal(3000 * v.z + v.y, 20);
  assert.equal(400 * v.z + v.x, 20);
});
