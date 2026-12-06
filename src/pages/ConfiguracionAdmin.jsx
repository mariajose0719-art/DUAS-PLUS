import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Settings,
  Bell,
  Shield,
  Smartphone,
  UserCircle,
  ChevronRight,
  Globe,
  Database,
  Eye
} from 'lucide-react';

const STORAGE_KEY = 'duas_config_admin_v1';

const ESCALAS_FUENTE = {
  small: { factor: 0.88, etiqueta: 'Pequeño' },
  medium: { factor: 1, etiqueta: 'Normal' },
  large: { factor: 1.28, etiqueta: 'Grande' },
};

const IDIOMAS = [
  { codigo: 'es-CO', nombre: 'Español (Colombia)' },
  { codigo: 'es-419', nombre: 'Español (Latinoamérica)' },
  { codigo: 'en-US', nombre: 'English (US)' },
];

function cargarConfiguracionGuardada() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function ConfiguracionAdmin() {
  const navigate = useNavigate();
  const guardada = cargarConfiguracionGuardada();

  const [notificaciones, setNotificaciones] = useState(
    guardada?.notificaciones || {
      correo: true,
      push: false,
      alertas: true,
    }
  );

  const [accesibilidad, setAccesibilidad] = useState(
    guardada?.accesibilidad || {
      altoContraste: false,
      modoNoche: false,
      tamanoFuente: 'medium',
    }
  );

  const [idioma, setIdioma] = useState(guardada?.idioma || 'es-CO');
  const [mostrarIdiomas, setMostrarIdiomas] = useState(false);
  const [mostrarDispositivos, setMostrarDispositivos] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ notificaciones, accesibilidad, idioma })
      );
    } catch {
      // Ignorar errores de almacenamiento si el navegador restringe localStorage
    }
  }, [notificaciones, accesibilidad, idioma]);

  const toggleSwitch = (setter, key) => {
    setter((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const { factor } = ESCALAS_FUENTE[accesibilidad.tamanoFuente] || ESCALAS_FUENTE.medium;
  const px = (base) => `${Math.round(base * factor)}px`;

  const fondoPrincipal = accesibilidad.altoContraste
    ? '#000000'
    : accesibilidad.modoNoche
      ? '#050807'
      : '#0a0e0c';

  const colorTextoPrincipal = accesibilidad.altoContraste ? '#ffffff' : '#edf2f0';
  const colorTextoSecundario = accesibilidad.altoContraste ? '#e5e7eb' : '#a8b3b0';
  const bordeTarjeta = accesibilidad.altoContraste
    ? '1px solid rgba(255,255,255,0.35)'
    : '1px solid rgba(255,255,255,0.06)';

  const idiomaActual = IDIOMAS.find((item) => item.codigo === idioma)?.nombre || 'Español (Colombia)';

  const renderSwitch = (activo, onToggle, etiquetaAria) => (
    <div
      role="switch"
      aria-checked={activo}
      aria-label={etiquetaAria}
      tabIndex={0}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle();
        }
      }}
      style={{
        width: '48px',
        height: '26px',
        borderRadius: '13px',
        background: activo ? '#2e9a6e' : 'rgba(255,255,255,0.15)',
        cursor: 'pointer',
        transition: 'all 0.3s ease',
        position: 'relative',
        flexShrink: 0,
        boxShadow: activo ? '0 0 20px rgba(46,154,110,0.3)' : 'none',
      }}
    >
      <div
        style={{
          width: '20px',
          height: '20px',
          borderRadius: '50%',
          background: '#fff',
          position: 'absolute',
          top: '3px',
          left: activo ? '25px' : '3px',
          transition: 'all 0.3s ease',
          boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
        }}
      />
    </div>
  );

  return (
    <div
      style={{
        display: 'flex',
        minHeight: '100vh',
        background: fondoPrincipal,
        color: colorTextoPrincipal,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          background: accesibilidad.altoContraste
            ? '#000000'
            : `
              radial-gradient(ellipse 80% 60% at 15% 20%, rgba(26, 122, 74, 0.18) 0%, transparent 60%),
              radial-gradient(ellipse 60% 50% at 85% 80%, rgba(26, 122, 74, 0.12) 0%, transparent 55%),
              radial-gradient(ellipse 50% 40% at 50% 50%, rgba(26, 122, 74, 0.06) 0%, transparent 50%),
              #080c0a
            `,
        }}
      >
        {!accesibilidad.altoContraste && (
          <>
            <div
              style={{
                position: 'absolute',
                borderRadius: '50%',
                filter: 'blur(140px)',
                opacity: accesibilidad.modoNoche ? 0.1 : 0.2,
                width: '500px',
                height: '500px',
                background: 'rgba(46, 154, 110, 0.12)',
                top: '-150px',
                right: '-100px',
              }}
            />
            <div
              style={{
                position: 'absolute',
                borderRadius: '50%',
                filter: 'blur(160px)',
                opacity: accesibilidad.modoNoche ? 0.08 : 0.15,
                width: '400px',
                height: '400px',
                background: 'rgba(46, 154, 110, 0.08)',
                bottom: '-120px',
                left: '-80px',
              }}
            />
            <div
              style={{
                position: 'absolute',
                borderRadius: '50%',
                filter: 'blur(100px)',
                opacity: accesibilidad.modoNoche ? 0.05 : 0.1,
                width: '300px',
                height: '300px',
                background: 'rgba(46, 154, 110, 0.06)',
                top: '40%',
                left: '60%',
              }}
            />
          </>
        )}
      </div>

      <div
        style={{
          flex: 1,
          padding: '32px 40px',
          overflowY: 'auto',
          position: 'relative',
          zIndex: 1,
          fontSize: px(15),
        }}
      >
        <div
          style={{
            maxWidth: '900px',
            margin: '0 auto',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              marginBottom: '8px',
              flexWrap: 'wrap',
              animation: 'fadeInDown 0.6s ease-out forwards',
            }}
          >
            <button
              type="button"
              onClick={() => navigate('/administrador')}
              style={{
                background: 'rgba(255,255,255,0.04)',
                border: bordeTarjeta,
                borderRadius: '12px',
                color: colorTextoSecundario,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: px(14),
                fontFamily: 'Inter, sans-serif',
                padding: '8px 16px',
                transition: 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
                e.currentTarget.style.color = colorTextoPrincipal;
                e.currentTarget.style.borderColor = 'rgba(46,154,110,0.4)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.04)';
                e.currentTarget.style.color = colorTextoSecundario;
                e.currentTarget.style.borderColor = accesibilidad.altoContraste
                  ? 'rgba(255,255,255,0.35)'
                  : 'rgba(255,255,255,0.06)';
              }}
            >
              <ArrowLeft size={18} strokeWidth={1.5} />
              Volver
            </button>
            <Settings size={28} strokeWidth={1.5} color="#2e9a6e" />
            <h1
              style={{
                fontSize: px(28),
                fontWeight: '700',
                margin: 0,
                letterSpacing: '-0.5px',
                color: colorTextoPrincipal,
              }}
            >
              Configuración global
            </h1>
          </div>
          <p
            style={{
              color: colorTextoSecundario,
              fontSize: px(15),
              marginBottom: '28px',
              marginLeft: '52px',
              letterSpacing: '-0.2px',
            }}
          >
            Administra la configuración general de la plataforma.
          </p>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
              animation: 'fadeInUp 0.6s ease-out 0.1s forwards',
            }}
          >
            {/* Mi perfil y autenticación */}
            <div
              style={{
                background: 'rgba(255,255,255,0.04)',
                backdropFilter: 'blur(16px)',
                borderRadius: '20px',
                padding: '24px 28px',
                border: bordeTarjeta,
                boxShadow: '0 12px 48px rgba(0,0,0,0.3)',
              }}
            >
              <h2
                style={{
                  fontSize: px(18),
                  fontWeight: '600',
                  marginBottom: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  color: colorTextoPrincipal,
                }}
              >
                <UserCircle size={20} strokeWidth={1.5} color="#2e9a6e" />
                Mi perfil y autenticación
              </h2>
              <p style={{ color: colorTextoSecundario, fontSize: px(14), margin: '0 0 18px' }}>
                Configura o actualiza tu patrón visual de 3 puntos y tu seña clave para iniciar sesión.
              </p>
              <button
                type="button"
                onClick={() => navigate('/mi-perfil')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 18px',
                  borderRadius: '12px',
                  border: 'none',
                  background: '#18794e',
                  color: '#ffffff',
                  fontSize: px(14),
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                <UserCircle size={17} strokeWidth={1.75} />
                Abrir Mi perfil
                <ChevronRight size={17} strokeWidth={1.75} />
              </button>
            </div>

            {/* Accesibilidad */}
            <div
              style={{
                background: 'rgba(255,255,255,0.04)',
                backdropFilter: 'blur(16px)',
                borderRadius: '20px',
                padding: '24px 28px',
                border: bordeTarjeta,
                boxShadow: '0 12px 48px rgba(0,0,0,0.3)',
              }}
            >
              <h2
                style={{
                  fontSize: px(18),
                  fontWeight: '600',
                  marginBottom: '18px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  color: colorTextoPrincipal,
                }}
              >
                <Eye size={20} strokeWidth={1.5} color="#2e9a6e" />
                Accesibilidad
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 0',
                    borderBottom: '1px solid rgba(255,255,255,0.04)',
                  }}
                >
                  <span style={{ fontSize: px(15), color: colorTextoSecundario }}>Alto contraste</span>
                  {renderSwitch(
                    accesibilidad.altoContraste,
                    () => toggleSwitch(setAccesibilidad, 'altoContraste'),
                    'Alto contraste'
                  )}
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 0',
                    borderBottom: '1px solid rgba(255,255,255,0.04)',
                  }}
                >
                  <span style={{ fontSize: px(15), color: colorTextoSecundario }}>Modo noche</span>
                  {renderSwitch(
                    accesibilidad.modoNoche,
                    () => toggleSwitch(setAccesibilidad, 'modoNoche'),
                    'Modo noche'
                  )}
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 0',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ fontSize: px(15), color: colorTextoSecundario }}>Tamaño de fuente</span>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    {['small', 'medium', 'large'].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setAccesibilidad((prev) => ({ ...prev, tamanoFuente: t }))}
                        style={{
                          padding: '6px 16px',
                          borderRadius: '8px',
                          border: accesibilidad.tamanoFuente === t ? '2px solid #2e9a6e' : bordeTarjeta,
                          background:
                            accesibilidad.tamanoFuente === t
                              ? 'rgba(46,154,110,0.15)'
                              : 'rgba(255,255,255,0.04)',
                          color: accesibilidad.tamanoFuente === t ? colorTextoPrincipal : colorTextoSecundario,
                          cursor: 'pointer',
                          fontFamily: 'Inter, sans-serif',
                          fontSize: t === 'small' ? '12px' : t === 'medium' ? '15px' : '19px',
                          fontWeight: accesibilidad.tamanoFuente === t ? 700 : 500,
                          transition: 'all 0.2s ease',
                        }}
                      >
                        A
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Notificaciones */}
            <div
              style={{
                background: 'rgba(255,255,255,0.04)',
                backdropFilter: 'blur(16px)',
                borderRadius: '20px',
                padding: '24px 28px',
                border: bordeTarjeta,
                boxShadow: '0 12px 48px rgba(0,0,0,0.3)',
              }}
            >
              <h2
                style={{
                  fontSize: px(18),
                  fontWeight: '600',
                  marginBottom: '18px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  color: colorTextoPrincipal,
                }}
              >
                <Bell size={20} strokeWidth={1.5} color="#2e9a6e" />
                Notificaciones globales
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 0',
                    borderBottom: '1px solid rgba(255,255,255,0.04)',
                  }}
                >
                  <span style={{ fontSize: px(15), color: colorTextoSecundario }}>Notificaciones por correo</span>
                  {renderSwitch(
                    notificaciones.correo,
                    () => toggleSwitch(setNotificaciones, 'correo'),
                    'Notificaciones por correo'
                  )}
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 0',
                    borderBottom: '1px solid rgba(255,255,255,0.04)',
                  }}
                >
                  <span style={{ fontSize: px(15), color: colorTextoSecundario }}>Notificaciones push</span>
                  {renderSwitch(
                    notificaciones.push,
                    () => toggleSwitch(setNotificaciones, 'push'),
                    'Notificaciones push'
                  )}
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 0',
                  }}
                >
                  <span style={{ fontSize: px(15), color: colorTextoSecundario }}>Alertas del sistema</span>
                  {renderSwitch(
                    notificaciones.alertas,
                    () => toggleSwitch(setNotificaciones, 'alertas'),
                    'Alertas del sistema'
                  )}
                </div>
              </div>
            </div>

            {/* Sistema */}
            <div
              style={{
                background: 'rgba(255,255,255,0.04)',
                backdropFilter: 'blur(16px)',
                borderRadius: '20px',
                padding: '24px 28px',
                border: bordeTarjeta,
                boxShadow: '0 12px 48px rgba(0,0,0,0.3)',
              }}
            >
              <h2
                style={{
                  fontSize: px(18),
                  fontWeight: '600',
                  marginBottom: '18px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  color: colorTextoPrincipal,
                }}
              >
                <Database size={20} strokeWidth={1.5} color="#2e9a6e" />
                Sistema
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', paddingBottom: '10px' }}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setMostrarIdiomas((prev) => !prev)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setMostrarIdiomas((prev) => !prev);
                      }
                    }}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 0',
                      cursor: 'pointer',
                      color: colorTextoSecundario,
                      transition: 'all 0.3s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = colorTextoPrincipal)}
                    onMouseLeave={(e) => (e.currentTarget.style.color = colorTextoSecundario)}
                  >
                    <span style={{ fontSize: px(15), color: 'inherit', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Globe size={18} strokeWidth={1.5} />
                      Idioma de la plataforma ({idiomaActual})
                    </span>
                    <ChevronRight size={18} strokeWidth={1.5} color="#6a7a75" />
                  </div>
                  {mostrarIdiomas && (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                      {IDIOMAS.map((op) => (
                        <button
                          key={op.codigo}
                          type="button"
                          onClick={() => {
                            setIdioma(op.codigo);
                            setMostrarIdiomas(false);
                          }}
                          style={{
                            padding: '7px 14px',
                            borderRadius: '8px',
                            border: idioma === op.codigo ? '2px solid #2e9a6e' : bordeTarjeta,
                            background: idioma === op.codigo ? 'rgba(46,154,110,0.15)' : 'rgba(255,255,255,0.04)',
                            color: colorTextoPrincipal,
                            fontSize: px(13),
                            cursor: 'pointer',
                          }}
                        >
                          {op.nombre}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate('/mi-perfil')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') navigate('/mi-perfil');
                  }}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 0',
                    borderBottom: '1px solid rgba(255,255,255,0.04)',
                    cursor: 'pointer',
                    color: colorTextoSecundario,
                    transition: 'all 0.3s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = colorTextoPrincipal)}
                  onMouseLeave={(e) => (e.currentTarget.style.color = colorTextoSecundario)}
                >
                  <span style={{ fontSize: px(15), color: 'inherit', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Shield size={18} strokeWidth={1.5} />
                    Seguridad y permisos
                  </span>
                  <ChevronRight size={18} strokeWidth={1.5} color="#6a7a75" />
                </div>

                <div style={{ paddingTop: '4px' }}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setMostrarDispositivos((prev) => !prev)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setMostrarDispositivos((prev) => !prev);
                      }
                    }}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 0',
                      cursor: 'pointer',
                      color: colorTextoSecundario,
                      transition: 'all 0.3s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = colorTextoPrincipal)}
                    onMouseLeave={(e) => (e.currentTarget.style.color = colorTextoSecundario)}
                  >
                    <span style={{ fontSize: px(15), color: 'inherit', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Smartphone size={18} strokeWidth={1.5} />
                      Dispositivos conectados
                    </span>
                    <ChevronRight size={18} strokeWidth={1.5} color="#6a7a75" />
                  </div>
                  {mostrarDispositivos && (
                    <p style={{ margin: '6px 0 0', color: colorTextoSecundario, fontSize: px(13) }}>
                      Sesión activa en este navegador ({window.navigator.platform || 'Equipo actual'}).
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes fadeInDown {
          from { opacity: 0; transform: translateY(-16px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}

export default ConfiguracionAdmin;