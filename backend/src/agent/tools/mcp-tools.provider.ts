import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { StructuredToolInterface } from '@langchain/core/tools';
// ESM-only, backend compila CJS — mesmo padrão de agent.service.ts: tipo
// importado com resolution-mode e chamada em runtime via import() dinâmico.
import type { MultiServerMCPClient } from '@langchain/mcp-adapters' with {
  'resolution-mode': 'import',
};

const DEFAULT_URL = 'http://127.0.0.1:8001';
// Conexão é caminho de boot/primeira mensagem — 3s já é generoso para um
// serviço na mesma rede do compose; mais que isso é servidor fora do ar.
const CONNECT_TIMEOUT_MS = 3_000;
// Janela pós-falha em que getTools() devolve [] na hora, sem re-tentar —
// evita pagar o timeout de conexão a cada mensagem de chat com o MCP fora.
const RETRY_WINDOW_MS = 30_000;

@Injectable()
export class McpToolsProvider implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(McpToolsProvider.name);
  private client: MultiServerMCPClient | null = null;
  private catalog: StructuredToolInterface[] | null = null;
  private inFlight: Promise<StructuredToolInterface[]> | null = null;
  private lastFailureAt = 0;

  constructor(private readonly configService: ConfigService) {}

  // Fire-and-forget, NUNCA async: app.init() aguarda todos os onModuleInit,
  // e awaitar a conexão MCP aqui faria todo e2e do projeto (e o boot em
  // produção) depender de um servidor que pode não existir. Isso só aquece
  // o cache — quem precisa das tools chama getTools() e recebe [] se o
  // servidor estiver fora.
  onModuleInit(): void {
    void this.getTools();
  }

  // Sem close() o transporte HTTP mantém handles abertos e o Jest não sai.
  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.close().catch(() => undefined);
      this.client = null;
    }
  }

  // Cache de CATÁLOGO (tools/list), não de execução — tools/call continua
  // indo à rede a cada uso. Nunca lança: degradação graciosa é contrato
  // (servidor fora ⇒ [], e o chat segue com as tools locais).
  async getTools(): Promise<StructuredToolInterface[]> {
    if (this.catalog) {
      return this.catalog;
    }
    if (this.inFlight) {
      return this.inFlight;
    }
    if (Date.now() - this.lastFailureAt < RETRY_WINDOW_MS) {
      return [];
    }

    this.inFlight = this.fetchCatalog();
    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }

  private async fetchCatalog(): Promise<StructuredToolInterface[]> {
    const baseUrl =
      this.configService.get<string>('MCP_SERVER_URL') ?? DEFAULT_URL;
    let client: MultiServerMCPClient | null = null;
    let timer: NodeJS.Timeout | undefined;

    try {
      const { MultiServerMCPClient } = await import('@langchain/mcp-adapters');
      client = new MultiServerMCPClient({
        mcpServers: {
          empreendai: { transport: 'http', url: `${baseUrl}/mcp` },
        },
      });

      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(new Error(`timeout de conexão (${CONNECT_TIMEOUT_MS}ms)`)),
          CONNECT_TIMEOUT_MS,
        );
      });
      // O cast existe porque, quando o npm resolve uma cópia própria de
      // @langchain/core para o mcp-adapters (instalação sem o lockfile da
      // raiz, ex.: build da imagem Docker), o DynamicStructuredTool de lá
      // deixa de ser nominalmente atribuível ao StructuredToolInterface
      // daqui — estruturalmente são o mesmo contrato em runtime.
      const tools = (await Promise.race([
        client.getTools(),
        timeout,
      ])) as unknown as StructuredToolInterface[];

      this.client = client;
      this.catalog = tools;
      this.logger.log(
        `Catálogo MCP carregado (${baseUrl}): ${tools
          .map((tool) => tool.name)
          .join(', ')}`,
      );
      return tools;
    } catch (error) {
      this.lastFailureAt = Date.now();
      // Meio-aberto (ex.: timeout com a conexão ainda pendente) — fecha pra
      // não vazar handle.
      await client?.close().catch(() => undefined);
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Servidor MCP indisponível (${baseUrl}) — seguindo só com as tools locais: ${message}`,
      );
      return [];
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
