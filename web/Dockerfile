FROM node:26-slim AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY . .
RUN npm run build

# Runs as a normal user, not as root.
FROM nginxinc/nginx-unprivileged:1.31.7-alpine-slim
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /web/dist /usr/share/nginx/html
