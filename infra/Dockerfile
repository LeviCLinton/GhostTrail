FROM node:22-slim AS build
WORKDIR /app
COPY . .
RUN npm ci && npm run build --workspaces --if-present
FROM node:22-slim
ARG APP
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=1001:1001 /app .
USER 1001
CMD ["node", "apps/${APP}/dist/index.js"]
