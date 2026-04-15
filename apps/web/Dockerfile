# Сборка статики и nginx. Контекст — корень репозитория: docker build -f apps/web/Dockerfile .
FROM node:24-alpine AS build
WORKDIR /app

ARG VITE_API_ORIGIN=
ENV VITE_API_ORIGIN=$VITE_API_ORIGIN

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY packages/client-core/package.json packages/client-core/
COPY packages/shared/package.json packages/shared/

RUN npm ci

COPY packages/shared packages/shared
COPY packages/client-core packages/client-core
COPY apps/web apps/web

RUN npm run build -w @messenger/web

FROM nginx:alpine
COPY infra/docker/nginx-spa.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
