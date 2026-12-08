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
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
EXPOSE 8080
ENV PORT=8080
ENV MDT_PIPELINE_PATH=/app/mydevtodos.yaml
CMD ["node", "packages/control-plane/dist/server.js"]