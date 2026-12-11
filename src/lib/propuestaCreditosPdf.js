import { jsPDF } from 'jspdf';
import { cop, fechaLarga } from './moneda.js';

// Mismo estilo que el PDF de la cotización (cotizacionPdf.js)
const NAVY = [32, 42, 66];
const LIME = [186, 219, 28];
const LIME_SUAVE = [244, 249, 222];
const VERDE_OSCURO = [92, 110, 10];
const GRIS = [95, 95, 102];
const GRIS_CLARO = [150, 150, 158];
const LINEA = [226, 226, 230];
const SUAVE = [245, 245, 247];
const BLANCO = [255, 255, 255];

const W = 210;
const M = 18;
const DER = W - M;
const PIE = 282;

const num = (n) => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString('es-CO', { maximumFractionDigits: 1 });

export const nombreArchivoPropuesta = (p, cliente) =>
  `Propuesta de planes${cliente ? ' ' + cliente : ''}${p.titulo ? ' ' + p.titulo : ''}`.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) + '.pdf';

/**
 * PDF comparativo de planes de créditos.
 * propuesta: { titulo, fecha, atencion, notas, recomendado }
 * paquetes: [{ id, nombre, creditos, precio, meses, items: [{ concepto, descripcion, cantidad, creditos_unidad }] }]
 * ajustes: datos de OLOVER (cotizacion_ajustes: empresa_*, iva, condiciones, validez_dias)
 */
export function generarPropuestaCreditosPdf({ propuesta, paquetes, clienteNombre, ajustes, logo, marca, olocoin = null }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: `Propuesta de planes ${clienteNombre || ''}`.trim(), author: ajustes.empresa_nombre || 'OLOVER Studio' });

  const fijar = (c) => doc.setTextColor(c[0], c[1], c[2]);
  const rell = (c) => doc.setFillColor(c[0], c[1], c[2]);
  const trazo = (c) => doc.setDrawColor(c[0], c[1], c[2]);
  const texto = (t, x, y, o = {}) => doc.text(Array.isArray(t) ? t : String(t), x, y, o);
  const etiqueta = (t, x, y, o = {}, color = GRIS) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); fijar(color); doc.setCharSpace(0.4); texto(String(t).toUpperCase(), x, y, o); doc.setCharSpace(0); };
  const iva = Number(ajustes.iva) || 0;

  // ---------- Encabezado ----------
  if (logo) {
    const pr = doc.getImageProperties(logo);
    const lw = 44;
    const lh = lw * pr.height / pr.width;
    doc.addImage(logo, 'PNG', M, 28.5 + 0.4 - lh * 0.955, lw, lh);
  } else { doc.setFont('helvetica', 'bold'); doc.setFontSize(18); fijar(NAVY); texto('OLOVER', M, 26); }

  etiqueta('Propuesta', DER, 19, { align: 'right' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(21); fijar(NAVY); texto('Planes de créditos', DER, 28.5, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); fijar(GRIS);
  texto(`${fechaLarga(propuesta.fecha)}  ·  Válida por ${ajustes.validez_dias} días`, DER, 34, { align: 'right' });

  trazo(LINEA); doc.setLineWidth(0.25); doc.line(M, 40, DER, 40);
  rell(LIME); doc.rect(M, 39.4, 22, 1.3, 'F');

  // ---------- Para / Proyecto / De ----------
  const colInfo = 54;
  const xs = [M, M + colInfo + 6, M + (colInfo + 6) * 2];
  const yInfo = 49;
  etiqueta('Para', xs[0], yInfo); etiqueta('Proyecto', xs[1], yInfo); etiqueta('De', xs[2], yInfo);
  const y0 = yInfo + 6;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); fijar(NAVY);
  const lPara = doc.splitTextToSize(clienteNombre || 'Cliente', colInfo);
  texto(lPara, xs[0], y0);
  let hPara = lPara.length * 4.8;
  if (propuesta.atencion) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); fijar(GRIS); texto(`Atención: ${propuesta.atencion}`, xs[0], y0 + hPara); hPara += 4.5; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); fijar(NAVY);
  const lProy = doc.splitTextToSize(propuesta.titulo || 'Planes de contenido', colInfo);
  texto(lProy, xs[1], y0);
  const hProy = lProy.length * 4.8;
  texto(ajustes.empresa_nombre || 'OLOVER Studio', xs[2], y0);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); fijar(GRIS);
  const datos = [ajustes.empresa_nit && `NIT ${ajustes.empresa_nit}`, ajustes.empresa_ciudad, ajustes.empresa_correo, ajustes.empresa_telefono && `Tel. ${ajustes.empresa_telefono}`, ajustes.empresa_web].filter(Boolean);
  datos.forEach((d, i) => texto(doc.splitTextToSize(d, colInfo)[0], xs[2], y0 + 5 + i * 4.2));
  let y = y0 + Math.max(hPara, hProy, 5 + datos.length * 4.2) + 9;

  // ---------- Plano comparativo ----------
  const n = Math.max(1, paquetes.length);
  const descW = n <= 2 ? 82 : n === 3 ? 66 : 54;
  const colW = (DER - M - descW) / n;
  const xCol = (i) => M + descW + colW * i;
  const xCentro = (i) => xCol(i) + colW / 2;
  const recomendado = paquetes.findIndex((p) => p.id === propuesta.recomendado);

  // Filas = servicios de todos los paquetes (sin repetir), en el orden en que aparecen
  const filas = [];
  paquetes.forEach((p) => (p.items || []).forEach((it) => {
    const nombre = String(it.concepto || '').trim();
    if (!nombre) return;
    let f = filas.find((x) => x.nombre.toLowerCase() === nombre.toLowerCase());
    if (!f) { f = { nombre, descripcion: '' }; filas.push(f); }
    if (!f.descripcion && it.descripcion) f.descripcion = String(it.descripcion).trim();
  }));
  const celda = (p, fila) => (p.items || []).find((it) => String(it.concepto || '').trim().toLowerCase() === fila.nombre.toLowerCase());

  // Fondo verde suave del paquete recomendado, de arriba a abajo de la tabla (se pinta por tramos)
  const fondoRecomendado = (yA, yB) => {
    if (recomendado < 0) return;
    rell(LIME_SUAVE); doc.rect(xCol(recomendado), yA, colW, yB - yA, 'F');
  };

  const cabecera = () => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5);
    const lineas = paquetes.map((p) => doc.splitTextToSize(p.nombre || 'Plan', colW - 6));
    const alto = 13 + Math.max(...lineas.map((l) => l.length)) * 4.6;
    rell(SUAVE); doc.roundedRect(M, y, DER - M, alto, 1.5, 1.5, 'F');
    fondoRecomendado(y, y + alto);
    if (recomendado >= 0) { rell(LIME); doc.rect(xCol(recomendado), y, colW, 1.3, 'F'); }
    etiqueta('Servicios', M + 3, y + alto - 4.5);
    paquetes.forEach((p, i) => {
      let yy = y + 6;
      if (i === recomendado) { etiqueta('Recomendado', xCentro(i), yy, { align: 'center' }, VERDE_OSCURO); }
      yy += 5;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); fijar(NAVY);
      texto(lineas[i], xCentro(i), yy, { align: 'center' });
      yy += lineas[i].length * 4.6;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); fijar(GRIS);
      texto(`${num(p.creditos)} créditos · ${p.meses} ${Number(p.meses) === 1 ? 'mes' : 'meses'}`, xCentro(i), yy, { align: 'center' });
    });
    y += alto;
  };
  cabecera();

  filas.forEach((f) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
    const lNom = doc.splitTextToSize(f.nombre, descW - 6);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
    const lDesc = f.descripcion ? doc.splitTextToSize(f.descripcion, descW - 6) : [];
    const alto = Math.max(12, 4.5 + lNom.length * 4.1 + lDesc.length * 3.3 + 3);
    if (y + alto > PIE - 10) { doc.addPage(); y = 20; cabecera(); }
    fondoRecomendado(y, y + alto);
    let yy = y + 5.6;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); fijar(NAVY); texto(lNom, M + 3, yy);
    yy += lNom.length * 4.1 - 0.4;
    if (lDesc.length) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); fijar(GRIS); texto(lDesc, M + 3, yy); }
    paquetes.forEach((p, i) => {
      const it = celda(p, f);
      const yc = y + 5.6;
      if (!it) { doc.setFont('helvetica', 'normal'); doc.setFontSize(10); fijar(GRIS_CLARO); texto('—', xCentro(i), yc + 1, { align: 'center' }); return; }
      const cant = Number(it.cantidad) || 0;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(cant ? 11 : 9); fijar(NAVY);
      texto(cant ? num(cant) : 'Incluido', xCentro(i), yc, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); fijar(GRIS);
      texto(`${num(it.creditos_unidad)} ${Number(it.creditos_unidad) === 1 ? 'crédito' : 'créditos'} c/u`, xCentro(i), yc + 4, { align: 'center' });
    });
    y += alto;
    trazo(LINEA); doc.setLineWidth(0.2); doc.line(M, y, DER, y);
  });

  // ---------- Créditos, vigencia y precios debajo de cada columna ----------
  const altoResumen = 6.5 * 4 + 16;
  if (y + altoResumen > PIE - 30) { doc.addPage(); y = 20; cabecera(); }
  const filaResumen = (rotulo, valores, negrita = false) => {
    const alto = 6.2;
    fondoRecomendado(y, y + alto);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); fijar(GRIS); texto(rotulo, M + 3, y + 4.7);
    doc.setFont('helvetica', negrita ? 'bold' : 'normal'); fijar(NAVY);
    valores.forEach((v, i) => texto(v, xCentro(i), y + 4.7, { align: 'center' }));
    y += alto;
  };
  y += 2;
  filaResumen('Vigencia', paquetes.map((p) => `${p.meses} ${Number(p.meses) === 1 ? 'mes' : 'meses'}`));
  filaResumen('Valor (sin IVA)', paquetes.map((p) => cop(p.precio)));
  filaResumen(`IVA (${Math.round(iva * 100)} %)`, paquetes.map((p) => cop(Math.round(Number(p.precio) * iva))));
  y += 3;
  const altoCaja = 13;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setCharSpace(0.4); fijar(NAVY);
  texto('TOTAL', M + 3, y + 6); fijar(VERDE_OSCURO); texto('COP', M + 16, y + 6); doc.setCharSpace(0);
  paquetes.forEach((p, i) => {
    const total = Math.round(Number(p.precio) * (1 + iva));
    rell(NAVY); doc.roundedRect(xCol(i) + 1.5, y, colW - 3, altoCaja, 2.2, 2.2, 'F');
    if (i === recomendado) { rell(LIME); doc.roundedRect(xCol(i) + 1.5, y + altoCaja - 1.4, colW - 3, 1.4, 0.6, 0.6, 'F'); }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(colW < 34 ? 10 : 12); fijar(BLANCO);
    texto(cop(total), xCentro(i), y + 6.2, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); fijar(LIME);
    const mensual = Number(p.meses) > 1 ? `${cop(Math.round(total / Number(p.meses)))} al mes` : 'pago único';
    texto(mensual, xCentro(i), y + 10.4, { align: 'center' });
  });
  // Créditos que compra el cliente, debajo de cada total, con la OLOcoin
  const yCred = y + altoCaja + 4;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setCharSpace(0.4); fijar(GRIS);
  texto('CRÉDITOS QUE', M + 3, yCred + 9); texto('COMPRAS', M + 3, yCred + 12.5); doc.setCharSpace(0);
  paquetes.forEach((p, i) => {
    const coinH = 8.5;
    if (olocoin) {
      const cw = coinH * doc.getImageProperties(olocoin).width / doc.getImageProperties(olocoin).height;
      doc.addImage(olocoin, 'PNG', xCentro(i) - cw / 2, yCred, cw, coinH);
    }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(colW < 34 ? 11 : 13); fijar(NAVY);
    texto(`${num(p.creditos)} créditos`, xCentro(i), yCred + coinH + 5.2, { align: 'center' });
    if (Number(p.meses) > 1) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); fijar(GRIS);
      texto(`${num(Number(p.creditos) / Number(p.meses))} créditos al mes`, xCentro(i), yCred + coinH + 9.4, { align: 'center' });
    }
  });
  const finTabla = yCred + 19;
  if (marca && finTabla + 40 < PIE - 30) {
    const mw = 60;
    const mh = mw * doc.getImageProperties(marca).height / doc.getImageProperties(marca).width;
    doc.addImage(marca, 'PNG', M - 1, finTabla + 8, mw, mh);
  }
  y = finTabla + 9;

  // ---------- Cómo funcionan, notas y condiciones ----------
  const bloque = (titulo, cuerpo, alPie = false) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    const l = doc.splitTextToSize(cuerpo, DER - M);
    const alto = 7 + l.length * 3.8;
    if (alPie) y = Math.max(y, PIE - 7 - alto);
    if (y + alto > PIE - 2) { doc.addPage(); y = alPie ? PIE - 7 - alto : 20; }
    etiqueta(titulo, M, y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); fijar(GRIS);
    doc.setLineHeightFactor(1.25); texto(l, M, y + 4.6); doc.setLineHeightFactor(1.15);
    y += alto;
  };
  bloque('Cómo funcionan los créditos', 'Cada plan trae una bolsa de créditos para usar durante su vigencia. Cada servicio descuenta los créditos indicados en la tabla; las cantidades son una guía y puedes combinar los servicios del plan como prefieras hasta agotar tus créditos.');
  if (propuesta.notas && propuesta.notas.trim()) bloque('Notas', propuesta.notas.trim());
  const condiciones = [(ajustes.condiciones || '').replace(/esta cotización/gi, 'esta propuesta'), `Esta propuesta tiene una validez de ${ajustes.validez_dias} días calendario desde su fecha de emisión.`].filter(Boolean).join(' ');
  bloque('Condiciones', condiciones, true);

  // ---------- Pie de página ----------
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p += 1) {
    doc.setPage(p);
    trazo(LINEA); doc.setLineWidth(0.25); doc.line(M, PIE, DER, PIE);
    const nombreEmpresa = ajustes.empresa_nombre || 'OLOVER Studio';
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); fijar(NAVY);
    texto(nombreEmpresa, M, PIE + 5.5);
    const xFin = M + doc.getTextWidth(nombreEmpresa);
    rell(LIME); doc.circle(xFin + 3, PIE + 4.7, 0.75, 'F');
    doc.setFont('helvetica', 'normal'); fijar(GRIS);
    texto('Ideas en movimiento', xFin + 5.5, PIE + 5.5);
    texto(`Propuesta de planes  ·  Página ${p} de ${paginas}`, DER, PIE + 5.5, { align: 'right' });
  }
  return doc;
}
