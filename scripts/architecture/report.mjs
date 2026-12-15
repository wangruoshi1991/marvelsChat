import { readFileSync } from "node:fs";
import { checkNativeModules } from "./native-modules.mjs";
import { compareDependencies, inspectSources, lineReport } from "./source.mjs";

function readBaseline(name) {
  return JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
}

const { cycles, dependencies, lines } = await inspectSources();
const baseline = readBaseline("dependencies.json");
const errors = compareDependencies(dependencies, baseline);
errors.push(...await checkNativeModules(process.cwd()));

console.log("\nCycles containing erased type dependencies (informational):", cycles.length);
for (const cycle of cycles) console.log("  " + [...cycle, cycle[0]].join(" -> "));

const changes = lineReport(lines, readBaseline("lines.json"));
console.log("\nFile growth and new files over 600 lines (informational):", changes.length);
for (const change of changes) console.log("  " + change);

console.log("\nBoundary exceptions:", baseline.length, "| Architecture errors:", errors.length);
for (const error of errors) console.error("ERROR", error);
if (errors.length) process.exitCode = 1;
