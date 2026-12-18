// PDF de un tarifario (estándar o de un cliente): lista de servicios por categoría con su precio, sin totales.
import { jsPDF } from 'jspdf';
import { cop, fechaLarga, hoyBogota } from './moneda.js';

const NAVY = [32, 42, 66];
const LIME = [186, 219, 28];
const GRIS = [95, 95, 102];
const LINEA = [226, 226, 230];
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
  rell(LIME); doc.rect(M, 37, 22, 1.3, 'F');
  trazo(LINEA); doc.setLineWidth(0.25); doc.line(M + 24, 37.6, DER, 37.6);

  // Debajo del logo: el título del documento y para quién es; a la derecha, los datos de OLOVER.
  const hoy = hoyBogota();
  const mes = Number(hoy.slice(5, 7));
  const anio = Number(hoy.slice(0, 4)) + (mes >= 11 ? 1 : 0); // en noviembre y diciembre ya se cotiza el año siguiente
  let y = 48;
  etiqueta('Cotización', M, y);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(20); fijar(NAVY);
  doc.text(`Tarifario ${anio}`, M, y + 8.5);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); fijar(AZUL);
  doc.text(cliente ? `Para ${cliente}` : 'Para todos los clientes', M, y + 15.5);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.3); fijar(GRIS);
  doc.text(`${fechaLarga(hoy)} · Valores sin IVA`, M, y + 20.5);

  etiqueta('De', 128, y);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); fijar(NAVY);
  doc.text(ajustes.empresa_nombre || 'OLOVER STUDIO S.A.S', 128, y + 6);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.3); fijar(GRIS);
  const datos = [ajustes.empresa_nit && `NIT ${ajustes.empresa_nit}`, ajustes.empresa_ciudad, ajustes.empresa_correo, ajustes.empresa_telefono && `Tel. ${ajustes.empresa_telefono}`, ajustes.empresa_web].filter(Boolean);
  doc.text(datos, 128, y + 11, { lineHeightFactor: 1.45 });
  y = Math.max(y + 27, y + 11 + datos.length * 4.2 + 4);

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

  // Cada categoría arranca con una barra azul con su nombre; los servicios van debajo, sobre blanco.
  const medir = (f) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8);
    const desc = String(f.descripcion || '').replace(/\s*[,.]?\s*incluye (hasta )?2 rondas de ajustes\.?/gi, '').trim().replace(/[,;]$/, '');
    const extra = [desc, f.nota].filter(Boolean).join(' · ');
    const lineas = extra ? doc.splitTextToSize(extra, DER - M - 48) : [];
    return { ...f, lineas, alto: 8.2 + lineas.length * 3.4 };
  };
  const barra = (texto, n) => {
    rell(AZUL); doc.roundedRect(M, y, DER - M, 8.6, 2, 2, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); fijar([255, 255, 255]); doc.setCharSpace(0.6);
    doc.text(texto.toUpperCase(), M + 5, y + 5.7); doc.setCharSpace(0);
    if (n) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.text(n, DER - 5, y + 5.7, { align: 'right' }); }
    y += 14;
  };
  y += 2;
  categorias.forEach(([cat, nombreCat]) => {
    const deCat = filas.filter((f) => f.categoria === cat).map(medir);
    if (!deCat.length) return;
    if (y + 14 + deCat[0].alto > PIE - 6) nuevaHojaSimple();
    barra(nombreCat, `${deCat.length} ${deCat.length === 1 ? 'servicio' : 'servicios'}`);
    deCat.forEach((f, r) => {
      if (y + f.alto > PIE - 6) { nuevaHojaSimple(); barra(`${nombreCat} (continúa)`, ''); }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); fijar(NAVY);
      doc.text(doc.splitTextToSize(f.nombre, DER - M - 48)[0], M + 5, y);
      doc.text(cop(f.precio), DER - 5, y, { align: 'right' });
      if (f.lineas.length) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); fijar(GRIS); doc.text(f.lineas, M + 5, y + 3.9); }
      y += f.alto;
      if (r < deCat.length - 1) { trazo(BORDE); doc.setLineWidth(0.25); doc.line(M + 5, y - 4.4, DER - 5, y - 4.4); }
    });
    y += 3;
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
