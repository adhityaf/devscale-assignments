import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("./web-research.ts", import.meta.url));

function runCli(...args: string[]) {
  return Bun.spawnSync([process.execPath, "--no-env-file", entry, ...args], {
    env: { PATH: Bun.env.PATH, LOG_LEVEL: "silent" },
    stderr: "pipe",
  });
}

test("missing or oversized topics fail with usage before contacting the gateway", () => {
  for (const topic of ["  ", "x".repeat(1_001)]) {
    const result = runCli("run", topic);
    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toContain(
      "Research topic must contain 1 to 1,000 characters.",
    );
  }
});

test("research help works without provider credentials", () => {
  const result = runCli("run", "--help");
  expect(result.exitCode).toBe(0);
  expect(result.stdout.toString()).toContain(
    'bun run research "<topic with a quantitative question>"',
  );
});
