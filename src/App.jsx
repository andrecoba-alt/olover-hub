import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import AuthGate, { useAuth } from './auth/AuthGate.jsx';
import Sidebar from './components/Sidebar.jsx';
import Inicio from './pages/Inicio.jsx';
import Solicitudes from './pages/Solicitudes.jsx';
import Proximamente from './pages/Proximamente.jsx';
import Cronograma from './pages/Cronograma.jsx';
import Cotizaciones, { CotizacionEditor, Tarifas } from './pages/Cotizaciones.jsx';
import { supabase } from './lib/supabase.js';

function SoloAdmin({ children }) {
  const { perfil } = useAuth();
  return perfil.esAdmin ? children : <Navigate to="/" replace />;
}

function Shell() {
  const { perfil } = useAuth();
  const [porRevisar, setPorRevisar] = useState(0);

  useEffect(() => {
    if (!perfil.esAdmin) return undefined;
    const contar = () => supabase.from('solicitudes').select('id', { count: 'exact', head: true })
      .eq('estado', 'revisar').then(({ count }) => setPorRevisar(count || 0));
    contar();
    const canal = supabase.channel('hub-solicitudes-contador')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'solicitudes' }, contar)
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [perfil.esAdmin]);

  return (
    <div className="shell">
      <aside className="side"><Sidebar badges={{ solicitudes: porRevisar }} /></aside>
      <main className="main">
        <Routes>
          <Route path="/" element={<Inicio porRevisar={porRevisar} />} />
          <Route path="/solicitudes" element={<SoloAdmin><Solicitudes /></SoloAdmin>} />
          <Route path="/cronograma" element={<Cronograma />} />
          <Route path="/fees" element={<SoloAdmin><Proximamente titulo="Fees y alcance" /></SoloAdmin>} />
          <Route path="/cotizaciones" element={<SoloAdmin><Cotizaciones /></SoloAdmin>} />
          <Route path="/cotizaciones/tarifas" element={<SoloAdmin><Tarifas /></SoloAdmin>} />
          <Route path="/cotizaciones/:id" element={<SoloAdmin><CotizacionEditor /></SoloAdmin>} />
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
