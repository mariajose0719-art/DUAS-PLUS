import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserCircle, Mail, MapPin, Calendar, ArrowLeft, Phone, CreditCard, Grid, Hand, CheckCircle2, RotateCcw } from 'lucide-react';

const caja = {
  padding: 16,
  background: 'rgba(255,255,255,0.03)',
  borderRadius: 12,
  border: '1px solid rgba(255,255,255,0.05)',
  minWidth: 0,
  overflow: 'hidden',
};

const valorCampo = {
  minWidth: 0,
  maxWidth: '100%',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const PUNTOS_VISUALES = [
  { id: 1, etiqueta: 'Punto 1' },
  { id: 2, etiqueta: 'Punto 2' },
  { id: 3, etiqueta: 'Punto 3' },
  { id: 4, etiqueta: 'Punto 4' },
  { id: 5, etiqueta: 'Punto 5' },
];

export default function MiPerfil() {
  const navigate = useNavigate();
  const [perfil, setPerfil] = useState(null);
  const [error, setError] = useState('');

  const [toquesSeleccionados, setToquesSeleccionados] = useState(1);
  const [pasosPatron, setPasosPatron] = useState([]);
  const [guardandoPatron, setGuardandoPatron] = useState(false);
  const [mensajePatron, setMensajePatron] = useState('');
  const [errorPatron, setErrorPatron] = useState('');

  const [senaClave, setSenaClave] = useState('');
  const [guardandoSena, setGuardandoSena] = useState(false);
  const [mensajeSena, setMensajeSena] = useState('');
  const [errorSena, setErrorSena] = useState('');

  useEffect(() => {
    fetch('/api/perfil', { credentials: 'include' })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.mensaje || 'No se pudo cargar tu perfil.');
        return d;
      })
      .then((d) => {
        setPerfil(d.perfil);
        setSenaClave(d.perfil?.sena_clave || '');
      })
      .catch((e) => setError(e.message));
  }, []);

  const rutaPanelPorRol = {
    administrador: '/administrador',
    instructor: '/instructor',
    aprendiz: '/aprendiz',
  };
  const rutaVolver = rutaPanelPorRol[perfil?.rol] || '/aprendiz';

  function agregarPuntoPatron(idPunto) {
    setErrorPatron('');
    setMensajePatron('');
    if (pasosPatron.length >= 3) {
      setErrorPatron('Ya seleccionaste los 3 puntos del patrón. Pulsa Reiniciar para cambiarlo.');
      return;
    }
    setPasosPatron((prev) => [...prev, { id: idPunto, toques: toquesSeleccionados }]);
  }

  function reiniciarPatron() {
    setPasosPatron([]);
    setMensajePatron('');
    setErrorPatron('');
  }

  async function guardarPatronVisual(e) {
    e.preventDefault();
    setMensajePatron('');
    setErrorPatron('');

    if (pasosPatron.length < 3) {
      setErrorPatron('Selecciona 3 puntos en el patrón visual antes de guardar.');
      return;
    }

    setGuardandoPatron(true);
    try {
      const res = await fetch('/api/perfil/patron-visual', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ patron: pasosPatron }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.mensaje || 'No se pudo guardar el patrón visual.');
      setMensajePatron(data.mensaje || 'Tu patrón visual quedó guardado en tu cuenta.');
      setPasosPatron([]);
    } catch (err) {
      setErrorPatron(err.message);
    } finally {
      setGuardandoPatron(false);
    }
  }

  async function guardarSenaClave(e) {
    e.preventDefault();
    setMensajeSena('');
    setErrorSena('');

    const limpia = senaClave.trim().toUpperCase();
    if (!limpia) {
      setErrorSena('Escribe o selecciona tu seña clave antes de guardar.');
      return;
    }

    setGuardandoSena(true);
    try {
      const res = await fetch('/api/perfil/sena-clave', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ sena_clave: limpia }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.mensaje || 'No se pudo guardar la seña clave.');
      setSenaClave(data.sena_clave || limpia);
      setMensajeSena(data.mensaje || 'Tu seña clave quedó guardada en tu cuenta.');
    } catch (err) {
      setErrorSena(err.message);
    } finally {
      setGuardandoSena(false);
    }
  }

  const filas = perfil ? [
    { icon: Mail, etiqueta: 'Correo electrónico', valor: perfil.correo || 'No registrado' },
    { icon: CreditCard, etiqueta: perfil.tipo_documento || 'Documento', valor: perfil.numero_documento || 'No registrado' },
    { icon: Phone, etiqueta: 'Teléfono', valor: perfil.telefono || 'No registrado' },
    { icon: MapPin, etiqueta: 'Programa(s)', valor: perfil.programas || 'Sin programa activo' },
    { icon: Calendar, etiqueta: 'Ficha(s)', valor: perfil.fichas || 'Sin ficha activa' },
    { icon: UserCircle, etiqueta: 'Preferencia de accesibilidad', valor: perfil.preset_visual_dua || 'Sin preferencia configurada' },
  ] : [];

  return (
    <main style={{ minHeight: '100vh', background: '#080c0a', color: '#edf2f0', padding: '32px clamp(18px, 5vw, 60px)' }}>
      <div style={{ maxWidth: 900, margin: '0 auto' }}>
        <button
          type="button"
          onClick={() => navigate(rutaVolver)}
          style={{ ...caja, color: '#edf2f0', cursor: 'pointer', marginBottom: 24 }}
        >
          <ArrowLeft size={17} style={{ verticalAlign: 'middle', marginRight: 8 }} />
          Volver al panel
        </button>

        <h1 style={{ fontSize: 32, margin: '0 0 20px' }}>
          <UserCircle color="#2e9a6e" size={30} style={{ verticalAlign: 'middle', marginRight: 10 }} />
          Mi perfil
        </h1>

        {error && <p role="alert" style={{ background: '#512923', padding: 14, borderRadius: 10 }}>{error}</p>}

        {!perfil && !error ? (
          <p>Cargando los datos de tu cuenta…</p>
        ) : perfil && (
          <>
            <section style={{ ...caja, padding: 26, marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginBottom: 24, minWidth: 0 }}>
                <div style={{ width: 74, height: 74, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center', background: '#18794e', fontSize: 28, fontWeight: 700 }}>
                  {`${perfil.nombres?.[0] || ''}${perfil.apellidos?.[0] || ''}`}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h2 style={{ margin: '0 0 4px', ...valorCampo }}>{perfil.nombres} {perfil.apellidos}</h2>
                  <p style={{ color: '#a8b3b0', margin: 0, ...valorCampo }}>{perfil.rol} · Cuenta {perfil.estado}</p>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12 }}>
                {filas.map(({ icon: Icon, etiqueta, valor }) => (
                  <div key={etiqueta} style={caja}>
                    <div style={{ color: '#91a099', fontSize: 13, marginBottom: 7, display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                      <Icon size={15} style={{ flexShrink: 0 }} />
                      <span style={valorCampo}>{etiqueta}</span>
                    </div>
                    <div style={valorCampo}>{valor}</div>
                  </div>
                ))}
              </div>
            </section>

            <section style={{ ...caja, padding: 26, marginBottom: 20 }}>
              <h2 style={{ margin: '0 0 8px', fontSize: 20 }}>
                <Grid size={19} color="#2e9a6e" style={{ verticalAlign: 'middle', marginRight: 8 }} />
                Patrón visual de acceso
              </h2>
              <p style={{ color: '#91a099', margin: '0 0 16px', fontSize: 14 }}>
                Elige la cantidad de toques (1 a 3) y marca 3 puntos en orden para guardar tu patrón personal.
              </p>

              <form onSubmit={guardarPatronVisual}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                  {[1, 2, 3].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setToquesSeleccionados(num)}
                      style={{
                        padding: '8px 14px',
                        borderRadius: 10,
                        border: '1px solid rgba(255,255,255,0.12)',
                        background: toquesSeleccionados === num ? '#18794e' : 'rgba(255,255,255,0.03)',
                        color: '#edf2f0',
                        cursor: 'pointer',
                      }}
                    >
                      {num} {num === 1 ? 'toque' : 'toques'}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, marginBottom: 14 }}>
                  {PUNTOS_VISUALES.map((punto) => (
                    <button
                      key={punto.id}
                      type="button"
                      onClick={() => agregarPuntoPatron(punto.id)}
                      style={{ ...caja, color: '#edf2f0', cursor: 'pointer', fontWeight: 600 }}
                    >
                      {punto.etiqueta}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 16 }}>
                  {[0, 1, 2].map((idx) => {
                    const paso = pasosPatron[idx];
                    return (
                      <div key={idx} style={{ ...caja, padding: 12, fontSize: 13, color: paso ? '#edf2f0' : '#91a099' }}>
                        Paso {idx + 1}: {paso ? `Punto ${paso.id} (${paso.toques}x)` : 'vacío'}
                      </div>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={reiniciarPatron}
                    style={{ ...caja, padding: '10px 16px', color: '#edf2f0', cursor: 'pointer' }}
                  >
                    <RotateCcw size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                    Reiniciar
                  </button>
                  <button
                    type="submit"
                    disabled={guardandoPatron}
                    style={{
                      padding: '10px 18px',
                      borderRadius: 12,
                      border: 'none',
                      background: '#18794e',
                      color: '#ffffff',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {guardandoPatron ? 'Guardando…' : 'Guardar patrón visual'}
                  </button>
                </div>
              </form>

              {mensajePatron && (
                <p role="status" style={{ color: '#6ee7b7', marginTop: 12, marginBottom: 0 }}>
                  <CheckCircle2 size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  {mensajePatron}
                </p>
              )}
              {errorPatron && (
                <p role="alert" style={{ background: '#512923', padding: 12, borderRadius: 10, marginTop: 12, marginBottom: 0 }}>
                  {errorPatron}
                </p>
              )}
            </section>

            <section style={{ ...caja, padding: 26 }}>
              <h2 style={{ margin: '0 0 8px', fontSize: 20 }}>
                <Hand size={19} color="#2e9a6e" style={{ verticalAlign: 'middle', marginRight: 8 }} />
                Seña clave de acceso
              </h2>
              <p style={{ color: '#91a099', margin: '0 0 16px', fontSize: 14 }}>
                Define la letra o clave de seña asociada a tu cuenta para iniciar sesión por cámara.
              </p>

              <form onSubmit={guardarSenaClave} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="text"
                  value={senaClave}
                  onChange={(e) => setSenaClave(e.target.value.toUpperCase())}
                  placeholder="Ej. A"
                  maxLength={20}
                  aria-label="Seña clave"
                  style={{
                    flex: '1 1 200px',
                    padding: '11px 14px',
                    borderRadius: 12,
                    border: '1px solid rgba(255,255,255,0.14)',
                    background: 'rgba(255,255,255,0.04)',
                    color: '#edf2f0',
                  }}
                />
                <button
                  type="submit"
                  disabled={guardandoSena}
                  style={{
                    padding: '11px 18px',
                    borderRadius: 12,
                    border: 'none',
                    background: '#18794e',
                    color: '#ffffff',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {guardandoSena ? 'Guardando…' : 'Guardar seña clave'}
                </button>
              </form>

              {mensajeSena && (
                <p role="status" style={{ color: '#6ee7b7', marginTop: 12, marginBottom: 0 }}>
                  <CheckCircle2 size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  {mensajeSena}
                </p>
              )}
              {errorSena && (
                <p role="alert" style={{ background: '#512923', padding: 12, borderRadius: 10, marginTop: 12, marginBottom: 0 }}>
                  {errorSena}
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}