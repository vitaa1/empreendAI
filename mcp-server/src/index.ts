// Ponto de entrada: expõe o servidor MCP via Streamable HTTP.
import { createApp } from './http.js';
import { logInfo } from './logger.js';

const port = Number(process.env.PORT ?? 8001);

createApp().listen(port, () => {
  logInfo('mcp-server ouvindo', { port });
});
