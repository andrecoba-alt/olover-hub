// Ejemplo combinado de un plan de créditos (liviano, sin dependencias de PDF).

/**
 * Ejemplo combinado: reparte los créditos entre los servicios cotizados (no todo en un solo formato).
 * lista: [{ concepto, creditos_unidad }]. Devuelve [{ concepto, cantidad, creditos }] que suman como máximo `creditos`.
 */
export function mezclaEjemplo(creditos, lista) {
  const total = Number(creditos) || 0;
  const vistos = new Set();
  const svs = (lista || []).filter((x) => Number(x.creditos_unidad) > 0 && (x.concepto || '').trim() && !vistos.has(x.concepto) && vistos.add(x.concepto)).slice(0, 6)
    .map((x) => ({ concepto: x.concepto.trim(), cr: Number(x.creditos_unidad), cantidad: 0 }));
  if (!svs.length || total <= 0) return [];
  // Cada servicio recibe una parte igual de los créditos; lo que sobra se reparte de a una pieza, empezando por la más económica.
  const parte = total / svs.length;
  svs.forEach((x) => { x.cantidad = Math.floor(parte / x.cr); });
  let libre = total - svs.reduce((t, x) => t + x.cantidad * x.cr, 0);
  const orden = [...svs].sort((a, b) => a.cr - b.cr);
  let siguio = true;
  while (siguio) {
    siguio = false;
    for (const x of orden) if (x.cr <= libre + 1e-9) { x.cantidad += 1; libre -= x.cr; siguio = true; }
  }
  return svs.filter((x) => x.cantidad > 0).map((x) => ({ concepto: x.concepto, cantidad: x.cantidad, creditos: Math.round(x.cantidad * x.cr * 10) / 10 }));
}
