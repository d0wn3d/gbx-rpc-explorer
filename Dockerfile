FROM node:22-alpine
WORKDIR /workspace

# git lets the explorer show which commit it runs
RUN apk add --no-cache git

COPY package.json npm-shrinkwrap.json ./
RUN npm ci --omit=dev
COPY . .

USER node
ENV BTCEXP_FILESYSTEM_CACHE_DIR=/tmp/gbx-rpc-explorer
EXPOSE 3002
CMD ["node", "bin/www"]
