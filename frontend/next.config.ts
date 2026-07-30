import type { NextConfig } from 'next';
import path from 'node:path';

const nextConfig: NextConfig = {
  // Gera .next/standalone com só os arquivos necessários pra rodar em
  // produção sem npm install — a imagem Docker final não carrega
  // node_modules inteiro.
  output: 'standalone',
  // Sem isto, o tracing usa frontend/ como raiz (é onde fica o
  // next.config.ts) e não enxerga os node_modules hoisted pro nível do
  // monorepo pelos workspaces — o standalone ficaria com dependências
  // faltando.
  outputFileTracingRoot: path.join(__dirname, '..'),
};

export default nextConfig;
