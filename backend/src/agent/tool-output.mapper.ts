// O adapter @ai-sdk/langchain, no modo streamEvents() usado por este agente,
// repassa o ToolMessage do LangChain cru no campo "output" do chunk
// "tool-output-available" (evento on_tool_end) — sem desembrulhar o
// `.content` real da tool. Isso é um detalhe de serialização interna do
// LangChain (`Serializable.toJSON()`), não um contrato estável — por isso a
// normalização mora aqui (fronteira única, testada), e não no frontend.
export function normalizeToolOutput(output: unknown): unknown {
  const record = output as { kwargs?: { content?: unknown } } | null;
  const content = record?.kwargs?.content;
  if (typeof content !== 'string') {
    return output;
  }
  try {
    return JSON.parse(content);
  } catch {
    return output;
  }
}
