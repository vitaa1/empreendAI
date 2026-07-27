// Ponto de entrada: expõe o servidor MCP via Streamable HTTP.
import { createApp } from './http.js';

const port = Number(process.env.PORT ?? 8001);

createApp().listen(port, () => {
  // Linha JSON única (não console.log solto de debug) — padrão mínimo de
  // log estruturado deste workspace, que não tem framework de logging.
  console.log(
    JSON.stringify({ level: 'info', msg: 'mcp-server ouvindo', port }),
  );
});
