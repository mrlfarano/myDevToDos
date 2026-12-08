FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages ./packages
COPY tsconfig.base.json biome.json ./
RUN npm ci && npm run build --workspace @mydevtodos/protocol && npm run build --workspace @mydevtodos/runner

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/protocol ./packages/protocol
COPY --from=build /app/packages/runner ./packages/runner
EXPOSE 8081
ENV RUNNER_PORT=8081
CMD ["node", "packages/runner/dist/runner.js"]