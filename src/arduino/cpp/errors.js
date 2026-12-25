/** A problem in the sketch, with the place it was found (f = which tab, 0 is the sketch itself). */
export class CompileError extends Error {
  constructor(message, line = 1, col = 1, f = 0) {
    super(message);
    this.line = line;
    this.col = col;
    this.f = f;
  }
}

/** The same, at a token. */
export const errAt = (msg, tok) => new CompileError(msg, tok?.line, tok?.col, tok?.f);
