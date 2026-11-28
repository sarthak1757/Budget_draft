import { Writable } from "node:stream";
import pino from "pino";
import { describe, expect, it } from "vitest";
import { REDACT_PATHS } from "./logger";

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  return { log: pino({ redact: { paths: REDACT_PATHS, censor: "[redacted]" } }, stream), lines };
}

describe("logger", () => {
  it("never writes passwords or PINs", () => {
    const { log, lines } = capture();
    log.info({ req: { headers: { "x-admin-password": "hunter22", cookie: "a=b" } } }, "request");
    log.info({ pin: "2468", payload: { pin: "1357", code: "ABCDEF" } }, "join");
    log.info({ body: { password: "letmein" } }, "admin");
    const output = lines.join("");
    for (const secret of ["hunter22", "a=b", "2468", "1357", "letmein"]) {
      expect(output).not.toContain(secret);
    }
    expect(output).toContain("ABCDEF");
    expect(output).toContain("[redacted]");
  });
});
