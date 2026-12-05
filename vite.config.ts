import { createReadStream, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

// Phase 2 imaging (spec 4.3, 5.1): exported cases live in local/imaging/<case>/ (git-ignored) and are served by the
// DEV server only, at /local-imaging/<case>/<file>. They are never copied into public/ or a build, because the
// source data is not cleared for publication. Only the three files export_case.py writes can be requested.
const LOCAL_IMAGING = fileURLToPath(new URL("./local/imaging/", import.meta.url));
const ALLOWED = /^\/local-imaging\/([a-z0-9][a-z0-9-]{0,80})\/(ct\.nii\.gz|labels\.nii\.gz|case\.json)$/;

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
        res.setHeader("Content-Type", m![2].endsWith(".json") ? "application/json" : "application/octet-stream");
        res.setHeader("Content-Length", String(statSync(file).size));
        res.setHeader("Cache-Control", "no-store");
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  base: "./", // relative paths: works on Netlify, sub-paths and inside a Wix iframe
  plugins: [localImaging()],
  // Browser stand-in for Node's "events" (needed by xmlbuilder2, pulled in by Cornerstone3D via vtk.js).
  resolve: { alias: { events: fileURLToPath(new URL("./src/imaging/shims/events.ts", import.meta.url)) } },
  build: { target: "es2022", chunkSizeWarningLimit: 900 },
  worker: { format: "es" },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
} as never);
