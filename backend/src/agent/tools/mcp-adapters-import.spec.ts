// Smoke test de interop ESM/CJS: @langchain/mcp-adapters é ESM-only e o
// backend compila CJS — o McpToolsProvider (passo B6) vai depender do
// import() dinâmico funcionar sob ts-jest, o mesmo padrão já usado com
// @ai-sdk/langchain em agent.service.ts. Se essa combinação for quebrar,
// quebra neste commit de fundação, não no da integração.
describe('interop com @langchain/mcp-adapters', () => {
  it('importa o pacote ESM-only via import() dinâmico', async () => {
    const mod = await import('@langchain/mcp-adapters');
    expect(mod.MultiServerMCPClient).toBeDefined();
  });
});
