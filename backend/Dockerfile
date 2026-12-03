FROM node:24-bookworm-slim AS build
WORKDIR /app/backend
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim
ENV NODE_ENV=development
WORKDIR /app/backend
COPY --from=build --chown=node:node /app/backend ./
RUN chown node:node /app/backend
USER node
EXPOSE 3000
CMD ["node", "scripts/dev-mock.mjs"]
