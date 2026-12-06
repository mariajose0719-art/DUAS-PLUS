import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, BarChart3, Users, BookOpen, Calendar, TrendingUp } from 'lucide-react';

const API_URL = `http://${window.location.hostname || '127.0.0.1'}:3000`;
const caja = { background: '#111a15', border: '1px solid #29352e', borderRadius: 16, padding: 20 };

async function leerJsonSeguro(res) {
  const texto = await res.text();
  if (!texto) return {};
  try {
    return JSON.parse(texto);
  } catch {
    throw new Error(`Respuesta no válida del servidor (HTTP ${res.status}).`);
  }
}

export default function EstadisticasInstructor() {
  const navigate = useNavigate();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${API_URL}/api/instructor/estadisticas`, { credentials: 'include' })
      .then(async (r) => {
        const d = await leerJsonSeguro(r);
        if (!r.ok) throw new Error(d.mensaje || 'No se pudieron cargar tus estadísticas.');
        return d;
      })
      .then(setDatos)
      .catch((e) => setError(e.message));
  }, []);

  const resumen = datos?.resumen;
  const progresoClases = Array.isArray(datos?.progresoClases) ? datos.progresoClases : [];

  const metricas = [
    { icon: Users, valor: resumen?.aprendices ?? '—', titulo: 'Aprendices en tus fichas' },
    { icon: Calendar, valor: resumen?.clases ?? '—', titulo: 'Cursos activos en tus fichas' },
    { icon: TrendingUp, valor: resumen ? `${resumen.progreso ?? 0}%` : '—', titulo: 'Progreso de lecciones' },
    { icon: BookOpen, valor: datos ? progresoClases.length : '—', titulo: 'Cursos activos' },
  ];

  return (
    <main style={{ minHeight: '100vh', background: '#080c0a', color: '#edf2f0', padding: '30px clamp(18px, 5vw, 60px)' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <button
          type="button"
          onClick={() => navigate('/instructor')}
          style={{ ...caja, color: '#edf2f0', cursor: 'pointer', marginBottom: 24 }}
        >
          <ArrowLeft size={17} style={{ verticalAlign: 'middle', marginRight: 8 }} />
          Volver
        </button>

        <h1 style={{ fontSize: 32, margin: '0 0 8px' }}>
          <BarChart3 color="#2e9a6e" size={30} style={{ verticalAlign: 'middle', marginRight: 10 }} />
          Estadísticas
        </h1>
        <p style={{ color: '#a8b3b0' }}>Cifras calculadas de tus fichas, aprendices y lecciones registradas.</p>

        {error && (
          <p role="alert" style={{ background: '#512923', color: '#ffd0c8', padding: 14, borderRadius: 10 }}>
            {error}
          </p>
        )}

        {!datos && !error ? (
          <p>Cargando estadísticas…</p>
        ) : datos && (
          <>
            <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, margin: '22px 0' }}>
              {metricas.map(({ icon: Icon, valor, titulo }) => (
                <article key={titulo} style={{ ...caja, textAlign: 'center' }}>
                  <Icon color="#2e9a6e" size={25} />
                  <div style={{ fontSize: 28, fontWeight: 700, margin: '8px 0' }}>{valor}</div>
                  <div style={{ color: '#a8b3b0', fontSize: 14 }}>{titulo}</div>
                </article>
              ))}
            </section>

            <section style={caja}>
              <h2 style={{ marginTop: 0 }}>Progreso por curso</h2>
              {progresoClases.length ? (
                <div style={{ display: 'grid', gap: 18 }}>
                  {progresoClases.map((c) => {
                    const pct = Math.max(0, Math.min(100, Number(c.progreso) || 0));
                    return (
                      <article key={c.nombre}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 7 }}>
                          <strong>{c.nombre}</strong>
                          <span>{pct}%</span>
                        </div>
                        <div style={{ height: 9, background: '#29352e', borderRadius: 99, overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: '#2e9a6e' }} />
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p style={{ color: '#a8b3b0' }}>No hay cursos con avance registrado en tus fichas.</p>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}