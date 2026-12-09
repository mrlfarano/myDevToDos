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
const PIPELINE_PATH = process.env.MDT_PIPELINE_PATH ?? resolve(process.cwd(), "mydevtodos.yaml");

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
