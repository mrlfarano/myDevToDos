import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openStorage } from "@mydevtodos/storage";
import { buildApp, defaultStaticRoot } from "./app.js";
import { startApp } from "./bootstrap.js";

const PORT = Number(process.env.PORT ?? "8080");
const SQLITE_PATH = process.env.SQLITE_PATH ?? resolve(process.cwd(), "data", "mydevtodos.sqlite");
const STATIC_ROOT = process.env.STATIC_ROOT
  ? resolve(process.env.STATIC_ROOT)
  : defaultStaticRoot();
// The pipeline file: where the variable says, else in the working directory (a
// deployment), else the one at the root of the checkout this package is part of
// (`npm run dev` starts the server with the package as its working directory).
function pipelinePath(): string {
  if (process.env.MDT_PIPELINE_PATH) return resolve(process.env.MDT_PIPELINE_PATH);
  const here = resolve(process.cwd(), "mydevtodos.yaml");
  if (existsSync(here)) return here;
  return fileURLToPath(new URL("../../../mydevtodos.yaml", import.meta.url));
}
const PIPELINE_PATH = pipelinePath();

export { buildApp, VERSION } from "./app.js";

export async function startControlPlane() {
  const storage = openStorage(SQLITE_PATH);
  const app = buildApp({
    storage,
    staticRoot: STATIC_ROOT,
    pipelinePath: PIPELINE_PATH,
  });
  return startApp(app, PORT, { storage });
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  startControlPlane().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
