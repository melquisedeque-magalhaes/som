FROM node:22-alpine
WORKDIR /app

COPY gateway/package*.json ./
RUN npm ci --omit=dev
COPY gateway/tsconfig.json ./
COPY gateway/src ./src
RUN npm i -D typescript@5.7.3 && npx tsc && npm prune --omit=dev
CMD ["node", "dist/main.js"]
