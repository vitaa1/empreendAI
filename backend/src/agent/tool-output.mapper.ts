// O adapter @ai-sdk/langchain, no modo streamEvents() usado por este agente,
// repassa o ToolMessage do LangChain cru no campo "output" do chunk
// "tool-output-available" (evento on_tool_end) — sem desembrulhar o
// `.content` real da tool. Isso é um detalhe de serialização interna do
// LangChain, não um contrato estável — por isso a normalização mora aqui
// (fronteira única, testada), e não no frontend.
//
// Em runtime, "output" é uma instância VIVA de ToolMessage — "content" é
// propriedade direta da instância. O formato { kwargs: { content } } só
// existe quando essa instância passa por JSON.stringify (Serializable
// implementa toJSON() para produzir esse formato), o que só acontece na
// borda de serialização SSE, depois desta função já ter rodado. Checar
// ".content" primeiro é o caminho real; ".kwargs.content" fica como
// fallback defensivo caso uma versão futura da lib já entregue o output
// pré-serializado.
function extractRawContent(output: unknown): unknown {
  if (!output || typeof output !== 'object') return undefined;
  if ('content' in output) {
    return (output as { content: unknown }).content;
  }
  return (output as { kwargs?: { content?: unknown } }).kwargs?.content;
}

// O tipo de "content" do LangChain é `string | MessageContentComplex[]` — em
// tese não é sempre string. Na prática, TODA tool deste projeto retorna um
// objeto plano (nunca texto/blocos complexos), e o helper tool() do
// LangChain sempre serializa esse retorno via JSON.stringify antes de virar
// o "content" do ToolMessage — então essa premissa se sustenta hoje. Se uma
// tool futura devolver algo que não passe por esse serializador (ex.: um
// array de content blocks), o `typeof content !== 'string'` abaixo cai no
// fallback silencioso (devolve o ToolMessage cru) — o que reintroduziria o
// bug corrigido aqui. Se isso acontecer, o sintoma será o mesmo desta vez:
// carimbo mostrando o wire format do LangChain no frontend.
export function normalizeToolOutput(output: unknown): unknown {
  const content = extractRawContent(output);
  if (typeof content !== 'string') {
    return output;
  }
  try {
    return JSON.parse(content);
  } catch {
    return output;
  }
}
