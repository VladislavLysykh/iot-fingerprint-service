FROM mcr.microsoft.com/playwright:v1.57.0-noble
WORKDIR /audit
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY measure.mjs .
CMD ["node", "measure.mjs"]
