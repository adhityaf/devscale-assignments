import { LensClient, type LensCaptureMode } from "@anvia/lens";
import { loggerObserver } from "../loggers/app-logger.ts";

const CAPTURE_MODES: readonly LensCaptureMode[] = ["safe", "full"];

function parseCaptureMode(raw: string | undefined): LensCaptureMode {
  const value = raw?.trim().toLowerCase();

  if (!value) return "safe";

  const mode = CAPTURE_MODES.find((candidate) => candidate === value);

  if (mode) return mode;

  throw new Error(`LENS_CAPTURE_MODE must be one of ${CAPTURE_MODES.join(", ")}, not "${raw}".`);
}

export const LENS_CAPTURE_MODE = parseCaptureMode(Bun.env.LENS_CAPTURE_MODE);

export const lens = new LensClient({ optional: true });

const lensObserver = lens.observer({
  captureMode: LENS_CAPTURE_MODE,
  redactInputs: true,
  redactOutputs: true,
});

export const observability = {
  observers: { lens: lensObserver, logger: loggerObserver },
  primaryTrace: "lens",
} as const;
