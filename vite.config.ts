import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { checkAnnotationFile, serialiseAnnotationFile, type AnnotationFile } from "./src/imaging/annotation-format";
import { checkMaskReviewFile, serialiseMaskReviewFile, type MaskReviewFile } from "./src/imaging/mask-review-format";

// Phase 2 imaging (spec 4.3, 5.1): exported cases live in local/imaging/<case>/ (git-ignored) and are served by the
// DEV server only, at /local-imaging/<case>/<file>. They are never copied into public/ or a build, because the
// source data is not cleared for publication. Only the files export_case.py writes can be requested.
const LOCAL_IMAGING = fileURLToPath(new URL("./local/imaging/", import.meta.url));
const ALLOWED = /^\/local-imaging\/([a-z0-9][a-z0-9-]{0,80})\/(ct\.nii\.gz|mri\.nii\.gz|labels\.nii\.gz|case\.json|xray\.jpg|xray\.png)$/;

function localImaging(): Plugin {
  return {
    name: "rad-lad-local-imaging",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        if (!path.startsWith("/local-imaging/")) return next();
        const m = ALLOWED.exec(path);
        const file = m ? join(LOCAL_IMAGING, m[1], m[2]) : null;
        if (!file || !existsSync(file)) { res.statusCode = 404; res.end("Not found"); return; }
        // .nii.gz is sent as opaque bytes (no Content-Encoding): the NIfTI loader decompresses it itself.
        const type = m![2].endsWith(".json") ? "application/json" : m![2].endsWith(".jpg") ? "image/jpeg" : m![2].endsWith(".png") ? "image/png" : "application/octet-stream";
        res.setHeader("Content-Type", type);
        res.setHeader("Content-Length", String(statSync(file).size));
        res.setHeader("Cache-Control", "no-store");
        createReadStream(file).pipe(res);
      });
    },
  };
}

// Annotation editor and mask review (spec 5.4): the CT page loads and saves data/imaging/<kind>/<case>.json through
// the DEV server only. Builds have no endpoint, so production pages cannot write anything. Requests must come from
// this server's own pages (Origin check) and the body must pass the kind's check before it is written.
const STORES = {
  annotations: {
    check: checkAnnotationFile,
    serialise: (d: unknown) => serialiseAnnotationFile(d as AnnotationFile),
    count: (d: unknown) => (d as AnnotationFile).annotations.length,
  },
  "mask-reviews": {
    check: checkMaskReviewFile,
    serialise: (d: unknown) => serialiseMaskReviewFile(d as MaskReviewFile),
    count: (d: unknown) => (d as MaskReviewFile).reviews.length,
  },
} as const;
type StoreKind = keyof typeof STORES;
const STORE_PATH = /^\/__dev\/(annotations|mask-reviews)\/([a-z0-9][a-z0-9-]{0,80})$/;
const MAX_BODY = 4 * 1024 * 1024;
const REGISTRY = fileURLToPath(new URL("./data/imaging/datasets.json", import.meta.url));

function caseStore(): Plugin {
  return {
    name: "rad-lad-case-store",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        if (!path.startsWith("/__dev/")) return next();
        const send = (code: number, body: unknown) => {
          res.statusCode = code;
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(body));
        };
        const m = STORE_PATH.exec(path);
        if (!m) return send(404, { error: "Not found" });
        const kind = m[1] as StoreKind, caseId = m[2], store = STORES[kind];
        const cases: { id: string }[] = JSON.parse(readFileSync(REGISTRY, "utf8")).cases;
        if (!cases.some((c) => c.id === caseId)) return send(404, { error: `Unknown imaging case ${caseId}` });
        const dir = fileURLToPath(new URL(`./data/imaging/${kind}/`, import.meta.url));
        const file = join(dir, `${caseId}.json`);
        if (req.method === "GET") {
          if (!existsSync(file)) return send(404, { error: "Nothing saved for this case yet" });
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          return void res.end(readFileSync(file));
        }
        if (req.method !== "PUT") return send(405, { error: "Use GET or PUT" });
        const origin = req.headers.origin;
        if (!origin || new URL(origin).host !== req.headers.host) return send(403, { error: "Cross-origin write refused" });
        if (!/^application\/json/.test(req.headers["content-type"] ?? "")) return send(415, { error: "Send JSON" });
        const chunks: Buffer[] = [];
        let size = 0;
        req.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BODY) { send(413, { error: "Too large" }); req.destroy(); return; }
          chunks.push(c);
        });
        req.on("end", () => {
          if (size > MAX_BODY) return;
          let doc: unknown;
          try { doc = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return send(400, { error: "Invalid JSON" }); }
          const problems = store.check(doc, caseId);
          if (problems.length) return send(422, { error: "Not saved", problems: problems.slice(0, 20) });
          mkdirSync(dir, { recursive: true });
          const tmp = `${file}.tmp`;
          writeFileSync(tmp, store.serialise(doc)); // write then rename: no half-written file
          renameSync(tmp, file);
          send(200, { saved: store.count(doc), file: `data/imaging/${kind}/${caseId}.json` });
        });
      });
    },
  };
}

export default defineConfig({
  base: "./", // relative paths: works on Netlify, sub-paths and inside a Wix iframe
  plugins: [localImaging(), caseStore()],
  // Browser stand-in for Node's "events" (needed by xmlbuilder2, pulled in by Cornerstone3D via vtk.js).
  resolve: { alias: { events: fileURLToPath(new URL("./src/imaging/shims/events.ts", import.meta.url)) } },
  build: { target: "es2022", chunkSizeWarningLimit: 900 },
  worker: { format: "es" },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
} as never);
