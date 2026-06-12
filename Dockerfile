FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY . .

RUN mkdir -p data certs
VOLUME ["/app/data", "/app/certs"]

ENV PORT=3000 HOST=0.0.0.0 USE_HTTPS=true
EXPOSE 3000

CMD ["node", "src/server.js"]
