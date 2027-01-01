# StaySolved: the whole app in one image. The server serves the built React
# client, so one container plus MongoDB is a complete install (docker-compose.yml).
#
#   docker compose up -d          # with MongoDB, the usual way
#   docker build -t staysolved .  # the image on its own

# ---------- The React client ----------
FROM node:24-bookworm-slim AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
# Vite writes no inline scripts, so the server's Content-Security-Policy can allow scripts
# from this site only, and no source maps (client/vite.config.mjs)
RUN npm run build

# ---------- The server's packages ----------
# canvas (PDF page images for documents) builds from source and needs these
FROM node:24-bookworm-slim AS server-deps
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential python3 pkg-config \
      libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- The app ----------
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=5000 \
    CLIENT_BUILD_DIR=/app/client/build \
    UPLOADS_DIR=/data/uploads
WORKDIR /app/server
COPY --from=server-deps /app/server/node_modules ./node_modules
COPY server/ ./
COPY --from=client /app/client/build /app/client/build
# Whoever gets the image gets the licence and the notices with it
COPY LICENSE NOTICE /app/
# The app runs as the unprivileged "node" user; uploads and logs are the only places it writes
RUN mkdir -p /data/uploads /app/server/logs && chown -R node:node /data /app/server/logs
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "server.js"]
