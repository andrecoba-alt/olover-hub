import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import AuthGate, { useAuth } from './auth/AuthGate.jsx';
import Sidebar from './components/Sidebar.jsx';
import Inicio from './pages/Inicio.jsx';
import Solicitudes from './pages/Solicitudes.jsx';
import Proximamente from './pages/Proximamente.jsx';
import { supabase } from './lib/supabase.js';

function SoloAdmin({ children }) {
  const { perfil } = useAuth();
  return perfil.esAdmin ? children : <Navigate to="/" replace />;
}

function Shell() {
  const [porRevisar, setPorRevisar] = useState(0);

  useEffect(() => {
    const contar = () => supabase.from('solicitudes').select('id', { count: 'exact', head: true })
      .eq('estado', 'revisar').then(({ count }) => setPorRevisar(count || 0));
    contar();
    const canal = supabase.channel('hub-solicitudes-contador')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'solicitudes' }, contar)
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, []);

  return (
    <div className="shell">
      <aside className="side"><Sidebar badges={{ solicitudes: porRevisar }} /></aside>
      <main className="main">
        <Routes>
          <Route path="/" element={<Inicio porRevisar={porRevisar} />} />
          <Route path="/solicitudes" element={<Solicitudes />} />
          <Route path="/cronograma" element={<Proximamente titulo="Cronograma" texto="Aquí va el nuevo cronograma por horas, con animadores, diseñadores y proveedores. Mientras tanto, el equipo sigue usando Crono." />} />
          <Route path="/fees" element={<Proximamente titulo="Fees y alcance" />} />
          <Route path="/cotizaciones" element={<SoloAdmin><Proximamente titulo="Cotizaciones" /></SoloAdmin>} />
          <Route path="/facturacion" element={<SoloAdmin><Proximamente titulo="Facturación" /></SoloAdmin>} />
          <Route path="/productividad" element={<SoloAdmin><Proximamente titulo="Productividad" /></SoloAdmin>} />
          <Route path="/recursos" element={<Proximamente titulo="Recursos" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AuthGate>
      <Shell />
    </AuthGate>
  );
}
