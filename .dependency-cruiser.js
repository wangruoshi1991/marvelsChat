const baseline = require("./scripts/architecture/dependencies.json");
const src = "MiaoxunRN/src/";
const features = "^MiaoxunRN/src/features/";
const nativeModule = "react-native/Libraries/BatchedBridge/NativeModules";
// Match Metro's iOS resolution order for extensionless imports.
const extensions = ["js", "jsx", "json", "ts", "tsx"].flatMap(ext => [
  ".ios." + ext, ".native." + ext, "." + ext,
]);

// The CLI checks the emitted graph. The standalone report also runs these
// boundaries against the source graph, including erased TypeScript imports.
module.exports = {
  forbidden: [
    {
      name: "no-runtime-cycle",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "models-independent",
      severity: "error",
      from: { path: "^MiaoxunRN/src/models/" },
      to: { path: "^MiaoxunRN/src/((features|app|services)/|App(Navigator)?\\.tsx$)" },
    },
    {
      name: "shared-no-features",
      severity: "error",
      from: { path: "^MiaoxunRN/src/shared/" },
      to: { path: features },
    },
    {
      name: "api-no-features",
      severity: "error",
      from: { path: "^MiaoxunRN/src/services/api/" },
      to: { path: features },
    },
    {
      // Named imports and property access on react-native require the
      // companion ESLint rule in scripts/architecture/native-modules.mjs.
      name: "no-direct-native-modules",
      severity: "error",
      from: { path: "^MiaoxunRN/src/((app|features)/|App(Navigator)?\\.tsx$)" },
      to: { path: nativeModule + "(\\.js)?$" },
    },
    {
      name: "feature-public-api",
      severity: "error",
      from: { path: features + "([^/]+)/" },
      to: {
        path: features,
        pathNot: features + "($1/|[^/]+/(index|public)\\.ts$)",
      },
    },
  ],
  options: {
    enhancedResolveOptions: { extensions: [...extensions, ".d.ts"] },
    includeOnly: { path: ["^" + src, nativeModule + "(\\.js)?$"] },
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: false,
    knownViolations: baseline
      .filter(([, kind]) => kind === "runtime")
      .map(([name, , from, to]) => ({
        type: "dependency",
        rule: { name, severity: "error" },
        from: src + from,
        to: src + to,
      })),
  },
};
