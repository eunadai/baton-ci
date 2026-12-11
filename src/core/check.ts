// What every check gets and returns. A check is a pure function over two trees: it never reads the disk or git itself.

export interface Tree {
  // undefined when the path is not a file in this tree.
  readonly read: (path: string) => string | undefined
  // Every file under a path (the path itself when it is a file); empty when it does not exist.
  readonly files: (path: string) => ReadonlyArray<string>
}

export interface Context {
  readonly head: Tree
  // undefined on a first push, when there is no base to compare with.
  readonly base: Tree | undefined
  // This check's section of the config, from the base when the check reads it there, else from the head.
  readonly config: unknown
  readonly baseConfig: unknown
}

export interface Finding {
  readonly message: string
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
