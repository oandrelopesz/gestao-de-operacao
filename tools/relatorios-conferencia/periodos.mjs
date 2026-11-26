// Os 4 períodos da conferência (fechados em ontem = último dia completo). Mudar aqui quando rodar em outra data.
export const OUT = ["2026-10-01", "2026-10-31"];
export const PERIODOS = [OUT, ["2026-10-27", "2026-11-25"], ["2026-11-01", "2026-11-25"], ["2026-11-19", "2026-11-25"]];
export const JANELAS = [{ desde: "2026-10-01", ate: "2026-10-30", periodos: [OUT] }, { desde: "2026-10-31", ate: "2026-11-25", periodos: PERIODOS.slice(1) }];
