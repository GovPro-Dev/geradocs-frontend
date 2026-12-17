/** Respostas do painel de prontidão (ADR-101 do back-end) no formato do contrato, para os testes. */

export const prontidaoCompletaApi = {
  regulatingDecree: {
    status: "READY",
    reason: "FOUND",
    decree: { id: "d1", citation: "Decreto nº 10.210, de 02/01/2025" },
  },
  regulationsWithoutText: { status: "READY", regulations: [] },
  generalRegulations: {
    status: "READY",
    regulations: [
      { code: "LEI-14133-2021", citation: "Lei nº 14.133/2021", version: 3, compiledOn: "2026-12-07" },
      { code: "DECRETO-12807-2025", citation: "Decreto nº 12.807/2025", version: 1, compiledOn: "2026-01-02" },
    ],
  },
  dispensationLimits: { status: "READY", currentYear: 2026, fiscalYear: 2026, legalSource: "Decreto nº 12.807/2025" },
  letterhead: { status: "READY", configured: true, hasLogo: true },
  departments: { status: "READY", total: 3, incomplete: [] },
  pca: { status: "READY", year: 2026 },
  staff: {
    status: "READY",
    activeCoordinators: 1,
    pendingCoordinators: 0,
    otherStaff: 4,
    occupiedSeats: 5,
    maxUsers: 10,
  },
  sizing: { status: "READY" },
  organizationModels: { status: "INFO", count: 2 },
  jurisprudence: { status: "INFO", count: 1 },
}

export const prontidaoRecemCriadaApi = {
  regulatingDecree: { status: "MISSING", reason: "NOT_FOUND", decree: null },
  regulationsWithoutText: {
    status: "ATTENTION",
    regulations: [{ id: "n1", citation: "Lei nº 100, de 05/03/2020" }],
  },
  generalRegulations: prontidaoCompletaApi.generalRegulations,
  dispensationLimits: { status: "ATTENTION", currentYear: 2027, fiscalYear: 2026, legalSource: "Decreto nº 12.807/2025" },
  letterhead: { status: "MISSING", configured: false, hasLogo: false },
  departments: {
    status: "MISSING",
    total: 2,
    incomplete: [
      {
        id: "s1",
        name: "Secretaria de Obras",
        missing: ["INSTITUTIONAL_EMAIL", "ADDRESS", "MANAGEMENT_UNIT", "SECRETARY_NAME", "SECRETARY_APPOINTMENT"],
      },
    ],
  },
  pca: { status: "MISSING", year: 2027 },
  staff: {
    status: "ATTENTION",
    activeCoordinators: 1,
    pendingCoordinators: 0,
    otherStaff: 0,
    occupiedSeats: 1,
    maxUsers: 10,
  },
  sizing: { status: "MISSING" },
  organizationModels: { status: "INFO", count: 0 },
  jurisprudence: { status: "INFO", count: 0 },
}
