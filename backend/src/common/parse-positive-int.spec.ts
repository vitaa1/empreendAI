import { parsePositiveInt } from './parse-positive-int';

describe('parsePositiveInt', () => {
  it('converte uma string numérica válida', () => {
    expect(parsePositiveInt('60', 999)).toBe(60);
  });

  it('cai no fallback quando o valor é undefined (env ausente)', () => {
    expect(parsePositiveInt(undefined, 100)).toBe(100);
  });

  // ConfigService.get<number>(...) devolve a string crua do process.env — um
  // cast de tipo, não uma conversão real. String vazia não é undefined, então
  // "?? fallback" não a pega, e Number('') é 0 (não NaN): sem o > 0 abaixo, o
  // limite viraria 0 em silêncio caso a env exista mas esteja vazia.
  it('cai no fallback quando o valor é string vazia', () => {
    expect(parsePositiveInt('', 100)).toBe(100);
  });

  it('cai no fallback quando o valor não é numérico', () => {
    expect(parsePositiveInt('abc', 100)).toBe(100);
  });

  it('cai no fallback quando o valor é zero ou negativo', () => {
    expect(parsePositiveInt('0', 100)).toBe(100);
    expect(parsePositiveInt('-5', 100)).toBe(100);
  });
});
