// Categorías de la base de servicios (Tarifas y Tarifas en créditos)
export const CATEGORIAS = [
  ['diseno', 'Diseño gráfico'], ['animacion', 'Animación'], ['edicion', 'Edición de video'], ['audiovisual', 'Producción audiovisual'],
  ['locucion', 'Locución'], ['copy', 'Copy y guiones'], ['otros', 'Otros (viáticos y herramientas)'],
];
export const categoriaDe = (sv) => sv.categoria || ({ diseno: 'diseno', animacion: 'animacion', audiovisual: 'audiovisual' }[sv.area] || 'otros');
export const areaDeCategoria = (c) => ({ diseno: 'diseno', animacion: 'animacion', edicion: 'animacion', audiovisual: 'audiovisual' }[c] || 'externo');
