// PDF de un tarifario (estándar o de un cliente): lista de servicios por categoría con su precio, sin totales.
import { jsPDF } from 'jspdf';
import { cop, fechaLarga, hoyBogota } from './moneda.js';

const NAVY = [32, 42, 66];
const LIME = [186, 219, 28];
const GRIS = [95, 95, 102];
const LINEA = [226, 226, 230];
const CELESTE = [229, 242, 251]; // mismo fondo del ejemplo de créditos
const AZUL = [61, 123, 217];      // #3d7bd9
const BORDE = [206, 225, 245];
const W = 210;
const M = 18;
const DER = W - M;
const PIE = 282;

/**
 * filas: [{ categoria, nombre, descripcion, nota, precio }]
 * ajustes: datos de OLOVER (cotizacion_ajustes)
 */
export function generarTarifarioPdf({ titulo, cliente, notas, filas, categorias, ajustes, logo, marca = null }) {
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

  const pie = () => {
    trazo(LINEA); doc.line(M, PIE, DER, PIE);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); fijar(NAVY); doc.text(ajustes.empresa_nombre || 'OLOVER STUDIO S.A.S', M, PIE + 5);
    doc.setFont('helvetica', 'normal'); fijar(GRIS); doc.text('Ideas en movimiento', M + 36, PIE + 5);
    doc.text(`Tarifario · Página ${doc.getCurrentPageInfo().pageNumber}`, DER, PIE + 5, { align: 'right' });
  };

  // Isotipo OLO de fondo (azul muy claro), abajo a la derecha de cada hoja, detrás del contenido
  // Solo se pone donde queda espacio libre al final de la hoja, para que no tape ni asome detrás de los recuadros.
  const isotipo = () => {
    if (!marca) return;
    const pr = doc.getImageProperties(marca);
    const mw = 92; const mh = (mw * pr.height) / pr.width;
    if (y + 6 < PIE - 4 - mh) doc.addImage(marca, 'PNG', DER - mw + 6, PIE - 4 - mh, mw, mh);
  };
  const nuevaHojaSimple = () => { isotipo(); pie(); doc.addPage(); y = 22; };

  // Cada categoría en su recuadro azul claro; si no cabe en la hoja, sigue en otro recuadro en la siguiente.
  const PAD = 5;
  const medir = (f) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8);
    const desc = String(f.descripcion || '').replace(/\s*[,.]?\s*incluye (hasta )?2 rondas de ajustes\.?/gi, '').trim().replace(/[,;]$/, '');
    const extra = [desc, f.nota].filter(Boolean).join(' · ');
    const lineas = extra ? doc.splitTextToSize(extra, DER - M - 2 * PAD - 40) : [];
    return { ...f, lineas, alto: 7.4 + lineas.length * 3.4 };
  };
  y += 2;
  categorias.forEach(([cat, nombreCat]) => {
    const deCat = filas.filter((f) => f.categoria === cat).map(medir);
    if (!deCat.length) return;
    let k = 0; let primera = true;
    while (k < deCat.length) {
      const cab = 12;
      if (y + cab + deCat[k].alto + PAD > PIE - 6) nuevaHojaSimple();
      // cuántas filas caben en esta hoja
      let alto = cab; let fin = k;
      while (fin < deCat.length && y + alto + deCat[fin].alto + PAD <= PIE - 6) { alto += deCat[fin].alto; fin++; }
      alto += PAD - 2;
      rell(CELESTE); trazo(BORDE); doc.setLineWidth(0.3);
      doc.roundedRect(M, y, DER - M, alto, 3, 3, 'FD');
      // Encabezado del recuadro
      rell(AZUL); doc.roundedRect(M + PAD, y + 4.2, 1.4, 4.6, 0.7, 0.7, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); fijar(NAVY); doc.setCharSpace(0.5);
      doc.text(nombreCat.toUpperCase() + (primera ? '' : ' (continúa)'), M + PAD + 4, y + 8.1); doc.setCharSpace(0);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); fijar(AZUL);
      doc.text(`${deCat.length} ${deCat.length === 1 ? 'servicio' : 'servicios'}`, DER - PAD, y + 8.1, { align: 'right' });
      let yy = y + cab;
      for (let r = k; r < fin; r++) {
        const f = deCat[r];
        if (r > k) { trazo([255, 255, 255]); doc.setLineWidth(0.6); doc.line(M + PAD, yy - 1.8, DER - PAD, yy - 1.8); }
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); fijar(NAVY);
        doc.text(doc.splitTextToSize(f.nombre, DER - M - 2 * PAD - 40)[0], M + PAD + 4, yy + 2.6);
        doc.text(cop(f.precio), DER - PAD - 1, yy + 2.6, { align: 'right' });
        if (f.lineas.length) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); fijar(GRIS); doc.text(f.lineas, M + PAD + 4, yy + 6.4); }
        yy += f.alto;
      }
      y += alto + 5;
      k = fin; primera = false;
    }
  });

  const bloque = (t, cuerpo) => {
    if (!cuerpo) return;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    const l = doc.splitTextToSize(cuerpo, DER - M);
    if (y + 8 + l.length * 3.8 > PIE - 4) nuevaHojaSimple();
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
    if (y + alto > PIE - 4) nuevaHojaSimple();
    etiqueta('Condiciones', M, y); y += 4.6;
    partes.forEach((l) => {
      rell(LIME); doc.circle(M + 1.2, y - 1.1, 0.8, 'F');
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); fijar(GRIS); doc.text(l, M + 4.5, y);
      y += l.length * 3.8 + 1.4;
    });
  }
  isotipo();
  pie();
  const nombre = `Tarifario ${cliente || 'estándar'}`.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) + '.pdf';
  return { doc, nombre };
}
