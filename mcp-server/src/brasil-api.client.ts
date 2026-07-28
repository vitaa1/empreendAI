const BASE_URL = 'https://brasilapi.com.br/api';
// API pública sem SLA — sem timeout, uma pendura de rede seguraria a tool
// call do agente indefinidamente.
const REQUEST_TIMEOUT_MS = 5_000;

// As chaves dos retornos são o payload que a tool MCP entrega ao LLM — em
// português por ser contrato voltado ao modelo, mesma exceção documentada
// dos schemas Zod das tools do backend.
export interface CepResult {
  cep: string;
  estado: string;
  cidade: string;
  bairro: string;
  rua: string;
}

export interface CnpjResult {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  situacaoCadastral: string;
  matrizOuFilial: string;
  atividadePrincipal: string;
  municipio: string;
  uf: string;
}

interface CepApiBody {
  cep: string;
  state: string;
  city: string;
  neighborhood: string;
  street: string;
}

interface CnpjApiBody {
  cnpj: string;
  razao_social: string;
  nome_fantasia: string;
  descricao_situacao_cadastral: string;
  descricao_identificador_matriz_filial: string;
  cnae_fiscal_descricao: string;
  municipio: string;
  uf: string;
}

// Remove só os separadores usuais de máscara — qualquer outro caractere
// sobrevive e reprova na regex estrita.
function stripMask(value: string): string {
  return value.replace(/[.\-/\s]/g, '');
}

export class BrasilApiClient {
  // fetch injetado para os testes simularem timeout/erro/404 sem rede.
  constructor(private readonly fetchFn: typeof globalThis.fetch = fetch) {}

  async lookupCep(cep: string): Promise<CepResult | null> {
    // Validação estrita ANTES de interpolar na URL: o valor vem do LLM, e
    // string não validada em URL é vetor de SSRF/path traversal.
    const digits = stripMask(cep);
    if (!/^\d{8}$/.test(digits)) {
      throw new Error('CEP inválido: informe 8 dígitos (ex.: 01310-100)');
    }

    const body = await this.request<CepApiBody>(`/cep/v2/${digits}`);
    if (body === null) return null;

    return {
      cep: body.cep,
      estado: body.state,
      cidade: body.city,
      bairro: body.neighborhood,
      rua: body.street,
    };
  }

  async lookupCnpj(cnpj: string): Promise<CnpjResult | null> {
    const digits = stripMask(cnpj);
    if (!/^\d{14}$/.test(digits)) {
      throw new Error(
        'CNPJ inválido: informe 14 dígitos (ex.: 19.131.243/0001-97)',
      );
    }

    const body = await this.request<CnpjApiBody>(`/cnpj/v1/${digits}`);
    if (body === null) return null;

    return {
      cnpj: body.cnpj,
      razaoSocial: body.razao_social,
      nomeFantasia: body.nome_fantasia,
      situacaoCadastral: body.descricao_situacao_cadastral,
      matrizOuFilial: body.descricao_identificador_matriz_filial,
      atividadePrincipal: body.cnae_fiscal_descricao,
      municipio: body.municipio,
      uf: body.uf,
    };
  }

  // null em 404 (recurso inexistente é caso esperado, não exceção); qualquer
  // outra falha vira um erro único de indisponibilidade — a tool traduz isso
  // em resposta amigável, sem vazar detalhe de infraestrutura pro LLM.
  private async request<T>(path: string): Promise<T | null> {
    let response: Response;
    try {
      response = await this.fetchFn(`${BASE_URL}${path}`, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new Error('BrasilAPI indisponível no momento');
    }

    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`BrasilAPI indisponível (HTTP ${response.status})`);
    }
    try {
      return (await response.json()) as T;
    } catch {
      // 200 com corpo não-JSON (ex.: página de erro de um proxy) — sem este
      // guarda, o SyntaxError cru vazaria pro LLM via errorResult.
      throw new Error('BrasilAPI indisponível (resposta inválida)');
    }
  }
}
