import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const nextBin = resolve(process.cwd(), "node_modules/next/dist/bin/next");
const existingNodeOpts = process.env.NODE_OPTIONS ?? "";
const nodeOpts = existingNodeOpts.includes("--max-old-space-size")
  ? existingNodeOpts
  : `${existingNodeOpts} --max-old-space-size=1536`.trim();

const env = {
  ...process.env,
  RAYON_NUM_THREADS: process.env.RAYON_NUM_THREADS || "1",
  TOKIO_WORKER_THREADS: process.env.TOKIO_WORKER_THREADS || "2",
  UV_THREADPOOL_SIZE: process.env.UV_THREADPOOL_SIZE || "2",
  NODE_OPTIONS: nodeOpts,
  NEXT_TELEMETRY_DISABLED: "1",
};

const res = spawnSync(process.execPath, [nextBin, "build"], {
  stdio: "inherit",
  env,
});

process.exit(res.status ?? 1);
