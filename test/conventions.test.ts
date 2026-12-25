import { describe, expect, it } from "vitest"
import { type Config, conventions, judge, judgeBlocks, parseConfig } from "../src/checks/conventions.js"
import type { Tree } from "../src/core/check.js"

const check = (file: string, text: string, config: Config = {}, known: ReadonlyArray<string> = []) =>
  judge([{ file, line: 7, text }], config, (identifier) => known.includes(identifier)).map((f) => f.message)

const portuguese = (identifier: string, word: string) => `"${identifier}" has the Portuguese word "${word}". New identifiers are in English.`
const history = (what: string, match: string) => `A comment carries ${what} ("${match}"). History belongs in the commit and the PR.`

// Pure rule: which new names fail. A row that fails when it should pass rejects English code; the reverse
// lets Portuguese in.
describe("identifiers", () => {
  it.each([
    ["camel case", "a.ts", "const cartaoPagamento = 1", {}, [], [portuguese("cartaoPagamento", "cartao")]],
    ["pascal case", "a.tsx", "export const CartaoPagamento = () => null", {}, [], [portuguese("CartaoPagamento", "cartao")]],
    ["constant case, plural", "a.py", "MAX_USUARIOS = 3", {}, [], [portuguese("MAX_USUARIOS", "usuarios")]],
    ["accents and plurals", "a.ts", "let botões, imagens, valores", {}, [], [portuguese("botões", "botoes"), portuguese("imagens", "imagens"), portuguese("valores", "valores")]],
    ["words English shares", "a.ts", "const data = total + base + item.status + local.final + real + pasta + tempo + nova + anterior + remover + menu", {}, [], []],
    ["terms with no translation", "a.ts", "const cpf = pix + boleto + cnpj", {}, [], []],
    ["part of a longer English word", "a.ts", "const listable = typography + errors + contact", {}, [], []],
    ["text in a string or a comment", "a.ts", 'const label = t("salvar pedido") // salvar o pedido', {}, [], []],
    ["a name the base already has", "a.ts", "const next = pedidoAtual + pedidoNovo", {}, ["pedidoAtual"], [portuguese("pedidoNovo", "pedido")]],
    ["the same name twice", "a.ts", "pedido(pedido)", {}, [], [portuguese("pedido", "pedido")]],
    ["a word the project allows", "a.ts", "const tela = 1", { allowedWords: ["tela"] }, [], []],
    ["a word the project adds", "a.ts", "const romaneio = 1", { extraWords: ["Romaneio"] }, [], [portuguese("romaneio", "romaneio")]],
    ["an ignored path", "gen/a.ts", "const pedido = 1", { ignore: ["gen/**"] }, [], []],
    ["a file that is not code", "notes.md", "const pedido = 1", {}, [], []],
    ["a language with plain text", "ci.yml", "description: salvar pedido", {}, [], []],
  ])("%s", (_, file, text, config, known, expected) => {
    expect(check(file, text, config, known)).toEqual(expected)
  })
})

// Pure rule: what counts as history in a comment.
describe("comments", () => {
  const config: Config = { ticketPrefixes: ["TKT"], names: ["Ana Lima"] }
  it.each([
    ["an ISO date", "a.ts", "// since 2026-01-31", [history("a date", "2026-01-31")]],
    ["a day/month/year date", "a.py", "x = 1  # changed on 31/01/2026", [history("a date", "31/01/2026")]],
    ["a pull request", "a.ts", "/* see PR #12 */", [history("a pull request or issue number", "PR #12")]],
    ["a merge reference", "a.ts", "// fixed again (#340)", [history("a pull request or issue number", "(#340)")]],
    ["a commit", "a.sh", "# broken by commit 1a2b3c4d", [history("a commit", "commit 1a2b3c4d")]],
    ["a ticket of the project", "a.yml", "# tkt-90: retry twice", [history("a ticket", "tkt-90")]],
    ["a name of the project", "a.ts", "// Ana Lima asked for this", [history("a name", "Ana Lima")]],
    ["a name inside a path or a package", "a.ts", "// see docs/ana lima.md and @ana lima/core", []],
    ["the same things in code, not in a comment", "a.ts", 'const since = "2026-01-31"; open("PR #12")', []],
    ["a standard that looks like a ticket", "a.ts", "// encoded as UTF-8, hashed with SHA-256, CSS color #333", []],
    ["a fraction and a version", "a.ts", "// keeps 1/3 of the rows, needs node 22.1", []],
  ])("%s", (_, file, text, expected) => {
    expect(check(file, text, config)).toEqual(expected)
  })
})

// Pure rule: which comment blocks are too long, with a cap of three lines.
describe("comment length", () => {
  const long = (size: number) => `A comment has ${size} lines, over the 3 allowed. Keep the why the code cannot show, or let the code say it.`
  it.each([
    ["at the cap", "a.ts", ["// a", "// b", "// c", "x()"], [1], []],
    ["over the cap, one line added to it", "a.ts", ["x()", "// a", "// b", "// c", "// d"], [5], [[2, long(4)]]],
    ["over the cap, but the change adds only code", "a.ts", ["// a", "// b", "// c", "// d", "x()"], [5], []],
    ["two short blocks apart", "a.ts", ["// a", "// b", "", "// c", "// d"], [1, 2, 4, 5], []],
    ["a block comment without stars, delimiters left out", "a.ts", ["/*", "a", "b", "c", "*/"], [1, 2, 3, 4, 5], []],
    ["a block comment over the cap", "a.tsx", ["/**", " * a", " * b", " * c", " * d", " */", "x()"], [4], [[1, long(4)]]],
    ["comments after code", "a.ts", ["a() // a", "b() // b", "c() // c", "d() // d"], [1, 2, 3, 4], []],
    ["python, with its first line for the shell", "a.py", ["#!/usr/bin/env python3", "# a", "# b", "# c"], [1, 2, 3, 4], []],
    ["a licence header", "a.ts", ["// Copyright Example", "// a", "// b", "// c"], [1, 2, 3, 4], []],
    ["a language with plain text", "ci.yml", ["# a", "# b", "# c", "# d"], [1, 2, 3, 4], []],
  ])("%s", (_, file, lines, added, expected) => {
    expect(judgeBlocks(file, lines.join("\n"), new Set(added), 3).map((f) => [f.line, f.message])).toEqual(expected)
  })
})

// Contract: the config callers write. A wrong one fails loudly instead of passing as "no rules".
it.each([
  [undefined, { config: {} }],
  [{ ignore: ["dist/**"] }, { config: { ignore: ["dist/**"] } }],
  [[], { error: "conventions must be an object" }],
  [{ words: [] }, { error: 'conventions: unknown key "words", use extraWords, allowedWords, ticketPrefixes, names, ignore, maxCommentLines' }],
  [{ names: "Ana" }, { error: "conventions.names must be a list of words" }],
  [{ maxCommentLines: 3 }, { config: { maxCommentLines: 3 } }],
  [{ maxCommentLines: "3" }, { error: "conventions.maxCommentLines must be a whole number, one or more" }],
  [{ ticketPrefixes: ["A-B"] }, { error: "conventions.ticketPrefixes take letters and digits only" }],
])("parseConfig %j", (value, expected) => {
  expect(parseConfig(value)).toEqual(expected)
})

// Contract: the rule a change is judged by is the base's, so a change cannot switch its own check off.
it("judges with the base's config, not the head's", () => {
  const empty: Tree = { read: () => undefined, files: () => [], mentions: () => false, lines: () => new Map() }
  const run = (base: Tree | undefined) =>
    conventions.run({ head: empty, base, added: () => [{ file: "a.ts", line: 1, text: "const pedido = 1" }], config: { ignore: ["**"] }, baseConfig: undefined })
  expect(run(empty)).toEqual({ findings: [{ file: "a.ts", line: 1, message: portuguese("pedido", "pedido") }] })
  expect(run(undefined)).toEqual({ findings: [] })
  expect(conventions.run({ head: empty, base: empty, added: () => [], config: { ignore: "src/**" }, baseConfig: undefined })).toEqual({ error: "conventions.ignore must be a list of words" })
})
