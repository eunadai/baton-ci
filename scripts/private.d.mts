export declare const parseNames: (text: string) => Array<string>
export declare const redact: (text: string, names: ReadonlyArray<string>) => string
export declare const findPrivate: (lines: ReadonlyArray<{ where: string; text: string }>, names: ReadonlyArray<string>) => Array<string>
