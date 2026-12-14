import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext';
import {
  Hand, Camera, CameraOff, Eye, EyeOff, ArrowRight, Keyboard,
  ShieldCheck, AlertCircle, Check, RefreshCw,
  Mail, KeyRound, Target, MousePointerClick, ArrowLeft, Sparkles, Volume2, Mic
} from 'lucide-react';

const API_HOST = typeof window !== 'undefined' && window.location.hostname ? window.location.hostname : '127.0.0.1';
const API_URL = `http://${API_HOST}:3000`;

const PUNTOS_DISPONIBLES = [
  { id: 1, x: 22, y: 24 },
  { id: 2, x: 78, y: 24 },
  { id: 3, x: 22, y: 76 },
  { id: 4, x: 78, y: 76 },
  { id: 5, x: 50, y: 50 },
];

const PREGUNTAS_RETO_VOZ = [
  { clave_pregunta: 'mascota', texto_pregunta: '¿Cuál es el nombre de tu mascota?' },
  { clave_pregunta: 'fecha_nacimiento', texto_pregunta: '¿Cuál es tu fecha de nacimiento?' },
  { clave_pregunta: 'segundo_apellido', texto_pregunta: '¿Cuál es tu segundo apellido?' },
  { clave_pregunta: 'ciudad_infancia', texto_pregunta: '¿En qué ciudad pasaste tu infancia?' },
];

function serializarPatron(puntos) {
  if (!Array.isArray(puntos)) return '';
  return puntos.map((p) => `${p.id}x${p.toques}`).join('-');
}

function normalizarCorreoDictado(texto) {
  if (!texto) return '';
  let limpio = texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+arroba\s+/g, '@')
    .replace(/\barroba\b/g, '@')
    .replace(/\s+guion\s+bajo\s+|\s+raya\s+al\s+piso\s+/g, '_')
    .replace(/\s+guion(\s+medio)?\s+/g, '-')
    .replace(/\s+punto\s+/g, '.')
    .replace(/\bpunto\b/g, '.')
    .replace(/\s+/g, '')
    .replace(/\.+/g, '.')
    .replace(/@\.+/g, '@')
    .replace(/\.@+/g, '@')
    .trim();

  if (!limpio.includes('@')) {
    const dominios = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'sena.edu.co', 'misena.edu.co'];
    for (const dom of dominios) {
      if (limpio.endsWith(dom) && limpio.length > dom.length) {
        const usuarioParte = limpio.slice(0, -dom.length).replace(/\.+$/, '');
        if (usuarioParte) {
          limpio = `${usuarioParte}@${dom}`;
          break;
        }
      }
    }
  }

  return limpio;
}

function Login() {
  const navigate = useNavigate();
  const { modoOscuro } = useTheme();

  const [metodo, setMetodo] = useState('senas');
  const [mensajeError, setMensajeError] = useState('');
  const [mensajeExito, setMensajeExito] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [vozActiva, setVozActiva] = useState(true);

  // Modo Señas (MediaPipe Hands + KNN)
  const [correoSena, setCorreoSena] = useState('');
  const [camaraActiva, setCamaraActiva] = useState(false);
  const [camaraLista, setCamaraLista] = useState(false);
  const [iaLista, setIaLista] = useState(false);
  const [landmarks, setLandmarks] = useState([]);
  const [senaDetectada, setSenaDetectada] = useState('');
  const [confianzaSena, setConfianzaSena] = useState(0);
  const [analizandoSena, setAnalizandoSena] = useState(false);
  const [clasesCargadas, setClasesCargadas] = useState(0);

  // Modo Visual
  const [correoVisual, setCorreoVisual] = useState('');
  const [puntosSeleccionados, setPuntosSeleccionados] = useState([]);

  // Modo Voz / Audio + Reto rotativo por palabra clave
  const [correoVoz, setCorreoVoz] = useState('');
  const [escuchandoVoz, setEscuchandoVoz] = useState(false);
  const [transcripcionVoz, setTranscripcionVoz] = useState('');
  const [subpasoVoz, setSubpasoVoz] = useState('correo'); // 'correo' | 'reto' | 'configurar'
  const [retoVozActual, setRetoVozActual] = useState(null);
  const [respuestaRetoVoz, setRespuestaRetoVoz] = useState('');
  const [escuchandoRetoVoz, setEscuchandoRetoVoz] = useState(false);
  const [respuestasConfigVoz, setRespuestasConfigVoz] = useState({
    mascota: '',
    fecha_nacimiento: '',
    segundo_apellido: '',
    ciudad_infancia: '',
  });

  // Modo Código / OTP
  const [emailOTP, setEmailOTP] = useState('');
  const [codigoGenerado, setCodigoGenerado] = useState('');
  const [codigoIngresado, setCodigoIngresado] = useState('');
  const [pasoOTP, setPasoOTP] = useState(1);

  // Modo Clásico
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mostrarContraseña, setMostrarContraseña] = useState(false);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const animationRef = useRef(null);
  const handsRef = useRef(null);
  const knnClassifierRef = useRef(null);
  const otpInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const retoRecognitionRef = useRef(null);

  const hablarTexto = (texto, forzar = false) => {
    try {
      if (!forzar && !vozActiva) return;
      if (!texto || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(texto);
      utterance.lang = 'es-CO';
      utterance.rate = 0.95;
      window.speechSynthesis.speak(utterance);
    } catch (_) {}
  };

  const reportarError = (texto) => {
    setMensajeError(texto);
    hablarTexto(`Aviso: ${texto}`);
  };

  const reportarExito = (texto, extraVoz = '') => {
    setMensajeExito(texto);
    hablarTexto(extraVoz ? `${texto}. ${extraVoz}` : texto);
  };

  useEffect(() => {
    if (pasoOTP === 2) {
      const timer = setTimeout(() => {
        otpInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [pasoOTP]);

  // ===== CARGAR TFJS + KNN + MEDIAPIPE Y MODELO ENTRENADO =====
  useEffect(() => {
    let cancelado = false;

    const cargarLibreriasIA = async () => {
      try {
        if (!window.tf) {
          await new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@3.21.0/dist/tf.min.js';
            s.onload = resolve;
            s.onerror = reject;
            document.head.appendChild(s);
          });
        }
        if (!window.knnClassifier) {
          await new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/@tensorflow-models/knn-classifier@1.2.4/dist/knn-classifier.min.js';
            s.onload = resolve;
            s.onerror = reject;
            document.head.appendChild(s);
          });
        }
        if (!window.Hands) {
          await new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/hands.js';
            s.crossOrigin = 'anonymous';
            s.onload = resolve;
            s.onerror = reject;
            document.head.appendChild(s);
          });
        }

        if (cancelado) return;

        knnClassifierRef.current = window.knnClassifier.create();

        const aplicarDataset = (datasetObj) => {
          const tensorDataset = {};
          Object.keys(datasetObj).forEach((key) => {
            const arr = datasetObj[key];
            if (Array.isArray(arr) && arr.length >= 63) {
              tensorDataset[key] = window.tf.tensor2d(arr, [Math.floor(arr.length / 63), 63]);
            }
          });
          knnClassifierRef.current.setClassifierDataset(tensorDataset);
          setClasesCargadas(Object.keys(tensorDataset).length);
        };

        const guardado = localStorage.getItem('modeloSeñasDataset');
        if (guardado) {
          aplicarDataset(JSON.parse(guardado));
        } else {
          try {
            const response = await fetch('/modelo-senas.json');
            if (response.ok) {
              const data = await response.json();
              if (data.dataset) {
                aplicarDataset(data.dataset);
              }
            }
          } catch (_) {}
        }

        if (!cancelado) setIaLista(true);
      } catch (error) {
        console.error('Error al cargar librerías de IA:', error);
        if (!cancelado) setIaLista(false);
      }
    };

    cargarLibreriasIA();
    return () => {
      cancelado = true;
    };
  }, []);

  // ===== INICIALIZAR MEDIAPIPE HANDS =====
  useEffect(() => {
    if (!camaraActiva || !iaLista || !window.Hands) return;

    const hands = new window.Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`,
    });

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.6,
    });

    hands.onResults((results) => {
      if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        setLandmarks(results.multiHandLandmarks[0]);
      } else {
        setLandmarks([]);
      }
    });

    handsRef.current = hands;
    return () => {
      handsRef.current = null;
      setLandmarks([]);
    };
  }, [camaraActiva, iaLista]);

  // ===== LOOP DE PROCESAMIENTO DE FRAMES =====
  useEffect(() => {
    if (!camaraActiva || !camaraLista || !handsRef.current) return;

    const procesarFrame = async () => {
      if (videoRef.current && handsRef.current && videoRef.current.readyState >= 2) {
        try {
          await handsRef.current.send({ image: videoRef.current });
        } catch (_) {}
      }
      animationRef.current = requestAnimationFrame(procesarFrame);
    };

    procesarFrame();
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [camaraActiva, camaraLista]);

  // ===== DIBUJAR LANDMARKS EN CANVAS =====
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (landmarks.length === 0) return;

    const conexiones = [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [0, 5], [5, 6], [6, 7], [7, 8],
      [5, 9], [9, 10], [10, 11], [11, 12],
      [9, 13], [13, 14], [14, 15], [15, 16],
      [13, 17], [17, 18], [18, 19], [19, 20],
      [0, 17],
    ];

    conexiones.forEach(([a, b]) => {
      const p1 = landmarks[a];
      const p2 = landmarks[b];
      ctx.beginPath();
      ctx.moveTo(p1.x * canvas.width, p1.y * canvas.height);
      ctx.lineTo(p2.x * canvas.width, p2.y * canvas.height);
      ctx.strokeStyle = 'rgba(46, 154, 110, 0.9)';
      ctx.lineWidth = 3;
      ctx.stroke();
    });

    landmarks.forEach((lm, idx) => {
      const x = lm.x * canvas.width;
      const y = lm.y * canvas.height;
      ctx.beginPath();
      ctx.arc(x, y, idx === 0 ? 8 : 5, 0, Math.PI * 2);
      ctx.fillStyle = idx === 0 ? '#f39c12' : '#2e9a6e';
      ctx.fill();
    });
  }, [landmarks]);

  // ===== CONTROL DE CÁMARA =====
  const activarCamaraSenas = async () => {
    setMensajeError('');
    setMensajeExito('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: 'user' },
      });
      streamRef.current = stream;
      setCamaraActiva(true);
      hablarTexto('Cámara activada para lenguaje de señas.');
    } catch (error) {
      console.error('Error al activar cámara:', error);
      reportarError('No se pudo acceder a la cámara. Verifica los permisos del navegador.');
    }
  };

  useEffect(() => {
    if (camaraActiva && streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play()
        .then(() => setCamaraLista(true))
        .catch((err) => console.error('Error al reproducir video:', err));
    }
  }, [camaraActiva]);

  const detenerCamaraSenas = () => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamaraActiva(false);
    setCamaraLista(false);
    setLandmarks([]);
  };

  const detenerDictadoVoz = () => {
    try {
      recognitionRef.current?.stop();
    } catch (_) {}
    recognitionRef.current = null;
    setEscuchandoVoz(false);

    try {
      retoRecognitionRef.current?.stop();
    } catch (_) {}
    retoRecognitionRef.current = null;
    setEscuchandoRetoVoz(false);
  };

  useEffect(() => {
    return () => {
      detenerCamaraSenas();
      detenerDictadoVoz();
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    };
  }, []);

  const obtenerTensorDeLandmarks = (lms) => {
    const baseX = lms[0].x;
    const baseY = lms[0].y;
    const baseZ = lms[0].z || 0;

    const datosPlanos = [];
    lms.forEach((pt) => {
      datosPlanos.push(pt.x - baseX);
      datosPlanos.push(pt.y - baseY);
      datosPlanos.push((pt.z || 0) - baseZ);
    });
    return window.tf.tensor1d(datosPlanos);
  };

  const capturarYValidarSena = async () => {
    setMensajeError('');
    setMensajeExito('');

    const correoLimpio = correoSena.trim().toLowerCase();
    if (!correoLimpio || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) {
      reportarError('Escribe primero un correo válido para identificar tu cuenta.');
      return;
    }

    if (!camaraActiva || landmarks.length === 0) {
      reportarError('Activa la cámara y coloca tu mano visible frente al lente.');
      return;
    }

    if (!knnClassifierRef.current || knnClassifierRef.current.getNumClasses() === 0) {
      reportarError('No hay muestras de señas cargadas. Entrena o importa un modelo de señas primero.');
      return;
    }

    setAnalizandoSena(true);
    setEnviando(true);

    try {
      const tensor = obtenerTensorDeLandmarks(landmarks);
      const res = await knnClassifierRef.current.predictClass(tensor);
      tensor.dispose();

      const etiqueta = res?.label ? String(res.label).trim().toUpperCase() : '';
      const confianza = etiqueta && res?.confidences ? Number(res.confidences[res.label] || 0) : 0;

      setSenaDetectada(etiqueta || '?');
      setConfianzaSena(Math.round(confianza * 100));

      if (!etiqueta || confianza < 0.35) {
        reportarError('No se pudo identificar claramente tu seña. Mantén la postura firme e inténtalo de nuevo.');
        return;
      }

      const resp = await fetch(`${API_URL}/api/auth/login-sena`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          correo: correoLimpio,
          senaDetectada: etiqueta,
        }),
      });

      const data = await resp.json();

      if (!resp.ok) {
        reportarError(data.mensaje || 'No se pudo validar tu seña clave.');
        return;
      }

      detenerCamaraSenas();
      const destinoCorreo = data.correo || correoLimpio;
      setEmailOTP(destinoCorreo);
      setCodigoIngresado('');
      setPasoOTP(2);
      reportarExito(
        data.mensaje || 'Seña validada. Te enviamos un código de verificación a tu correo.',
        `Revisa tu correo ${destinoCorreo} e ingresa el código de 6 dígitos.`
      );
    } catch (error) {
      console.error('Error al validar login por señas:', error);
      reportarError('No se pudo conectar con el servidor para validar la seña.');
    } finally {
      setAnalizandoSena(false);
      setEnviando(false);
    }
  };

  // ===== MODO VISUAL (PATRÓN TIPO CELULAR) =====
  const registrarToque = (puntoId) => {
    setPuntosSeleccionados((prev) => {
      const existente = prev.find((p) => p.id === puntoId);
      if (existente) {
        if (existente.toques >= 3) return prev.filter((p) => p.id !== puntoId);
        return prev.map((p) => (p.id === puntoId ? { ...p, toques: p.toques + 1 } : p));
      } else {
        if (prev.length >= 3) return prev;
        return [...prev, { id: puntoId, toques: 1 }];
      }
    });
  };

  const confirmarPatron = async () => {
    setMensajeError('');
    setMensajeExito('');

    const correoLimpio = correoVisual.trim().toLowerCase();
    if (!correoLimpio || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) {
      reportarError('Escribe primero el correo de tu cuenta.');
      return;
    }

    if (puntosSeleccionados.length < 3) {
      reportarError('Selecciona al menos 3 puntos.');
      return;
    }

    setEnviando(true);
    try {
      const resp = await fetch(`${API_URL}/api/auth/login-visual`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          correo: correoLimpio,
          patron: serializarPatron(puntosSeleccionados),
        }),
      });

      const data = await resp.json();

      if (!resp.ok) {
        reportarError(data.mensaje || 'No se pudo validar el patrón visual.');
        setPuntosSeleccionados([]);
        return;
      }

      const destinoCorreo = data.correo || correoLimpio;
      setPuntosSeleccionados([]);
      setEmailOTP(destinoCorreo);
      setCodigoIngresado('');
      setPasoOTP(2);
      reportarExito(
        data.mensaje || 'Patrón visual validado. Te enviamos un código de verificación a tu correo.',
        `Revisa tu correo ${destinoCorreo} e ingresa el código de 6 dígitos.`
      );
    } catch (error) {
      console.error('Error en login visual:', error);
      reportarError('No se pudo conectar con el servidor para validar el patrón visual.');
    } finally {
      setEnviando(false);
    }
  };

  // ===== MODO VOZ / AUDIO + RETO ROTATIVO POR PALABRA CLAVE =====
  const iniciarDictadoCorreo = () => {
    setMensajeError('');
    setMensajeExito('');

    const SpeechRec =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRec) {
      reportarError(
        'Este navegador no soporta dictado por voz. Escribe tu correo en el campo o usa Escuchar instrucciones.'
      );
      return;
    }

    detenerDictadoVoz();

    try {
      const rec = new SpeechRec();
      rec.lang = 'es-CO';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 3;

      let ultimoTexto = '';

      rec.onstart = () => {
        setEscuchandoVoz(true);
        setTranscripcionVoz('');
        hablarTexto('Te escucho. Di tu correo, por ejemplo: sebastian arroba gmail punto com.');
      };

      rec.onresult = (event) => {
        let combinado = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          combinado += event.results[i][0]?.transcript || '';
        }
        const dicho = combinado.trim();
        if (!dicho) return;

        ultimoTexto = dicho;
        setTranscripcionVoz(dicho);

        const correoFormateado = normalizarCorreoDictado(dicho);
        if (correoFormateado) {
          setCorreoVoz(correoFormateado);
        }

        if (event.results[event.results.length - 1]?.isFinal && correoFormateado) {
          hablarTexto(`Correo detectado: ${correoFormateado}`);
        }
      };

      rec.onerror = (event) => {
        const codigoError = event?.error || '';
        setEscuchandoVoz(false);

        if (codigoError === 'not-allowed' || codigoError === 'service-not-allowed') {
          reportarError(
            'Permiso de micrófono denegado. Habilita el micrófono en el candado de la barra de direcciones y vuelve a intentar.'
          );
        } else if (codigoError === 'no-speech') {
          reportarError(
            'No se detectó voz. Acércate al micrófono y di tu correo claramente (ej. "nombre arroba gmail punto com").'
          );
        } else if (codigoError === 'audio-capture') {
          reportarError(
            'No se encontró un micrófono disponible en el equipo. Revisa la conexión o escribe tu correo.'
          );
        } else if (codigoError === 'network') {
          reportarError(
            'El servicio de reconocimiento de voz del navegador no respondió (bloqueo de red o del navegador).'
          );
        } else if (ultimoTexto) {
          const correoRescate = normalizarCorreoDictado(ultimoTexto);
          if (correoRescate) setCorreoVoz(correoRescate);
          reportarError(
            `Se escuchó "${ultimoTexto}", pero hubo una interrupción. Revisa el campo y completa o reintenta.`
          );
        } else {
          reportarError(
            'No se pudo escuchar el dictado. Verifica el micrófono o escribe tu correo en el cuadro.'
          );
        }
      };

      rec.onend = () => {
        setEscuchandoVoz(false);
      };

      recognitionRef.current = rec;
      rec.start();
    } catch (err) {
      console.error('Error al iniciar SpeechRecognition:', err);
      setEscuchandoVoz(false);
      reportarError(
        'No se pudo iniciar el micrófono. Comprueba los permisos del navegador o escribe tu correo.'
      );
    }
  };

  const enviarOTPCorreoVoz = async (correoLimpio) => {
    const resp = await fetch(`${API_URL}/api/auth/login-voz`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        correo: correoLimpio,
        transcripcion: transcripcionVoz.trim(),
      }),
    });

    const data = await resp.json();

    if (!resp.ok) {
      reportarError(data.mensaje || 'No se pudo enviar el código de verificación por voz.');
      return;
    }

    const destinoCorreo = data.correo || correoLimpio;
    setSubpasoVoz('correo');
    setRetoVozActual(null);
    setRespuestaRetoVoz('');
    setEmailOTP(destinoCorreo);
    setCodigoIngresado('');
    setPasoOTP(2);
    reportarExito(
      data.mensaje || 'Te enviamos un código de verificación a tu correo.',
      `Código enviado a ${destinoCorreo}. Ábrelo con tu lector de pantalla o leer en voz alta e ingresa los 6 dígitos.`
    );
  };

  const solicitarRetoVozRotativo = async (correoLimpio, leerPregunta = true) => {
    const resp = await fetch(`${API_URL}/api/voz/reto`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ correo: correoLimpio }),
    });

    const data = await resp.json();

    if (!resp.ok || !data.ok) {
      return { error: data.mensaje || 'No se pudo consultar el reto de voz.' };
    }

    if (!data.tiene_retos || !data.reto) {
      return { sinRetos: true };
    }

    setRetoVozActual(data.reto);
    setRespuestaRetoVoz('');
    setSubpasoVoz('reto');
    setMensajeError('');
    setMensajeExito('Reto de seguridad por voz listo. Escucha la pregunta y dicta o escribe tu palabra clave.');
    if (leerPregunta) {
      hablarTexto(data.reto.texto_pregunta, true);
    }
    return { reto: data.reto };
  };

  const iniciarDictadoRespuestaReto = () => {
    setMensajeError('');

    const SpeechRec =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRec) {
      reportarError('Este navegador no soporta dictado por voz. Escribe tu palabra clave en el campo.');
      return;
    }

    detenerDictadoVoz();

    try {
      const rec = new SpeechRec();
      rec.lang = 'es-CO';
      rec.interimResults = false;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setEscuchandoRetoVoz(true);
        hablarTexto('Escuchando tu palabra clave.');
      };

      rec.onresult = (event) => {
        const dicho = (event.results?.[0]?.[0]?.transcript || '').trim();
        if (dicho) {
          setRespuestaRetoVoz(dicho);
          setMensajeExito(`Escuché: "${dicho}". Pulsa Validar palabra clave para continuar.`);
          hablarTexto(`Escuché ${dicho}`);
        }
      };

      rec.onerror = (event) => {
        setEscuchandoRetoVoz(false);
        if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
          reportarError('Permiso de micrófono denegado. Habilita el micrófono o escribe tu respuesta.');
        } else {
          reportarError('No se captó bien tu voz. Intenta hablar de nuevo o escribe la respuesta.');
        }
      };

      rec.onend = () => {
        setEscuchandoRetoVoz(false);
      };

      retoRecognitionRef.current = rec;
      rec.start();
    } catch (err) {
      console.error('Error al iniciar dictado de reto por voz:', err);
      setEscuchandoRetoVoz(false);
      reportarError('No se pudo activar el micrófono para el reto de voz.');
    }
  };

  const handleValidarRetoVoz = async (e) => {
    e.preventDefault();
    setMensajeError('');
    setMensajeExito('');

    const correoLimpio = correoVoz.trim().toLowerCase();
    if (!retoVozActual?.desafio_id || !respuestaRetoVoz.trim()) {
      reportarError('Dicta o escribe tu palabra clave antes de validar.');
      return;
    }

    setEnviando(true);
    try {
      const resp = await fetch(`${API_URL}/api/voz/validar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          correo: correoLimpio,
          desafio_id: retoVozActual.desafio_id,
          respuesta_voz: respuestaRetoVoz.trim(),
        }),
      });

      const data = await resp.json();

      if (!resp.ok || !data.valido) {
        reportarError(data.mensaje || 'La palabra clave no coincide. Intenta nuevamente.');
        return;
      }

      hablarTexto('Palabra clave verificada. Enviando código a tu correo.', true);
      await enviarOTPCorreoVoz(correoLimpio);
    } catch (error) {
      console.error('Error al validar reto de voz:', error);
      reportarError('No se pudo validar tu palabra clave con el servidor.');
    } finally {
      setEnviando(false);
    }
  };

  const handleGuardarPreguntasVoz = async (e) => {
    e.preventDefault();
    setMensajeError('');
    setMensajeExito('');

    const correoLimpio = correoVoz.trim().toLowerCase();
    if (!correoLimpio || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) {
      reportarError('Escribe o dicta primero el correo de tu cuenta.');
      return;
    }

    const preguntasListas = PREGUNTAS_RETO_VOZ
      .map((p) => ({
        clave_pregunta: p.clave_pregunta,
        texto_pregunta: p.texto_pregunta,
        respuesta: (respuestasConfigVoz[p.clave_pregunta] || '').trim(),
      }))
      .filter((item) => item.respuesta.length > 0);

    if (preguntasListas.length === 0) {
      reportarError('Completa al menos una palabra clave para guardar.');
      return;
    }

    setEnviando(true);
    try {
      const resp = await fetch(`${API_URL}/api/voz/preguntas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          correo: correoLimpio,
          preguntas: preguntasListas,
        }),
      });

      const data = await resp.json();

      if (!resp.ok || !data.ok) {
        reportarError(data.mensaje || 'No se pudieron guardar tus palabras clave.');
        return;
      }

      setRespuestasConfigVoz({
        mascota: '',
        fecha_nacimiento: '',
        segundo_apellido: '',
        ciudad_infancia: '',
      });
      hablarTexto('Palabras clave guardadas. Generando reto por voz.', true);
      await solicitarRetoVozRotativo(correoLimpio, true);
    } catch (error) {
      console.error('Error al guardar preguntas de voz:', error);
      reportarError('No se pudo guardar la configuración de palabras clave.');
    } finally {
      setEnviando(false);
    }
  };

  const handleSubmitVoz = async (e) => {
    e.preventDefault();
    setMensajeError('');
    setMensajeExito('');

    const correoLimpio = correoVoz.trim().toLowerCase();
    if (!correoLimpio || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) {
      reportarError('Escribe o dicta un correo válido para recibir tu código.');
      return;
    }

    detenerDictadoVoz();
    setEnviando(true);
    try {
      const estadoReto = await solicitarRetoVozRotativo(correoLimpio, true);
      if (estadoReto?.error) {
        reportarError(estadoReto.error);
        return;
      }
      if (estadoReto?.reto) {
        return;
      }
      // Si el usuario aún no tiene preguntas clave registradas, continúa con su flujo normal
      await enviarOTPCorreoVoz(correoLimpio);
    } catch (error) {
      console.error('Error en login por voz:', error);
      reportarError('No se pudo conectar con el servidor para iniciar el acceso por voz.');
    } finally {
      setEnviando(false);
    }
  };

  // ===== MODO CÓDIGO / OTP =====
  const generarCodigoOTP = () => {
    if (!emailOTP || !emailOTP.includes('@')) {
      reportarError('Correo inválido.');
      return;
    }
    reportarError('El envío real de códigos aún no está configurado. Ingresa con señas, visual, voz o correo y contraseña.');
  };

  const verificarOTP = async () => {
    setMensajeError('');
    setMensajeExito('');

    if (!/^\d{6}$/.test(codigoIngresado.trim())) {
      reportarError('Ingresa el código de 6 dígitos.');
      return;
    }

    setEnviando(true);
    try {
      const resp = await fetch(`${API_URL}/api/auth/verificar-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          correo: emailOTP,
          codigo: codigoIngresado.trim(),
        }),
      });

      const data = await resp.json();

      if (!resp.ok) {
        reportarError(data.mensaje || 'No se pudo verificar el código.');
        return;
      }

      const usuarioSesion = data.usuario || data.user || data.datos || {
        correo: emailOTP,
        rol: data.rol || data.role || null,
        ruta: data.ruta || null,
      };

      try {
        localStorage.setItem('duas_usuario', JSON.stringify(usuarioSesion));
        if (usuarioSesion?.rol) {
          localStorage.setItem('duas_rol', String(usuarioSesion.rol));
        }
        window.dispatchEvent(new Event('duas-auth-changed'));
      } catch (storageErr) {
        console.warn('No se pudo guardar sesión en localStorage:', storageErr);
      }

      const mensajeOk = data.mensaje || 'Código verificado correctamente.';
      setMensajeExito(mensajeOk);
      hablarTexto(`${mensajeOk} Ingresando a tu panel.`);
      const destino = data.ruta || data.redirectTo || '/';
      navigate(destino, { replace: true, state: { usuario: usuarioSesion } });
    } catch (error) {
      console.error('Error al verificar OTP:', error);
      reportarError('No se pudo conectar con el servidor.');
    } finally {
      setEnviando(false);
    }
  };

  // ===== MODO CLÁSICO =====
  const handleSubmitClasico = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      reportarError('Completa todos los campos.');
      return;
    }

    setMensajeError('');
    setMensajeExito('');
    setEnviando(true);

    try {
      const resp = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          correo: email,
          contrasena: password,
        }),
      });

      const data = await resp.json();

      if (!resp.ok) {
        reportarError(data.mensaje || 'Error al iniciar sesión.');
        return;
      }

      const destinoCorreo = data.correo || email.trim().toLowerCase();
      setEmailOTP(destinoCorreo);
      setCodigoIngresado('');
      setPasoOTP(2);
      reportarExito(
        data.mensaje || 'Te enviamos un código de verificación a tu correo.',
        `Revisa tu correo ${destinoCorreo} e ingresa el código de 6 dígitos.`
      );
    } catch (error) {
      console.error('Error en login clásico:', error);
      reportarError('No se pudo conectar con el servidor.');
    } finally {
      setEnviando(false);
    }
  };

  // ===== ESTILOS =====
  const isDark = modoOscuro;
  const textColor = isDark ? '#edf2f0' : '#1a1a1a';
  const textMuted = isDark ? '#a8b3b0' : '#555';
  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
  const cardBg = isDark ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.6)';
  const inputBg = isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)';

  return (
    <div style={{
      display: 'flex', minHeight: '100vh', background: isDark ? '#080c0a' : '#f0f2f5',
      color: textColor, alignItems: 'center', justifyContent: 'center', padding: '24px',
      fontFamily: 'var(--fuente, Inter, sans-serif)', position: 'relative', overflow: 'hidden'
    }}>

      <div style={{
        position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none',
        background: `radial-gradient(circle at 50% 50%, rgba(46, 154, 110, ${isDark ? 0.15 : 0.05}) 0%, transparent 60%)`
      }} />

      {/* Botón volver a bienvenida */}
      <button
        type="button"
        aria-label="Volver a la página principal"
        onClick={() => {
          detenerCamaraSenas();
          detenerDictadoVoz();
          navigate('/');
        }}
        style={{
          position: 'fixed', top: '24px', left: '24px', zIndex: 10,
          display: 'flex', alignItems: 'center', gap: '6px',
          background: 'var(--color-fondo-card)', border: `1px solid ${borderColor}`,
          borderRadius: '10px', color: textMuted, cursor: 'pointer',
          padding: '8px 14px', fontFamily: 'var(--fuente)', fontSize: '13px',
          transition: 'all 0.3s'
        }}
        onMouseEnter={(e) => { e.currentTarget.style.color = textColor; e.currentTarget.style.transform = 'translateX(-4px)'; }}
        onMouseLeave={(e) => { e.currentTarget.style.color = textMuted; e.currentTarget.style.transform = 'translateX(0)'; }}
      >
        <ArrowLeft size={16} /> Volver
      </button>

      {/* Contenedor principal */}
      <main style={{
        position: 'relative', zIndex: 1, width: '100%', maxWidth: '660px',
        background: cardBg, backdropFilter: 'blur(24px)', borderRadius: '24px',
        padding: '40px 36px', border: `1px solid ${borderColor}`,
        boxShadow: isDark ? '0 30px 80px rgba(0,0,0,0.6)' : '0 30px 80px rgba(0,0,0,0.1)',
        animation: 'fadeInUp 0.6s cubic-bezier(0.2, 0.9, 0.3, 1.2) forwards'
      }}>

        <div style={{ textAlign: 'center', marginBottom: '22px' }}>
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
            <ShieldCheck size={28} color="#2e9a6e" strokeWidth={2} />
            <h1 style={{ fontSize: '26px', fontWeight: 800, margin: 0, letterSpacing: '-1px', color: textColor }}>
              Acceso a DUAS+
            </h1>
          </div>
          <p style={{ color: textMuted, fontSize: '13px', margin: '0 0 10px 0' }}>
            Elige tu método. Nos adaptamos a ti.
          </p>
          <button
            type="button"
            aria-pressed={vozActiva}
            aria-label={vozActiva ? 'Desactivar lectura en voz alta' : 'Activar lectura en voz alta'}
            onClick={() => {
              const siguiente = !vozActiva;
              setVozActiva(siguiente);
              if (!siguiente && window.speechSynthesis) {
                window.speechSynthesis.cancel();
              } else if (siguiente) {
                hablarTexto('Lectura en voz alta activada.', true);
              }
            }}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '6px 12px', borderRadius: '999px',
              border: `1px solid ${vozActiva ? 'rgba(46, 154, 110, 0.45)' : borderColor}`,
              background: vozActiva ? 'rgba(46, 154, 110, 0.14)' : inputBg,
              color: vozActiva ? '#2e9a6e' : textMuted,
              fontSize: '12px', fontWeight: 600, cursor: 'pointer'
            }}
          >
            <Volume2 size={14} /> {vozActiva ? 'Voz guía activa' : 'Voz guía apagada'}
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Métodos de inicio de sesión"
          style={{
            display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px',
            marginBottom: '22px', background: inputBg,
            padding: '6px', borderRadius: '14px', border: `1px solid ${borderColor}`
          }}
        >
          {[
            { key: 'senas', label: 'Señas', icon: Hand },
            { key: 'visual', label: 'Visual', icon: Target },
            { key: 'voz', label: 'Voz', icon: Volume2 },
            { key: 'clasico', label: 'Clásico', icon: Keyboard },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={metodo === key}
              onClick={() => {
                setMetodo(key);
                setPasoOTP(1);
                setSubpasoVoz('correo');
                setRetoVozActual(null);
                setRespuestaRetoVoz('');
                setCodigoIngresado('');
                setMensajeError('');
                setMensajeExito('');
                if (key !== 'senas') detenerCamaraSenas();
                if (key !== 'voz') detenerDictadoVoz();
                hablarTexto(`Método ${label} seleccionado.`);
              }}
              style={{
                padding: '10px 4px', borderRadius: '10px', border: 'none',
                background: metodo === key ? '#2e9a6e' : 'transparent',
                color: metodo === key ? '#fff' : textMuted,
                fontWeight: 600, fontSize: '12px', cursor: 'pointer',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px',
                transition: 'all 0.3s'
              }}
            >
              <Icon size={16} /> {label}
            </button>
          ))}
        </div>

        {/* ===== MODO SEÑAS ===== */}
        {metodo === 'senas' && (
          pasoOTP === 1 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', animation: 'fadeIn 0.5s' }}>
              <div style={{ textAlign: 'center' }}>
                <h2 style={{ fontSize: '16px', fontWeight: 600, color: textColor, marginBottom: '4px' }}>
                  Autenticación por Lenguaje de Señas
                </h2>
                <p style={{ color: textMuted, fontSize: '13px', margin: 0 }}>
                  Ingresa tu correo y realiza tu <strong style={{ color: '#2e9a6e' }}>seña clave</strong> frente a la cámara.
                </p>
              </div>

              <input
                type="email"
                aria-label="Correo de tu cuenta para acceso por señas"
                value={correoSena}
                onChange={(e) => setCorreoSena(e.target.value)}
                placeholder="Correo de tu cuenta"
                style={{
                  width: '100%', padding: '12px 16px', borderRadius: '12px',
                  border: `1px solid ${borderColor}`, background: inputBg,
                  color: textColor, fontSize: '14px', outline: 'none', boxSizing: 'border-box'
                }}
              />

              <div style={{
                position: 'relative', width: '100%', aspectRatio: '4/3', maxHeight: '290px',
                borderRadius: '16px', overflow: 'hidden',
                border: `1px solid ${borderColor}`, background: '#0a0e0c',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    width: '100%', height: '100%', objectFit: 'cover',
                    transform: 'scaleX(-1)', display: camaraActiva ? 'block' : 'none'
                  }}
                />
                <canvas
                  ref={canvasRef}
                  width={640}
                  height={480}
                  style={{
                    position: 'absolute', inset: 0, width: '100%', height: '100%',
                    transform: 'scaleX(-1)', pointerEvents: 'none', display: camaraActiva ? 'block' : 'none'
                  }}
                />

                {!camaraActiva && (
                  <div style={{ textAlign: 'center', color: textMuted, padding: '24px' }}>
                    <CameraOff size={40} strokeWidth={1.5} style={{ opacity: 0.45, marginBottom: '8px' }} />
                    <p style={{ margin: 0, fontSize: '13px' }}>
                      {iaLista ? 'Cámara desactivada · IA lista' : 'Cargando modelo de señas...'}
                    </p>
                  </div>
                )}

                {camaraActiva && (
                  <div style={{
                    position: 'absolute', top: '10px', right: '10px',
                    background: 'rgba(10, 14, 12, 0.78)', border: '1px solid rgba(46, 154, 110, 0.45)',
                    borderRadius: '10px', padding: '6px 10px', fontSize: '12px', color: '#edf2f0',
                    display: 'flex', alignItems: 'center', gap: '6px'
                  }}>
                    <Sparkles size={14} color="#2e9a6e" />
                    <span>
                      Seña: <strong style={{ color: '#2e9a6e' }}>{senaDetectada || '—'}</strong>
                      {senaDetectada && confianzaSena > 0 ? ` (${confianzaSena}%)` : ''}
                    </span>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {!camaraActiva ? (
                  <button
                    type="button"
                    onClick={activarCamaraSenas}
                    disabled={!iaLista}
                    style={{
                      flex: 1, padding: '13px 16px', borderRadius: '12px', border: 'none',
                      background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)', color: '#fff',
                      fontSize: '14px', fontWeight: 700, cursor: iaLista ? 'pointer' : 'not-allowed',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                      opacity: iaLista ? 1 : 0.65
                    }}
                  >
                    <Camera size={18} /> Activar cámara
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={detenerCamaraSenas}
                      style={{
                        padding: '13px 16px', borderRadius: '12px',
                        border: `1px solid ${borderColor}`, background: 'transparent',
                        color: textMuted, fontSize: '13px', cursor: 'pointer'
                      }}
                    >
                      Apagar cámara
                    </button>
                    <button
                      type="button"
                      onClick={capturarYValidarSena}
                      disabled={enviando || analizandoSena}
                      style={{
                        flex: 1.5, padding: '13px 16px', borderRadius: '12px', border: 'none',
                        background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)', color: '#fff',
                        fontSize: '14px', fontWeight: 700,
                        cursor: enviando || analizandoSena ? 'wait' : 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                        opacity: enviando || analizandoSena ? 0.7 : 1
                      }}
                    >
                      <Hand size={18} />
                      {analizandoSena || enviando ? 'Validando seña...' : 'Validar seña y continuar'}
                    </button>
                  </>
                )}
              </div>

              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                padding: '8px 14px', background: inputBg, borderRadius: '10px',
                border: `1px solid ${borderColor}`, fontSize: '11px', color: textMuted
              }}>
                <Hand size={14} color="#2e9a6e" />
                <span>
                  Tu seña clave es única para tu cuenta · Clases cargadas: <strong>{clasesCargadas}</strong>
                </span>
              </div>
            </div>
          ) : (
            <div style={{ animation: 'fadeIn 0.5s' }}>
              <p style={{ color: textMuted, fontSize: '13px', marginBottom: '12px', textAlign: 'center' }}>
                Seña validada. Código enviado a: <strong style={{ color: textColor }}>{emailOTP}</strong>
              </p>
              <input
                ref={otpInputRef}
                type="text"
                inputMode="numeric"
                aria-label="Código de verificación de 6 dígitos"
                value={codigoIngresado}
                onChange={(e) => setCodigoIngresado(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                maxLength={6}
                style={{
                  width: '100%', padding: '16px', borderRadius: '12px',
                  border: `2px solid ${borderColor}`, background: inputBg, color: textColor,
                  fontSize: '22px', outline: 'none', boxSizing: 'border-box', marginBottom: '16px',
                  textAlign: 'center', letterSpacing: '8px', fontFamily: 'monospace', fontWeight: 700
                }}
              />
              <button
                type="button"
                onClick={verificarOTP}
                disabled={enviando}
                style={{
                  width: '100%', padding: '14px', borderRadius: '12px', border: 'none',
                  background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)', color: '#fff',
                  fontSize: '15px', fontWeight: 600, cursor: enviando ? 'wait' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  opacity: enviando ? 0.7 : 1
                }}
              >
                <KeyRound size={18} /> {enviando ? 'Verificando...' : 'Verificar y entrar'}
              </button>
              <button
                type="button"
                onClick={() => { setPasoOTP(1); setCodigoIngresado(''); setMensajeError(''); setMensajeExito(''); }}
                style={{
                  width: '100%', marginTop: '10px', padding: '10px', borderRadius: '10px',
                  background: 'transparent', border: `1px solid ${borderColor}`,
                  color: textMuted, fontSize: '12px', cursor: 'pointer'
                }}
              >
                Volver a señas
              </button>
            </div>
          )
        )}

        {/* ===== MODO VISUAL (PATRÓN TIPO CELULAR) ===== */}
        {metodo === 'visual' && (
          pasoOTP === 1 ? (
            <div style={{ animation: 'fadeIn 0.5s' }}>
              <div style={{
                padding: '12px 16px', background: inputBg, borderRadius: '12px',
                border: `1px solid ${borderColor}`, marginBottom: '12px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <Target size={16} color="#2e9a6e" />
                  <h2 style={{ fontSize: '15px', fontWeight: 600, margin: 0, color: textColor }}>
                    Patrón visual tipo contraseña
                  </h2>
                </div>
                <p style={{ color: textMuted, fontSize: '12px', margin: 0 }}>
                  Ingresa tu correo y conecta 3 puntos en orden. Toca un punto varias veces (1 a 3) para indicar los toques.
                </p>
              </div>

              <input
                type="email"
                aria-label="Correo de tu cuenta para acceso por patrón visual"
                value={correoVisual}
                onChange={(e) => setCorreoVisual(e.target.value)}
                placeholder="Correo de tu cuenta"
                style={{
                  width: '100%', padding: '12px 16px', borderRadius: '12px',
                  border: `1px solid ${borderColor}`, background: inputBg,
                  color: textColor, fontSize: '14px', outline: 'none',
                  boxSizing: 'border-box', marginBottom: '12px'
                }}
              />

              {/* Tablero tipo contraseña de celular */}
              <div style={{
                position: 'relative', width: '100%', aspectRatio: '16/10',
                borderRadius: '18px', overflow: 'hidden',
                border: `2px solid ${isDark ? 'rgba(52, 211, 153, 0.32)' : 'rgba(26, 122, 74, 0.35)'}`,
                background: 'radial-gradient(circle at 50% 45%, rgba(46, 154, 110, 0.22) 0%, rgba(10, 38, 24, 0.94) 100%)',
                boxShadow: 'inset 0 0 32px rgba(0, 0, 0, 0.5)'
              }}>
                <img
                  src="/contrasena-senas.png"
                  alt="Avatar haciendo la seña de contraseña"
                  style={{
                    position: 'absolute', inset: 0,
                    width: '100%', height: '100%',
                    objectFit: 'contain',
                    objectPosition: 'center',
                    userSelect: 'none',
                    pointerEvents: 'none',
                    padding: '10px',
                    opacity: 0.42
                  }}
                />

                {/* Líneas conectoras del patrón tipo celular */}
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  style={{
                    position: 'absolute', inset: 0,
                    width: '100%', height: '100%',
                    pointerEvents: 'none', zIndex: 1
                  }}
                >
                  {puntosSeleccionados.slice(1).map((p, idx) => {
                    const prev = PUNTOS_DISPONIBLES.find((pt) => pt.id === puntosSeleccionados[idx].id);
                    const curr = PUNTOS_DISPONIBLES.find((pt) => pt.id === p.id);
                    if (!prev || !curr) return null;
                    return (
                      <line
                        key={`${prev.id}-${curr.id}-${idx}`}
                        x1={prev.x}
                        y1={prev.y}
                        x2={curr.x}
                        y2={curr.y}
                        stroke="#34d399"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        opacity="0.9"
                      />
                    );
                  })}
                </svg>

                {PUNTOS_DISPONIBLES.map((punto) => {
                  const ordenIdx = puntosSeleccionados.findIndex((p) => p.id === punto.id);
                  const seleccionado = ordenIdx !== -1 ? puntosSeleccionados[ordenIdx] : null;
                  const toques = seleccionado ? seleccionado.toques : 0;
                  const bloqueado = puntosSeleccionados.length >= 3 && !seleccionado;

                  return (
                    <button
                      key={punto.id}
                      type="button"
                      aria-label={`Punto ${punto.id}${toques > 0 ? `, orden ${ordenIdx + 1}, ${toques} toques` : ', sin toques'}`}
                      onClick={() => registrarToque(punto.id)}
                      disabled={bloqueado}
                      style={{
                        position: 'absolute',
                        left: `${punto.x}%`, top: `${punto.y}%`,
                        transform: 'translate(-50%, -50%)',
                        zIndex: 2,
                        width: '54px', height: '54px', borderRadius: '50%',
                        background: seleccionado ? 'rgba(24, 121, 78, 0.92)' : 'rgba(10, 14, 12, 0.72)',
                        border: `3px solid ${seleccionado ? '#6ee7b7' : 'rgba(255,255,255,0.65)'}`,
                        cursor: bloqueado ? 'not-allowed' : 'pointer',
                        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                        color: '#fff', fontSize: '13px', fontWeight: 800, lineHeight: 1.1,
                        transition: 'all 0.2s',
                        boxShadow: seleccionado ? '0 0 24px rgba(52,211,153,0.75)' : '0 4px 14px rgba(0,0,0,0.55)',
                        opacity: bloqueado ? 0.35 : 1,
                        backdropFilter: 'blur(6px)'
                      }}
                    >
                      <span>{punto.id}</span>
                      {toques > 0 && (
                        <span style={{ fontSize: '10px', color: '#a7f3d0', fontWeight: 700 }}>
                          #{ordenIdx + 1} · ×{toques}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', marginTop: '14px', flexWrap: 'wrap' }}>
                {[0, 1, 2].map((i) => {
                  const p = puntosSeleccionados[i];
                  return (
                    <div key={i} style={{
                      display: 'flex', alignItems: 'center', gap: '6px',
                      padding: '6px 12px', borderRadius: '10px',
                      background: p ? 'rgba(46,154,110,0.15)' : inputBg,
                      border: `1.5px solid ${p ? '#2e9a6e' : borderColor}`,
                      fontSize: '12px', color: p ? '#2e9a6e' : textMuted, fontWeight: 600
                    }}>
                      <MousePointerClick size={14} />
                      {p ? `Paso ${i + 1}: Punto ${p.id} × ${p.toques}` : `Paso ${i + 1}: vacío`}
                    </div>
                  );
                })}
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
                <button
                  type="button"
                  onClick={() => setPuntosSeleccionados([])}
                  style={{
                    flex: 1, padding: '11px', borderRadius: '10px',
                    background: inputBg, border: `1px solid ${borderColor}`,
                    color: textColor, fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px'
                  }}
                >
                  <RefreshCw size={12} /> Reiniciar
                </button>
                <button
                  type="button"
                  onClick={confirmarPatron}
                  disabled={puntosSeleccionados.length < 3 || enviando}
                  style={{
                    flex: 1.4, padding: '11px', borderRadius: '10px', border: 'none',
                    background: puntosSeleccionados.length >= 3
                      ? 'linear-gradient(145deg, #1a7a4a, #2e9a6e)'
                      : (isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'),
                    color: puntosSeleccionados.length >= 3 ? '#fff' : textMuted,
                    fontSize: '13px', fontWeight: 700,
                    cursor: (puntosSeleccionados.length < 3 || enviando) ? 'not-allowed' : 'pointer',
                    opacity: (puntosSeleccionados.length < 3 || enviando) ? 0.65 : 1
                  }}
                >
                  {enviando ? 'Validando patrón...' : 'Validar patrón y continuar'}
                </button>
              </div>
            </div>
          ) : (
            <div style={{ animation: 'fadeIn 0.5s' }}>
              <p style={{ color: textMuted, fontSize: '13px', marginBottom: '12px', textAlign: 'center' }}>
                Patrón validado. Código enviado a: <strong style={{ color: textColor }}>{emailOTP}</strong>
              </p>
              <input
                ref={otpInputRef}
                type="text"
                inputMode="numeric"
                aria-label="Código de verificación de 6 dígitos"
                value={codigoIngresado}
                onChange={(e) => setCodigoIngresado(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                maxLength={6}
                style={{
                  width: '100%', padding: '16px', borderRadius: '12px',
                  border: `2px solid ${borderColor}`, background: inputBg, color: textColor,
                  fontSize: '22px', outline: 'none', boxSizing: 'border-box', marginBottom: '16px',
                  textAlign: 'center', letterSpacing: '8px', fontFamily: 'monospace', fontWeight: 700
                }}
              />
              <button
                type="button"
                onClick={verificarOTP}
                disabled={enviando}
                style={{
                  width: '100%', padding: '14px', borderRadius: '12px', border: 'none',
                  background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)', color: '#fff',
                  fontSize: '15px', fontWeight: 600, cursor: enviando ? 'wait' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  opacity: enviando ? 0.7 : 1
                }}
              >
                <KeyRound size={18} /> {enviando ? 'Verificando...' : 'Verificar y entrar'}
              </button>
              <button
                type="button"
                onClick={() => { setPasoOTP(1); setCodigoIngresado(''); setMensajeError(''); setMensajeExito(''); }}
                style={{
                  width: '100%', marginTop: '10px', padding: '10px', borderRadius: '10px',
                  background: 'transparent', border: `1px solid ${borderColor}`,
                  color: textMuted, fontSize: '12px', cursor: 'pointer'
                }}
              >
                Volver a patrón visual
              </button>
            </div>
          )
        )}

        {/* ===== MODO VOZ ===== */}
        {metodo === 'voz' && (
          pasoOTP === 1 ? (
            subpasoVoz === 'correo' ? (
              <form onSubmit={handleSubmitVoz} style={{ display: 'flex', flexDirection: 'column', gap: '14px', animation: 'fadeIn 0.5s' }}>
                <div style={{
                  padding: '12px 16px', background: inputBg, borderRadius: '12px',
                  border: `1px solid ${borderColor}`
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Volume2 size={16} color="#2e9a6e" />
                      <h2 style={{ fontSize: '15px', fontWeight: 600, margin: 0, color: textColor }}>
                        Acceso asistido por voz y palabras clave rotativas
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        detenerDictadoVoz();
                        setMensajeError('');
                        setMensajeExito('');
                        setSubpasoVoz('configurar');
                        hablarTexto('Configuración de palabras clave de voz.', true);
                      }}
                      style={{
                        background: 'transparent', border: `1px solid ${borderColor}`,
                        borderRadius: '8px', padding: '4px 10px', color: '#2e9a6e',
                        fontSize: '11px', fontWeight: 700, cursor: 'pointer'
                      }}
                    >
                      Configurar palabras clave
                    </button>
                  </div>
                  <p style={{ color: textMuted, fontSize: '12px', margin: 0 }}>
                    Escribe o dicta tu correo. Si tienes palabras clave configuradas, te pediremos por voz una diferente cada vez y luego enviaremos tu código al correo.
                  </p>
                </div>

                <input
                  type="email"
                  aria-label="Correo de tu cuenta para acceso por voz"
                  value={correoVoz}
                  onChange={(e) => setCorreoVoz(e.target.value)}
                  placeholder="Correo de tu cuenta"
                  style={{
                    width: '100%', padding: '13px 16px', borderRadius: '12px',
                    border: `1px solid ${borderColor}`, background: inputBg,
                    color: textColor, fontSize: '14px', outline: 'none', boxSizing: 'border-box'
                  }}
                />

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={escuchandoVoz ? detenerDictadoVoz : iniciarDictadoCorreo}
                    style={{
                      flex: 1, padding: '12px 14px', borderRadius: '12px',
                      border: `1px solid ${escuchandoVoz ? '#2e9a6e' : borderColor}`,
                      background: escuchandoVoz ? 'rgba(46,154,110,0.14)' : inputBg,
                      color: textColor, fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px'
                    }}
                  >
                    <Mic size={16} color={escuchandoVoz ? '#e74c3c' : '#2e9a6e'} />
                    {escuchandoVoz ? 'Detener dictado' : 'Dictar correo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => hablarTexto(
                      `Método de acceso por voz. ${correoVoz ? `Correo actual: ${correoVoz}.` : 'Aún no has escrito un correo.'} Pulsa continuar para responder tu palabra clave por voz y recibir tu código.`,
                      true
                    )}
                    style={{
                      flex: 1, padding: '12px 14px', borderRadius: '12px',
                      border: `1px solid ${borderColor}`, background: inputBg,
                      color: textColor, fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px'
                    }}
                  >
                    <Volume2 size={16} color="#2e9a6e" /> Escuchar instrucciones
                  </button>
                </div>

                {escuchandoVoz && (
                  <p style={{ margin: 0, color: '#2e9a6e', fontSize: '12px', fontWeight: 600 }}>
                    Escuchando... di tu correo diciendo &ldquo;arroba&rdquo; y &ldquo;punto&rdquo;.
                  </p>
                )}

                {transcripcionVoz && (
                  <p style={{ margin: 0, color: textMuted, fontSize: '12px' }}>
                    Escuchado: <strong style={{ color: textColor }}>{transcripcionVoz}</strong>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={enviando}
                  style={{
                    padding: '15px', borderRadius: '14px', border: 'none',
                    background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)', color: '#fff',
                    fontSize: '15px', fontWeight: 700, cursor: enviando ? 'wait' : 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                    boxShadow: '0 8px 32px rgba(46,154,110,0.3)',
                    opacity: enviando ? 0.7 : 1
                  }}
                >
                  <Mail size={18} /> {enviando ? 'Consultando acceso...' : 'Continuar con voz'}
                </button>
              </form>
            ) : subpasoVoz === 'reto' ? (
              <form onSubmit={handleValidarRetoVoz} style={{ display: 'flex', flexDirection: 'column', gap: '14px', animation: 'fadeIn 0.5s' }}>
                <div style={{
                  padding: '14px 16px', background: inputBg, borderRadius: '12px',
                  border: `1px solid ${borderColor}`
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <Volume2 size={16} color="#2e9a6e" />
                    <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: textColor }}>
                      Reto rotativo por voz
                    </h2>
                  </div>
                  <p style={{ margin: '0 0 6px 0', fontSize: '15px', fontWeight: 700, color: '#2e9a6e' }}>
                    {retoVozActual?.texto_pregunta || 'Cargando pregunta...'}
                  </p>
                  <p style={{ color: textMuted, fontSize: '12px', margin: 0 }}>
                    Cuenta: <strong style={{ color: textColor }}>{correoVoz}</strong>. Responde solo con tu dato personal.
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => hablarTexto(retoVozActual?.texto_pregunta || '', true)}
                    style={{
                      flex: 1, padding: '11px 14px', borderRadius: '12px',
                      border: `1px solid ${borderColor}`, background: inputBg,
                      color: textColor, fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px'
                    }}
                  >
                    <Volume2 size={16} color="#2e9a6e" /> Leer pregunta
                  </button>
                  <button
                    type="button"
                    onClick={escuchandoRetoVoz ? detenerDictadoVoz : iniciarDictadoRespuestaReto}
                    style={{
                      flex: 1, padding: '11px 14px', borderRadius: '12px',
                      border: `1px solid ${escuchandoRetoVoz ? '#2e9a6e' : borderColor}`,
                      background: escuchandoRetoVoz ? 'rgba(46,154,110,0.14)' : inputBg,
                      color: textColor, fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px'
                    }}
                  >
                    <Mic size={16} color={escuchandoRetoVoz ? '#e74c3c' : '#2e9a6e'} />
                    {escuchandoRetoVoz ? 'Detener micrófono' : 'Hablar respuesta'}
                  </button>
                </div>

                <input
                  type="text"
                  aria-label="Respuesta dictada o escrita para el reto por voz"
                  value={respuestaRetoVoz}
                  onChange={(e) => setRespuestaRetoVoz(e.target.value)}
                  placeholder="Dicta o escribe tu palabra clave"
                  style={{
                    width: '100%', padding: '13px 16px', borderRadius: '12px',
                    border: `1px solid ${borderColor}`, background: inputBg,
                    color: textColor, fontSize: '14px', outline: 'none', boxSizing: 'border-box'
                  }}
                />

                <button
                  type="submit"
                  disabled={enviando}
                  style={{
                    padding: '15px', borderRadius: '14px', border: 'none',
                    background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)', color: '#fff',
                    fontSize: '15px', fontWeight: 700, cursor: enviando ? 'wait' : 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                    opacity: enviando ? 0.7 : 1
                  }}
                >
                  <KeyRound size={18} /> {enviando ? 'Validando palabra clave...' : 'Validar palabra clave y enviar código'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    detenerDictadoVoz();
                    setSubpasoVoz('correo');
                    setRetoVozActual(null);
                    setRespuestaRetoVoz('');
                    setMensajeError('');
                    setMensajeExito('');
                  }}
                  style={{
                    padding: '10px', borderRadius: '10px', background: 'transparent',
                    border: `1px solid ${borderColor}`, color: textMuted, fontSize: '12px', cursor: 'pointer'
                  }}
                >
                  Cambiar correo
                </button>
              </form>
            ) : (
              <form onSubmit={handleGuardarPreguntasVoz} style={{ display: 'flex', flexDirection: 'column', gap: '12px', animation: 'fadeIn 0.5s' }}>
                <div style={{
                  padding: '12px 16px', background: inputBg, borderRadius: '12px',
                  border: `1px solid ${borderColor}`
                }}>
                  <h2 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 4px 0', color: textColor }}>
                    Configurar palabras clave rotativas
                  </h2>
                  <p style={{ color: textMuted, fontSize: '12px', margin: 0 }}>
                    Registra al menos dos datos que solo tú sepas. En cada ingreso se pedirá una pregunta distinta a la anterior.
                  </p>
                </div>

                <input
                  type="email"
                  aria-label="Correo de la cuenta para configurar palabras clave"
                  value={correoVoz}
                  onChange={(e) => setCorreoVoz(e.target.value)}
                  placeholder="Correo de tu cuenta"
                  style={{
                    width: '100%', padding: '12px 16px', borderRadius: '12px',
                    border: `1px solid ${borderColor}`, background: inputBg,
                    color: textColor, fontSize: '14px', outline: 'none', boxSizing: 'border-box'
                  }}
                />

                {PREGUNTAS_RETO_VOZ.map((item) => (
                  <div key={item.clave_pregunta} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label htmlFor={`reto-voz-${item.clave_pregunta}`} style={{ fontSize: '12px', fontWeight: 600, color: textColor }}>
                      {item.texto_pregunta}
                    </label>
                    <input
                      id={`reto-voz-${item.clave_pregunta}`}
                      type="text"
                      value={respuestasConfigVoz[item.clave_pregunta]}
                      onChange={(e) =>
                        setRespuestasConfigVoz((prev) => ({
                          ...prev,
                          [item.clave_pregunta]: e.target.value,
                        }))
                      }
                      placeholder="Tu palabra o dato secreto"
                      style={{
                        width: '100%', padding: '11px 14px', borderRadius: '10px',
                        border: `1px solid ${borderColor}`, background: inputBg,
                        color: textColor, fontSize: '13px', outline: 'none', boxSizing: 'border-box'
                      }}
                    />
                  </div>
                ))}

                <button
                  type="submit"
                  disabled={enviando}
                  style={{
                    padding: '14px', borderRadius: '12px', border: 'none',
                    background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)', color: '#fff',
                    fontSize: '14px', fontWeight: 700, cursor: enviando ? 'wait' : 'pointer',
                    opacity: enviando ? 0.7 : 1
                  }}
                >
                  {enviando ? 'Guardando palabras clave...' : 'Guardar palabras clave'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSubpasoVoz('correo');
                    setMensajeError('');
                    setMensajeExito('');
                  }}
                  style={{
                    padding: '10px', borderRadius: '10px', background: 'transparent',
                    border: `1px solid ${borderColor}`, color: textMuted, fontSize: '12px', cursor: 'pointer'
                  }}
                >
                  Volver al acceso por voz
                </button>
              </form>
            )
          ) : (
            <div style={{ animation: 'fadeIn 0.5s' }}>
              <p style={{ color: textMuted, fontSize: '13px', marginBottom: '12px', textAlign: 'center' }}>
                Código enviado a: <strong style={{ color: textColor }}>{emailOTP}</strong>
              </p>
              <input
                ref={otpInputRef}
                type="text"
                inputMode="numeric"
                aria-label="Código de verificación de 6 dígitos"
                value={codigoIngresado}
                onChange={(e) => setCodigoIngresado(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                maxLength={6}
                style={{
                  width: '100%', padding: '16px', borderRadius: '12px',
                  border: `2px solid ${borderColor}`, background: inputBg, color: textColor,
                  fontSize: '22px', outline: 'none', boxSizing: 'border-box', marginBottom: '16px',
                  textAlign: 'center', letterSpacing: '8px', fontFamily: 'monospace', fontWeight: 700
                }}
              />
              <button
                type="button"
                onClick={verificarOTP}
                disabled={enviando}
                style={{
                  width: '100%', padding: '14px', borderRadius: '12px', border: 'none',
                  background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)', color: '#fff',
                  fontSize: '15px', fontWeight: 600, cursor: enviando ? 'wait' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  opacity: enviando ? 0.7 : 1
                }}
              >
                <KeyRound size={18} /> {enviando ? 'Verificando...' : 'Verificar y entrar'}
              </button>
              <button
                type="button"
                onClick={() => { setPasoOTP(1); setSubpasoVoz('correo'); setCodigoIngresado(''); setMensajeError(''); setMensajeExito(''); }}
                style={{
                  width: '100%', marginTop: '10px', padding: '10px', borderRadius: '10px',
                  background: 'transparent', border: `1px solid ${borderColor}`,
                  color: textMuted, fontSize: '12px', cursor: 'pointer'
                }}
              >
                Cambiar correo
              </button>
            </div>
          )
        )}

        {/* ===== MODO CÓDIGO ===== */}
        {metodo === 'codigo' && (
          <div style={{ animation: 'fadeIn 0.5s' }}>
            <div style={{ padding: '12px 16px', background: inputBg, borderRadius: '12px', border: `1px solid ${borderColor}`, marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                <Mail size={16} color="#2e9a6e" />
                <h2 style={{ fontSize: '15px', fontWeight: 600, margin: 0, color: textColor }}>Acceso con código por correo</h2>
              </div>
              <p style={{ color: textMuted, fontSize: '12px', margin: 0 }}>Te enviamos un código de 6 dígitos.</p>
            </div>

            {pasoOTP === 1 ? (
              <>
                <input
                  type="email" value={emailOTP} onChange={(e) => setEmailOTP(e.target.value)}
                  placeholder="ejemplo@sena.edu.co"
                  style={{
                    width: '100%', padding: '14px 16px', borderRadius: '12px',
                    border: `1px solid ${borderColor}`, background: inputBg, color: textColor,
                    fontSize: '15px', outline: 'none', boxSizing: 'border-box', marginBottom: '16px'
                  }}
                />
                <button type="button" onClick={generarCodigoOTP} style={{
                  width: '100%', padding: '14px', borderRadius: '12px', border: 'none',
                  background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)', color: '#fff',
                  fontSize: '15px', fontWeight: 600, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px'
                }}>
                  <Mail size={18} /> Enviar código
                </button>
              </>
            ) : (
              <>
                <div style={{ padding: '12px', borderRadius: '10px', background: 'rgba(46,154,110,0.1)', border: '1px dashed rgba(46,154,110,0.4)', marginBottom: '16px', textAlign: 'center' }}>
                  <p style={{ fontSize: '11px', color: textMuted, margin: 0 }}>DEMO: Tu código es</p>
                  <p style={{ fontSize: '22px', fontWeight: 800, color: '#2e9a6e', margin: 0, letterSpacing: '4px', fontFamily: 'monospace' }}>{codigoGenerado}</p>
                </div>
                <input
                  ref={otpInputRef}
                  type="text"
                  inputMode="numeric"
                  aria-label="Código de verificación de 6 dígitos"
                  value={codigoIngresado}
                  onChange={(e) => setCodigoIngresado(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000" maxLength={6}
                  style={{
                    width: '100%', padding: '16px', borderRadius: '12px',
                    border: `2px solid ${borderColor}`, background: inputBg, color: textColor,
                    fontSize: '22px', outline: 'none', boxSizing: 'border-box', marginBottom: '16px',
                    textAlign: 'center', letterSpacing: '8px', fontFamily: 'monospace', fontWeight: 700
                  }}
                />
                <button type="button" onClick={verificarOTP} disabled={enviando} style={{
                  width: '100%', padding: '14px', borderRadius: '12px', border: 'none',
                  background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)', color: '#fff',
                  fontSize: '15px', fontWeight: 600, cursor: enviando ? 'wait' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  opacity: enviando ? 0.7 : 1
                }}>
                  <KeyRound size={18} /> {enviando ? 'Verificando...' : 'Verificar y entrar'}
                </button>
              </>
            )}
          </div>
        )}

        {/* ===== MODO CLÁSICO ===== */}
        {metodo === 'clasico' && (
          pasoOTP === 1 ? (
            <form onSubmit={handleSubmitClasico} style={{ display: 'flex', flexDirection: 'column', gap: '14px', animation: 'fadeIn 0.5s' }}>
              <input
                type="email"
                aria-label="Correo electrónico"
                value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="Correo"
                style={{ width: '100%', padding: '13px 16px', borderRadius: '12px', border: `1px solid ${borderColor}`, background: inputBg, color: textColor, fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
              />
              <div style={{ position: 'relative' }}>
                <input
                  type={mostrarContraseña ? 'text' : 'password'}
                  aria-label="Contraseña"
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="Contraseña"
                  style={{ width: '100%', padding: '13px 16px', borderRadius: '12px', border: `1px solid ${borderColor}`, background: inputBg, color: textColor, fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
                />
                <button
                  type="button"
                  aria-label={mostrarContraseña ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  onClick={() => setMostrarContraseña(!mostrarContraseña)}
                  style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: textMuted, cursor: 'pointer' }}
                >
                  {mostrarContraseña ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <p style={{ margin: '0', color: textMuted, fontSize: '12px' }}>
                La plataforma abrirá el perfil asignado a tu cuenta y te pedirá un código de verificación.
              </p>
              <button type="submit" disabled={enviando} style={{
                padding: '15px', borderRadius: '14px', border: 'none',
                background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)', color: '#fff',
                fontSize: '15px', fontWeight: 700, cursor: enviando ? 'wait' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                boxShadow: '0 8px 32px rgba(46,154,110,0.3)',
                opacity: enviando ? 0.7 : 1
              }}>
                {enviando ? 'Enviando código...' : 'Ingresar'} <ArrowRight size={18} />
              </button>
            </form>
          ) : (
            <div style={{ animation: 'fadeIn 0.5s' }}>
              <p style={{ color: textMuted, fontSize: '13px', marginBottom: '12px', textAlign: 'center' }}>
                Código enviado a: <strong style={{ color: textColor }}>{emailOTP}</strong>
              </p>
              <input
                ref={otpInputRef}
                type="text"
                inputMode="numeric"
                aria-label="Código de verificación de 6 dígitos"
                value={codigoIngresado}
                onChange={(e) => setCodigoIngresado(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                maxLength={6}
                style={{
                  width: '100%', padding: '16px', borderRadius: '12px',
                  border: `2px solid ${borderColor}`, background: inputBg, color: textColor,
                  fontSize: '22px', outline: 'none', boxSizing: 'border-box', marginBottom: '16px',
                  textAlign: 'center', letterSpacing: '8px', fontFamily: 'monospace', fontWeight: 700
                }}
              />
              <button
                type="button"
                onClick={verificarOTP}
                disabled={enviando}
                style={{
                  width: '100%', padding: '14px', borderRadius: '12px', border: 'none',
                  background: 'linear-gradient(145deg, #1a7a4a, #2e9a6e)', color: '#fff',
                  fontSize: '15px', fontWeight: 600, cursor: enviando ? 'wait' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  opacity: enviando ? 0.7 : 1
                }}
              >
                <KeyRound size={18} /> {enviando ? 'Verificando...' : 'Verificar y entrar'}
              </button>
              <button
                type="button"
                onClick={() => { setPasoOTP(1); setCodigoIngresado(''); setMensajeError(''); setMensajeExito(''); }}
                style={{
                  width: '100%', marginTop: '10px', padding: '10px', borderRadius: '10px',
                  background: 'transparent', border: `1px solid ${borderColor}`,
                  color: textMuted, fontSize: '12px', cursor: 'pointer'
                }}
              >
                Cambiar correo
              </button>
            </div>
          )
        )}

        {/* Mensajes */}
        {mensajeError && (
          <div
            role="alert"
            aria-live="assertive"
            style={{
              marginTop: '16px', display: 'flex', alignItems: 'center', gap: '10px',
              padding: '12px 16px', background: 'rgba(231,76,60,0.1)',
              border: '2px solid rgba(231,76,60,0.3)', borderRadius: '12px',
              color: '#e74c3c', fontSize: '13px', fontWeight: 500, animation: 'shake 0.5s'
            }}
          >
            <AlertCircle size={18} /> {mensajeError}
          </div>
        )}

        {mensajeExito && (
          <div
            role="status"
            aria-live="polite"
            style={{
              marginTop: '16px', display: 'flex', alignItems: 'center', gap: '10px',
              padding: '12px 16px', background: 'rgba(46,154,110,0.1)',
              border: '2px solid rgba(46,154,110,0.3)', borderRadius: '12px',
              color: '#2e9a6e', fontSize: '13px', fontWeight: 600, animation: 'fadeIn 0.5s'
            }}
          >
            <Check size={18} /> {mensajeExito}
          </div>
        )}

        <div style={{
          marginTop: '22px', paddingTop: '14px', borderTop: `1px solid ${borderColor}`,
          display: 'flex', justifyContent: 'center', gap: '14px', flexWrap: 'wrap'
        }}>
          <span style={{ color: textMuted, fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldCheck size={14} /> Multimodal y seguro
          </span>
        </div>

      </main>

      <style>{`
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(30px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-8px); }
          75% { transform: translateX(8px); }
        }
      `}</style>
    </div>
  );
}

export default Login;