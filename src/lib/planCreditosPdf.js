// PDF de un solo plan de créditos (formato de la cotización) y unión de varios PDF en uno.
import { generarCotizacionPdf } from './cotizacionPdf.js';
import { fechaLarga, hoyBogota } from './moneda.js';

const num1 = (n) => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('es-CO', { maximumFractionDigits: 1 });
const crTxt = (n) => `${num1(n)} ${Number(n) === 1 ? 'crédito' : 'créditos'}`;

const finVigencia = (inicio, meses) => {
  if (!inicio) return '';
  const f = new Date(inicio + 'T12:00:00');
  f.setMonth(f.getMonth() + (Number(meses) || 12)); f.setDate(f.getDate() - 1);
  return f.toISOString().slice(0, 10);
};

/** Líneas del ejemplo con sus créditos calculados desde el servicio elegido. */
export function lineasEjemplo(ejemplo, items) {
  return (ejemplo || []).filter((e) => Number(e.cantidad) > 0 && (e.texto || '').trim()).map((e) => {
    const it = (items || []).find((x) => x.concepto === e.concepto);
    const creditos = it
      ? Math.round(Number(e.cantidad) * (Number(e.unidades) || 1) * Number(it.creditos_unidad) * 10) / 10
      : Number(e.creditos) || 0;
    return { ...e, cantidad: Number(e.cantidad), unidades: Number(e.unidades) || 1, texto: e.texto.trim(), creditos };
  });
}

/**
 * pq: paquete con creditos, precio, presupuesto, valor_credito, descuento, meses, inicio, notas, nombre, ejemplo
 * items: [{ concepto, descripcion, cantidad, creditos_unidad }]
 */
export function generarPlanCreditosPdf({ pq, items, cliente, ajCot, logo, marca, olocoin }) {
  const validos = (items || []).filter((it) => (it.concepto || '').trim());
  const creditos = Number(pq.creditos) || 0;
  const precio = Math.round(Number(pq.precio) || 0);
  const vc = Number(pq.valor_credito) || 1;
  const desc = Number(pq.descuento) || 0;
  const valorCreditoReal = creditos > 0 ? precio / creditos : vc * (1 - desc);
  const valorDe = (cr) => Math.round(Number(cr) * valorCreditoReal);
  const creditosPiezas = validos.reduce((t, it) => t + Number(it.cantidad || 0) * Number(it.creditos_unidad || 0), 0);
  const restantes = creditos - creditosPiezas;
  const porPresupuesto = Number(pq.presupuesto) > 0;

  const filas = validos.map((it) => ({
    concepto: it.concepto,
    notas: [`${crTxt(it.creditos_unidad)} c/u`, it.descripcion].filter(Boolean).join(' · '),
    precio: valorDe(it.creditos_unidad),
    cantidad: Number(it.cantidad) || 0,
    soloReferencia: !(Number(it.cantidad) > 0),
  }));
  if (porPresupuesto && restantes > 0.05) {
    filas.push({ concepto: 'Créditos libres para otros servicios del plan', notas: 'Se usan en lo que necesites, según los créditos de cada servicio.', precio: Math.round(valorCreditoReal), cantidad: Math.round(restantes * 10) / 10 });
  }
  // Ajuste de redondeo para que la suma cuadre exacto con el precio del plan
  const suma = filas.reduce((t, f) => t + f.precio * f.cantidad, 0);
  if (Math.abs(precio - suma) >= 1 && Math.abs(precio - suma) < 1000 * filas.length) filas.push({ concepto: 'Ajuste por redondeo', precio: precio - suma, cantidad: 1 });

  const meses = Number(pq.meses) || 12;
  const fin = finVigencia(pq.inicio, meses);
  const notas = [
    `Plan de ${crTxt(creditos)} con vigencia de ${meses} ${meses === 1 ? 'mes' : 'meses'}${pq.inicio ? ` (del ${fechaLarga(pq.inicio)} al ${fechaLarga(fin)})` : ''}. Los créditos se descuentan según el servicio que pidas; las cantidades son una guía.`,
    pq.notas,
  ].filter(Boolean).join('\n');

  // Ejemplo: el escrito a mano; si no hay, se arma con las piezas del paquete.
  const propio = lineasEjemplo(pq.ejemplo, validos);
  const ejemplo = propio.length
    ? propio.map((e) => ({ cantidad: e.cantidad, nombre: e.texto, creditos: e.creditos }))
    : validos.filter((it) => Number(it.cantidad) > 0).map((it) => ({ cantidad: Number(it.cantidad), nombre: it.concepto, creditos: Math.round(Number(it.cantidad) * Number(it.creditos_unidad) * 10) / 10 }));

  const cot = { consecutivo: 'Plan de créditos', fecha: hoyBogota(), titulo: pq.nombre, atencion: '', prioridad_urgente: false, recargo: 0, iva: Number(ajCot?.iva ?? 0.19), notas };
  const ajustes = { ...(ajCot || {}), condiciones: (ajCot?.condiciones || '').replace(/esta cotización/gi, 'este plan') };
  const doc = generarCotizacionPdf({
    cot, items: filas, clienteNombre: cliente, ajustes, logo, marca, etiquetaDoc: 'Propuesta', olocoin,
    creditos: { total: creditos, detalle: meses > 1 ? `${num1(creditos / meses)} créditos al mes durante ${meses} meses` : '' },
    ejemplo,
  });
  const nombre = `Plan de créditos ${cliente} ${pq.nombre}`.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) + '.pdf';
  return { doc, nombre };
}

/** Une varios documentos jsPDF en un solo PDF (cada uno conserva su numeración de páginas). */
export async function unirPdfs(docs, titulo = 'Propuesta') {
  const { PDFDocument } = await import('pdf-lib');
  const final = await PDFDocument.create();
  for (const d of docs) {
    const src = await PDFDocument.load(d.output('arraybuffer'));
    const paginas = await final.copyPages(src, src.getPageIndices());
    paginas.forEach((pg) => final.addPage(pg));
  }
  final.setTitle(titulo); final.setAuthor('OLOVER STUDIO S.A.S');
  return new Blob([await final.save()], { type: 'application/pdf' });
}
