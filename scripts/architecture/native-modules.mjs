import path from "node:path";
import { ESLint } from "eslint";
import parser from "@typescript-eslint/parser";
import { ReferenceTracker, getPropertyName, getStringIfConstant } from "@eslint-community/eslint-utils";

const files = [
  "MiaoxunRN/src/{app,features}/**/*.{js,jsx,ts,tsx}",
  "MiaoxunRN/src/{App,AppNavigator}.tsx",
];
const nativeModules = { [ReferenceTracker.READ]: true };
const namespace = { NativeModules: nativeModules };
const reactNative = { ...namespace, default: namespace, [ReferenceTracker.ESM]: true };
const sources = {
  "react-native": reactNative,
  "react-native/Libraries/BatchedBridge/NativeModules": nativeModules,
  "react-native/Libraries/BatchedBridge/NativeModules.js": nativeModules,
};

const rule = {
  meta: { type: "problem", schema: [] },
  create(context) {
    const { sourceCode } = context;
    const tracker = new ReferenceTracker(sourceCode.scopeManager.globalScope);
    const report = (node) => context.report({
      node,
      message: "Access NativeModules through a typed adapter in services/native/.",
    });
    function checkReferences(references) {
      for (const { node } of references) report(node);
    }

    // ReferenceTracker follows bindings, aliases and destructuring for static
    // imports and require(). For import(), start at the resolved module value.
    function checkDynamicImport(node) {
      const name = getStringIfConstant(node.source);
      if (!Object.hasOwn(sources, name)) return;
      if (sources[name] === nativeModules) return report(node);
      const parent = node.parent;
      if (parent.type === "AwaitExpression") {
        checkReferences(tracker.iteratePropertyReferences(parent, reactNative));
        return;
      }
      if (parent.type !== "MemberExpression" || getPropertyName(parent) !== "then") return;
      const callback = parent.parent.arguments?.[0];
      const parameter = callback?.params?.[0];
      if (parameter?.type === "ObjectPattern") {
        for (const property of parameter.properties) {
          if (property.type === "Property" && getPropertyName(property) === "NativeModules") {
            report(property);
          }
        }
      } else if (parameter?.type === "Identifier") {
        const binding = sourceCode.getDeclaredVariables(callback).find(v => v.name === parameter.name);
        for (const reference of binding?.references ?? []) {
          checkReferences(tracker.iteratePropertyReferences(reference.identifier, reactNative));
        }
      }
    }

    return {
      ImportExpression: checkDynamicImport,
      "Program:exit"() {
        checkReferences(tracker.iterateEsmReferences(sources));
        checkReferences(tracker.iterateCjsReferences(sources));
      },
    };
  },
};

export async function checkNativeModules(root) {
  const eslint = new ESLint({
    cwd: root,
    overrideConfigFile: true,
    allowInlineConfig: false,
    errorOnUnmatchedPattern: false,
    overrideConfig: {
      files,
      languageOptions: { parser, globals: { require: "readonly" } },
      plugins: { architecture: { rules: { "native-modules": rule } } },
      rules: { "architecture/native-modules": "error" },
    },
  });
  const results = await eslint.lintFiles(files);
  return results.flatMap(({ filePath, messages }) => {
    const file = path.relative(root, filePath).split(path.sep).join("/");
    return messages.map(({ line, message }) => `${file}:${line}: ${message}`);
  });
}
