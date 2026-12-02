import { join } from "node:path";

export const PROJECT_ROOT = join(import.meta.dir, "..", "..");

export const LOG_DIR = join(PROJECT_ROOT, "logs");
