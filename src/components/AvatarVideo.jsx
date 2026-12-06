import { useState, useRef, useEffect, useCallback } from 'react';
import { useAvatar } from '../context/AvatarContext';
import { useTheme } from '../context/ThemeContext';
import {
  Move, X, Sparkles, Play, Pause,
  Maximize2, Minimize2, Gauge, Power
} from 'lucide-react';

const CONEXIONES_MANO = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

function extraerLandmarksDeLetra(datasetObj, letra) {
  if (!datasetObj || !letra) return null;
  const clave = letra.toUpperCase();
  const arr = datasetObj[clave];
  if (!Array.isArray(arr) || arr.length < 63) return null;

  const puntos = [];
  for (let i = 0; i < 21; i += 1) {
    const x = arr[i * 3] || 0;
    const y = arr[i * 3 + 1] || 0;
    const z = arr[i * 3 + 2] || 0;
    puntos.push({
      x: 0.5 + x * 0.95,
      y: 0.56 + y * 0.95,
      z,
    });
  }
  return puntos;
}

function AvatarVideo() {
  const {
    activo, toggleActivo,
    textoActual, version,
    detener
  } = useAvatar();
  const { modoOscuro } = useTheme();

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const contenedorRef = useRef(null);
  const isDragging = useRef(false);
  const offset = useRef({ x: 0, y: 0 });
  const hasDragged = useRef(false);
  const timerLetraRef = useRef(null);
  const animCanvasRef = useRef(null);

  const [datasetLetras, setDatasetLetras] = useState({});
  const [letrasCola, setLetrasCola] = useState([]);
  const [indiceLetra, setIndiceLetra] = useState(-1);
  const [reproduciendo, setReproduciendo] = useState(false);
  const [velocidad, setVelocidad] = useState(1);
  const [grande, setGrande] = useState(false);

  const ancho = grande ? 440 : 300;

  const [posicion, setPosicion] = useState(() => {
    const saved = localStorage.getItem('avatar-position');
    if (saved) {
      try { return JSON.parse(saved); } catch {}
    }
    return { x: Math.max(0, window.innerWidth - 340), y: Math.max(0, window.innerHeight - 480) };
  });

  useEffect(() => {
    localStorage.setItem('avatar-position', JSON.stringify(posicion));
  }, [posicion]);

  useEffect(() => {
    let cancelado = false;

    const cargarModelo = async () => {
      try {
        const guardado = localStorage.getItem('modeloSeñasDataset');
        if (guardado) {
          const parsed = JSON.parse(guardado);
          if (!cancelado && parsed && typeof parsed === 'object') {
            setDatasetLetras(parsed);
            return;
          }
        }

        const resp = await fetch('/modelo-senas.json');
        if (resp.ok) {
          const data = await resp.json();
          if (!cancelado && data?.dataset) {
            setDatasetLetras(data.dataset);
          }
        }
      } catch (err) {
        console.log('No se pudo cargar modelo-senas.json:', err);
      }
    };

    cargarModelo();
    return () => {
      cancelado = true;
    };
  }, []);

  const limpiarTimerLetra = useCallback(() => {
    if (timerLetraRef.current) {
      clearTimeout(timerLetraRef.current);
      timerLetraRef.current = null;
    }
  }, []);

  useEffect(() => {
    limpiarTimerLetra();

    if (!activo || !textoActual) {
      setLetrasCola([]);
      setIndiceLetra(-1);
      setReproduciendo(false);
      return;
    }

    const limpias = textoActual
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Z]/g, '')
      .split('');

    const colaFinal = limpias.length > 0 ? limpias : [textoActual.trim().toUpperCase()];
    setLetrasCola(colaFinal);
    setIndiceLetra(0);
    setReproduciendo(true);

    if (videoRef.current) {
      videoRef.current.playbackRate = velocidad;
      videoRef.current.play().catch(() => {});
    }
  }, [activo, textoActual, version, limpiarTimerLetra]);

  useEffect(() => {
    limpiarTimerLetra();
    if (!activo || !reproduciendo || indiceLetra < 0 || indiceLetra >= letrasCola.length) {
      return;
    }

    const duracionBaseMs = 1050;
    const duracionMs = Math.max(350, Math.round(duracionBaseMs / (velocidad || 1)));

    timerLetraRef.current = setTimeout(() => {
      if (indiceLetra + 1 < letrasCola.length) {
        setIndiceLetra((prev) => prev + 1);
      } else {
        setReproduciendo(false);
        setIndiceLetra(-1);
        if (videoRef.current) {
          videoRef.current.pause();
        }
      }
    }, duracionMs);

    return () => limpiarTimerLetra();
  }, [activo, reproduciendo, indiceLetra, letrasCola, velocidad, limpiarTimerLetra]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = velocidad;
    }
  }, [velocidad]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const letraActiva =
      reproduciendo && indiceLetra >= 0 && letrasCola[indiceLetra]
        ? letrasCola[indiceLetra]
        : '';

    const basePuntos = letraActiva ? extraerLandmarksDeLetra(datasetLetras, letraActiva) : null;

    if (!basePuntos) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let activoAnim = true;
    const inicio = performance.now();

    const dibujar = (ahora) => {
      if (!activoAnim) return;
      const t = (ahora - inicio) * 0.005;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const dx = Math.sin(t) * 0.028;
      const dy = Math.cos(t * 1.4) * 0.022;

      const puntosAnimados = basePuntos.map((p, idx) => {
        const pesoDedo = idx === 0 ? 0.65 : 1.2;
        return {
          x: (p.x + dx * pesoDedo) * canvas.width,
          y: (p.y + dy * pesoDedo) * canvas.height,
        };
      });

      CONEXIONES_MANO.forEach(([a, b]) => {
        const p1 = puntosAnimados[a];
        const p2 = puntosAnimados[b];
        if (!p1 || !p2) return;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.95)';
        ctx.lineWidth = 4;
        ctx.stroke();
      });

      puntosAnimados.forEach((pt, idx) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, idx === 0 ? 7.5 : 5, 0, Math.PI * 2);
        ctx.fillStyle = idx === 0 ? '#f59e0b' : '#059669';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      });

      animCanvasRef.current = requestAnimationFrame(dibujar);
    };

    animCanvasRef.current = requestAnimationFrame(dibujar);
    return () => {
      activoAnim = false;
      if (animCanvasRef.current) cancelAnimationFrame(animCanvasRef.current);
    };
  }, [datasetLetras, indiceLetra, letrasCola, reproduciendo]);

  const handleMouseDown = (e) => {
    if (e.button !== 0) return;
    const rect = contenedorRef.current?.getBoundingClientRect();
    if (!rect) return;
    isDragging.current = true;
    hasDragged.current = false;
    offset.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    e.preventDefault();
  };

  const handleMouseMove = (e) => {
    if (!isDragging.current) return;
    hasDragged.current = true;
    let newX = e.clientX - offset.current.x;
    let newY = e.clientY - offset.current.y;
    newX = Math.max(0, Math.min(window.innerWidth - ancho, newX));
    newY = Math.max(0, Math.min(window.innerHeight - 100, newY));
    setPosicion({ x: newX, y: newY });
  };

  const handleMouseUp = () => {
    isDragging.current = false;
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
  };

  useEffect(() => {
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      limpiarTimerLetra();
    };
  }, [ancho, limpiarTimerLetra]);

  const handleClickBoton = () => {
    if (hasDragged.current) {
      hasDragged.current = false;
      return;
    }
    toggleActivo();
    if (activo) {
      limpiarTimerLetra();
      setReproduciendo(false);
      if (videoRef.current) videoRef.current.pause();
    }
  };

  const togglePlay = () => {
    if (!letrasCola.length) return;
    if (reproduciendo) {
      limpiarTimerLetra();
      setReproduciendo(false);
      if (videoRef.current) videoRef.current.pause();
    } else {
      const siguienteIndice = indiceLetra >= 0 && indiceLetra < letrasCola.length ? indiceLetra : 0;
      setIndiceLetra(siguienteIndice);
      setReproduciendo(true);
      if (videoRef.current) {
        videoRef.current.playbackRate = velocidad;
        videoRef.current.play().catch(() => {});
      }
    }
  };

  const cambiarVelocidad = (v) => setVelocidad(v);
  const toggleTamano = () => setGrande(!grande);

  const isDark = modoOscuro;
  const textColor = isDark ? '#edf2f0' : '#1a1a1a';
  const textMuted = isDark ? '#a8b3b0' : '#555';
  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
  const cardBg = isDark ? 'rgba(20,24,22,0.95)' : 'rgba(255,255,255,0.95)';
  const inputBg = isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)';

  const letraMostrada =
    reproduciendo && indiceLetra >= 0 && letrasCola[indiceLetra]
      ? letrasCola[indiceLetra]
      : '';

  return (
    <div
      ref={contenedorRef}
      style={{
        position: 'fixed',
        left: posicion.x,
        top: posicion.y,
        zIndex: 1002,
        userSelect: 'none',
      }}
    >
      {!activo && (
        <div
          onMouseDown={handleMouseDown}
          onClick={handleClickBoton}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 18px 10px 12px',
            background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)',
            borderRadius: '100px',
            cursor: 'grab',
            color: '#fff',
            boxShadow: '0 8px 32px rgba(46,154,110,0.5)',
            position: 'relative',
            border: '2px solid rgba(255,255,255,0.1)'
          }}
        >
          <div style={{
            width: '32px', height: '32px', borderRadius: '50%',
            background: 'rgba(255,255,255,0.2)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Power size={18} strokeWidth={2} color="#fff" />
          </div>
          <span style={{ fontSize: '13px', fontWeight: 700, whiteSpace: 'nowrap' }}>
            Activar LAIA
          </span>
          <div style={{
            position: 'absolute', bottom: '-4px', right: '-4px',
            background: 'rgba(255,255,255,0.2)', borderRadius: '50%',
            padding: '2px', display: 'flex', pointerEvents: 'none'
          }}>
            <Move size={12} strokeWidth={1.5} color="rgba(255,255,255,0.7)" />
          </div>
        </div>
      )}

      {activo && (
        <div style={{ width: `${ancho}px`, animation: 'slideInPanel 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)' }}>
          <div
            onMouseDown={handleMouseDown}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '10px 12px',
              background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)',
              borderRadius: '16px 16px 0 0',
              cursor: 'grab', color: '#fff',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Sparkles size={14} strokeWidth={2} />
              <span style={{ fontSize: '12px', fontWeight: 700 }}>LAIA · Activa</span>
              {reproduciendo && (
                <div style={{
                  width: '6px', height: '6px', borderRadius: '50%',
                  background: '#fff', boxShadow: '0 0 8px #fff',
                  animation: 'pulse 1s infinite'
                }} />
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                onClick={(e) => { e.stopPropagation(); toggleTamano(); }}
                style={{
                  background: 'transparent', border: 'none', color: '#fff',
                  cursor: 'pointer', padding: '2px', display: 'flex', opacity: 0.85
                }}
                title={grande ? 'Reducir' : 'Agrandar'}
              >
                {grande ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  limpiarTimerLetra();
                  setReproduciendo(false);
                  detener();
                  toggleActivo();
                }}
                style={{
                  background: 'transparent', border: 'none', color: '#fff',
                  cursor: 'pointer', padding: '2px', display: 'flex', opacity: 0.85
                }}
                title="Desactivar LAIA"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div style={{
            background: cardBg,
            border: `1px solid ${borderColor}`,
            borderTop: 'none',
            borderRadius: '0 0 16px 16px',
            overflow: 'hidden',
            boxShadow: '0 20px 60px rgba(0,0,0,0.5)'
          }}>
            <div style={{
              width: '100%', aspectRatio: '1',
              background: '#f4f7f5', position: 'relative', overflow: 'hidden'
            }}>
              <video
                ref={videoRef}
                src="/videos/hola-como-estas.mp4"
                playsInline
                muted
                style={{
                  width: '100%', height: '100%',
                  objectFit: 'cover', objectPosition: 'center',
                  display: 'block',
                  opacity: letraMostrada ? 0.65 : 1,
                  transition: 'opacity 0.2s ease'
                }}
                onEnded={() => setReproduciendo(false)}
              />

              <canvas
                ref={canvasRef}
                width={440}
                height={440}
                style={{
                  position: 'absolute', inset: 0,
                  width: '100%', height: '100%',
                  pointerEvents: 'none',
                  background: 'transparent'
                }}
              />

              {letraMostrada && (
                <div style={{
                  position: 'absolute', top: '10px', left: '10px', right: '10px',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  background: 'rgba(10, 14, 12, 0.84)',
                  border: '1px solid rgba(52, 211, 153, 0.45)',
                  borderRadius: '10px', padding: '6px 10px', color: '#edf2f0',
                  fontSize: '12px', fontWeight: 700
                }}>
                  <span>
                    Letra: <strong style={{ color: '#34d399', fontSize: '16px' }}>{letraMostrada}</strong>
                  </span>
                  <span style={{ color: '#a8b3b0', fontSize: '11px' }}>
                    {indiceLetra + 1}/{letrasCola.length} · {textoActual}
                  </span>
                </div>
              )}
            </div>

            <div style={{
              display: 'flex', gap: '8px', padding: '12px 14px', alignItems: 'center'
            }}>
              <button
                onClick={togglePlay}
                style={{
                  width: '42px', height: '42px', borderRadius: '10px',
                  border: `1px solid ${borderColor}`, background: inputBg,
                  color: textColor, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}
              >
                {reproduciendo ? <Pause size={18} /> : <Play size={18} />}
              </button>

              <div style={{
                flex: 1, display: 'flex', gap: '4px',
                background: inputBg, padding: '4px',
                borderRadius: '10px', border: `1px solid ${borderColor}`
              }}>
                {[1, 1.2, 2].map((v) => (
                  <button
                    key={v}
                    onClick={() => cambiarVelocidad(v)}
                    style={{
                      flex: 1, padding: '8px 4px', borderRadius: '8px', border: 'none',
                      background: velocidad === v ? '#2e9a6e' : 'transparent',
                      color: velocidad === v ? '#fff' : textMuted,
                      fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '2px'
                    }}
                  >
                    <Gauge size={11} /> {v}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.5; transform: scale(1.3); }
        }
        @keyframes slideInPanel {
          from { opacity: 0; transform: translateY(10px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>
    </div>
  );
}

export default AvatarVideo;