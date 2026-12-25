import { Plugin, defineConfig } from 'vite';
import { resolve, join, normalize } from 'node:path';
import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';

// CesiumJS (used by Flyover) loads its workers, images and shaders at run time from /cesium/.
// Serve them from node_modules while developing, and copy them into the build.
const CESIUM = resolve(import.meta.dirname, 'node_modules/cesium/Build/Cesium');
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.glsl': 'text/plain' };
function cesiumAssets(): Plugin {
  return {
    name: 'cesium-assets',
    configureServer(server) {
      server.middlewares.use('/cesium', (req, res, next) => {
        const file = normalize(join(CESIUM, decodeURIComponent((req.url ?? '/').split('?')[0])));
        if (!file.startsWith(CESIUM) || !existsSync(file) || !statSync(file).isFile()) return next();
        const ext = file.slice(file.lastIndexOf('.'));
        res.setHeader('Content-Type', TYPES[ext] ?? 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
    writeBundle(opts) {
      for (const d of ['Workers', 'ThirdParty', 'Assets', 'Widgets']) cpSync(join(CESIUM, d), join(opts.dir!, 'cesium', d), { recursive: true });
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [cesiumAssets()],
  // When this copy was built, shown by the voice check (?voicecheck) to confirm a device has the latest.
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
  // Local development: family sync talks to `php -S 127.0.0.1:8099 -t public` (the live site runs the PHP itself).
  server: { proxy: { '/api': 'http://127.0.0.1:8099' } },
  build: {
    rollupOptions: {
      input: {
        hub: resolve(import.meta.dirname, 'index.html'),
        skyarmada: resolve(import.meta.dirname, 'skyarmada/index.html'),
        harbor: resolve(import.meta.dirname, 'harbor/index.html'),
        keepfall: resolve(import.meta.dirname, 'keepfall/index.html'),
        balloons: resolve(import.meta.dirname, 'balloons/index.html'),
        match: resolve(import.meta.dirname, 'match/index.html'),
        phone: resolve(import.meta.dirname, 'phone/index.html'),
        barnyard: resolve(import.meta.dirname, 'barnyard/index.html'),
        abc: resolve(import.meta.dirname, 'abc/index.html'),
        skyhold: resolve(import.meta.dirname, 'skyhold/index.html'),
        kids: resolve(import.meta.dirname, 'kids/index.html'),
        trail: resolve(import.meta.dirname, 'trail/index.html'),
        band: resolve(import.meta.dirname, 'band/index.html'),
        care: resolve(import.meta.dirname, 'care/index.html'),
        dentist: resolve(import.meta.dirname, 'dentist/index.html'),
        jellysiege: resolve(import.meta.dirname, 'jellysiege/index.html'),
        nova: resolve(import.meta.dirname, 'nova/index.html'),
        ascent: resolve(import.meta.dirname, 'ascent/index.html'),
        flyover: resolve(import.meta.dirname, 'flyover/index.html'),
        gridhaven: resolve(import.meta.dirname, 'gridhaven/index.html'),
        lockmere: resolve(import.meta.dirname, 'lockmere/index.html'),
        underfoot: resolve(import.meta.dirname, 'underfoot/index.html'),
        evermark: resolve(import.meta.dirname, 'evermark/index.html'),
      },
    },
  },
});
