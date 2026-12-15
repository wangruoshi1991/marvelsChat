const { forbidden, options } = require("../../.dependency-cruiser.js");

const cycleRule = forbidden.find(rule => rule.name === "no-runtime-cycle");
if (!cycleRule) throw new Error("Missing no-runtime-cycle rule");

module.exports = {
  forbidden: [cycleRule],
  options: { ...options, tsPreCompilationDeps: false, knownViolations: [] },
};
