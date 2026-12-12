FROM node:24-slim AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-slim AS runtime

ENV NODE_ENV=production
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev \
    && mkdir -p /data \
    && chown node:node /data

COPY --from=build --chown=node:node /app/dist/client ./dist/client
COPY --chown=node:node src/server ./src/server
COPY --chown=node:node src/shared ./src/shared
COPY --chown=node:node prompts ./prompts

USER node
CMD ["node", "src/server/app.ts"]
