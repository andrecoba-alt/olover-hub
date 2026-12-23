// Demo pública de la plataforma para el modelo de EQUIPO DEDICADO (FTE).
// Muestra cómo el cliente vería las horas del equipo por rol, el tráfico y las entregas.
// Todo es de ejemplo: no lee la base de datos. Se usa dentro de la propuesta FTE (iframe).
import { useState } from 'react';
import { ESTADOS, TIPOS } from '../lib/feeMensual.js';
import '../fee-portal.css';

const n0 = (x) => Math.round(x).toLocaleString('es-CO');
const n1 = (x) => (Math.round(x * 10) / 10).toLocaleString('es-CO', { maximumFractionDigits: 1 });

const ROLES = [
  { id: 'dis', nombre: 'Diseño gráfico', tipo: 'diseno', ded: 2, horas: 320 },
  { id: 'ani', nombre: 'Animación y edición de video', tipo: 'animacion', ded: 2.5, horas: 400 },
  { id: 'cop', nombre: 'Copy y contenido digital', tipo: 'copy', ded: 1, horas: 160 },
  { id: 'dir', nombre: 'Dirección creativa', tipo: 'otro', ded: 0.5, horas: 80 },
  { id: 'cta', nombre: 'Gestión de cuenta y tráfico', tipo: 'otro', ded: 0.5, horas: 80 },
];
const RODAJE = 24;

// Horas usadas y piezas entregadas por rol, por mes (ejemplo)
const MESES = [
  { id: 'oct', nombre: 'octubre', corto: 'oct', usadas: { dis: 296, ani: 371, cop: 144, dir: 76, cta: 74 }, piezas: { dis: 171, ani: 86, cop: 47 }, rodaje: 22 },
  { id: 'nov', nombre: 'noviembre', corto: 'nov', usadas: { dis: 309, ani: 388, cop: 151, dir: 78, cta: 77 }, piezas: { dis: 182, ani: 90, cop: 49 }, rodaje: 24 },
  { id: 'dic', nombre: 'diciembre', corto: 'dic', hoy: true, usadas: { dis: 214, ani: 266, cop: 102, dir: 55, cta: 52 }, curso: { dis: 38, ani: 61, cop: 14, dir: 6, cta: 4 }, piezas: { dis: 119, ani: 57, cop: 31 }, rodaje: 14 },
];

const EMPRESAS = [
  { id: 'vida', nombre: 'Vida', color: '#007cdc' },
  { id: 'salud', nombre: 'Salud', color: '#8fb31c' },
  { id: 'mov', nombre: 'Movilidad', color: '#3d7bd9' },
  { id: 'emp', nombre: 'Empresas', color: '#1e5a78' },
];
const TRAFICO = [
  { n: 214, t: 'Campaña de pauta: seguro de vida familiar', e: 'vida', f: 'Pauta', rol: 'ani', serv: 'Reels de pauta × 3 + adaptaciones', h: 18, est: 'produccion', fecha: '23 dic' },
  { n: 216, t: 'Parrilla orgánica de enero', e: 'salud', f: 'Redes', rol: 'dis', serv: 'Posts y carruseles × 12', h: 26, est: 'produccion', fecha: '26 dic' },
  { n: 217, t: 'Guiones de contenido nativo · semana 1', e: 'mov', f: 'Redes', rol: 'cop', serv: 'Ideas y guiones × 6', h: 10, est: 'revision', fecha: '24 dic' },
  { n: 219, t: 'Infografía: cómo reclamar tu póliza', e: 'mov', f: 'SEO', rol: 'dis', serv: 'Infografía editorial', h: 8, est: 'ajustes', fecha: '27 dic' },
  { n: 220, t: 'Banners de la landing de salud', e: 'salud', f: 'Web', rol: 'dis', serv: 'Banner de landing × 2', h: 6, est: 'en_cola', fecha: '28 dic' },
  { n: 221, t: 'Video explicativo: coberturas para pymes', e: 'emp', f: 'SEO', rol: 'ani', serv: 'Video explicativo de 3 min', h: 24, est: 'en_cola', fecha: '8 ene' },
  { n: 222, t: 'Mailing de activación de beneficios', e: 'vida', f: 'Medios directos', rol: 'dis', serv: 'Email con plantilla + copy', h: 5, est: 'revision', fecha: '29 dic' },
  { n: 223, t: 'Rodaje de testimonios de clientes', e: 'emp', f: 'Redes', rol: 'rod', serv: 'Media jornada de rodaje', h: 4, est: 'en_cola', fecha: '13 ene' },
];
const ENTREGADAS = [
  { t: 'Reels de pauta: ahorro para la educación', e: 'vida', tipo: 'animacion', fecha: '19 dic', h: 14 },
  { t: 'Stories de la app: renovación en línea', e: 'mov', tipo: 'diseno', fecha: '18 dic', h: 4 },
  { t: 'Posts de reputación: temporada de lluvias', e: 'emp', tipo: 'diseno', fecha: '17 dic', h: 7 },
  { t: 'Copys de pauta: salud para independientes', e: 'salud', tipo: 'copy', fecha: '16 dic', h: 3 },
  { t: 'Cápsula de video: qué es un deducible', e: 'mov', tipo: 'video', fecha: '15 dic', h: 6 },
  { t: 'Imágenes internas de la página de autos', e: 'mov', tipo: 'diseno', fecha: '12 dic', h: 9 },
];

const Ico = ({ tipo }) => {
  const p = {
    diseno: <><rect x="5" y="5" width="14" height="14" rx="2.5" /><circle cx="10" cy="10" r="2" /><path d="M19 15l-4-4-8 8" /></>,
    animacion: <><circle cx="8" cy="15" r="3" /><path d="M11 13.5c2-4 5-7 8-8" strokeDasharray="1.5 2.5" /></>,
    video: <><rect x="3.5" y="6" width="12" height="12" rx="2" /><path d="M15.5 10.5l5-3v9l-5-3z" /></>,
    rodaje: <><path d="M5 9V5h4M19 9V5h-4M5 15v4h4M19 15v4h-4" /><circle cx="12" cy="12" r="2.4" /></>,
    copy: <><path d="M6 7h12M6 11h12M6 15h7" /><path d="M16 15v4" /></>,
  }[tipo] || <><circle cx="12" cy="12" r="6" /><path d="M12 9v3l2 2" /></>;
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p}</svg>;
};

export default function EquipoDemo() {
  const [mesId, setMesId] = useState('dic');
  const [tab, setTab] = useState('equipo');
  const [filtro, setFiltro] = useState('');
  const mes = MESES.find((m) => m.id === mesId);
  const totalH = ROLES.reduce((t, r) => t + r.horas, 0);
  const usadas = ROLES.reduce((t, r) => t + (mes.usadas[r.id] || 0), 0);
  const curso = ROLES.reduce((t, r) => t + (mes.curso?.[r.id] || 0), 0);
  const piezas = (mes.piezas.dis || 0) + (mes.piezas.ani || 0);
  const pct = (v) => `${Math.max(0, (v / totalH) * 100)}%`;
  const emp = Object.fromEntries(EMPRESAS.map((e) => [e.id, e]));
  const rolDe = (id) => (id === 'rod' ? { nombre: 'Producción audiovisual', tipo: 'rodaje' } : ROLES.find((r) => r.id === id));
  const lista = TRAFICO.filter((s) => !filtro || s.e === filtro);
  const revision = TRAFICO.filter((s) => s.est === 'revision').length;

  return (
    <div className="fp">
      <header className="fp-top">
        <div className="fp-marca">
          <img src="/logo-olover.png" alt="OLOVER Studio" />
          <span className="fp-sep" />
          <div>
            <b>Seguros SURA</b>
            <small>Equipo dedicado · 6,5 FTE · demo con datos de ejemplo</small>
          </div>
        </div>
      </header>

      <section className="fp-resumen">
        <div className="fp-meses" role="group" aria-label="Mes">
          {MESES.map((m) => <button key={m.id} type="button" className={m.id === mesId ? 'on' : ''} onClick={() => setMesId(m.id)}>{m.corto}{m.hoy ? ' · hoy' : ''}</button>)}
        </div>
        <div className="fp-res-grid">
          <div className="fp-creditos">
            <div className="fp-cr-top">
              <div>
                <small>{mes.hoy ? 'Horas del equipo usadas este mes' : `Horas del equipo en ${mes.nombre}`}</small>
                <b>{n0(usadas + curso)} h</b>
                <small>de {n0(totalH)} h del equipo dedicado · {Math.round(((usadas + curso) / totalH) * 100)} % de la capacidad</small>
              </div>
            </div>
            <div className="fp-barra" role="img" aria-label={`${n0(usadas)} horas en piezas entregadas y ${n0(curso)} en curso de ${n0(totalH)}`}>
              <span className="b-ent" style={{ width: pct(usadas) }} />
              <span className="b-cur" style={{ width: pct(curso) }} />
            </div>
            <div className="fp-leyenda">
              <span><i className="b-ent" />En piezas entregadas <b>{n0(usadas)} h</b></span>
              {curso > 0 && <span><i className="b-cur" />En producción <b>{n0(curso)} h</b></span>}
              <span><i />Disponibles <b>{n0(Math.max(0, totalH - usadas - curso))} h</b></span>
            </div>
          </div>
          <div className="fp-mini">
            <div className="fp-mini-c">
              <span className="fp-mini-ico" style={{ color: TIPOS.rodaje.color }}><Ico tipo="rodaje" /></span>
              <small>Horas de rodaje</small>
              <b>{mes.rodaje} h <em>de {RODAJE}</em></b>
              <small>Bolsa mensual de producción audiovisual</small>
            </div>
            <div className="fp-mini-c">
              <span className="fp-mini-ico" style={{ color: '#8fb31c' }}><Ico tipo="animacion" /></span>
              <small>Piezas entregadas</small>
              <b>{n0(piezas)} <em>piezas</em></b>
              <small>{mes.piezas.cop} copys y guiones aparte</small>
            </div>
            <div className="fp-mini-c">
              <span className="fp-mini-ico" style={{ color: '#007cdc' }}><Ico tipo="otro" /></span>
              <small>En el tráfico</small>
              <b>{TRAFICO.length} <em>activas</em></b>
              <small>{revision} esperan tu revisión</small>
            </div>
          </div>
        </div>
      </section>

      <nav className="fp-tabs" aria-label="Secciones">
        {[['equipo', 'Equipo'], ['trafico', 'Tráfico', TRAFICO.length], ['entregas', 'Entregas']].map(([k, l, c]) => (
          <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{c ? <span>{c}</span> : null}</button>
        ))}
      </nav>

      {tab === 'equipo' && (
        <section className="fp-sec">
          <div className="fp-sec-h"><div><h2>Horas por rol</h2><p className="fp-sub">Cuánto del tiempo de cada rol se usó en {mes.nombre} y qué entregó.</p></div></div>
          <div className="ed-roles">
            {ROLES.map((r) => {
              const u = mes.usadas[r.id] || 0; const c = mes.curso?.[r.id] || 0;
              const pz = mes.piezas[r.id];
              return (
                <article key={r.id} className="ed-rol">
                  <div className="ed-rol-h">
                    <span className="fp-mini-ico" style={{ color: TIPOS[r.tipo]?.color || '#9aa3b2' }}><Ico tipo={r.tipo} /></span>
                    <div><b>{r.nombre}</b><small>{n1(r.ded)} FTE · {r.horas} h al mes</small></div>
                  </div>
                  <div className="fp-barra" style={{ marginTop: 12 }}>
                    <span className="b-ent" style={{ width: `${(u / r.horas) * 100}%` }} />
                    <span className="b-cur" style={{ width: `${(c / r.horas) * 100}%` }} />
                  </div>
                  <div className="ed-rol-f">
                    <span><b>{n0(u + c)} h</b> de {r.horas} h</span>
                    <span>{pz ? <><b>{n0(pz)}</b> {r.id === 'cop' ? 'copys y guiones' : 'piezas'}</> : 'Acompaña a todo el equipo'}</span>
                  </div>
                </article>
              );
            })}
          </div>
          <p className="fp-sub" style={{ marginTop: 14 }}>Cada trimestre revisamos juntos las horas usadas frente a la dedicación contratada.</p>
        </section>
      )}

      {tab === 'trafico' && (
        <section className="fp-sec">
          <div className="fp-sec-h"><div><h2>Tráfico de solicitudes</h2><p className="fp-sub">Un solo orden para todas las compañías: la #1 es lo primero que atiende el equipo.</p></div></div>
          <div className="fp-filtros" role="group" aria-label="Compañía">
            <button type="button" className={!filtro ? 'on' : ''} onClick={() => setFiltro('')}>Todas</button>
            {EMPRESAS.map((e) => <button key={e.id} type="button" className={filtro === e.id ? 'on' : ''} onClick={() => setFiltro(e.id)}><i style={{ background: e.color }} />{e.nombre}</button>)}
          </div>
          <ol className="fp-lista">
            {lista.map((s) => {
              const pos = TRAFICO.indexOf(s) + 1; const r = rolDe(s.rol); const e = emp[s.e];
              return (
                <li key={s.n} className="fp-row">
                  <span className={`fp-pos${pos <= 3 ? ' top' : ''}`} aria-label={`Prioridad ${pos}`}>{pos}</span>
                  <span className="fp-row-main" style={{ cursor: 'default' }}>
                    <b>{s.t}</b>
                    <span className="fp-row-meta">
                      <span className="fp-emp"><i style={{ background: e.color }} />{e.nombre}</span>
                      <span>{s.f}</span>
                      <span className="fp-num">#{s.n}</span>
                    </span>
                  </span>
                  <span className="fp-row-serv"><span style={{ color: TIPOS[r.tipo]?.color }}><Ico tipo={r.tipo} /></span>{s.serv}</span>
                  <span className="fp-row-cr">{s.h}<small> h</small></span>
                  <span className={`fp-estado e-${s.est}`}>{ESTADOS[s.est]?.label}</span>
                  <span className="fp-row-fecha">{s.fecha}</span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {tab === 'entregas' && (
        <section className="fp-sec">
          <div className="fp-sec-h"><div><h2>Entregas</h2><p className="fp-sub">Cada pieza con su link y las horas que tomó.</p></div></div>
          <div className="fp-recientes">
            {ENTREGADAS.map((s) => (
              <div key={s.t} className="fp-rec" style={{ cursor: 'default' }}>
                <span className="fp-rec-ico" style={{ background: TIPOS[s.tipo]?.color }}><Ico tipo={s.tipo} /></span>
                <span><b>{s.t}</b><small>{emp[s.e].nombre} · {s.fecha} · {s.h} h</small></span>
              </div>
            ))}
          </div>
        </section>
      )}

      <footer className="fp-pie">
        <span><b>OLOVER Studio</b> · Ideas en movimiento</span>
        <span>Demo con datos de ejemplo · ¿Dudas? solicitudes@oloverstudio.com</span>
      </footer>
    </div>
  );
}
