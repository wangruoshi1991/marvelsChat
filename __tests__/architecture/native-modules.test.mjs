import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { checkNativeModules } from "../../scripts/architecture/native-modules.mjs";

async function check(t, sources) {
  const root = await mkdtemp(path.join(os.tmpdir(), "miaoxun-native-modules-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [file, content] of Object.entries(sources)) {
    const location = path.join(root, "MiaoxunRN/src", file);
    await mkdir(path.dirname(location), { recursive: true });
    await writeFile(location, content);
  }
  const errors = await checkNativeModules(root);
  return errors.map(error => {
    assert.match(error, /NativeModules.*services\/native\//);
    return error.split(": ")[0];
  }).sort();
}

test("blocks named imports and re-exports across the mobile app entry points", async t => {
  const errors = await check(t, {
    "App.tsx": 'import { NativeModules as Native } from "react-native";',
    "AppNavigator.tsx": 'export { NativeModules as Native } from "react-native";',
    "app/navigation/screen.ts": 'export * from "react-native";',
    "features/voice/screen.tsx": '\nimport { NativeModules } from "react-native";',
  });
  assert.deepEqual(errors, [
    "MiaoxunRN/src/App.tsx:1",
    "MiaoxunRN/src/AppNavigator.tsx:1",
    "MiaoxunRN/src/app/navigation/screen.ts:1",
    "MiaoxunRN/src/features/voice/screen.tsx:2",
  ]);
});

test("tracks namespace aliases, property access and CommonJS destructuring", async t => {
  const errors = await check(t, {
    "app/view.ts": [
      'import * as RN from "react-native";',
      "const api = RN;",
      'api["NativeModules"].Camera.open();',
      'const { NativeModules: modules } = require("react-native");',
      'require("react-native").NativeModules.Speech.start();',
      'require("react-native/Libraries/BatchedBridge/NativeModules");',
    ].join("\n"),
  });
  assert.deepEqual(errors, [3, 4, 5, 6].map(line => `MiaoxunRN/src/app/view.ts:${line}`));
});

test("tracks dynamic import through await and promise callbacks", async t => {
  const errors = await check(t, {
    "features/messages/load.ts": [
      'const { NativeModules: camera } = await import("react-native");',
      'const api = await import("react-native");',
      "api.NativeModules.Speech.start();",
      'import("react-native").then(({ NativeModules }) => NativeModules);',
      'import("react-native").then(rn => rn.NativeModules);',
    ].join("\n"),
  });
  assert.deepEqual(errors, [1, 3, 4, 5].map(line => `MiaoxunRN/src/features/messages/load.ts:${line}`));
});

test("checks default imports and direct native registry imports independently of mobile lint", async t => {
  const errors = await check(t, {
    "features/voice/api.ts": [
      "/* eslint-disable */",
      'import RN from "react-native";',
      "const { NativeModules: registry } = RN;",
      'import direct from "react-native/Libraries/BatchedBridge/NativeModules";',
    ].join("\n"),
  });
  assert.deepEqual(errors, [3, 4].map(line => `MiaoxunRN/src/features/voice/api.ts:${line}`));
});

test("allows adapters, normal React Native UI, unrelated properties and shadowed names", async t => {
  const errors = await check(t, {
    "services/native/camera.ts": 'import { NativeModules } from "react-native";',
    "features/messages/row.tsx": [
      'import * as RN from "react-native";',
      'import { openCamera } from "../../services/native/camera";',
      "const Row = () => <RN.View />;",
      "const other = (RN: { NativeModules: string }) => RN.NativeModules;",
      'const { Platform } = require("react-native");',
      'import("react-native").then(rn => rn.View);',
    ].join("\n"),
  });
  assert.deepEqual(errors, []);
});
