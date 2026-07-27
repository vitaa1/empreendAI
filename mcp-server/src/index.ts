// Ponto de entrada do binário. O transporte Streamable HTTP (porta 8001)
// entra no passo B4 — por enquanto só valida que o servidor constrói.
import { createServer } from './server.js';

createServer();
console.log('Servidor MCP construído; transporte HTTP ainda não exposto.');
