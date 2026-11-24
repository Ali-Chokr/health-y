# The Health-y app server, for Cloud Run (or any container host).
# Build from client/:  docker build -t health-y .
# Settings come from the environment at runtime (see .env.example); none are built in.

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Only what the server needs at runtime.
FROM node:24-alpine AS runtime-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
# Cloud Run sends traffic to $PORT (8080 unless set otherwise).
ENV PORT=8080
COPY --from=runtime-deps /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY package.json ./
USER node
EXPOSE 8080
CMD ["node", "node_modules/@react-router/serve/bin.js", "./build/server/index.js"]
