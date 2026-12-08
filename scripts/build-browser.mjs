// Bundles kubectl-sim and Webernetes into one ES module for the browser:
//   npm run build:browser  ->  dist/kubectl-sim.browser.js
// Webernetes imports the npm packages "buffer" and "events" (CommonJS), so a
// browser cannot load it unbundled. The Apache-2.0 licence and NOTICE of
// Webernetes are copied next to the bundle, as its licence requires.
import { build } from "esbuild";
import { copyFileSync, mkdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist", "kubectl-sim.browser.js");
mkdirSync(join(root, "dist"), { recursive: true });

await build({
  entryPoints: [join(root, "src", "index.js")],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "eof",
  outfile: out,
  banner: {
    js: "/* kubectl-sim (MIT) bundled with @ngrok/webernetes (Apache-2.0, see webernetes-LICENSE and webernetes-NOTICE next to this file), buffer (MIT), events (MIT). */",
  },
});

const wb = join(root, "node_modules", "@ngrok", "webernetes");
copyFileSync(join(wb, "LICENSE"), join(root, "dist", "webernetes-LICENSE"));
copyFileSync(join(wb, "NOTICE"), join(root, "dist", "webernetes-NOTICE"));

const size = statSync(out).size;
const gz = gzipSync(readFileSync(out)).length;
console.log(`dist/kubectl-sim.browser.js  ${(size / 1024).toFixed(0)} KB, ${(gz / 1024).toFixed(0)} KB gzip`);
