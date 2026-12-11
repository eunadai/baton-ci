// Built by build.mjs from src/. Do not edit.

// src/cli.ts
import { appendFileSync } from "node:fs";

// src/checks/limits.ts
var MEASURES = ["maxBytes", "maxLines"];
var UNIT = { maxBytes: "bytes", maxLines: "lines" };
var parseCaps = (value) => {
  if (value === void 0) return { caps: {} };
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { error: "limits must be an object of paths" };
  for (const [path, caps] of Object.entries(value)) {
    if (typeof caps !== "object" || caps === null || Array.isArray(caps)) return { error: `limits.${path} must be an object` };
    for (const [key, cap] of Object.entries(caps)) {
      if (!MEASURES.includes(key)) return { error: `limits.${path}: unknown measure "${key}", use ${MEASURES.join(" or ")}` };
      if (!Number.isInteger(cap) || cap <= 0) return { error: `limits.${path}.${key} must be a positive integer` };
    }
  }
  return { caps: value };
};
var sizeOf = (contents) => ({
  maxBytes: contents.reduce((sum, text) => sum + Buffer.byteLength(text), 0),
  maxLines: contents.reduce((sum, text) => sum + text.split("\n").filter((line) => line.trim() !== "").length, 0)
});
var measure = (tree, path) => {
  const files = tree.files(path);
  return files.length ? sizeOf(files.map((file) => tree.read(file) ?? "")) : void 0;
};
var judge = (caps, sizes, base2) => {
  const findings2 = [];
  for (const [path, measures] of Object.entries(caps)) {
    const size = sizes.get(path);
    for (const m of MEASURES) {
      const cap = measures[m];
      if (cap !== void 0 && size !== void 0 && size[m] > cap)
        findings2.push({ file: path, message: `${path}: ${size[m]} ${UNIT[m]}, over its cap of ${cap}. Take something out before adding.` });
    }
  }
  for (const [path, measures] of Object.entries(base2)) {
    for (const m of MEASURES) {
      const from = measures[m];
      if (from === void 0) continue;
      const to = caps[path]?.[m];
      if (to === void 0) findings2.push({ message: `${path}: the ${UNIT[m]} cap (${from}) was removed. Caps only go down.` });
      else if (to > from) findings2.push({ message: `${path}: the ${UNIT[m]} cap went up from ${from} to ${to}. Caps only go down.` });
    }
  }
  return findings2;
};
var limits = {
  name: "limits",
  title: "Size caps",
  run: ({ head: head2, config: config2, baseConfig: baseConfig2 }) => {
    const parsed = parseCaps(config2);
    if ("error" in parsed) return parsed;
    const parsedBase = parseCaps(baseConfig2);
    if ("error" in parsedBase) return { error: `base config: ${parsedBase.error}` };
    const { caps } = parsed;
    const sizes = new Map(Object.keys(caps).flatMap((path) => {
      const size = measure(head2, path);
      return size ? [[path, size]] : [];
    }));
    const rows = Object.entries(caps).flatMap(
      ([path, measures]) => Object.entries(measures).map(([m, cap]) => ({ cells: [path, String(sizes.get(path)?.[m] ?? "absent"), `${cap} ${UNIT[m]}`] }))
    );
    return { findings: judge(caps, sizes, parsedBase.caps), table: { header: ["Path", "Size", "Cap"], rows } };
  }
};

// src/checks/index.ts
var CHECKS = [limits];

// src/core/config.ts
var CONFIG_PATH = ".github/checks.json";
var sectionOf = (raw, name2) => {
  if (raw === void 0) return void 0;
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return { error: `${CONFIG_PATH} is not valid JSON` };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { error: `${CONFIG_PATH} must be an object of check sections` };
  return value[name2];
};
var isError = (value) => typeof value === "object" && value !== null && "error" in value && typeof value.error === "string";

// src/core/trees.ts
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
var workingTree = (root) => {
  const files = (path) => {
    const full = join(root, path);
    if (!existsSync(full)) return [];
    return statSync(full).isDirectory() ? readdirSync(full).flatMap((name2) => files(join(path, name2))) : [path];
  };
  return {
    read: (path) => {
      const full = join(root, path);
      return existsSync(full) && statSync(full).isFile() ? readFileSync(full, "utf8") : void 0;
    },
    files
  };
};
var git = (root, args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 256 * 1024 * 1024 });
var commitTree = (root, sha2) => {
  git(root, ["cat-file", "-e", `${sha2}^{commit}`]);
  return {
    read: (path) => {
      try {
        return git(root, ["show", `${sha2}:${path}`]);
      } catch {
        return void 0;
      }
    },
    files: (path) => git(root, ["ls-tree", "-r", "--name-only", sha2, "--", path]).split("\n").filter(Boolean)
  };
};

// src/cli.ts
var env = process.env;
var name = process.argv[2] ?? "";
var check = CHECKS.find((c) => c.name === name);
var escape = (text) => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var annotate = (title2, f) => `::error ${[f.file && `file=${escape(f.file)}`, f.line && `line=${f.line}`, `title=${escape(title2)}`].filter(Boolean).join(",")}::${escape(f.message)}`;
var fail = (title2, message) => {
  console.log(`::error title=${escape(title2)}::${escape(message)}`);
  process.exit(1);
};
if (!check) fail("baton-ci", `unknown check "${name}"; use one of: ${CHECKS.map((c) => c.name).join(", ")}`);
var { title, run } = check;
var head = workingTree(".");
var sha = env.BASE_SHA ?? "";
var base;
if (sha !== "" && !/^0+$/.test(sha)) {
  try {
    base = commitTree(".", sha);
  } catch {
    fail(title, `the base commit ${sha} is not in the checkout; check out with fetch-depth: 0`);
  }
}
var config = sectionOf(head.read(CONFIG_PATH), name);
if (isError(config)) fail(title, config.error);
var baseConfig = base ? sectionOf(base.read(CONFIG_PATH), name) : void 0;
if (isError(baseConfig)) fail(title, `base ${baseConfig.error}`);
var context = { head, base, config, baseConfig };
var result = run(context);
if ("error" in result) fail(title, result.error);
var { findings, table } = result;
for (const f of findings) console.log(annotate(title, f));
var lines = [`## ${title}`, ""];
if (table) lines.push(`| ${table.header.join(" | ")} |`, `|${table.header.map(() => "---").join("|")}|`, ...table.rows.map((r) => `| ${r.cells.join(" | ")} |`), "");
lines.push(findings.length ? findings.map((f) => `- ${f.message}`).join("\n") : "Nothing to fix.", "");
var summary = lines.join("\n");
console.log(summary);
if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary);
process.exitCode = findings.length ? 1 : 0;
