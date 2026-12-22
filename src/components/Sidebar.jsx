import { NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthGate.jsx';

const ICON = {
  inicio: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  solicitudes: 'M3 13l3-8h12l3 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 13h5l1 3h6l1-3h5',
  cronograma: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  fees: 'M12 3a9 9 0 1 0 9 9h-9zM15 3.5A9 9 0 0 1 20.5 9H15z',
  creditos: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM9 9.5c0-1.4 1.3-2.5 3-2.5s3 .9 3 2.2c0 2.8-6 1.6-6 4.6 0 1.3 1.3 2.2 3 2.2s3-1.1 3-2.5M12 5.5v1.5M12 17v1.5',
  fte: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3 2.7-5 6-5s6 2 6 5M14 15.2c.6-.1 1.3-.2 2-.2 3.3 0 6 2 6 5',
  cotizaciones: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
  facturacion: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6',
  finanzas: 'M3 7h18v12H3zM3 11h18M16 15h2M7 3h10v4',
  productividad: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  recursos: 'M3 6h6l2 2h10v11H3z',
};

export const MODULOS = [
  { grupo: 'Operación', items: [
    { id: 'inicio', label: 'Inicio', to: '/' },
    { id: 'solicitudes', label: 'Solicitudes', to: '/solicitudes', solicitudes: true },
    { id: 'cronograma', label: 'Cronograma', to: '/cronograma' },
  ] },
  { grupo: 'Clientes', admin: true, items: [{ id: 'fees', label: 'Fees', to: '/fees' }, { id: 'creditos', label: 'Créditos', to: '/creditos' }, { id: 'fte', label: 'Calculadora FTE', to: '/fte' }] },
  { grupo: 'Administración', admin: true, items: [
    { id: 'cotizaciones', label: 'Cotizaciones', to: '/cotizaciones' },
    { id: 'facturacion', label: 'Facturación', to: '/facturacion' },
    { id: 'finanzas', label: 'Finanzas', to: '/finanzas' },
    { id: 'productividad', label: 'Productividad', to: '/productividad' },
  ] },
  { grupo: 'Equipo', items: [{ id: 'recursos', label: 'Recursos', to: '/recursos' }] },
];

function Icono({ d, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  );
}

export default function Sidebar({ badges = {} }) {
  const { perfil, salir } = useAuth();
  // Administración ve todo; el resto del equipo, Inicio, Cronograma y Recursos.
  const grupos = MODULOS.filter((g) => !g.admin || perfil.esAdmin)
    .map((g) => ({ ...g, items: g.items.filter((it) => (it.solicitudes ? perfil.verSolicitudes : !it.admin || perfil.esAdmin)) }))
    .filter((g) => g.items.length);
  return (
    <nav className="nav" aria-label="Módulos">
      <div className="nav-brand"><img src="/logo.svg" alt="OLOVER" /><span>HUB</span></div>
      {grupos.map((g) => (
        <div className="nav-group" key={g.grupo}>
          <div className="nav-title">
            {g.grupo}
            {g.grupo === 'Administración' && (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" role="img" aria-label="Solo administración"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
            )}
          </div>
          {g.items.map((it) => (
            <NavLink key={it.id} to={it.to} end={it.to === '/'} className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')}>
              <Icono d={ICON[it.id]} />
              <span>{it.label}</span>
              {badges[it.id] ? <span className="badge">{badges[it.id]}</span> : null}
            </NavLink>
          ))}
        </div>
      ))}
      <div className="nav-user">
        <span className="avatar">{perfil.foto ? <img src={perfil.foto} alt="" referrerPolicy="no-referrer" /> : (perfil.nombre || perfil.email)[0].toUpperCase()}</span>
        <span className="who"><b>{perfil.nombre || perfil.email}</b><small>{perfil.esAdmin ? 'Administración' : perfil.esLider ? 'Líder' : 'Equipo'}</small></span>
        <button type="button" className="icon-btn" onClick={salir} aria-label="Cerrar sesión" title="Cerrar sesión">
          <Icono d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4" size={17} />
        </button>
      </div>
    </nav>
  );
}
