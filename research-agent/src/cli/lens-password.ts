import { randomBytes, scryptSync } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

const lensDir = fileURLToPath(new URL("../../lens", import.meta.url));
const defaultEmail = "adit@admin.com";

export const lensPasswordUsage = `Usage:
  bun run lens:password [--email <email>] [--password <password>]
  bun run lens:password --help

Reset the local Lens owner password. Without --password a random password is
generated and printed once. The default account is ${defaultEmail}.`;

export function hashLensPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = scryptSync(password.normalize("NFKC"), salt, 64, {
    N: 16384,
    r: 16,
    p: 1,
    maxmem: 128 * 16384 * 16 * 2,
  });
  return `${salt}:${key.toString("hex")}`;
}

export function generateLensPassword() {
  return randomBytes(12).toString("base64url");
}

function escapeSql(value: string) {
  return value.replaceAll("'", "''");
}

function lensUrl() {
  try {
    const content = readFileSync(join(lensDir, ".env"), "utf8");
    const match = /^PUBLIC_APP_URL=(.+)$/m.exec(content);
    return match?.[1]?.trim() || "http://localhost";
  } catch {
    return "http://localhost";
  }
}

function parseCli(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      email: { type: "string", short: "e" },
      password: { type: "string", short: "p" },
      help: { type: "boolean", short: "h" },
    },
    strict: true,
    allowPositionals: false,
  });
  return {
    email: values.email?.trim() || defaultEmail,
    password: values.password,
    help: values.help === true,
  };
}

function updatePassword(email: string, hash: string) {
  const sql = `UPDATE accounts SET password = '${escapeSql(hash)}', updated_at = now() WHERE provider_id = 'credential' AND user_id = (SELECT id FROM users WHERE email = '${escapeSql(email)}') RETURNING user_id;\n`;
  const result = Bun.spawnSync(
    [
      "docker",
      "compose",
      "exec",
      "-T",
      "postgres",
      "psql",
      "-U",
      "lens",
      "-d",
      "lens",
      "-v",
      "ON_ERROR_STOP=1",
      "-Atq",
    ],
    {
      cwd: lensDir,
      stdin: Buffer.from(sql),
      stdout: "pipe",
      stderr: "pipe",
    },
  );

  if (result.exitCode !== 0) {
    const message = result.stderr.toString().trim() || result.stdout.toString().trim();
    throw new Error(message || "psql failed while updating the Lens password.");
  }

  if (!result.stdout.toString().trim()) {
    throw new Error(`No credential account found for ${email}.`);
  }
}

export function runLensPasswordCli(args: string[]) {
  const input = parseCli(args);

  if (input.help) {
    console.log(lensPasswordUsage);
    return;
  }

  if (!existsSync(join(lensDir, ".env"))) {
    throw new Error("lens/.env is missing. Start the local Lens stack first.");
  }

  if (input.password !== undefined && input.password.length < 8) {
    throw new Error("Password must contain at least 8 characters.");
  }

  const password = input.password ?? generateLensPassword();
  updatePassword(input.email, hashLensPassword(password));
  console.log(`Lens password reset for ${input.email}`);
  console.log(`Password: ${password}`);
  console.log(`Sign in at ${lensUrl()}`);
}

function main() {
  try {
    runLensPasswordCli(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  main();
}
