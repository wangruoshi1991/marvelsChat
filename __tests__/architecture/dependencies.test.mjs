import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { compareDependencies, inspectSources, lineReport } from "../../scripts/architecture/source.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));

function fixture(t, files) {
  const initial = process.cwd();
  const root = mkdtempSync(path.join(os.tmpdir(), "miaoxun-architecture-"));
  t.after(() => {
    process.chdir(initial);
    rmSync(root, { recursive: true, force: true });
  });
  process.chdir(root);
  for (const [file, code] of Object.entries(files)) {
    const location = path.join("MiaoxunRN/src", file);
    mkdirSync(path.dirname(location), { recursive: true });
    writeFileSync(location, code);
  }
}

function runtimeCheck(config = ".dependency-cruiser.js") {
  return spawnSync(path.join(repo, "node_modules/.bin/depcruise"), [
    "--config", path.join(repo, config),
    "--output-type", "err", "MiaoxunRN/src",
  ], { encoding: "utf8" });
}

test("checks each layer with real resolved imports and re-exports", async t => {
  fixture(t, {
    "models/id.ts": "export type ID = string;",
    "shared/format.ts": "export const format = String;",
    "app/navigation.ts": "export const open = () => {};",
    "services/http.ts": "export const http = () => {};",
    "features/chat/view.ts": "export type Row = string; export const view = 1;",
    "features/chat/index.ts": 'export { view } from "./view";',
    "features/chat/public.ts": 'export type { Row } from "./view";',
    "features/chat/parts/index.ts": 'export { view } from "../view";',
    "models/good.ts": 'export type { ID } from "./id";',
    "models/bad.ts": [
      'export type { Row } from "../features/chat/view";',
      'export { open } from "../app/navigation";',
      'export { http } from "../services/http";',
    ].join("\n"),
    "shared/good.ts": 'export type { ID } from "../models/id";',
    "shared/bad.ts": 'import { Row } from "../features/chat/view"; export type A = Row;',
    "services/api/good.ts": 'export { http } from "../http";',
    "services/api/bad.ts": 'export const read = () => import("../../features/chat/view");',
    "features/search/good.ts": [
      'export { view } from "../chat";',
      'export type { Row } from "../chat/public";',
    ].join("\n"),
    "features/search/bad.ts": [
      'export type { Row } from "../chat/view";',
      'export { view } from "../chat/parts";',
    ].join("\n"),
  });
  const { dependencies } = await inspectSources();
  assert.deepEqual(dependencies.sort(), [
    ["models-independent", "type", "models/bad.ts", "features/chat/view.ts"],
    ["models-independent", "runtime", "models/bad.ts", "app/navigation.ts"],
    ["models-independent", "runtime", "models/bad.ts", "services/http.ts"],
    ["shared-no-features", "type", "shared/bad.ts", "features/chat/view.ts"],
    ["api-no-features", "runtime", "services/api/bad.ts", "features/chat/view.ts"],
    ["feature-public-api", "type", "features/search/bad.ts", "features/chat/view.ts"],
    ["feature-public-api", "runtime", "features/search/bad.ts", "features/chat/parts/index.ts"],
  ].sort());
});

test("CI gates runtime cycles independently of type cycles and layer violations", t => {
  fixture(t, {
    "shared/a.ts": 'import "../features/chat/b"; export type A = string;',
    "features/chat/b.ts": 'import type { A } from "../../shared/a"; export type B = A;',
  });
  const config = "scripts/architecture/runtime-cycles.cjs";
  const allowed = runtimeCheck(config);
  assert.equal(allowed.status, 0, allowed.stderr);
  writeFileSync("MiaoxunRN/src/features/chat/b.ts", 'import "../../shared/a";');
  const blocked = runtimeCheck(config);
  assert.equal(blocked.status, 1, blocked.stderr);
  assert.match(blocked.stdout + blocked.stderr, /no-runtime-cycle/);
  assert.doesNotMatch(blocked.stdout + blocked.stderr, /shared-no-features/);
});

test("type cycles and file lengths are informational, including untracked files", async t => {
  fixture(t, {
    "models/a.ts": 'import type { B } from "./b"; export type A = { b: B };',
    "models/b.ts": 'import type { A } from "./a"; export type B = { a: A };',
    "new.ts": "\n".repeat(600),
    "large.ts": "\n".repeat(799) + "// last line",
    "view.tsx": "\n".repeat(801),
    "existing.ts": "\n\n",
    "__tests__/ignored.ts": "\n".repeat(801),
    "ignored.d.ts": "\n".repeat(801),
  });
  const result = runtimeCheck();
  assert.equal(result.status, 0, result.stderr);
  const { dependencies, cycles, lines } = await inspectSources();
  assert.deepEqual(dependencies, []);
  assert.equal(cycles.length, 1);
  assert.deepEqual(cycles[0].sort(), ["models/a.ts", "models/b.ts"]);
  assert.deepEqual(lineReport(lines, { "existing.ts": 1 }).sort(), [
    "GROW existing.ts 1 -> 2",
    "NEW large.ts 800",
    "WARN view.tsx 801",
  ]);
});

test("a shorter type cycle cannot mask a runtime cycle", t => {
  fixture(t, {
    "models/a.ts": 'import "./b"; export type A = string;',
    "models/b.ts": 'import type { A } from "./a"; import "./c"; export type B = A;',
    "models/c.ts": 'import "./a";',
  });
  const result = runtimeCheck();
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout + result.stderr, /no-runtime-cycle/);
});

test("both scans resolve the iOS implementation ahead of native and generic files", async t => {
  fixture(t, {
    "shared/view.ts": 'import "../features/chat/list";',
    "features/chat/list.ios.tsx": 'import "../../shared/view";',
    "features/chat/list.native.tsx": "export {};",
    "features/chat/list.tsx": "export {};",
  });
  const { dependencies } = await inspectSources();
  assert.deepEqual(dependencies, [
    ["shared-no-features", "runtime", "shared/view.ts", "features/chat/list.ios.tsx"],
  ]);
  const result = runtimeCheck();
  // depcruise returns the count of errors. check-architecture.sh maps it to 1.
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stdout + result.stderr, /shared-no-features/);
  assert.match(result.stdout + result.stderr, /no-runtime-cycle/);
});

test("exceptions match exact edges, flag expired entries and reject runtime upgrades", () => {
  const edge = ["shared-no-features", "type", "shared/a.ts", "features/chat/view.ts"];
  const upgraded = [...edge];
  upgraded[1] = "runtime";
  assert.deepEqual(compareDependencies([edge], [edge]), []);
  assert.deepEqual(compareDependencies([upgraded], [edge]), [
    "NEW " + upgraded.join(" "),
    "STALE " + edge.join(" "),
  ]);
});
