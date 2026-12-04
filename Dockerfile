FROM node:22-bookworm-slim

WORKDIR /app
ENV HOST=0.0.0.0 PORT=4182 SHELF_DATABASE_PATH=/data/shelf.sqlite

RUN install -d -m 700 -o node -g node /data \
    && install -m 600 -o node -g node /dev/null /data/.keep
COPY package.json server.js ./
COPY lib/ ./lib/
COPY public/ ./public/

USER node
EXPOSE 4182
CMD ["node", "server.js"]
