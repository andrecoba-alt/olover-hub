// Bolsa de producción audiovisual: aparte de los créditos del fee. Se vende en medias jornadas (4 h) y jornadas (8 h).
export const TARIFAS_RODAJE = { hora: 550000, hora_plan: 480000, media_normal: 1800000, media_plan: 1600000, completa_normal: 3400000, completa_plan: 3000000 };
export const tarifasRodaje = (t) => ({ ...TARIFAS_RODAJE, ...(t || {}) });

export function bolsaRodaje(pq, tarifas) {
  const t = tarifasRodaje(tarifas);
  const medias = Number(pq?.rodaje_medias) || 0;
  const completas = Number(pq?.rodaje_completas) || 0;
  const sueltas = Number(pq?.rodaje_horas) || 0; // horas sueltas dentro de la bolsa, a precio de plan
  const horas = medias * 4 + completas * 8 + sueltas;
  const valor = medias * t.media_plan + completas * t.completa_plan + sueltas * t.hora_plan;
  const valorNormal = medias * t.media_normal + completas * t.completa_normal + sueltas * t.hora;
  const valorHoras = horas * t.hora; // lo que costarían esas horas pedidas sueltas
  const meses = Number(pq?.meses) || 12;
  const vc = Number(pq?.valor_credito) || 100000;
  return {
    t, medias, completas, sueltas, horas, valor, valorNormal, valorHoras, meses, vc,
    cuota: valor / meses,
    ahorroNormal: valorNormal - valor,
    ahorroHoras: valorHoras - valor,
    // en créditos de rodaje (con el valor del crédito del plan)
    cr: { hora: t.hora_plan / vc, horaFuera: t.hora / vc, media: t.media_plan / vc, completa: t.completa_plan / vc, total: valor / vc },
  };
}

// Saldo de la bolsa: se causa una cuota por mes desde el inicio y lo no usado pasa al mes siguiente.
export function saldoRodaje(pq, consumos, tarifas, hoy) {
  const b = bolsaRodaje(pq, tarifas);
  if (!b.valor) return null;
  let mesesCorridos = 0;
  if (pq.inicio) {
    const [y0, m0] = pq.inicio.split('-').map(Number);
    const [y1, m1] = hoy.split('-').map(Number);
    mesesCorridos = Math.max(0, Math.min(b.meses, (y1 - y0) * 12 + (m1 - m0) + 1));
  }
  const usadosCr = consumos.filter((c) => c.paquete_id === pq.id && c.bolsa === 'rodaje').reduce((s, c) => s + Number(c.creditos || 0), 0);
  const causadoCr = (b.cr.total / b.meses) * mesesCorridos;
  const saldoCr = causadoCr - usadosCr;
  const topeCr = (Number(pq.rodaje_tope_meses) || 0) * (b.cr.total / b.meses);
  return { ...b, mesesCorridos, usadosCr, causadoCr, saldoCr, topeCr, pasaTope: topeCr > 0 && saldoCr > topeCr, restanteCr: b.cr.total - usadosCr,
    usadoValor: usadosCr * b.vc, causadoValor: causadoCr * b.vc };
}
