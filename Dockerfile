# Stage 1: Install semua dependensi & build TypeScript ke dist/
FROM node:24-slim AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: Image produksi yang lebih ringan
FROM node:24-slim AS production

WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
RUN mkdir -p /app/uploads

EXPOSE 3015

CMD ["node", "dist/main.js"]