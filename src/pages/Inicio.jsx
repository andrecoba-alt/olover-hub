import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthGate.jsx';

const fecha = () => {
  const s = new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export default function Inicio({ porRevisar }) {
  const { perfil } = useAuth();
  const nombre = (perfil.nombre || perfil.email).split(' ')[0];
  return (
    <>
      <header className="page-head">
        <div>
          <span className="eyebrow">{fecha()}</span>
          <h1>Hola, {nombre}</h1>
          <p>Esto es lo que necesita tu atención hoy.</p>
        </div>
      </header>
      <section className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 20 }}>
        <div style={{ flex: '1 1 260px' }}>
          <div style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 500 }}>Solicitudes por revisar</div>
          <div style={{ fontSize: 48, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.1 }}>{porRevisar}</div>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>Llegan a solicitudes@oloverstudio.com</div>
        </div>
        <Link className="btn btn-dark" to="/solicitudes">Ver solicitudes</Link>
      </section>
    </>
  );
}
