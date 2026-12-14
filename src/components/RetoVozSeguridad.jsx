import { useEffect, useRef, useState } from 'react';

const API_URL = 'http://localhost:3000';

const PREGUNTAS_SUGERIDAS = [
  { clave_pregunta: 'mascota', texto_pregunta: '¿Cuál es el nombre de tu mascota?' },
  { clave_pregunta: 'fecha_nacimiento', texto_pregunta: '¿Cuál es tu fecha de nacimiento?' },
  { clave_pregunta: 'segundo_apellido', texto_pregunta: '¿Cuál es tu segundo apellido?' },
  { clave_pregunta: 'ciudad_infancia', texto_pregunta: '¿En qué ciudad pasaste tu infancia?' },
];

export default function RetoVozSeguridad({ correo = '', usuarioId = null, onVerificado = null }) {
  const [modo, setModo] = useState('reto'); // 'reto' | 'configurar'
  const [retoActual, setRetoActual] = useState(null);
  const [respuesta, setRespuesta] = useState('');
  const [escuchando, setEscuchando] = useState(false);
  const [estadoMsg, setEstadoMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [cargando, setCargando] = useState(false);

  const [respuestasConfig, setRespuestasConfig] = useState({
    mascota: '',
    fecha_nacimiento: '',
    segundo_apellido: '',
    ciudad_infancia: '',
  });

  const recognitionRef = useRef(null);

  const hablar = (texto) => {
    if (!texto || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(texto);
    utterance.lang = 'es-CO';
    utterance.rate = 1;
    window.speechSynthesis.speak(utterance);
  };

  const payloadBase = () => {
    const body = {};
    if (usuarioId) body.usuario_id = usuarioId;
    if (correo && correo.trim()) body.correo = correo.trim().toLowerCase();
    return body;
  };

  const cargarSiguienteReto = async (leerEnVozAlta = true) => {
    setErrorMsg('');
    setEstadoMsg('');
    setRespuesta('');
    setCargando(true);

    try {
      const res = await fetch(`${API_URL}/api/voz/reto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payloadBase()),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setErrorMsg(data.mensaje || 'No se pudo obtener el reto de voz.');
        return;
      }

      if (!data.tiene_retos || !data.reto) {
        setRetoActual(null);
        setModo('configurar');
        const msg = 'Aún no tienes palabras clave de voz registradas. Registra al menos dos para activar la rotación.';
        setEstadoMsg(msg);
        if (leerEnVozAlta) hablar(msg);
        return;
      }

      setRetoActual(data.reto);
      setEstadoMsg('Reto listo. Escucha la pregunta y dicta tu respuesta.');
      if (leerEnVozAlta) {
        hablar(data.reto.texto_pregunta);
      }
    } catch (_err) {
      setErrorMsg('Error de conexión con el servidor al pedir el reto de voz.');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    if (modo === 'reto') {
      cargarSiguienteReto(true);
    }
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (_e) {}
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [correo, usuarioId]);

  const iniciarEscuchaVoz = () => {
    setErrorMsg('');
    const SpeechRecognition =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRecognition) {
      const msg = 'Tu navegador no soporta dictado por voz. Escribe tu respuesta en el campo de texto.';
      setErrorMsg(msg);
      hablar(msg);
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (_e) {}
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'es-CO';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onstart = () => {
      setEscuchando(true);
      setEstadoMsg('Escuchando... di tu palabra clave.');
    };

    recognition.onresult = (event) => {
      const transcripcion = event.results?.[0]?.[0]?.transcript || '';
      setRespuesta(transcripcion);
      setEstadoMsg(`Escuché: "${transcripcion}". Verifica o envía para validar.`);
    };

    recognition.onerror = (event) => {
      setEscuchando(false);
      const detalle = event?.error === 'not-allowed'
        ? 'Permiso de micrófono denegado en el navegador.'
        : 'No se pudo capturar la voz. Intenta de nuevo o escribe la respuesta.';
      setErrorMsg(detalle);
      hablar(detalle);
    };

    recognition.onend = () => {
      setEscuchando(false);
    };

    recognition.start();
  };

  const validarRespuesta = async (e) => {
    e?.preventDefault();
    if (!retoActual?.desafio_id) {
      setErrorMsg('Primero solicita un reto de voz.');
      return;
    }
    if (!respuesta.trim()) {
      const msg = 'Dicta o escribe tu respuesta antes de validar.';
      setErrorMsg(msg);
      hablar(msg);
      return;
    }

    setCargando(true);
    setErrorMsg('');
    try {
      const res = await fetch(`${API_URL}/api/voz/validar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...payloadBase(),
          desafio_id: retoActual.desafio_id,
          respuesta_voz: respuesta,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.valido) {
        const msg = data.mensaje || 'Respuesta incorrecta.';
        setErrorMsg(msg);
        hablar(msg);
        return;
      }

      setEstadoMsg(data.mensaje || 'Verificación por voz exitosa.');
      hablar('Verificación por voz exitosa.');
      if (typeof onVerificado === 'function') {
        onVerificado(data);
      }
    } catch (_err) {
      setErrorMsg('No se pudo validar la respuesta con el servidor.');
    } finally {
      setCargando(false);
    }
  };

  const guardarConfiguracion = async (e) => {
    e?.preventDefault();
    setErrorMsg('');
    setEstadoMsg('');

    const preguntasListas = PREGUNTAS_SUGERIDAS
      .map((p) => ({
        clave_pregunta: p.clave_pregunta,
        texto_pregunta: p.texto_pregunta,
        respuesta: respuestasConfig[p.clave_pregunta] || '',
      }))
      .filter((item) => item.respuesta.trim().length > 0);

    if (preguntasListas.length === 0) {
      setErrorMsg('Escribe al menos una respuesta clave para guardar.');
      return;
    }

    setCargando(true);
    try {
      const res = await fetch(`${API_URL}/api/voz/preguntas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...payloadBase(),
          preguntas: preguntasListas,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setErrorMsg(data.mensaje || 'No se pudieron guardar las preguntas.');
        return;
      }

      setModo('reto');
      setEstadoMsg('Palabras clave guardadas. Generando reto...');
      hablar('Palabras clave guardadas correctamente.');
      await cargarSiguienteReto(true);
    } catch (_err) {
      setErrorMsg('Error al conectar con el servidor para guardar las preguntas.');
    } finally {
      setCargando(false);
    }
  };

  return (
    <section aria-live="polite" style={{ border: '1px solid #cbd5e1', borderRadius: 12, padding: 16 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => {
            setModo('reto');
            cargarSiguienteReto(true);
          }}
        >
          Probar reto por voz
        </button>
        <button
          type="button"
          onClick={() => {
            setModo('configurar');
            setErrorMsg('');
          }}
        >
          Configurar palabras clave
        </button>
      </div>

      {modo === 'reto' ? (
        <form onSubmit={validarRespuesta}>
          <h3>Verificación rotativa por voz</h3>
          <p>
            <strong>Pregunta actual:</strong>{' '}
            {retoActual ? retoActual.texto_pregunta : 'Cargando reto...'}
          </p>

          <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            {retoActual?.texto_pregunta && (
              <button type="button" onClick={() => hablar(retoActual.texto_pregunta)}>
                Leer pregunta en voz alta
              </button>
            )}
            <button
              type="button"
              onClick={iniciarEscuchaVoz}
              disabled={cargando || escuchando}
            >
              {escuchando ? 'Escuchando...' : 'Hablar respuesta'}
            </button>
            <button
              type="button"
              onClick={() => cargarSiguienteReto(true)}
              disabled={cargando}
            >
              Otra pregunta
            </button>
          </div>

          <label htmlFor="respuesta-voz-input" style={{ display: 'block', marginBottom: 4 }}>
            Respuesta dictada o escrita:
          </label>
          <input
            id="respuesta-voz-input"
            type="text"
            value={respuesta}
            onChange={(e) => setRespuesta(e.target.value)}
            placeholder="Di o escribe tu palabra clave"
            style={{ width: '100%', padding: 8, marginBottom: 10 }}
          />

          <button type="submit" disabled={cargando}>
            {cargando ? 'Validando...' : 'Validar respuesta'}
          </button>
        </form>
      ) : (
        <form onSubmit={guardarConfiguracion}>
          <h3>Registrar o actualizar palabras clave</h3>
          <p style={{ fontSize: 14 }}>
            Completa las preguntas que quieras usar. Al guardar al menos dos, el sistema rotará cuál te pide en cada ingreso.
          </p>

          {PREGUNTAS_SUGERIDAS.map((item) => (
            <div key={item.clave_pregunta} style={{ marginBottom: 10 }}>
              <label
                htmlFor={`cfg-${item.clave_pregunta}`}
                style={{ display: 'block', marginBottom: 4 }}
              >
                {item.texto_pregunta}
              </label>
              <input
                id={`cfg-${item.clave_pregunta}`}
                type="text"
                value={respuestasConfig[item.clave_pregunta]}
                onChange={(e) =>
                  setRespuestasConfig((prev) => ({
                    ...prev,
                    [item.clave_pregunta]: e.target.value,
                  }))
                }
                placeholder="Tu respuesta secreta"
                style={{ width: '100%', padding: 8 }}
              />
            </div>
          ))}

          <button type="submit" disabled={cargando}>
            {cargando ? 'Guardando...' : 'Guardar palabras clave'}
          </button>
        </form>
      )}

      {estadoMsg && <p style={{ color: '#0f766e', marginTop: 10 }}>{estadoMsg}</p>}
      {errorMsg && <p style={{ color: '#b91c1c', marginTop: 10 }}>{errorMsg}</p>}
    </section>
  );
}