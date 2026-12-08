// Pesos colombianos con punto de miles, siempre (también en números de 4 cifras): 1.234.000
export const miles = (n) => {
  const v = Math.round(Number(n) || 0);
  return (v < 0 ? '-' : '') + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};
export const cop = (n) => '$ ' + miles(n);

// Lo que escribe la persona ("1.200.000", "1200000", "$ 1.200") → número
export const aNumero = (txt) => Number(String(txt ?? '').replace(/\D/g, '')) || 0;

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const fechaLarga = (f) => {
  if (!f) return '';
  const [a, m, d] = String(f).slice(0, 10).split('-').map(Number);
  return `${d} ${MESES[m - 1]} ${a}`;
};

export const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

// Mismo cálculo de tu Excel: (suma de ítems) × (1 + recargo prioridad); el IVA se calcula sobre eso.
export function totales(items, recargo, iva) {
  const base = items.reduce((s, it) => s + (Number(it.precio) || 0) * (Number(it.cantidad) || 0), 0);
  const recargoValor = Math.round(base * recargo);
  const subtotal = base + recargoValor;
  const ivaValor = Math.round(subtotal * iva);
  return { base, recargoValor, subtotal, ivaValor, total: subtotal + ivaValor };
}
