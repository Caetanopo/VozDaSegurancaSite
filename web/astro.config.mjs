// @ts-check
import { defineConfig } from 'astro/config';

// O build vai direto para a pasta wwwroot do servidor ASP.NET (../server/wwwroot),
// que serve o site no IIS junto com a API (/api/*).
export default defineConfig({
  site: 'https://vozdaseguranca.com.br',
  outDir: '../server/wwwroot',
  trailingSlash: 'ignore',
  i18n: {
    defaultLocale: 'pt-br',
    locales: ['pt-br', 'es', 'en'],
    routing: { prefixDefaultLocale: false },
  },
  build: { inlineStylesheets: 'auto' },
  vite: {
    build: { emptyOutDir: true, chunkSizeWarningLimit: 900 },
    server: {
      // Em desenvolvimento, as chamadas /api vão para o servidor ASP.NET local.
      proxy: { '/api': 'http://localhost:5080' },
    },
  },
});
