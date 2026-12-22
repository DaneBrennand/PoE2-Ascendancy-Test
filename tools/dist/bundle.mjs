// Distribution bundle: src/main.js + the three.js modules it actually uses -> one minified ES module (game.js).
// Dev-only paths are cut: the ?autotest= test harness import (src/autotest.js and the _tests folder never ship).
// usage: node tools/dist/bundle.mjs <repo root> <out file>   (needs esbuild: npm i esbuild)
import * as esbuild from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';

const [root, out] = process.argv.slice(2);
const V = path.join(root, 'vendor');
await esbuild.build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true, format: 'esm', minify: true, target: 'es2022', legalComments: 'none', outfile: out, logLevel: 'warning',
  plugins: [{
    name: 'slayer-dist',
    setup(b) {
      b.onResolve({ filter: /^three$/ }, () => ({ path: path.join(V, 'three.module.min.js') }));
      b.onResolve({ filter: /^three\/addons\// }, (a) => ({ path: path.join(V, 'jsm', a.path.slice('three/addons/'.length)) }));
      b.onLoad({ filter: /src[\\/]main\.js$/ }, (a) => {
        let s = fs.readFileSync(a.path, 'utf8');
        const n0 = s.length;
        s = s.replace(/^if \(params\.get\('autotest'\)\).*$/m, '');   // test harness: never in the shipped game
        if (s.length === n0) throw new Error('autotest hook not found in main.js (update tools/dist/bundle.mjs)');
        return { contents: s, loader: 'js', resolveDir: path.dirname(a.path) };
      });
    },
  }],
});
console.log('bundled', out, fs.statSync(out).size, 'bytes');
