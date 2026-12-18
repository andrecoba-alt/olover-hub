// PDF de un tarifario (estándar o de un cliente): lista de servicios por categoría con su precio, sin totales.
import { jsPDF } from 'jspdf';
import { cop, fechaLarga, hoyBogota } from './moneda.js';

const NAVY = [32, 42, 66];
const LIME = [186, 219, 28];
const GRIS = [95, 95, 102];
const LINEA = [226, 226, 230];
const SUAVE = [245, 245, 247];
const W = 210;
const M = 18;
const DER = W - M;
const PIE = 282;

/**
 * filas: [{ categoria, nombre, descripcion, nota, precio }]
 * ajustes: datos de OLOVER (cotizacion_ajustes)
 */
export function generarTarifarioPdf({ titulo, cliente, notas, filas, categorias, ajustes, logo }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: `Tarifario ${cliente || titulo || ''}`.trim(), author: ajustes.empresa_nombre || 'OLOVER Studio' });
  const fijar = (c) => doc.setTextColor(c[0], c[1], c[2]);
  const rell = (c) => doc.setFillColor(c[0], c[1], c[2]);
  const trazo = (c) => doc.setDrawColor(c[0], c[1], c[2]);
  const etiqueta = (t, x, y, o = {}) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); fijar(GRIS); doc.setCharSpace(0.4); doc.text(String(t).toUpperCase(), x, y, o); doc.setCharSpace(0); };

  // Encabezado
  if (logo) {
    const pr = doc.getImageProperties(logo);
    const lw = 44; const lh = (lw * pr.height) / pr.width;
    doc.addImage(logo, 'PNG', M, 28.9 - lh * 0.955, lw, lh);
  }
  etiqueta('Tarifario', DER, 16, { align: 'right' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(20); fijar(NAVY);
  doc.text(cliente || 'Tarifas OLOVER', DER, 26, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); fijar(GRIS);
  doc.text(`${fechaLarga(hoyBogota())} · Valores sin IVA`, DER, 32, { align: 'right' });
  rell(LIME); doc.rect(M, 37, 22, 1.3, 'F');
  trazo(LINEA); doc.setLineWidth(0.25); doc.line(M + 24, 37.6, DER, 37.6);

  let y = 47;
  etiqueta('Para', M, y); etiqueta('De', 128, y);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); fijar(NAVY);
  doc.text(cliente || 'Todos los clientes', M, y + 6);
  doc.text(ajustes.empresa_nombre || 'OLOVER STUDIO S.A.S', 128, y + 6);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.3); fijar(GRIS);
  const datos = [ajustes.empresa_nit && `NIT ${ajustes.empresa_nit}`, ajustes.empresa_ciudad, ajustes.empresa_correo, ajustes.empresa_telefono && `Tel. ${ajustes.empresa_telefono}`, ajustes.empresa_web].filter(Boolean);
  doc.text(datos, 128, y + 11, { lineHeightFactor: 1.45 });
  y += 11 + datos.length * 4.2 + 6;

  const encabezado = () => {
    rell(SUAVE); doc.roundedRect(M, y - 5.2, DER - M, 8.4, 1.6, 1.6, 'F');
    etiqueta('Servicio', M + 4, y); etiqueta('Valor', DER - 4, y, { align: 'right' });
    y += 8;
  };
  const pie = () => {
    trazo(LINEA); doc.line(M, PIE, DER, PIE);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); fijar(NAVY); doc.text(ajustes.empresa_nombre || 'OLOVER STUDIO S.A.S', M, PIE + 5);
    doc.setFont('helvetica', 'normal'); fijar(GRIS); doc.text('Ideas en movimiento', M + 36, PIE + 5);
    doc.text(`Tarifario · Página ${doc.getCurrentPageInfo().pageNumber}`, DER, PIE + 5, { align: 'right' });
  };
  const nuevaHoja = () => { pie(); doc.addPage(); y = 22; encabezado(); };

  encabezado();
  categorias.forEach(([cat, nombreCat]) => {
    const deCat = filas.filter((f) => f.categoria === cat);
    if (!deCat.length) return;
    if (y + 16 > PIE - 6) nuevaHoja();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); fijar(NAVY); doc.setCharSpace(0.3);
    doc.text(nombreCat.toUpperCase(), M + 4, y + 1); doc.setCharSpace(0);
    rell(LIME); doc.rect(M + 4, y + 2.6, 10, 0.8, 'F');
    y += 8;
    deCat.forEach((f) => {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8);
      // Las 2 rondas de ajustes van en las condiciones generales: no se repiten en cada servicio
      const desc = String(f.descripcion || '').replace(/\s*[,.]?\s*incluye (hasta )?2 rondas de ajustes\.?/gi, '').trim().replace(/[,;]$/, '');
      const extra = [desc, f.nota].filter(Boolean).join(' · ');
      const lineas = extra ? doc.splitTextToSize(extra, DER - M - 52) : [];
      const alto = 6.2 + lineas.length * 3.4;
      if (y + alto > PIE - 6) nuevaHoja();
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); fijar(NAVY);
      doc.text(doc.splitTextToSize(f.nombre, DER - M - 52)[0], M + 4, y);
      doc.text(cop(f.precio), DER - 4, y, { align: 'right' });
      if (lineas.length) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); fijar(GRIS); doc.text(lineas, M + 4, y + 4); }
      y += alto;
      trazo(LINEA); doc.setLineWidth(0.2); doc.line(M, y - 3.4, DER, y - 3.4);
      y += 2;
    });
    y += 3;
  });

  const bloque = (t, cuerpo) => {
    if (!cuerpo) return;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    const l = doc.splitTextToSize(cuerpo, DER - M);
    if (y + 8 + l.length * 3.8 > PIE - 4) nuevaHoja();
    etiqueta(t, M, y); fijar(GRIS); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.text(l, M, y + 4.6);
    y += 9 + l.length * 3.8;
  };
  y += 2;
  bloque('Notas', (notas || '').trim());
  // Condiciones generales (una por línea), como viñetas
  const recargo = Math.round((Number(ajustes.recargo_prioridad) || 0) * 100);
  const conds = String(ajustes.condiciones_tarifario || 'Valores en pesos colombianos (COP), antes de IVA. Los precios pueden cambiar con aviso previo.')
    .split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.replace(/\{recargo\}/g, String(recargo)));
  if (conds.length) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    const partes = conds.map((c) => doc.splitTextToSize(c, DER - M - 5));
    const alto = 8 + partes.reduce((t, l) => t + l.length * 3.8 + 1.4, 0);
    if (y + alto > PIE - 4) nuevaHoja();
    etiqueta('Condiciones', M, y); y += 4.6;
    partes.forEach((l) => {
      rell(LIME); doc.circle(M + 1.2, y - 1.1, 0.8, 'F');
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); fijar(GRIS); doc.text(l, M + 4.5, y);
      y += l.length * 3.8 + 1.4;
    });
  }
  pie();
  const nombre = `Tarifario ${cliente || 'estándar'}`.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) + '.pdf';
  return { doc, nombre };
}
