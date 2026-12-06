import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import {
  ArrowLeft,
  Settings,
  Bell,
  Shield,
  Eye,
  Smartphone,
  Mail,
  UserCog,
  ChevronRight
} from 'lucide-react';

const ESCALAS_FUENTE = {
  small: { factor: 0.88, etiquetaTamano: 'Pequeño' },
  medium: { factor: 1, etiquetaTamano: 'Normal' },
  large: { factor: 1.28, etiquetaTamano: 'Grande' },
};

function ConfiguracionInstructor() {
  const navigate = useNavigate();
  const [notificaciones, setNotificaciones] = useState({
    correo: true,
    push: false,
    recordatorios: true
  });

  const [accesibilidad, setAccesibilidad] = useState({
    altoContraste: false,
    modoNoche: false,
    tamanoFuente: 'medium'
  });

  const toggleSwitch = (setter, key) => {
    setter(prev => ({ ...prev, [key]: !prev[key] }));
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

  return (
    <div style={{
      display: 'flex',
      minHeight: '100vh',
      background: fondoPrincipal,
      color: colorTextoPrincipal,
      position: 'relative',
      overflow: 'hidden'
    }}>
      {/* ===== FONDO DUAS+ ===== */}
      <div style={{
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
      }}>
        {!accesibilidad.altoContraste && (
          <>
            <div style={{
              position: 'absolute',
              borderRadius: '50%',
              filter: 'blur(140px)',
              opacity: 0.20,
              width: '500px',
              height: '500px',
              background: 'rgba(46, 154, 110, 0.12)',
              top: '-150px',
              right: '-100px'
            }} />
            <div style={{
              position: 'absolute',
              borderRadius: '50%',
              filter: 'blur(160px)',
              opacity: 0.15,
              width: '400px',
              height: '400px',
              background: 'rgba(46, 154, 110, 0.08)',
              bottom: '-120px',
              left: '-80px'
            }} />
            <div style={{
              position: 'absolute',
              borderRadius: '50%',
              filter: 'blur(100px)',
              opacity: 0.10,
              width: '300px',
              height: '300px',
              background: 'rgba(46, 154, 110, 0.06)',
              top: '40%',
              left: '60%'
            }} />
          </>
        )}
      </div>

      {/* ===== CONTENIDO ===== */}
      <div style={{
        flex: 1,
        padding: '32px 40px',
        overflowY: 'auto',
        position: 'relative',
        zIndex: 1,
        fontSize: px(15)
      }}>
        <div style={{
          maxWidth: '900px',
          margin: '0 auto'
        }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            marginBottom: '8px',
            flexWrap: 'wrap',
            animation: 'fadeInDown 0.6s ease-out forwards'
          }}>
            <button
              type="button"
              onClick={() => navigate('/instructor')}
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
                transition: 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
                e.currentTarget.style.color = colorTextoPrincipal;
                e.currentTarget.style.borderColor = 'rgba(46,154,110,0.4)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.04)';
                e.currentTarget.style.color = colorTextoSecundario;
                e.currentTarget.style.borderColor = accesibilidad.altoContraste ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.06)';
              }}
            >
              <ArrowLeft size={18} strokeWidth={1.5} />
              Volver
            </button>
            <Settings size={28} strokeWidth={1.5} color="#2e9a6e" />
            <h1 style={{ fontSize: px(28), fontWeight: '700', margin: 0, letterSpacing: '-0.5px', color: colorTextoPrincipal }}>
              Configuración
            </h1>
          </div>
          <p style={{
            color: colorTextoSecundario,
            fontSize: px(15),
            marginBottom: '28px',
            marginLeft: '52px',
            letterSpacing: '-0.2px'
          }}>
            Personaliza tu experiencia como instructor.
          </p>

          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
            animation: 'fadeInUp 0.6s ease-out 0.1s forwards'
          }}>
            {/* Notificaciones */}
            <div style={{
              background: 'rgba(255,255,255,0.04)',
              backdropFilter: 'blur(16px)',
              borderRadius: '20px',
              padding: '24px 28px',
              border: bordeTarjeta,
              boxShadow: '0 12px 48px rgba(0,0,0,0.3)'
            }}>
              <h2 style={{
                fontSize: px(18),
                fontWeight: '600',
                marginBottom: '18px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                color: colorTextoPrincipal
              }}>
                <Bell size={20} strokeWidth={1.5} color="#2e9a6e" />
                Notificaciones
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 0',
                  borderBottom: '1px solid rgba(255,255,255,0.04)'
                }}>
                  <span style={{ fontSize: px(15), color: colorTextoSecundario }}>Notificaciones por correo</span>
                  <div
                    role="switch"
                    aria-checked={notificaciones.correo}
                    tabIndex={0}
                    onClick={() => toggleSwitch(setNotificaciones, 'correo')}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSwitch(setNotificaciones, 'correo'); } }}
                    style={{
                      width: '48px',
                      height: '26px',
                      borderRadius: '13px',
                      background: notificaciones.correo ? '#2e9a6e' : 'rgba(255,255,255,0.15)',
                      cursor: 'pointer',
                      transition: 'all 0.3s ease',
                      position: 'relative',
                      flexShrink: 0,
                      boxShadow: notificaciones.correo ? '0 0 20px rgba(46,154,110,0.3)' : 'none'
                    }}
                  >
                    <div style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      background: '#fff',
                      position: 'absolute',
                      top: '3px',
                      left: notificaciones.correo ? '25px' : '3px',
                      transition: 'all 0.3s ease',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.3)'
                    }} />
                  </div>
                </div>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 0',
                  borderBottom: '1px solid rgba(255,255,255,0.04)'
                }}>
                  <span style={{ fontSize: px(15), color: colorTextoSecundario }}>Notificaciones push</span>
                  <div
                    role="switch"
                    aria-checked={notificaciones.push}
                    tabIndex={0}
                    onClick={() => toggleSwitch(setNotificaciones, 'push')}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSwitch(setNotificaciones, 'push'); } }}
                    style={{
                      width: '48px',
                      height: '26px',
                      borderRadius: '13px',
                      background: notificaciones.push ? '#2e9a6e' : 'rgba(255,255,255,0.15)',
                      cursor: 'pointer',
                      transition: 'all 0.3s ease',
                      position: 'relative',
                      flexShrink: 0
                    }}
                  >
                    <div style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      background: '#fff',
                      position: 'absolute',
                      top: '3px',
                      left: notificaciones.push ? '25px' : '3px',
                      transition: 'all 0.3s ease',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.3)'
                    }} />
                  </div>
                </div>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 0'
                }}>
                  <span style={{ fontSize: px(15), color: colorTextoSecundario }}>Recordatorios de clases</span>
                  <div
                    role="switch"
                    aria-checked={notificaciones.recordatorios}
                    tabIndex={0}
                    onClick={() => toggleSwitch(setNotificaciones, 'recordatorios')}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSwitch(setNotificaciones, 'recordatorios'); } }}
                    style={{
                      width: '48px',
                      height: '26px',
                      borderRadius: '13px',
                      background: notificaciones.recordatorios ? '#2e9a6e' : 'rgba(255,255,255,0.15)',
                      cursor: 'pointer',
                      transition: 'all 0.3s ease',
                      position: 'relative',
                      flexShrink: 0
                    }}
                  >
                    <div style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      background: '#fff',
                      position: 'absolute',
                      top: '3px',
                      left: notificaciones.recordatorios ? '25px' : '3px',
                      transition: 'all 0.3s ease',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.3)'
                    }} />
                  </div>
                </div>
              </div>
            </div>

            {/* Accesibilidad */}
            <div style={{
              background: 'rgba(255,255,255,0.04)',
              backdropFilter: 'blur(16px)',
              borderRadius: '20px',
              padding: '24px 28px',
              border: bordeTarjeta,
              boxShadow: '0 12px 48px rgba(0,0,0,0.3)'
            }}>
              <h2 style={{
                fontSize: px(18),
                fontWeight: '600',
                marginBottom: '18px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                color: colorTextoPrincipal
              }}>
                <Eye size={20} strokeWidth={1.5} color="#2e9a6e" />
                Accesibilidad
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 0',
                  borderBottom: '1px solid rgba(255,255,255,0.04)'
                }}>
                  <span style={{ fontSize: px(15), color: colorTextoSecundario }}>Alto contraste</span>
                  <div
                    role="switch"
                    aria-checked={accesibilidad.altoContraste}
                    tabIndex={0}
                    onClick={() => toggleSwitch(setAccesibilidad, 'altoContraste')}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSwitch(setAccesibilidad, 'altoContraste'); } }}
                    style={{
                      width: '48px',
                      height: '26px',
                      borderRadius: '13px',
                      background: accesibilidad.altoContraste ? '#2e9a6e' : 'rgba(255,255,255,0.15)',
                      cursor: 'pointer',
                      transition: 'all 0.3s ease',
                      position: 'relative',
                      flexShrink: 0
                    }}
                  >
                    <div style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      background: '#fff',
                      position: 'absolute',
                      top: '3px',
                      left: accesibilidad.altoContraste ? '25px' : '3px',
                      transition: 'all 0.3s ease',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.3)'
                    }} />
                  </div>
                </div>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 0',
                  borderBottom: '1px solid rgba(255,255,255,0.04)'
                }}>
                  <span style={{ fontSize: px(15), color: colorTextoSecundario }}>Modo noche</span>
                  <div
                    role="switch"
                    aria-checked={accesibilidad.modoNoche}
                    tabIndex={0}
                    onClick={() => toggleSwitch(setAccesibilidad, 'modoNoche')}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSwitch(setAccesibilidad, 'modoNoche'); } }}
                    style={{
                      width: '48px',
                      height: '26px',
                      borderRadius: '13px',
                      background: accesibilidad.modoNoche ? '#2e9a6e' : 'rgba(255,255,255,0.15)',
                      cursor: 'pointer',
                      transition: 'all 0.3s ease',
                      position: 'relative',
                      flexShrink: 0
                    }}
                  >
                    <div style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '50%',
                      background: '#fff',
                      position: 'absolute',
                      top: '3px',
                      left: accesibilidad.modoNoche ? '25px' : '3px',
                      transition: 'all 0.3s ease',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.3)'
                    }} />
                  </div>
                </div>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 0',
                  gap: '12px',
                  flexWrap: 'wrap'
                }}>
                  <span style={{ fontSize: px(15), color: colorTextoSecundario }}>Tamaño de fuente</span>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    {['small', 'medium', 'large'].map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setAccesibilidad(prev => ({ ...prev, tamanoFuente: t }))}
                        style={{
                          padding: '6px 16px',
                          borderRadius: '8px',
                          border: accesibilidad.tamanoFuente === t ? '2px solid #2e9a6e' : bordeTarjeta,
                          background: accesibilidad.tamanoFuente === t ? 'rgba(46,154,110,0.15)' : 'rgba(255,255,255,0.04)',
                          color: accesibilidad.tamanoFuente === t ? colorTextoPrincipal : colorTextoSecundario,
                          cursor: 'pointer',
                          fontFamily: 'Inter, sans-serif',
                          fontSize: t === 'small' ? '12px' : t === 'medium' ? '15px' : '19px',
                          fontWeight: accesibilidad.tamanoFuente === t ? 700 : 500,
                          transition: 'all 0.2s ease'
                        }}
                      >
                        A
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Cuenta */}
            <div style={{
              background: 'rgba(255,255,255,0.04)',
              backdropFilter: 'blur(16px)',
              borderRadius: '20px',
              padding: '24px 28px',
              border: bordeTarjeta,
              boxShadow: '0 12px 48px rgba(0,0,0,0.3)'
            }}>
              <h2 style={{
                fontSize: px(18),
                fontWeight: '600',
                marginBottom: '18px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                color: colorTextoPrincipal
              }}>
                <UserCog size={20} strokeWidth={1.5} color="#2e9a6e" />
                Cuenta
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate('/mi-perfil')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') navigate('/mi-perfil'); }}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 0',
                    borderBottom: '1px solid rgba(255,255,255,0.04)',
                    cursor: 'pointer',
                    color: colorTextoSecundario,
                    transition: 'all 0.3s ease'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.color = colorTextoPrincipal}
                  onMouseLeave={(e) => e.currentTarget.style.color = colorTextoSecundario}
                >
                  <span style={{ fontSize: px(15), color: 'inherit', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Mail size={18} strokeWidth={1.5} />
                    Cambiar correo
                  </span>
                  <ChevronRight size={18} strokeWidth={1.5} color="#6a7a75" />
                </div>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate('/mi-perfil')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') navigate('/mi-perfil'); }}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 0',
                    borderBottom: '1px solid rgba(255,255,255,0.04)',
                    cursor: 'pointer',
                    color: colorTextoSecundario,
                    transition: 'all 0.3s ease'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.color = colorTextoPrincipal}
                  onMouseLeave={(e) => e.currentTarget.style.color = colorTextoSecundario}
                >
                  <span style={{ fontSize: px(15), color: 'inherit', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Shield size={18} strokeWidth={1.5} />
                    Cambiar contraseña
                  </span>
                  <ChevronRight size={18} strokeWidth={1.5} color="#6a7a75" />
                </div>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate('/mi-perfil')}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') navigate('/mi-perfil'); }}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 0',
                    cursor: 'pointer',
                    color: colorTextoSecundario,
                    transition: 'all 0.3s ease'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.color = colorTextoPrincipal}
                  onMouseLeave={(e) => e.currentTarget.style.color = colorTextoSecundario}
                >
                  <span style={{ fontSize: px(15), color: 'inherit', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Smartphone size={18} strokeWidth={1.5} />
                    Dispositivos conectados
                  </span>
                  <ChevronRight size={18} strokeWidth={1.5} color="#6a7a75" />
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

export default ConfiguracionInstructor;