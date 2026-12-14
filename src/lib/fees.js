// Cuentas de un fee (plan de créditos activo): comprados, reservados, descontados y cuánto del prepagado falta por ejecutar.
export function resumenFee(pq, consumos = []) {
  // la bolsa de rodaje va aparte: aquí solo cuentan los créditos del fee
  const propios = consumos.filter((c) => c.paquete_id === pq.id && c.bolsa !== 'rodaje');
  const creditos = Number(pq.creditos) || 0;
  const reservados = propios.filter((c) => c.estado === 'reservado').reduce((t, c) => t + Number(c.creditos || 0), 0);
  const descontados = propios.filter((c) => c.estado === 'descontado').reduce((t, c) => t + Number(c.creditos || 0), 0);
  const precio = Number(pq.precio) || 0;
  const valorCredito = creditos > 0 ? precio / creditos : 0;
  const disponibles = creditos - reservados - descontados;
  const ganado = Math.min(precio, descontados * valorCredito);
  const prepagadoPendiente = pq.prepagado === false ? 0 : Math.max(0, precio - ganado);
  return { creditos, reservados, descontados, disponibles, libresSinReserva: creditos - descontados, valorCredito, precio, ganado, prepagadoPendiente, consumos: propios };
}

export const finVigencia = (inicio, meses) => {
  if (!inicio) return '';
  const f = new Date(inicio + 'T12:00:00');
  f.setMonth(f.getMonth() + (Number(meses) || 12)); f.setDate(f.getDate() - 1);
  return f.toISOString().slice(0, 10);
};

export const num1 = (n) => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('es-CO', { maximumFractionDigits: 1 });

// Enlace privado: 40 caracteres al azar, imposible de adivinar
export const nuevoToken = () => (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '').slice(0, 40);
