import { readFileSync } from "node:fs";
import { cruise } from "dependency-cruiser";
import config from "../../.dependency-cruiser.js";

const src = "MiaoxunRN/src/";
const shortPath = file => file.startsWith(src) ? file.slice(src.length) : file;

function countLines(file) {
  const text = readFileSync(file, "utf8");
  return text.split("\n").length - Number(text.endsWith("\n"));
}

export async function inspectSources() {
  // Scan a second graph for type edges. A type-only shortcut in this graph
  // must never mask a longer runtime cycle in the CLI check.
  const forbidden = config.forbidden.filter(rule => !rule.to.circular);
  forbidden.push({
    name: "type-cycle",
    severity: "info",
    from: {},
    to: { circular: true, via: { dependencyTypes: ["pre-compilation-only"] } },
  });
  const { output } = await cruise([src], {
    ...config.options,
    knownViolations: [],
    tsPreCompilationDeps: "specify",
    ruleSet: { forbidden },
    validate: true,
  });
  const dependencies = [];
  const cycles = [];
  for (const violation of output.summary.violations) {
    const { rule, from, to, dependencyTypes, cycle } = violation;
    if (rule.name === "type-cycle") {
      cycles.push(cycle.map(step => shortPath(step.name)));
      continue;
    }
    const kind = dependencyTypes.includes("pre-compilation-only") ? "type" : "runtime";
    dependencies.push([rule.name, kind, shortPath(from), shortPath(to)]);
  }

  const lines = {};
  for (const { source } of output.modules) {
    if (!source.startsWith(src) || !/\.tsx?$/.test(source)) continue;
    if (source.endsWith(".d.ts") || source.includes("/__tests__/")) continue;
    lines[shortPath(source)] = countLines(source);
  }
  return { dependencies, cycles, lines };
}

export function compareDependencies(current, baseline) {
  const remaining = new Set(baseline.map(edge => JSON.stringify(edge)));
  const errors = [];
  for (const edge of current) {
    if (!remaining.delete(JSON.stringify(edge))) errors.push("NEW " + edge.join(" "));
  }
  for (const key of remaining) errors.push("STALE " + JSON.parse(key).join(" "));
  return errors;
}

export function lineReport(current, baseline) {
  const messages = [];
  for (const [file, count] of Object.entries(current)) {
    const before = baseline[file];
    if (before === undefined && count > 600) {
      messages.push((count > 800 ? "WARN " : "NEW ") + file + " " + count);
    } else if (count > before) {
      messages.push("GROW " + file + " " + before + " -> " + count);
    }
  }
  return messages;
}
