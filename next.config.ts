import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'export',   // готовые файлы в out/, их раздаёт Cloudflare
  devIndicators: false,
  // Иначе Next может принять за корень проекта папку выше
  turbopack: { root: import.meta.dirname },
};

export default config;
