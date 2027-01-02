# StaySolved client

The React app. Run it from the repository root with `npm run dev` (see the main [README](../README.md)); the commands here are for working on the client alone.

| Command | What it does |
| --- | --- |
| `npm start` | The development server on port 3000 (`PORT`). It forwards `/api`, `/uploads` and `/socket.io` to the server on port 5000 (`API_PROXY_TARGET`). |
| `npm run build` | The production files in `build/`, which the server serves, with the demo site's public pages drawn to HTML (`scripts/prerender.mjs`). |
| `npm test` | The client's tests (Vitest). |
| `npx eslint src` | The linter. |

It is built with [Vite](https://vite.dev) (`vite.config.mjs`). Settings are in `.env`, with the names in [`.env.example`](.env.example). The rules for client code are in [`src/GOLDEN_RULES.md`](src/GOLDEN_RULES.md).
