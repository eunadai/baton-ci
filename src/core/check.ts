// What every check gets and returns. A check is a pure function over two trees and the lines the change adds:
// it never reads the disk or git itself.

export interface Tree {
  // undefined when the path is not a file in this tree.
  readonly read: (path: string) => string | undefined
  // Every file under a path (the path itself when it is a file); empty when it does not exist.
  readonly files: (path: string) => ReadonlyArray<string>
  // Whether any code file has this identifier as a whole word.
  readonly mentions: (identifier: string) => boolean
  // What every tracked text file weighs, by path.
  readonly lines: () => ReadonlyMap<string, Lines>
}

export interface Lines {
  // Non-blank lines.
  readonly all: number
  // Of those, the lines that are only a comment.
  readonly comments: number
}

export interface AddedLine {
  readonly file: string
  readonly line: number
  readonly text: string
}

export interface Context {
  readonly head: Tree
  // The commit the change lands on. undefined on a first push, when there is nothing to compare with.
  readonly base: Tree | undefined
  // The lines the change adds since the base; empty without a base.
  readonly added: () => ReadonlyArray<AddedLine>
  // This check's section of the config, in the head and in the base.
  readonly config: unknown
  readonly baseConfig: unknown
  readonly warnOnLines?: boolean
}

export interface Finding {
  readonly message: string
  readonly warning?: boolean
  readonly file?: string
  readonly line?: number
}

export interface Row {
  readonly cells: ReadonlyArray<string>
}

export interface Result {
  readonly findings: ReadonlyArray<Finding>
  // A table for the run summary, so a passing run also shows where things stand.
  readonly table?: { readonly header: ReadonlyArray<string>; readonly rows: ReadonlyArray<Row> }
}

export interface Check {
  readonly name: string
  readonly title: string
  // A config the check cannot use is an error, not a finding: it fails before judging anything.
  readonly run: (context: Context) => Result | { readonly error: string }
}
