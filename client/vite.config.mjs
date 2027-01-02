// client/vite.config.mjs
// The client's build tool (Vite; Create React App was retired by the React team in 2025).
//   npm start      the development server, port 3000 (PORT), forwarding the API to port 5000
//   npm run build  the production files in build/, which the server serves, and the demo
//                  site's public pages drawn to HTML (scripts/prerender.mjs)
//   npm test       the client's tests (Vitest)

import { defineConfig, loadEnv, transformWithOxc } from 'vite';
import react from '@vitejs/plugin-react';

const DEFAULT_PORT = 3000;
const DEFAULT_API = 'http://localhost:5000';
const SOURCE_JS = /\/src\/.*\.js$/;

/**
 * The source files are .js with JSX in them, and Vite reads JSX only in .jsx files. This
 * turns the JSX of every .js file under src/ into plain JavaScript first, with the same
 * settings the React plugin gives .jsx files (so hot reload works the same).
 */
function jsxInJsFiles() {
  let jsx;
  return {
    name: 'staysolved:jsx-in-js',
    enforce: 'pre',
    configResolved(config) {
      jsx = { runtime: 'automatic', ...config.oxc?.jsx, development: !config.isProduction };
    },
    async transform(code, id) {
      const [file] = id.split('?');
      if (!SOURCE_JS.test(file)) return null;
      const result = await transformWithOxc(code, file, { lang: 'jsx', jsx });
      return { code: result.code, map: result.map };
    }
  };
}

export default defineConfig(({ mode }) => {
  // Settings in client/.env keep their REACT_APP_ names (client/.env.example lists them)
  const settings = loadEnv(mode, process.cwd(), 'REACT_APP_');

  // Where the development server sends the API, sign-in, uploaded files and live updates
  // (API_PROXY_TARGET; `npm run dev:demo` uses it to run a second copy on the demo plant)
  const forward = { target: process.env.API_PROXY_TARGET || DEFAULT_API, changeOrigin: true };

  return {
    plugins: [jsxInJsFiles(), react({ include: /\.(js|jsx)$/ })],

    // The code reads process.env.NODE_ENV and process.env.REACT_APP_*; in the browser
    // there is no process, so the values are written in at build time
    define: {
      'process.env': JSON.stringify({ NODE_ENV: mode, ...settings })
    },

    // The development server looks through the source for the packages it uses, to prepare
    // them once. It has to be told about JSX in .js files too, and to start from the app
    // (public/maintenance.html is a page of its own).
    optimizeDeps: {
      entries: ['index.html'],
      rolldownOptions: { moduleTypes: { '.js': 'jsx' } }
    },

    server: {
      port: Number(process.env.PORT) || DEFAULT_PORT,
      strictPort: true,
      host: true,
      proxy: {
        '/api': forward,
        '/auth': forward,
        '/uploads': forward,
        '/socket.io': { ...forward, ws: true }
      }
    },

    build: {
      // Where the server and the Docker image look for the client
      outDir: 'build',
      // Hashed scripts and styles under /static, which the server caches for a year
      assetsDir: 'static',
      sourcemap: false
    },

    test: {
      environment: 'jsdom',
      globals: true,
      // The tests are about what a screen says, not how fast: on a busy machine, drawing the
      // whole app for the first time can take longer than the usual 5 seconds
      testTimeout: 30000,
      hookTimeout: 30000
    }
  };
});
