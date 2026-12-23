// Demo pública de la plataforma para el modelo de EQUIPO DEDICADO (FTE).
// Se centra en el seguimiento: quién pide, de qué compañía y área, qué está en tráfico, qué se entregó
// y cuántas horas del equipo quedan en el mes. No muestra horas por pieza ni metas de piezas.
// Todo es de ejemplo: no lee la base de datos. Se usa dentro de la propuesta FTE (iframe).
import { useEffect, useMemo, useState } from 'react';
import { ESTADOS, TIPOS } from '../lib/feeMensual.js';
import '../fee-portal.css';

const n0 = (x) => Math.round(x).toLocaleString('es-CO');
const n1 = (x) => (Math.round(x * 10) / 10).toLocaleString('es-CO', { maximumFractionDigits: 1 });

// ---------- Datos de ejemplo ----------
const FEE = { inicio: '1 de enero de 2027', fin: '31 de diciembre de 2027', fte: '6,5' };
// La dedicación sale de la propuesta FTE de Seguros SURA (calculadora del Hub)
const ROLES = [
  { id: 'dis', nombre: 'Diseño gráfico', tipo: 'diseno', ded: 2, horas: 320 },
  { id: 'ani', nombre: 'Animación y edición de video', tipo: 'animacion', ded: 2.5, horas: 400 },
  { id: 'cop', nombre: 'Copy y contenido digital', tipo: 'copy', ded: 1, horas: 160 },
  { id: 'cta', nombre: 'Gestión de cuenta y tráfico', tipo: 'otro', ded: 1, horas: 160 },
];
const RODAJE = 24;
const MESES = [
  { i: 0, nombre: 'enero', corto: 'ene', corte: '31 de enero', usadas: { dis: 301, ani: 372, cop: 149, cta: 151 }, rodaje: 20 },
  { i: 1, nombre: 'febrero', corto: 'feb', corte: '28 de febrero', usadas: { dis: 296, ani: 383, cop: 152, cta: 150 }, rodaje: 24 },
  { i: 2, nombre: 'marzo', corto: 'mar', corte: '31 de marzo', hoy: true, usadas: { dis: 198, ani: 251, cop: 97, cta: 101 }, rodaje: 12 },
];
const EMPRESAS = {
  vida: { nombre: 'Vida', color: '#007cdc' },
  salud: { nombre: 'Salud', color: '#8fb31c' },
  mov: { nombre: 'Movilidad', color: '#3d7bd9' },
  emp: { nombre: 'Empresas', color: '#1e5a78' },
};
const PERSONAS = {
  laura: { nombre: 'Laura Gómez', area: 'Generación de demanda' },
  camila: { nombre: 'Camila Restrepo', area: 'Redes sociales' },
  andres: { nombre: 'Andrés Ruiz', area: 'SEO y posicionamiento' },
  santiago: { nombre: 'Santiago Toro', area: 'Medios propios' },
  juliana: { nombre: 'Juliana Mejía', area: 'Medios directos' },
  mariana: { nombre: 'Mariana López', area: 'Gestión reputacional' },
  daniel: { nombre: 'Daniel Arango', area: 'Experimentación' },
};
const EN_OLOVER = { diseno: 'Diseño gráfico', animacion: 'Animación y video', video: 'Animación y video', copy: 'Copy y contenido', rodaje: 'Producción audiovisual' };
// [número, mes, título, compañía, persona, tipo, estado, pedida, entregada o fecha deseada]
const S = [
  [101, 0, 'Campaña de pauta: ahorro para la educación', 'vida', 'laura', 'animacion', 'entregada', '4 ene', '13 ene'],
  [102, 0, 'Parrilla orgánica de enero', 'salud', 'camila', 'diseno', 'entregada', '2 ene', '9 ene'],
  [103, 0, 'Guiones de contenido nativo · enero', 'mov', 'camila', 'copy', 'entregada', '3 ene', '8 ene'],
  [104, 0, 'Infografía: qué cubre el SOAT', 'mov', 'andres', 'diseno', 'entregada', '10 ene', '20 ene'],
  [105, 0, 'Banners de la página de autos', 'mov', 'santiago', 'diseno', 'entregada', '12 ene', '19 ene'],
  [106, 0, 'Mailing de bienvenida 2027', 'vida', 'juliana', 'diseno', 'entregada', '5 ene', '12 ene'],
  [107, 0, 'Rodaje de testimonios de pymes', 'emp', 'laura', 'rodaje', 'entregada', '8 ene', '22 ene'],
  [108, 0, 'Posts de reputación: temporada de lluvias', 'emp', 'mariana', 'diseno', 'entregada', '15 ene', '21 ene'],
  [109, 0, 'Variantes A/B de anuncio de salud', 'salud', 'daniel', 'animacion', 'entregada', '18 ene', '27 ene'],
  [110, 1, 'Campaña de pauta: seguro de vida familiar', 'vida', 'laura', 'animacion', 'entregada', '1 feb', '11 feb'],
  [111, 1, 'Parrilla orgánica de febrero', 'salud', 'camila', 'diseno', 'entregada', '30 ene', '6 feb'],
  [112, 1, 'Cápsula de video: qué es un deducible', 'mov', 'andres', 'video', 'entregada', '3 feb', '12 feb'],
  [113, 1, 'Stories de la app: renovación en línea', 'mov', 'santiago', 'diseno', 'entregada', '6 feb', '13 feb'],
  [114, 1, 'Copys de pauta: salud para independientes', 'salud', 'laura', 'copy', 'entregada', '8 feb', '10 feb'],
  [115, 1, 'Piezas de WhatsApp: beneficios del mes', 'vida', 'juliana', 'diseno', 'entregada', '9 feb', '15 feb'],
  [116, 1, 'Video explicativo: coberturas para empresas', 'emp', 'andres', 'animacion', 'entregada', '2 feb', '24 feb'],
  [117, 1, 'Respuesta a comentarios: post aclaratorio', 'emp', 'mariana', 'diseno', 'entregada', '17 feb', '18 feb'],
  [118, 1, 'Rodaje de contenido nativo · febrero', 'salud', 'camila', 'rodaje', 'entregada', '10 feb', '19 feb'],
  [119, 2, 'Parrilla orgánica de marzo', 'salud', 'camila', 'diseno', 'entregada', '27 feb', '6 mar'],
  [120, 2, 'Reels de pauta: movilidad segura', 'mov', 'laura', 'animacion', 'entregada', '2 mar', '11 mar'],
  [121, 2, 'Imágenes internas de la página de salud', 'salud', 'santiago', 'diseno', 'entregada', '4 mar', '12 mar'],
  [122, 2, 'Copys de emails de activación', 'vida', 'juliana', 'copy', 'entregada', '6 mar', '9 mar'],
  [123, 2, 'Campaña de pauta: plan de salud familiar', 'salud', 'laura', 'animacion', 'produccion', '10 mar', '24 mar'],
  [124, 2, 'Parrilla orgánica de abril', 'vida', 'camila', 'diseno', 'produccion', '14 mar', '28 mar'],
  [125, 2, 'Guiones de contenido nativo · abril', 'mov', 'camila', 'copy', 'revision', '13 mar', '20 mar'],
  [126, 2, 'Infografía: cómo reclamar tu póliza', 'mov', 'andres', 'diseno', 'ajustes', '9 mar', '21 mar'],
  [127, 2, 'Banners de la landing de pymes', 'emp', 'santiago', 'diseno', 'en_cola', '16 mar', '27 mar'],
  [128, 2, 'Mailing de beneficios de abril', 'vida', 'juliana', 'diseno', 'revision', '15 mar', '22 mar'],
  [129, 2, 'Rodaje de testimonios de clientes', 'emp', 'laura', 'rodaje', 'en_cola', '17 mar', '3 abr'],
  [130, 2, 'Experimento: anuncio con formato carrusel animado', 'salud', 'daniel', 'animacion', 'en_cola', '18 mar', '1 abr'],
  [131, 2, 'Posts de reputación: nuevo canal de atención', 'emp', 'mariana', 'diseno', 'produccion', '16 mar', '23 mar'],
].map(([numero, mes, titulo, emp, persona, tipo, estado, pedida, fin]) => ({
  numero, mes, titulo, emp, persona, tipo, estado, pedida,
  entregada: estado === 'entregada' ? fin : null, deseada: estado === 'entregada' ? null : fin,
  link: estado === 'entregada' ? `drive.google.com/sura-olover/${numero}` : null,
}));
const ACTIVAS = ['en_cola', 'produccion', 'revision', 'ajustes'];

// ---------- Íconos ----------
const Ico = ({ tipo, size = 22 }) => {
  const p = {
    diseno: <><rect x="5" y="5" width="14" height="14" rx="2.5" /><circle cx="10" cy="10" r="2" /><path d="M19 15l-4-4-8 8" /></>,
    animacion: <><circle cx="8" cy="15" r="3" /><path d="M11 13.5c2-4 5-7 8-8" strokeDasharray="1.5 2.5" /></>,
    video: <><rect x="3.5" y="6" width="12" height="12" rx="2" /><path d="M15.5 10.5l5-3v9l-5-3z" /></>,
    rodaje: <><path d="M5 9V5h4M19 9V5h-4M5 15v4h4M19 15v4h-4" /><circle cx="12" cy="12" r="2.4" /></>,
    copy: <><path d="M6 7h12M6 11h12M6 15h7" /><path d="M16 15v4" /></>,
    cal: <><rect x="4" y="5.5" width="16" height="14" rx="2.5" /><path d="M4 10h16M9 3.5v4M15 3.5v4" /></>,
  }[tipo] || <><circle cx="12" cy="9" r="3.2" /><path d="M5.5 19c1.2-3.2 3.7-4.8 6.5-4.8s5.3 1.6 6.5 4.8" /></>;
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p}</svg>;
};
const Estado = ({ e }) => <span className={`fp-estado e-${e}`}>{ESTADOS[e]?.label || e}</span>;

function Barras({ items }) {
  const m = Math.max(1, ...items.map((g) => g.n));
  const t = items.reduce((a, g) => a + g.n, 0) || 1;
  return (
    <ul className="fp-barras">
      {items.map((g) => (
        <li key={g.label}>
          <span className="fp-barras-l">{g.color && <i style={{ background: g.color }} />}{g.label}</span>
          <span className="fp-barras-t"><span style={{ width: `${(g.n / m) * 100}%`, background: g.color || '#007cdc' }} /></span>
          <span className="fp-barras-v"><b>{g.n}</b> {g.n === 1 ? 'solicitud' : 'solicitudes'}<small>{Math.round((g.n / t) * 100)} % del total</small></span>
        </li>
      ))}
    </ul>
  );
}
const contar = (lista, clave, etiqueta, color) => {
  const m = new Map();
  lista.forEach((s) => { const k = clave(s); m.set(k, (m.get(k) || 0) + 1); });
  return [...m.entries()].map(([k, n]) => ({ label: etiqueta(k), n, color: color?.(k) })).sort((a, b) => b.n - a.n);
};

// ---------- Detalle de una solicitud ----------
function Detalle({ s, cerrar }) {
  const [aviso, setAviso] = useState(false);
  useEffect(() => {
    const k = (ev) => ev.key === 'Escape' && cerrar();
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [cerrar]);
  const p = PERSONAS[s.persona]; const e = EMPRESAS[s.emp];
  const pasos = [
    { q: p.nombre, t: `pidió la solicitud desde ${p.area}`, f: s.pedida },
    { q: 'OLOVER', t: 'la puso en el tráfico y la asignó al equipo', f: s.pedida, o: true },
    ...(['produccion', 'revision', 'ajustes', 'entregada'].includes(s.estado) ? [{ q: 'OLOVER', t: 'empezó la producción', f: s.pedida, o: true }] : []),
    ...(['revision', 'ajustes', 'entregada'].includes(s.estado) ? [{ q: 'OLOVER', t: 'la envió a revisión', f: s.entregada || s.deseada, o: true }] : []),
    ...(s.estado === 'ajustes' ? [{ q: p.nombre, t: 'pidió ajustes: cambiar el titular y el color de fondo', f: s.deseada }] : []),
    ...(s.estado === 'entregada' ? [{ q: p.nombre, t: 'aprobó la pieza', f: s.entregada }, { q: 'OLOVER', t: 'la entregó con su link', f: s.entregada, o: true }] : []),
  ];
  return (
    <div className="fp-velo lado" role="presentation" onMouseDown={(ev) => ev.target === ev.currentTarget && cerrar()}>
      <aside className="fp-cajon" role="dialog" aria-modal="true" aria-label={`Solicitud ${s.numero}`}>
        <div className="fp-cajon-h"><span className="fp-num">#{s.numero}</span><button type="button" className="fp-x" aria-label="Cerrar" onClick={cerrar}>×</button></div>
        <h2>{s.titulo}</h2>
        <div className="fp-chips"><Estado e={s.estado} /><span className="fp-emp"><i style={{ background: e.color }} />{e.nombre}</span><span className="fp-tag">{TIPOS[s.tipo]?.label}</span></div>
        <dl className="fp-dl">
          <div><dt>Solicitó</dt><dd>{p.nombre}<small>{p.area}</small></dd></div>
          <div><dt>Compañía</dt><dd>{e.nombre}</dd></div>
          <div><dt>Pedida</dt><dd>{s.pedida}</dd></div>
          <div><dt>{s.entregada ? 'Entregada' : 'Fecha deseada'}</dt><dd>{s.entregada || s.deseada}</dd></div>
          <div><dt>En OLOVER</dt><dd>{EN_OLOVER[s.tipo]}</dd></div>
          <div><dt>Seguimiento</dt><dd>{p.nombre.split(' ')[0]} recibe cada cambio de estado</dd></div>
        </dl>
        {s.link && (
          <div className="ed-link">
            <small>Link de la entrega</small>
            <span>{s.link}</span>
            <button type="button" className="fp-btn fp-btn-dark" onClick={() => setAviso(true)}>Abrir entrega ↗</button>
            {aviso && <em>En la plataforma real abre la carpeta de la entrega en Drive.</em>}
          </div>
        )}
        <h4>Trazabilidad</h4>
        <ul className="fp-movs compacto">
          {pasos.map((m, i) => (
            <li key={i} className={`fp-mov${m.o ? ' olover' : ''}`}>
              <span className="fp-mov-av">{m.o ? 'O' : m.q[0]}</span>
              <p><b>{m.q}</b> {m.t}</p>
              <time>{m.f}</time>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

// ---------- Página ----------
export default function EquipoDemo() {
  const [mesI, setMesI] = useState(2);
  const [tab, setTab] = useState('trafico');
  const [filtro, setFiltro] = useState('');
  const [abierta, setAbierta] = useState(null);
  const [rango, setRango] = useState('mes');
  const [q, setQ] = useState('');
  const mes = MESES[mesI];
  const totalH = ROLES.reduce((t, r) => t + r.horas, 0);
  const usadas = ROLES.reduce((t, r) => t + (mes.usadas[r.id] || 0), 0);
  const activas = S.filter((s) => ACTIVAS.includes(s.estado));
  const delMes = S.filter((s) => s.mes === mesI);
  const revision = activas.filter((s) => s.estado === 'revision').length;
  const lista = activas.filter((s) => !filtro || s.emp === filtro);
  const base = rango === 'mes' ? delMes : S;
  const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const entregas = S.filter((s) => s.estado === 'entregada')
    .filter((s) => !q.trim() || norm([s.titulo, EMPRESAS[s.emp].nombre, PERSONAS[s.persona].nombre, PERSONAS[s.persona].area, `#${s.numero}`].join(' ')).includes(norm(q.trim())))
    .sort((a, b) => b.numero - a.numero);
  const sol = abierta ? S.find((s) => s.numero === abierta) : null;
  const metricas = useMemo(() => ({
    emp: contar(base, (s) => s.emp, (k) => EMPRESAS[k].nombre, (k) => EMPRESAS[k].color),
    area: contar(base, (s) => PERSONAS[s.persona].area, (k) => k),
    per: contar(base, (s) => s.persona, (k) => `${PERSONAS[k].nombre} · ${PERSONAS[k].area}`).slice(0, 6),
    tipo: contar(base, (s) => s.tipo, (k) => TIPOS[k]?.label || k, (k) => TIPOS[k]?.color),
  }), [base]);

  return (
    <div className="fp">
      <header className="fp-top">
        <div className="fp-marca">
          <img src="/logo-olover.png" alt="OLOVER Studio" />
          <span className="fp-sep" />
          <div>
            <b>Seguros SURA</b>
            <small>Equipo dedicado · {FEE.fte} FTE · demo con datos de ejemplo</small>
          </div>
        </div>
      </header>

      <section className="fp-resumen">
        <div className="fp-meses" role="group" aria-label="Mes">
          {MESES.map((m) => <button key={m.i} type="button" className={m.i === mesI ? 'on' : ''} onClick={() => setMesI(m.i)}>{m.corto}{m.hoy ? ' · hoy' : ''}</button>)}
        </div>
        <div className="fp-res-grid">
          <div className="fp-creditos">
            <div className="fp-cr-top">
              <div>
                <small>{mes.hoy ? 'Horas del equipo disponibles este mes' : `Horas del equipo en ${mes.nombre}`}</small>
                <b>{n0(mes.hoy ? totalH - usadas : usadas)} h</b>
                <small>{mes.hoy ? `quedan de ${n0(totalH)} h · corte el ${mes.corte}` : `usadas de ${n0(totalH)} h · las horas del mes no se acumulan`}</small>
              </div>
            </div>
            <div className="fp-barra" role="img" aria-label={`${n0(usadas)} horas usadas de ${n0(totalH)}`}>
              <span className="b-ent" style={{ width: `${(usadas / totalH) * 100}%` }} />
            </div>
            <div className="fp-leyenda">
              <span><i className="b-ent" />Usadas <b>{n0(usadas)} h</b></span>
              <span><i />Disponibles <b>{n0(Math.max(0, totalH - usadas))} h</b></span>
            </div>
          </div>
          <div className="fp-mini">
            <div className="fp-mini-c">
              <span className="fp-mini-ico" style={{ color: '#1e5a78' }}><Ico tipo="cal" /></span>
              <small>Vigencia del fee</small>
              <b>Mes {mesI + 1} <em>de 12</em></b>
              <small>Del {FEE.inicio} al {FEE.fin} · corte el último día de cada mes</small>
            </div>
            <div className="fp-mini-c">
              <span className="fp-mini-ico" style={{ color: TIPOS.rodaje.color }}><Ico tipo="rodaje" /></span>
              <small>Horas de rodaje</small>
              <b>{RODAJE - mes.rodaje} h <em>disponibles de {RODAJE}</em></b>
              <small>Bolsa mensual de producción audiovisual</small>
            </div>
            <div className="fp-mini-c">
              <span className="fp-mini-ico" style={{ color: '#007cdc' }}><Ico tipo="persona" /></span>
              <small>En el tráfico</small>
              <b>{activas.length} <em>activas</em></b>
              <small>{revision ? `${revision} esperan tu revisión` : 'Nada pendiente de revisión'}</small>
            </div>
          </div>
        </div>
      </section>

      <nav className="fp-tabs" aria-label="Secciones">
        {[['trafico', 'Tráfico', activas.length], ['metricas', 'Quién pide'], ['entregas', 'Entregas'], ['equipo', 'Equipo']].map(([k, l, c]) => (
          <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{c ? <span>{c}</span> : null}</button>
        ))}
      </nav>

      {tab === 'trafico' && (
        <section className="fp-sec">
          <div className="fp-sec-h"><div><h2>Tráfico de solicitudes</h2><p className="fp-sub">Un solo orden para todas las compañías: la #1 es lo primero que atiende el equipo. Toca una solicitud para ver quién la pidió y cómo va.</p></div></div>
          <div className="fp-filtros" role="group" aria-label="Compañía">
            <button type="button" className={!filtro ? 'on' : ''} onClick={() => setFiltro('')}>Todas</button>
            {Object.entries(EMPRESAS).map(([k, e]) => <button key={k} type="button" className={filtro === k ? 'on' : ''} onClick={() => setFiltro(k)}><i style={{ background: e.color }} />{e.nombre}</button>)}
          </div>
          <ol className="fp-lista">
            {lista.map((s) => {
              const pos = activas.indexOf(s) + 1; const p = PERSONAS[s.persona]; const e = EMPRESAS[s.emp];
              return (
                <li key={s.numero} className="fp-row">
                  <span className={`fp-pos${pos <= 3 ? ' top' : ''}`} aria-label={`Prioridad ${pos}`}>{pos}</span>
                  <button type="button" className="fp-row-main" onClick={() => setAbierta(s.numero)}>
                    <b>{s.titulo}</b>
                    <span className="fp-row-meta">
                      <span className="fp-emp"><i style={{ background: e.color }} />{e.nombre}</span>
                      <span>{p.nombre} · {p.area}</span>
                      <span className="fp-num">#{s.numero}</span>
                    </span>
                  </button>
                  <span className="fp-row-serv"><span style={{ color: TIPOS[s.tipo]?.color }}><Ico tipo={s.tipo} /></span>{TIPOS[s.tipo]?.label}</span>
                  <Estado e={s.estado} />
                  <span className="fp-row-fecha">{s.deseada}</span>
                </li>
              );
            })}
          </ol>
          <h3 className="fp-h3 plano">Entregado hace poco</h3>
          <div className="fp-recientes">
            {S.filter((s) => s.estado === 'entregada').slice(-4).reverse().map((s) => (
              <button key={s.numero} type="button" className="fp-rec" onClick={() => setAbierta(s.numero)}>
                <span className="fp-rec-ico" style={{ background: TIPOS[s.tipo]?.color }}><Ico tipo={s.tipo} /></span>
                <span><b>{s.titulo}</b><small>{EMPRESAS[s.emp].nombre} · {PERSONAS[s.persona].nombre} · {s.entregada}</small></span>
              </button>
            ))}
          </div>
        </section>
      )}

      {tab === 'metricas' && (
        <section className="fp-sec">
          <div className="fp-sec-h">
            <div><h2>Quién pide</h2><p className="fp-sub">Qué compañías, áreas y personas están usando el equipo, y qué tipo de piezas piden.</p></div>
            <div className="fp-seg" role="group" aria-label="Periodo">
              <button type="button" className={rango === 'mes' ? 'on' : ''} onClick={() => setRango('mes')}>{mes.nombre}</button>
              <button type="button" className={rango === 'todo' ? 'on' : ''} onClick={() => setRango('todo')}>Todo el fee</button>
            </div>
          </div>
          <div className="fp-kpis">
            <div><small>Solicitudes</small><b>{base.length}</b><small>{rango === 'mes' ? `pedidas en ${mes.nombre}` : 'desde el inicio del fee'}</small></div>
            <div><small>Entregadas</small><b>{base.filter((s) => s.estado === 'entregada').length}</b><small>con su link en Entregas</small></div>
            <div><small>Personas que piden</small><b>{new Set(base.map((s) => s.persona)).size}</b><small>de {new Set(base.map((s) => PERSONAS[s.persona].area)).size} áreas</small></div>
            <div><small>Compañías</small><b>{new Set(base.map((s) => s.emp)).size}</b><small>en un solo tráfico</small></div>
          </div>
          <div className="fp-graf-grid">
            <div className="fp-panel"><h3>Por compañía</h3><Barras items={metricas.emp} /></div>
            <div className="fp-panel"><h3>Por área</h3><Barras items={metricas.area.map((g) => ({ ...g, color: '#3d7bd9' }))} /></div>
            <div className="fp-panel"><h3>Quiénes piden más</h3><Barras items={metricas.per.map((g) => ({ ...g, color: '#007cdc' }))} /></div>
            <div className="fp-panel"><h3>Qué tipo de piezas</h3><Barras items={metricas.tipo} /></div>
          </div>
        </section>
      )}

      {tab === 'entregas' && (
        <section className="fp-sec">
          <div className="fp-sec-h"><div><h2>Entregas</h2><p className="fp-sub">Todo lo entregado, con su link. Busca por pieza, compañía, persona, área o número.</p></div></div>
          <div className="ed-buscar"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: «parrilla», «Movilidad», «#112», «Laura»…" aria-label="Buscar entregas" /></div>
          <div className="fp-galeria">
            {entregas.map((s) => (
              <article key={s.numero} className="fp-card">
                <button type="button" className="fp-prev" style={{ '--c': TIPOS[s.tipo]?.color }} onClick={() => setAbierta(s.numero)} aria-label={`Ver ${s.titulo}`}>
                  <span className="fp-prev-ico"><Ico tipo={s.tipo} size={44} /></span>
                  <span className="fp-prev-tipo">{TIPOS[s.tipo]?.label}</span>
                  <span className="fp-prev-num">#{s.numero}</span>
                </button>
                <div className="fp-card-b">
                  <b>{s.titulo}</b>
                  <small>{EMPRESAS[s.emp].nombre} · {PERSONAS[s.persona].nombre}</small>
                  <small>Entregada el {s.entregada}</small>
                </div>
                <button type="button" className="ed-card-link" onClick={() => setAbierta(s.numero)}>Ver entrega →</button>
              </article>
            ))}
          </div>
          {!entregas.length && <div className="fp-vacio">No hay entregas con esa búsqueda.</div>}
        </section>
      )}

      {tab === 'equipo' && (
        <section className="fp-sec">
          <div className="fp-sec-h"><div><h2>El equipo de este fee</h2><p className="fp-sub">La dedicación de cada rol y cuánto de su tiempo queda en {mes.nombre}.</p></div></div>
          <div className="ed-roles">
            {ROLES.map((r) => {
              const u = mes.usadas[r.id] || 0;
              return (
                <article key={r.id} className="ed-rol">
                  <div className="ed-rol-h">
                    <span className="ed-ico" style={{ color: TIPOS[r.tipo]?.color || '#9aa3b2' }}><Ico tipo={r.tipo} /></span>
                    <div><b>{r.nombre}</b><small>{n1(r.ded)} FTE · {r.horas} h al mes</small></div>
                  </div>
                  <div className="fp-barra" style={{ marginTop: 12 }}><span className="b-ent" style={{ width: `${(u / r.horas) * 100}%` }} /></div>
                  <div className="ed-rol-f"><span>Usadas <b>{n0(u)} h</b></span><span>Disponibles <b>{n0(Math.max(0, r.horas - u))} h</b></span></div>
                </article>
              );
            })}
            <article className="ed-rol">
              <div className="ed-rol-h">
                <span className="ed-ico" style={{ color: TIPOS.rodaje.color }}><Ico tipo="rodaje" /></span>
                <div><b>Producción audiovisual</b><small>Bolsa de {RODAJE} h de rodaje al mes</small></div>
              </div>
              <div className="fp-barra" style={{ marginTop: 12 }}><span className="b-ent" style={{ width: `${(mes.rodaje / RODAJE) * 100}%` }} /></div>
              <div className="ed-rol-f"><span>Usadas <b>{mes.rodaje} h</b></span><span>Disponibles <b>{RODAJE - mes.rodaje} h</b></span></div>
            </article>
          </div>
          <p className="fp-sub" style={{ marginTop: 14 }}>Cada trimestre revisamos juntos el uso del equipo frente a la dedicación contratada.</p>
        </section>
      )}

      <footer className="fp-pie">
        <span><b>OLOVER Studio</b> · Ideas en movimiento</span>
        <span>Demo con datos de ejemplo · ¿Dudas? solicitudes@oloverstudio.com</span>
      </footer>
      {sol && <Detalle s={sol} cerrar={() => setAbierta(null)} />}
    </div>
  );
}
