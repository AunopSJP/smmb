# backend แบบ production — build บนเซิร์ฟเวอร์จากโค้ดที่ git pull มา (ไม่ใช้ registry)
# COPY ทีละรายการ เพื่อไม่ให้ .env / .mockdb / node_modules ของเครื่องหลุดเข้า image
FROM node:24-bookworm-slim AS build
WORKDIR /app/backend
COPY package.json package-lock.json ./
RUN npm ci
COPY nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app/backend
COPY --from=build /app/backend/package.json ./
COPY --from=build /app/backend/node_modules ./node_modules
COPY --from=build /app/backend/dist ./dist
COPY sql/migrations ./sql/migrations
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
