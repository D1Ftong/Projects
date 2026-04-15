# Сборка из корня монорепозитория: docker build -f apps/api/Dockerfile .
FROM node:24-alpine
RUN apk add --no-cache python3 make g++

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY apps/gateway/package.json apps/gateway/
COPY packages/shared/package.json packages/shared/
COPY packages/client-core/package.json packages/client-core/

RUN npm ci

COPY packages/shared packages/shared
COPY apps/api apps/api

RUN npx tsc -p packages/shared/tsconfig.json \
  && npm run build -w @messenger/api

WORKDIR /app/apps/api
ENV API_HOST=0.0.0.0
EXPOSE 3001
CMD ["node", "dist/server.js"]
