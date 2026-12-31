import { describe, expect, it } from "vitest";
import { coletaAntiga, dataQueConta, documentoDoFornecedorValido, problemaDaColeta, semCpf } from "./coleta-de-preco";

const agora = new Date("2026-12-18T13:00:00Z");
const base = { valor: 5000, coletadoEm: "2026-12-18T12:00:00Z" };

describe("documentoDoFornecedorValido", () => {
  it.each([
    "11.222.333/0001-81",
    "37090234000187",
    "529.982.247-25",
    "12.ABC.345/01DE-35",
    "10000000108",
    "10000000000307",
  ])("aceita %s", (d) => {
    expect(documentoDoFornecedorValido(d)).toBe(true);
  });
  it.each(["12.345.678/0001-00", "abc", "111.111.111-11", "00000000000000", "12.ABC.345/01DE-36"])("recusa %s", (d) => {
    expect(documentoDoFornecedorValido(d)).toBe(false);
  });
});

describe("problemaDaColeta", () => {
  it("deixa passar a coleta correta", () => {
    expect(
      problemaDaColeta({ ...base, documentoDoFornecedor: "11.222.333/0001-81", validaAte: "2027-01-31" }, agora),
    ).toBeNull();
  });
  it("recusa preço acima do teto", () => {
    expect(problemaDaColeta({ ...base, valor: 987_654_321_000 }, agora)).toMatch(/casas decimais/);
  });
  it("recusa coleta no futuro, mas tolera o relógio adiantado em minutos", () => {
    expect(problemaDaColeta({ ...base, coletadoEm: "2027-06-01T10:00:00Z" }, agora)).toMatch(/futuro/);
    expect(problemaDaColeta({ ...base, coletadoEm: "2026-12-18T13:05:00Z" }, agora)).toBeNull();
  });
  it("recusa documento inválido e validade anterior à coleta", () => {
    expect(problemaDaColeta({ ...base, documentoDoFornecedor: "12.345.678/0001-00" }, agora)).toMatch(/CNPJ ou CPF/);
    expect(problemaDaColeta({ ...base, validaAte: "2026-01-01" }, agora)).toMatch(/validade/);
  });
});

describe("coletaAntiga", () => {
  it("marca a coleta com mais de um ano", () => {
    expect(coletaAntiga("2019-01-01T12:00:00Z", agora)).toBe(true);
    expect(coletaAntiga("2026-06-01T12:00:00Z", agora)).toBe(false);
  });
});

describe("dataQueConta", () => {
  it("no preço digitado é a data da coleta", () => {
    expect(dataQueConta({ coletadoEm: "2026-06-01T12:00:00Z" })).toBe("2026-06-01T12:00:00Z");
  });

  it("no preço importado de base pública é a data do resultado, e não a hora da consulta", () => {
    const importada = { coletadoEm: "2026-12-18T12:00:00Z", origem: { dataDoResultado: "2025-11-10" } };

    expect(dataQueConta(importada)).toBe("2025-11-10");
  });

  it("importado hoje com resultado de 13 meses é antigo; com resultado de 11 meses, não", () => {
    const de13Meses = { coletadoEm: "2026-12-18T12:00:00Z", origem: { dataDoResultado: "2025-11-18" } };
    const de11Meses = { coletadoEm: "2026-12-18T12:00:00Z", origem: { dataDoResultado: "2026-01-18" } };

    expect(coletaAntiga(dataQueConta(de13Meses), agora)).toBe(true);
    expect(coletaAntiga(dataQueConta(de11Meses), agora)).toBe(false);
    // A data da coleta, sozinha, diria que os dois são novos.
    expect(coletaAntiga(de13Meses.coletadoEm, agora)).toBe(false);
  });
});

describe("o CPF no texto que vai ao documento", () => {
  // A mesma tabela do servidor da API (SupplierDocumentTest).
  it.each([
    ["Maria 529.982.247-25", "Maria ***.982.247-**"],
    ["52998224725", "***.982.247-**"],
    ["Maria 529 982 247 25, autônoma", "Maria ***.982.247-**, autônoma"],
    ["529982247-25.", "***.982.247-**."],
    ["529.982.247/25", "***.982.247-**"],
    ["proposta-52998224725_v2.pdf", "proposta-***.982.247-**_v2.pdf"],
    ["529.982.247-25 e 52998224725", "***.982.247-** e ***.982.247-**"],
    ["CPF 529.982.247-26", "CPF ***.982.247-**"],
    ["***.982.247-**", "***.982.247-**"],
    ["Protocolo 12345678901", "Protocolo 12345678901"],
    ["Telefone 27999991234", "Telefone 27999991234"],
    ["Telefone 27999990000", "Telefone ***.999.900-**"],
    ["11111111111", "11111111111"],
    ["Alfa 11.222.333/0001-81", "Alfa 11.222.333/0001-81"],
    ["11222333000181", "11222333000181"],
    ["Processo 52998224725/2026", "Processo 52998224725/2026"],
    ["Processo 23000.529982/2026-25", "Processo 23000.529982/2026-25"],
    ["0529982-24.2026.8.08.0001", "0529982-24.2026.8.08.0001"],
    ["11222333000181-1-000029/2026", "11222333000181-1-000029/2026"],
    ["CATMAT 461819", "CATMAT 461819"],
    ["7891234567895", "7891234567895"],
    ["52998224725,50", "52998224725,50"],
    ["1.529.982.247-25", "1.529.982.247-25"],
  ])("%s vira %s", (texto, esperado) => expect(semCpf(texto)).toBe(esperado))
})
