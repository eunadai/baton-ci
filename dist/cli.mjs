// Built by build.mjs from src/. Do not edit.

// src/cli.ts
import { appendFileSync } from "node:fs";

// src/core/glob.ts
var escape = (text) => text.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
var matcher = (globs) => {
  const patterns = globs.map((glob) => {
    const body = glob.split("**/").map((part) => part.split("**").map((piece) => piece.split("*").map(escape).join("[^/]*")).join(".*")).join("(?:.*/)?");
    return new RegExp(`^${body}$`, "s");
  });
  return (path) => patterns.some((pattern) => pattern.test(path));
};

// src/core/source.ts
var SLASH = { comment: "//", identifiers: true };
var HASH = { comment: "#", identifiers: true };
var HASH_TEXT = { comment: "#", identifiers: false };
var LANGUAGES = {
  ...Object.fromEntries(["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs", "swift", "kt", "kts", "go", "rs", "java", "c", "h", "cpp", "cs"].map((ext) => [ext, SLASH])),
  ...Object.fromEntries(["py", "rb"].map((ext) => [ext, HASH])),
  ...Object.fromEntries(["sh", "bash", "zsh", "yml", "yaml", "toml"].map((ext) => [ext, HASH_TEXT]))
};
var IDENTIFIER_FILES = Object.entries(LANGUAGES).filter(([, language]) => language.identifiers).map(([ext]) => `*.${ext}`);
var styled = (comment) => Object.entries(LANGUAGES).filter(([, language]) => language.comment === comment).map(([ext]) => `:(icase)*.${ext}`);
var COMMENT_LINES = [
  { pattern: "^[[:space:]]*(//|/\\*|\\*)", files: styled("//") },
  { pattern: "^[[:space:]]*#", files: styled("#") }
];
var languageOf = (path) => LANGUAGES[/\.([A-Za-z]+)$/.exec(path)?.[1]?.toLowerCase() ?? ""];
var splitLine = (text, language) => {
  const block = language.comment === "//";
  const trimmed = text.trimStart();
  if (block && (trimmed.startsWith("*") || trimmed.startsWith("/*"))) return { code: "", comment: trimmed };
  let code = "";
  let comment = "";
  let quote = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (char === "\\") i++;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      code += " ";
      continue;
    }
    const opens = text.startsWith(language.comment, i) && (block || i === 0 || /\s/.test(text[i - 1]));
    if (opens) return { code, comment: comment + text.slice(i + language.comment.length) };
    if (block && text.startsWith("/*", i)) {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) return { code, comment: comment + text.slice(i + 2) };
      comment += `${text.slice(i + 2, end)} `;
      i = end + 1;
      continue;
    }
    code += char;
  }
  return { code, comment };
};
var DELIMITER = /^(?:\/\*+|\*+\/)$/;
var commentBlocks = (text, language) => {
  const blocks = [];
  let run2 = [];
  let open = false;
  const close = (end) => {
    if (run2.length > 0) blocks.push({ line: end - run2.length + 1, lines: run2, size: run2.filter((l) => l !== "" && !DELIMITER.test(l)).length });
    run2 = [];
  };
  const all = text.split("\n");
  all.forEach((raw2, i) => {
    const line = raw2.trim();
    const opens = !open && language.comment === "//" && /^\{?\/\*/.test(line);
    if (open || opens || line.startsWith(language.comment) && !(i === 0 && line.startsWith("#!"))) run2.push(line);
    else close(i);
    if (open || opens) open = !line.slice(opens ? line.indexOf("/*") + 2 : 0).includes("*/");
  });
  close(all.length);
  return blocks;
};

// src/checks/portuguese.ts
var WORDS = new Set(
  [
    "abrir acesso adicionar alterar altura amanha apagar arquivo ativo atualizar aviso bairro botao",
    "buscar cabecalho cadastro calcular campo cancelado cancelar capitulo carregar carrinho cartao",
    "categoria cidade cliente cobranca cobrar coluna compra comprador comprar concluido configuracao",
    "confirmar consulta conta conteudo criar definir deletar desconto descricao doenca editar empresa",
    "endereco entrar entrega enviar erro esconder estado estoque etapa exame excluir exibir fatura",
    "fechado fechar filtro finalizar fonte formulario foto frete funcionario genero gerar grupo hoje hora",
    "idade imagem imposto inativo iniciar inicio largura leitura linha lista listar livro medico mensagem",
    "minuto mostrar nascimento nivel nome novo numero obter ontem ordenar paciente pagamento pagar pagina",
    "pago pedido pendente perfil pergunta permissao pesquisa pontuacao preco primeiro produto proximo",
    "quantidade receita remedio resposta resultado rodape sair saldo salvar saude segundo semana senha",
    "sintoma tabela tamanho tela telefone tentativa texto tipo titulo ultimo usuario validar valor venda",
    "vendedor vender verificar versiculo voltar"
  ].flatMap((row) => row.split(" "))
);
var normalize = (text) => text.normalize("NFD").replace(new RegExp("\\p{M}", "gu"), "").toLowerCase();
var wordsOf = (identifier) => (identifier.normalize("NFD").replace(new RegExp("\\p{M}", "gu"), "").match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+/g) ?? []).map((word) => word.toLowerCase());
var singulars = (word) => [word, word.replace(/s$/, ""), word.replace(/es$/, ""), word.replace(/oes$/, "ao"), word.replace(/ens$/, "em")];
var portugueseWord = (identifier, extra2, allowed) => wordsOf(identifier).find((word) => !allowed.has(word) && singulars(word).some((form) => !allowed.has(form) && (WORDS.has(form) || extra2.has(form))));

// src/checks/conventions.ts
var KEYS = ["extraWords", "allowedWords", "ticketPrefixes", "names", "ignore"];
var parseConfig = (value) => {
  if (value === void 0) return { config: {} };
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { error: "conventions must be an object" };
  for (const [key, list] of Object.entries(value)) {
    if (key === "maxCommentLines") {
      if (!Number.isInteger(list) || list < 1) return { error: "conventions.maxCommentLines must be a whole number, one or more" };
      continue;
    }
    if (!KEYS.includes(key)) return { error: `conventions: unknown key "${key}", use ${KEYS.join(", ")}, maxCommentLines` };
    if (!Array.isArray(list) || list.some((item) => typeof item !== "string" || item === "")) return { error: `conventions.${key} must be a list of words` };
    if (key === "ticketPrefixes" && list.some((item) => !/^[A-Za-z][A-Za-z0-9]*$/.test(item))) return { error: "conventions.ticketPrefixes take letters and digits only" };
  }
  return { config: value };
};
var escape2 = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var anyOf = (items) => items.map(escape2).join("|");
var historyRules = (config2) => [
  ["a date", /\b20\d{2}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/(?:20)?\d{2}\b/],
  ["a pull request or issue number", /\b(?:PR|MR|pull request|issue)\s*#?\d+\b|\(#\d+\)|[\w.-]+\/[\w.-]+#\d+\b/i],
  ["a commit", /\bcommit\s+[0-9a-f]{7,40}\b/i],
  ...config2.ticketPrefixes?.length ? [["a ticket", new RegExp(`\\b(?:${anyOf(config2.ticketPrefixes)})-\\d+\\b`, "i")]] : [],
  ...config2.names?.length ? [["a name", new RegExp(`(?<![\\p{L}\\p{N}_@/.-])(?:${anyOf(config2.names)})(?![\\p{L}\\p{N}_/-]|\\.\\w)`, "iu")]] : []
];
var LICENCE = /\b(?:copyright|licen[cs]ed?|SPDX-License-Identifier)\b/i;
var judgeBlocks = (file, text, added, max) => {
  const language = languageOf(file);
  if (!language?.identifiers) return [];
  return commentBlocks(text, language).filter(({ line, lines: lines3, size }) => size > max && lines3.some((_, i) => added.has(line + i)) && !(line <= 2 && LICENCE.test(lines3.join(" ")))).map(({ line, size }) => ({ file, line, message: `A comment has ${size} lines, over the ${max} allowed. Keep the why the code cannot show, or let the code say it.` }));
};
var IDENTIFIER = /[\p{L}_$][\p{L}\p{N}_$]*/gu;
var judge = (lines3, config2, known) => {
  const ignored = matcher(config2.ignore ?? []);
  const extra2 = new Set((config2.extraWords ?? []).map(normalize));
  const allowed = new Set((config2.allowedWords ?? []).map(normalize));
  const rules = historyRules(config2);
  const seen = /* @__PURE__ */ new Set();
  const findings2 = [];
  for (const { file, line, text } of lines3) {
    const language = languageOf(file);
    if (!language || ignored(file)) continue;
    const { code, comment } = splitLine(text, language);
    for (const [what, pattern] of rules) {
      const match = pattern.exec(comment);
      if (match) findings2.push({ file, line, message: `A comment carries ${what} ("${match[0]}"). History belongs in the commit and the PR.` });
    }
    if (!language.identifiers) continue;
    for (const identifier of code.match(IDENTIFIER) ?? []) {
      if (seen.has(identifier)) continue;
      seen.add(identifier);
      const word = portugueseWord(identifier, extra2, allowed);
      if (word && !known(identifier)) findings2.push({ file, line, message: `"${identifier}" has the Portuguese word "${word}". New identifiers are in English.` });
    }
  }
  return findings2;
};
var conventions = {
  name: "conventions",
  title: "Conventions",
  // The config comes from the base, so a change cannot loosen the rule it is judged by. The head's is still
  // checked: an invalid one that got in would fail every later change, the one that fixes it included.
  run: ({ head: tree, base: base2, added, config: config2, baseConfig: baseConfig2 }) => {
    const head2 = parseConfig(config2);
    if ("error" in head2) return head2;
    const parsed = base2 ? parseConfig(baseConfig2) : head2;
    if ("error" in parsed) return { error: `base config: ${parsed.error}` };
    const lines3 = added();
    const findings2 = judge(lines3, parsed.config, (identifier) => base2?.mentions(identifier) ?? false);
    const max = parsed.config.maxCommentLines;
    if (max === void 0) return { findings: findings2 };
    const ignored = matcher(parsed.config.ignore ?? []);
    const byFile = Map.groupBy(lines3, ({ file }) => file);
    const blocks = [...byFile].flatMap(([file, own]) => ignored(file) ? [] : judgeBlocks(file, tree.read(file) ?? "", new Set(own.map(({ line }) => line)), max));
    return { findings: [...findings2, ...blocks] };
  }
};

// src/checks/limits.ts
var SUMS = ["maxBytes", "maxLines"];
var MEASURES = [...SUMS, "maxFileLines"];
var UNIT = { maxBytes: "bytes", maxLines: "lines", maxFileLines: "lines in one file" };
var parseCaps = (value) => {
  if (value === void 0) return { caps: {} };
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { error: "limits must be an object of paths" };
  for (const [path, caps] of Object.entries(value)) {
    if (typeof caps !== "object" || caps === null || Array.isArray(caps)) return { error: `limits.${path} must be an object` };
    for (const [key, cap] of Object.entries(caps)) {
      if (!MEASURES.includes(key)) return { error: `limits.${path}: unknown measure "${key}", use ${MEASURES.join(", ")}` };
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
var codeUnder = (lines3, path) => {
  const at = path.replace(/^\.\//, "").replace(/\/+$/, "") || ".";
  return new Map([...lines3].flatMap(([file, { all }]) => (at === "." || file === at || file.startsWith(`${at}/`)) && languageOf(file)?.identifiers === true ? [[file, all]] : []));
};
var judgeFiles = (cap, now, before, warn = false) => [...now].flatMap(([file, lines3]) => {
  const was = before?.get(file);
  if (lines3 <= cap || was !== void 0 && lines3 <= was) return [];
  const from = was === void 0 ? "" : `, up from ${was}`;
  const message = `${file}: ${lines3} lines${from}, over the cap of ${cap} for one file.`;
  return [{ file, warning: warn, message: warn ? message : `${message} Split it by what it does, or take something out.` }];
});
var judge2 = (caps, sizes, base2, warn = false) => {
  const findings2 = [];
  for (const [path, measures] of Object.entries(caps)) {
    const size = sizes.get(path);
    for (const m of SUMS) {
      const cap = measures[m];
      if (cap !== void 0 && size !== void 0 && size[m] > cap) {
        const warning = warn && m === "maxLines";
        const message = `${path}: ${size[m]} ${UNIT[m]}, over its cap of ${cap}.`;
        findings2.push({ file: path, warning, message: warning ? message : `${message} Take something out before adding.` });
      }
    }
  }
  for (const [path, measures] of Object.entries(base2)) {
    for (const m of MEASURES) {
      const from = measures[m];
      if (from === void 0 || warn && m !== "maxBytes") continue;
      const to = caps[path]?.[m];
      if (to === void 0) findings2.push({ message: `${path}: the cap on ${UNIT[m]} (${from}) was removed. Caps only go down.` });
      else if (to > from) findings2.push({ message: `${path}: the cap on ${UNIT[m]} went up from ${from} to ${to}. Caps only go down.` });
    }
  }
  return findings2;
};
var limits = {
  name: "limits",
  title: "Size caps",
  run: ({ head: head2, base: base2, config: config2, baseConfig: baseConfig2, warnOnLines }) => {
    const parsed = parseCaps(config2);
    if ("error" in parsed) return parsed;
    const parsedBase = parseCaps(baseConfig2);
    if ("error" in parsedBase) return { error: `base config: ${parsedBase.error}` };
    const { caps } = parsed;
    const sizes = new Map(Object.entries(caps).flatMap(([path, measures]) => {
      const size = SUMS.some((m) => measures[m] !== void 0) ? measure(head2, path) : void 0;
      return size ? [[path, size]] : [];
    }));
    const perFile = Object.values(caps).some((measures) => measures.maxFileLines !== void 0);
    const [nowLines, beforeLines] = perFile ? [head2.lines(), base2?.lines()] : [/* @__PURE__ */ new Map(), void 0];
    const findings2 = [...judge2(caps, sizes, parsedBase.caps, warnOnLines)];
    const rows = [];
    for (const [path, measures] of Object.entries(caps)) {
      for (const m of SUMS) if (measures[m] !== void 0) rows.push({ cells: [path, String(sizes.get(path)?.[m] ?? "absent"), `${measures[m]} ${UNIT[m]}`] });
      const cap = measures.maxFileLines;
      if (cap === void 0) continue;
      const now = codeUnder(nowLines, path);
      findings2.push(...judgeFiles(cap, now, beforeLines === void 0 ? void 0 : codeUnder(beforeLines, path), warnOnLines));
      const largest = [...now].sort((a, b) => b[1] - a[1])[0];
      rows.push({ cells: [path, largest === void 0 ? "no code" : `${largest[1]} in ${largest[0]}`, `${cap} ${UNIT.maxFileLines}`] });
    }
    return { findings: findings2, table: { header: ["Path", "Size", "Cap"], rows } };
  }
};

// src/checks/ratio.ts
var MEASURES2 = {
  tests: { title: "Tests per logic", part: "Tests", whole: "logic", keep: "A test stays only if its failure would find a bug: take tests out, or prove the same with fewer." },
  comments: { title: "Comments per logic", part: "Comments", whole: "logic", keep: "A comment stays only if it says a why the code cannot show: take comments out, or let the code say it." }
};
var isGlobs = (value) => Array.isArray(value) && value.every((glob) => typeof glob === "string");
var isCap = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
var isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var extra = (value, known) => Object.keys(value).find((key) => !known.includes(key));
var parseRule = (value) => {
  if (value === void 0) return { rule: void 0 };
  if (!isObject(value)) return { error: "ratio must be an object" };
  const { ignore = [], tests, comments } = value;
  const unknown = extra(value, ["ignore", "tests", "comments"]);
  if (unknown !== void 0) return { error: `ratio: unknown key "${unknown}", use tests, comments or ignore` };
  if (!isGlobs(ignore)) return { error: "ratio.ignore must be a list of globs" };
  if (tests === void 0 && comments === void 0) return { error: "ratio needs a cap: tests, comments or both" };
  if (tests !== void 0) {
    if (!isObject(tests) || extra(tests, ["files", "max"]) !== void 0) return { error: "ratio.tests must be an object with files and max" };
    if (!isGlobs(tests.files) || tests.files.length === 0) return { error: "ratio.tests.files must list the globs of the test files" };
    if (!isCap(tests.max)) return { error: "ratio.tests.max must be a number, zero or more" };
  }
  if (comments !== void 0) {
    if (!isObject(comments) || extra(comments, ["max"]) !== void 0) return { error: "ratio.comments must be an object with max" };
    if (!isCap(comments.max)) return { error: "ratio.comments.max must be a number, zero or more" };
  }
  return { rule: { ignore, tests, comments } };
};
var weigh = (lines3, rule) => {
  const isTest = matcher(rule.tests?.files ?? []);
  const ignored = matcher(rule.ignore);
  let [tests, comments, logic] = [0, 0, 0];
  for (const [path, file] of lines3) {
    if (ignored(path) || languageOf(path)?.identifiers !== true) continue;
    if (isTest(path)) tests += file.all;
    else [comments, logic] = [comments + file.comments, logic + file.all - file.comments];
  }
  return { tests: { part: tests, whole: logic }, comments: { part: comments, whole: logic } };
};
var over = ({ part, whole }, max) => part > max * whole;
var higher = (now, before) => {
  const [left, right] = [BigInt(now.part) * BigInt(before.whole), BigInt(before.part) * BigInt(now.whole)];
  return left === right ? now.whole === 0 && before.whole === 0 && now.part > before.part : left > right;
};
var shown = ({ part, whole }) => `${whole === 0 ? part === 0 ? "0" : "all of it" : (part / whole).toFixed(3)} (${part} over ${whole})`;
var judge3 = (measure2, now, before, max, baseMax, warn = false) => {
  const { title: title2, part, whole, keep } = MEASURES2[measure2];
  const findings2 = [];
  if (over(now, max) && (before === void 0 || higher(now, before))) {
    const from = before === void 0 ? "" : `, up from ${shown(before)}`;
    const message = `${part} are ${shown(now)} lines per line of ${whole}${from}, over the cap of ${max}.`;
    findings2.push({ warning: warn, message: warn ? message : `${message} ${keep}` });
  }
  if (!warn && baseMax !== void 0 && max > baseMax) findings2.push({ message: `${title2}: the cap went up from ${baseMax} to ${max}. Caps only go down.` });
  return findings2;
};
var ratio = {
  name: "ratio",
  title: "Proportions",
  run: ({ head: head2, base: base2, config: config2, baseConfig: baseConfig2, warnOnLines }) => {
    const parsed = parseRule(config2);
    if ("error" in parsed) return parsed;
    const parsedBase = parseRule(baseConfig2);
    if ("error" in parsedBase) return { error: `base config: ${parsedBase.error}` };
    const [rule, was] = [parsed.rule, parsedBase.rule];
    if (rule === void 0 && was === void 0) return { error: "ratio needs a cap: tests, comments or both" };
    const counted = { ignore: was?.ignore ?? rule?.ignore ?? [], tests: was?.tests ?? rule?.tests };
    const now = weigh(head2.lines(), counted);
    const before = base2 === void 0 ? void 0 : weigh(base2.lines(), counted);
    const findings2 = [];
    const rows = [];
    for (const measure2 of ["tests", "comments"]) {
      const [max, baseMax] = [rule?.[measure2]?.max, was?.[measure2]?.max];
      if (max === void 0) {
        if (!warnOnLines && baseMax !== void 0) findings2.push({ message: `${MEASURES2[measure2].title}: the cap (${baseMax}) was removed. Caps only go down.` });
        continue;
      }
      findings2.push(...judge3(measure2, now[measure2], before?.[measure2], max, baseMax, warnOnLines));
      rows.push({ cells: [MEASURES2[measure2].title, shown(now[measure2]), before === void 0 ? "" : shown(before[measure2]), String(max)] });
    }
    return { findings: findings2, table: { header: ["", "After this change", "Before", "Cap"], rows } };
  }
};

// src/checks/index.ts
var CHECKS = [limits, conventions, ratio];

// src/core/config.ts
var CONFIG_PATH = ".github/checks.json";
var sectionOf = (raw2, name2) => {
  if (raw2 === void 0) return void 0;
  let value;
  try {
    value = JSON.parse(raw2);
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

// src/core/diff.ts
var parseAdded = (diff) => {
  const added = [];
  let file;
  let line = 0;
  let oldLeft = 0;
  let newLeft = 0;
  for (const text of diff.split("\n")) {
    if (oldLeft > 0 || newLeft > 0) {
      if (text.startsWith("+")) {
        if (file !== void 0) added.push({ file, line, text: text.slice(1) });
        line++;
        newLeft--;
      } else if (text.startsWith("-")) oldLeft--;
      continue;
    }
    if (text.startsWith("+++ ")) {
      file = text === "+++ /dev/null" ? void 0 : text.slice(4).replace(/\t$/, "").replace(/^"?b\//, "").replace(/"$/, "");
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(text);
    if (hunk) {
      oldLeft = Number(hunk[1] ?? 1);
      line = Number(hunk[2]);
      newLeft = Number(hunk[3] ?? 1);
    }
  }
  return added;
};
var parseCounts = (output, prefix = "") => {
  const counts = /* @__PURE__ */ new Map();
  for (let at = 0; ; ) {
    const nul = output.indexOf("\0", at);
    const end = nul < 0 ? -1 : output.indexOf("\n", nul);
    if (end < 0) return counts;
    const name2 = output.slice(at, nul);
    if (name2.startsWith(prefix)) counts.set(name2.slice(prefix.length), Number(output.slice(nul + 1, end)));
    at = end + 1;
  }
};

// src/core/trees.ts
var git = (root, args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 256 * 1024 * 1024 });
var mentions = (root, where) => (identifier) => {
  try {
    git(root, ["grep", "-q", "-w", "-F", "-e", identifier, ...where, "--", ...IDENTIFIER_FILES]);
    return true;
  } catch {
    return false;
  }
};
var count = (root, sha2, pattern, files) => {
  try {
    return parseCounts(git(root, ["grep", "-c", "-a", "-z", "-E", "-e", pattern, ...sha2 === void 0 ? [] : [sha2], "--", ...files]), sha2 === void 0 ? "" : `${sha2}:`);
  } catch (error) {
    if (error.status === 1) return /* @__PURE__ */ new Map();
    throw error;
  }
};
var lines = (root, sha2) => () => {
  const comments = new Map(COMMENT_LINES.flatMap(({ pattern, files }) => [...count(root, sha2, pattern, files)]));
  return new Map([...count(root, sha2, "[^[:space:]]", [])].map(([path, all]) => [path, { all, comments: Math.min(all, comments.get(path) ?? 0) }]));
};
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
    files,
    mentions: mentions(root, []),
    lines: lines(root)
  };
};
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
    files: (path) => git(root, ["ls-tree", "-r", "--name-only", sha2, "--", path]).split("\n").filter(Boolean),
    mentions: mentions(root, [sha2]),
    lines: lines(root, sha2)
  };
};
var addedSince = (root, sha2) => parseAdded(git(root, ["-c", "core.quotePath=false", "diff", "--unified=0", "--no-color", "--no-ext-diff", "--no-renames", "--src-prefix=a/", "--dst-prefix=b/", sha2, "--"]));

// src/cli.ts
var env = process.env;
var name = process.argv[2] ?? "";
var check = CHECKS.find((c) => c.name === name);
var escape3 = (text) => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var annotate = (title2, f) => `::${f.warning ? "warning" : "error"} ${[f.file && `file=${escape3(f.file)}`, f.line && `line=${f.line}`, `title=${escape3(title2)}`].filter(Boolean).join(",")}::${escape3(f.message)}`;
var fail = (title2, message) => {
  console.log(`::error title=${escape3(title2)}::${escape3(message)}`);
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
var raw = head.read(CONFIG_PATH);
var config = sectionOf(raw, name);
if (isError(config)) fail(title, config.error);
var baseConfig = base ? sectionOf(base.read(CONFIG_PATH), name) : void 0;
if (isError(baseConfig)) fail(title, `base ${baseConfig.error}`);
var policy = sectionOf(raw, "linePolicy");
if (policy !== void 0 && policy !== "warn" && policy !== "error") fail(title, 'linePolicy must be "warn" or "error"');
var context = { warnOnLines: policy === "warn", head, base, added: () => base ? addedSince(".", sha) : [], config, baseConfig };
var result = run(context);
if ("error" in result) fail(title, result.error);
var { findings, table } = result;
for (const f of findings) console.log(annotate(title, f));
var lines2 = [`## ${title}`, ""];
if (table) lines2.push(`| ${table.header.join(" | ")} |`, `|${table.header.map(() => "---").join("|")}|`, ...table.rows.map((r) => `| ${r.cells.join(" | ")} |`), "");
lines2.push(findings.length ? findings.map((f) => `- ${f.warning ? "**Review:** " : ""}${f.message}`).join("\n") : "Nothing to fix.", "");
var summary = lines2.join("\n");
console.log(summary);
if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary);
process.exitCode = findings.some((f) => !f.warning) ? 1 : 0;
