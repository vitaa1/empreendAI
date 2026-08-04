// Códigos de erro do Prisma que a aplicação trata de forma explícita.
// Compartilhado porque a mesma violação de chave estrangeira protege
// histórico em mais de um módulo (Produto e Cliente vendidos não podem
// ser removidos) — duplicar a string faria os dois divergirem em silêncio.
export const PRISMA_FOREIGN_KEY_VIOLATION = 'P2003';
