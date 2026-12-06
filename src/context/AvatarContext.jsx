import { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';

const AvatarContext = createContext();

const CATALOGO_VIDEOS = {
  'hola como estas': '/videos/hola-como-estas.mp4',
  hola: '/videos/hola.mp4',
  gracias: '/videos/gracias.mp4',
  si: '/videos/si.mp4',
  no: '/videos/no.mp4',
  ayuda: '/videos/ayuda.mp4',
  'buenos dias': '/videos/buenos-dias.mp4',
  'buenas tardes': '/videos/buenas-tardes.mp4',
  'buenas noches': '/videos/buenas-noches.mp4',
};

function limpiarTexto(texto) {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function construirPasosSenas(texto) {
  const limpio = limpiarTexto(texto);
  if (!limpio) return [];

  if (CATALOGO_VIDEOS[limpio]) {
    return [
      {
        etiqueta: texto.trim().toUpperCase(),
        tipo: 'frase',
        video: CATALOGO_VIDEOS[limpio],
        duracionMs: 1800,
      },
    ];
  }

  const palabras = limpio.split(' ').filter(Boolean);
  const pasos = [];

  for (const palabra of palabras) {
    if (CATALOGO_VIDEOS[palabra]) {
      pasos.push({
        etiqueta: palabra.toUpperCase(),
        tipo: 'palabra',
        video: CATALOGO_VIDEOS[palabra],
        duracionMs: 1400,
      });
    } else {
      for (const letra of palabra) {
        pasos.push({
          etiqueta: letra.toUpperCase(),
          tipo: 'letra',
          video: `/videos/letras/${letra}.mp4`,
          duracionMs: 750,
        });
      }
    }
  }

  return pasos;
}

export function AvatarProvider({ children }) {
  const [activo, setActivo] = useState(false);
  const [textoActual, setTextoActual] = useState('');
  const [videoActual, setVideoActual] = useState(null);
  const [reproduciendo, setReproduciendo] = useState(false);
  const [pausado, setPausado] = useState(false);
  const [velocidad, setVelocidad] = useState(1);
  const [secuencia, setSecuencia] = useState([]);
  const [indicePaso, setIndicePaso] = useState(-1);
  const [version, setVersion] = useState(0);

  const timerRef = useRef(null);

  const limpiarTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const detener = useCallback(() => {
    limpiarTimer();
    setReproduciendo(false);
    setPausado(false);
    setVideoActual(null);
    setTextoActual('');
    setSecuencia([]);
    setIndicePaso(-1);
  }, [limpiarTimer]);

  const toggleActivo = useCallback(() => {
    setActivo((prev) => {
      const siguiente = !prev;
      if (!siguiente) {
        detener();
      }
      return siguiente;
    });
  }, [detener]);

  const aplicarPaso = useCallback((pasos, idx) => {
    if (!pasos[idx]) {
      detener();
      return;
    }
    const paso = pasos[idx];
    setIndicePaso(idx);
    setTextoActual(paso.etiqueta);
    setVideoActual(paso.video);
    setReproduciendo(true);
    setPausado(false);
    setVersion((v) => v + 1);
  }, [detener]);

  const reproducirTexto = useCallback((texto) => {
    if (!texto || !texto.trim() || !activo) return;

    const pasos = construirPasosSenas(texto);
    if (!pasos.length) return;

    limpiarTimer();
    setSecuencia(pasos);
    aplicarPaso(pasos, 0);
  }, [activo, aplicarPaso, limpiarTimer]);

  const avanzarPaso = useCallback(() => {
    if (!reproduciendo || pausado) return;
    const siguienteIdx = indicePaso + 1;
    if (siguienteIdx < secuencia.length) {
      aplicarPaso(secuencia, siguienteIdx);
    } else {
      detener();
    }
  }, [aplicarPaso, detener, indicePaso, pausado, reproduciendo, secuencia]);

  useEffect(() => {
    limpiarTimer();
    if (!reproduciendo || pausado || indicePaso < 0 || !secuencia[indicePaso]) return;

    const duracionBase = secuencia[indicePaso].duracionMs || 1100;
    const duracionAjustada = Math.max(300, Math.round(duracionBase / (velocidad || 1)));

    timerRef.current = setTimeout(() => {
      avanzarPaso();
    }, duracionAjustada);

    return () => limpiarTimer();
  }, [avanzarPaso, indicePaso, limpiarTimer, pausado, reproduciendo, secuencia, velocidad]);

  useEffect(() => () => limpiarTimer(), [limpiarTimer]);

  const value = {
    activo,
    toggleActivo,
    textoActual,
    videoActual,
    reproduciendo,
    pausado,
    setPausado,
    velocidad,
    setVelocidad,
    secuencia,
    indicePaso,
    version,
    reproducirTexto,
    avanzarPaso,
    detener,
  };

  return (
    <AvatarContext.Provider value={value}>
      {children}
    </AvatarContext.Provider>
  );
}

export const useAvatar = () => {
  const context = useContext(AvatarContext);
  if (!context) throw new Error('useAvatar debe usarse dentro de AvatarProvider');
  return context;
};