import type { NextConfig } from 'next';

const config: NextConfig = {
  devIndicators: false,
  // Иначе Next может принять за корень проекта папку выше
  turbopack: { root: import.meta.dirname },
};

export default config;
