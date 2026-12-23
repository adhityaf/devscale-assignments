import { lookup } from "node:dns/promises";
import { lstat, mkdir, readdir, writeFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import { get } from "node:https";
import { join } from "node:path";
import ipaddr from "ipaddr.js";

const maxBytes = 20 * 1024 * 1024;

export async function pdfAddress(raw: string) {
  const url = new URL(raw);

  if (url.protocol !== "https:" || url.port || url.username || url.password) {
    throw new Error("Only public HTTPS PDF locations are allowed.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = await lookup(hostname, { all: true });
  const first = addresses[0];

  if (!first || addresses.some(({ address }) => ipaddr.process(address).range() !== "unicast")) {
    throw new Error("Blocked private PDF address.");
  }

  return { url, hostname, address: first.address };
}

async function loadPdf(location: string, signal: AbortSignal, redirects = 0): Promise<Buffer> {
  const { url, hostname, address } = await pdfAddress(location);
  signal.throwIfAborted();
  const { promise, resolve, reject } = Promise.withResolvers<IncomingMessage>();
  const request = get(
    {
      hostname: address,
      servername: hostname,
      path: url.pathname + url.search,
      agent: false,
      headers: { host: url.host, accept: "application/pdf" },
      signal,
    },
    resolve,
  );
  request.once("error", reject);
  const response = await promise;

  if (response.statusCode !== 200) {
    response.destroy();
    const redirect = response.headers.location;

    if (redirect && redirects < 3 && [301, 302, 303, 307, 308].includes(response.statusCode ?? 0)) {
      return loadPdf(new URL(redirect, url).href, signal, redirects + 1);
    }

    throw new Error(`PDF returned HTTP ${response.statusCode}.`);
  }

  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of response) {
    bytes += chunk.length;

    if (bytes > maxBytes) throw new Error("PDF exceeds 20 MiB.");

    chunks.push(chunk);
  }
  const pdf = Buffer.concat(chunks, bytes);

  if (!pdf.subarray(0, 5).equals(Buffer.from("%PDF-")) || !pdf.subarray(-1024).includes("%%EOF")) {
    throw new Error("Not a complete PDF.");
  }

  return pdf;
}

export async function workspaceFolder(root: string, name: "papers" | "output") {
  const folder = join(root, name);
  await mkdir(folder, { recursive: true, mode: 0o700 });

  if (!(await lstat(folder)).isDirectory())
    throw new Error(`Workspace ${name} must not be a symlink.`);

  return folder;
}

const pdfPattern = /^paper-(\d+)\.pdf$/;

export async function nextPdfNumber(folder: string) {
  const used = new Set<number>();

  for (const name of await readdir(folder)) {
    const match = pdfPattern.exec(name);

    if (match) used.add(Number(match[1]));
  }

  let number = 1;

  while (used.has(number)) number++;

  return number;
}

export async function downloadPdf(root: string, location: string, signal: AbortSignal) {
  const pdf = await loadPdf(location, AbortSignal.any([signal, AbortSignal.timeout(25000)]));
  const folder = await workspaceFolder(root, "papers");
  let number = await nextPdfNumber(folder);

  while (true) {
    const filename = `paper-${number}.pdf`;
    try {
      await writeFile(join(folder, filename), pdf, { mode: 0o600, flag: "wx", signal });
      return `papers/${filename}`;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;

      number++;
    }
  }
}
