FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages ./packages
COPY tsconfig.base.json biome.json ./
COPY mydevtodos.yaml ./
RUN npm ci && npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
# curl is used by container/orchestrator HTTP healthchecks (the slim image omits it).
RUN apt-get update \
  && apt-get install -y --no-install-recommends curl \
  && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/mydevtodos.yaml ./
EXPOSE 8080
ENV PORT=8080
ENV MDT_PIPELINE_PATH=/app/mydevtodos.yaml
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD curl -fsS http://127.0.0.1:8080/health || exit 1
CMD ["node", "packages/control-plane/dist/server.js"]