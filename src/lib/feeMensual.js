// Cuentas de un fee mensual (plan por créditos al mes, como la propuesta 2027).
// · Créditos del mes: no se acumulan. Cuenta todo lo pedido en el mes (menos lo cancelado).
// · Regalo: bolsa del año que se usa cuando se acaban los del mes; vence a los N meses del inicio.
// · Rodaje: horas al mes; las no usadas siguen disponibles hasta N meses (vence lo más viejo primero).

export const ESTADOS = {
  recibida: { label: 'Por cotizar', corto: 'Por cotizar' },
  por_aprobar: { label: 'Por aprobar', corto: 'Por aprobar' },
  en_cola: { label: 'En cola', corto: 'En cola' },
  produccion: { label: 'En producción', corto: 'Producción' },
  revision: { label: 'Para revisión', corto: 'Revisión' },
  ajustes: { label: 'En ajustes', corto: 'Ajustes' },
  entregada: { label: 'Entregada', corto: 'Entregada' },
  cancelada: { label: 'Cancelada', corto: 'Cancelada' },
};
// En el tráfico: ya aprobadas. Pendientes: OLOVER cotiza (recibida) o el cliente aprueba (por_aprobar).
export const ACTIVOS = ['en_cola', 'produccion', 'revision', 'ajustes'];
export const PENDIENTES = ['recibida', 'por_aprobar'];
export const aprobada = (s) => s.estado !== 'cancelada' && !PENDIENTES.includes(s.estado);
export const TIPOS = {
  diseno: { label: 'Diseño', color: '#007cdc' },
  animacion: { label: 'Animación', color: '#8fb31c' },
  video: { label: 'Video', color: '#3d7bd9' },
  rodaje: { label: 'Rodaje', color: '#1e5a78' },
  copy: { label: 'Copy', color: '#7a8a9e' },
  otro: { label: 'Locución y otros', color: '#9aa3b2' },
};
export const BOLSAS = { mes: 'Créditos del mes', regalo: 'Créditos de regalo', rodaje: 'Horas de rodaje', copy: 'Copy incluido' };

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const nombreMes = (m, corto = false) => {
  if (!m) return '';
  const [y, mm] = m.split('-').map(Number);
  return corto ? `${MESES_C[mm - 1]}` : `${MESES[mm - 1]} ${y}`;
};
export const sumarMeses = (m, n) => {
  const [y, mm] = m.split('-').map(Number);
  const t = y * 12 + (mm - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`;
};
export const fechaCorta = (f) => {
  if (!f) return '';
  const d = new Date(String(f).length <= 10 ? `${f}T12:00:00` : f);
  return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' }).replace('.', '');
};
export const fechaHora = (f) => {
  if (!f) return '';
  return new Date(f).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' }).replace('.', '');
};
export const n1 = (n) => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('es-CO', { maximumFractionDigits: 1 });
export const totalCr = (s) => (Number(s.creditos) || 0) + (Number(s.creditos_extra) || 0);

// Meses del plan hasta hoy (para el selector)
export function mesesPlan(d) {
  if (!d.inicio) return [d.mes_actual];
  const ini = `${d.inicio.slice(0, 7)}-01`;
  const out = [];
  for (let i = 0; i < (d.meses || 12); i += 1) {
    const m = sumarMeses(ini, i);
    if (m > d.mes_actual) break;
    out.push(m);
  }
  return out.length ? out : [d.mes_actual];
}

export function resumenMes(d, mes) {
  // Los créditos se descuentan cuando el cliente aprueba la cotización (no al entregar)
  const del = d.solicitudes.filter((s) => s.mes === mes && aprobada(s));
  const mesB = del.filter((s) => s.bolsa === 'mes');
  const total = Number(d.creditos_mes) || 0;
  const entregados = mesB.filter((s) => s.estado === 'entregada').reduce((t, s) => t + totalCr(s), 0);
  const enCurso = mesB.filter((s) => ACTIVOS.includes(s.estado)).reduce((t, s) => t + totalCr(s), 0);
  const pend = d.solicitudes.filter((s) => s.estado === 'por_aprobar');
  const usados = entregados + enCurso;
  return {
    total, entregados, enCurso, usados, disponibles: total - usados,
    porAprobar: pend.reduce((t, s) => t + totalCr(s), 0), cotizaciones: pend.length,
    porCotizar: d.solicitudes.filter((s) => s.estado === 'recibida').length,
    regaloMes: del.filter((s) => s.bolsa === 'regalo').reduce((t, s) => t + totalCr(s), 0),
    copy: del.filter((s) => s.bolsa === 'copy').length,
    solicitudes: del.length,
  };
}

export function regalo(d) {
  const total = Number(d.regalo_creditos) || 0;
  const usados = d.solicitudes.filter((s) => s.bolsa === 'regalo' && aprobada(s)).reduce((t, s) => t + totalCr(s), 0);
  const vence = d.inicio ? sumarMeses(`${d.inicio.slice(0, 7)}-01`, Number(d.regalo_meses) || 12) : null;
  const mesActual = resumenMes(d, d.mes_actual);
  const activo = d.regalo_activo_mes === d.mes_actual;
  const disponibles = Math.max(0, total - usados);
  const puedeActivar = !activo && disponibles > 0 && mesActual.disponibles <= mesActual.total * 0.1;
  return { total, usados, disponibles, vence, activo, puedeActivar, quedanMes: mesActual.disponibles };
}

// Horas de rodaje: cada mes llegan H horas que se pueden usar ese mes y los (vence − 1) siguientes.
export function rodaje(d) {
  const H = Number(d.rodaje_horas_mes) || 0;
  if (!H) return null;
  const vence = Number(d.rodaje_vence_meses) || 3;
  const meses = mesesPlan(d);
  const lotes = meses.map((m) => ({ mes: m, horas: H, queda: H, hasta: sumarMeses(m, vence - 1) }));
  const usos = d.solicitudes.filter((s) => s.bolsa === 'rodaje' && aprobada(s))
    .sort((a, b) => (a.mes < b.mes ? -1 : a.mes > b.mes ? 1 : a.numero - b.numero));
  let sinCubrir = 0;
  usos.forEach((s) => {
    let h = Number(s.horas) || 0;
    lotes.filter((l) => l.mes <= s.mes && l.hasta >= s.mes).forEach((l) => {
      const t = Math.min(l.queda, h); l.queda -= t; h -= t;
    });
    sinCubrir += h;
  });
  const vivos = lotes.filter((l) => l.hasta >= d.mes_actual);
  const disponibles = vivos.reduce((t, l) => t + l.queda, 0) - sinCubrir;
  const vencenEsteMes = lotes.filter((l) => l.hasta === d.mes_actual).reduce((t, l) => t + l.queda, 0);
  const usadasMes = (m) => usos.filter((s) => s.mes === m).reduce((t, s) => t + Number(s.horas || 0), 0);
  return { H, vence, disponibles, vencenEsteMes, usadasMes, lotes, vencidas: lotes.filter((l) => l.hasta < d.mes_actual).reduce((t, l) => t + l.queda, 0) };
}

// Agrupa créditos y solicitudes por una clave (compañía, área, persona, tipo)
export function agrupar(lista, clave, etiqueta) {
  const m = new Map();
  lista.forEach((s) => {
    const k = clave(s) || '—';
    const g = m.get(k) || { clave: k, label: etiqueta ? etiqueta(k, s) : k, creditos: 0, solicitudes: 0, reprocesos: 0 };
    g.creditos += ['mes', 'regalo'].includes(s.bolsa) ? totalCr(s) : 0;
    g.solicitudes += 1;
    g.reprocesos += Number(s.creditos_extra) > 0 ? 1 : 0;
    m.set(k, g);
  });
  return [...m.values()].sort((a, b) => b.creditos - a.creditos || b.solicitudes - a.solicitudes);
}

export function diasEntrega(s) {
  if (!s.entregada_at || !s.created_at) return null;
  return (new Date(s.entregada_at) - new Date(s.created_at)) / 86400000;
}

// Categorías del tarifario del cliente (vienen de Tarifas en créditos)
export const CATS_TARIFARIO = [['diseno', 'Diseño gráfico'], ['animacion', 'Animación'], ['edicion', 'Edición de video'], ['locucion', 'Locución'], ['rodaje', 'Rodaje'], ['copy', 'Copy y guiones'], ['', 'Otros']];
export const catDe = (x) => x.categoria || ({ diseno: 'diseno', animacion: 'animacion', video: 'edicion', rodaje: 'rodaje', copy: 'copy' }[x.tipo] || '');
export const pesos = (n) => `$${Math.round(Number(n) || 0).toLocaleString('es-CO')}`;
