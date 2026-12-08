const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { hasTsCheck, pragmaProblems, inTscScope, MONEY_MODELS } = require("./check-js-types.js");

const ROOT = path.resolve(__dirname, "..");

test("chỉ thị chỉ tính khi đứng trước dòng mã đầu tiên", () => {
  assert.ok(hasTsCheck("// @ts-check\n'use strict';\n"));
  assert.ok(hasTsCheck("/* Giới thiệu\n * nhiều dòng */\n// @ts-check\nconst a = 1;\n"));
  assert.ok(!hasTsCheck("const a = 1;\n// @ts-check\n"));
  assert.ok(!hasTsCheck("// bật // @ts-check sau\nconst a = 1;\n"));
});

test("model tính tiền bỏ chỉ thị thì đỏ; chỉ thị ngoài phạm vi tsconfig cũng đỏ", () => {
  const required = ["cong-no-web-handoff/preview/a-model.js"];
  const file = (name, on) => ({ name, text: on ? "// @ts-check\n" : "const a = 1;\n" });
  assert.deepEqual(pragmaProblems([file(required[0], true)], required), []);
  assert.match(pragmaProblems([file(required[0], false)], required)[0], /a-model\.js: model tính tiền phải giữ/);
  assert.match(pragmaProblems([], required)[0], /a-model\.js/);
  const outside = pragmaProblems([file(required[0], true), file("scripts/b.js", true)], required);
  assert.match(outside[0], /^scripts\/b\.js: .*ngoài phạm vi tsconfig\.json/);
});

test("phạm vi khớp tsconfig.json và danh sách model tiền trỏ tới file có thật", () => {
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, "tsconfig.json"), "utf-8"));
  assert.deepEqual(config.include, ["cong-no-web-handoff/preview/*.js", "cong-no-web-handoff/preview/types/*.d.ts"]);
  assert.deepEqual(config.exclude, [
    "cong-no-web-handoff/preview/so-khach-v7-pack.js",
    "cong-no-web-handoff/preview/test-*.js",
  ]);
  assert.ok(!inTscScope("cong-no-web-handoff/preview/so-khach-v7-pack.js"));
  assert.ok(!inTscScope("cong-no-web-handoff/preview/test-so-khach-v7.js"));
  assert.ok(!inTscScope("cong-no-web-handoff/preview/types/x.js"));
  for (const file of MONEY_MODELS) {
    assert.ok(inTscScope(file), file);
    assert.ok(fs.existsSync(path.join(ROOT, file)), file);
  }
});
