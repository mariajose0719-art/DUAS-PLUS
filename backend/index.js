require('dotenv').config();

const express = require('express');
const cors = require('cors');
const session = require('express-session');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || 'http://127.0.0.1:5173';
const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const otpStore = new Map();
const OTP_TTL_MS = 5 * 60 * 1000;

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

function generarCodigoOTP() {
  return crypto.randomInt(100000, 999999).toString();
}

function formatearCodigoParaLector(codigo) {
  return String(codigo || '').split('').join(' ');
}

function construirMensajeOTP({ nombres, codigo, metodoTexto = 'acceso' }) {
  const codigoHablado = formatearCodigoParaLector(codigo);
  return {
    subject: `Código DUAS+: ${codigoHablado}`,
    text: [
      `Código de verificación DUAS+: ${codigoHablado}.`,
      `Hola ${nombres}, tu código para ${metodoTexto} es: ${codigoHablado}.`,
      `Vence en 5 minutos. Si tú no solicitaste este ingreso, ignora este correo.`,
    ].join('\n'),
  };
}

function normalizarPatronVisual(patron) {
  if (typeof patron === 'string') {
    const limpio = patron.trim();
    return limpio || '';
  }
  if (!Array.isArray(patron)) return '';
  return patron
    .map((item) => {
      const id = Number(item?.id);
      const toques = Number(item?.toques);
      if (!Number.isInteger(id) || id < 1 || !Number.isInteger(toques) || toques < 1 || toques > 3) {
        return null;
      }
      return `${id}x${toques}`;
    })
    .filter(Boolean)
    .join('-');
}

function normalizarRespuestaVoz(texto) {
  if (typeof texto !== 'string') return '';
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hashearRespuestaVoz(respuestaNormalizada) {
  return crypto
    .createHmac('sha256', sessionSecret)
    .update(respuestaNormalizada)
    .digest('hex');
}

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'duas_plus_dev_v1',
  waitForConnections: true,
  connectionLimit: 5,
  charset: 'utf8mb4',
});

async function resolverUsuarioVoz({ req, usuarioIdInput, correoInput }) {
  if (req.session?.usuario?.id_usuario) {
    const [rows] = await pool.execute(
      `SELECT id_usuario, nombres, apellidos, correo, estado
       FROM usuarios
       WHERE id_usuario = ?
       LIMIT 1`,
      [Number(req.session.usuario.id_usuario)]
    );
    return rows[0] || null;
  }

  const usuarioId = Number(usuarioIdInput);
  if (Number.isInteger(usuarioId) && usuarioId >= 1) {
    const [rows] = await pool.execute(
      `SELECT id_usuario, nombres, apellidos, correo, estado
       FROM usuarios
       WHERE id_usuario = ?
       LIMIT 1`,
      [usuarioId]
    );
    return rows[0] || null;
  }

  const correo = typeof correoInput === 'string' ? correoInput.trim().toLowerCase() : '';
  if (correo) {
    const [rows] = await pool.execute(
      `SELECT id_usuario, nombres, apellidos, correo, estado
       FROM usuarios
       WHERE correo = ?
       LIMIT 1`,
      [correo]
    );
    return rows[0] || null;
  }

  return null;
}

app.use(cors({ origin: FRONTEND_ORIGIN, credentials: true }));
app.use(express.json({ limit: '20kb' }));
app.use(session({
  name: 'duas.sid',
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    maxAge: 8 * 60 * 60 * 1000,
  },
}));

app.get('/api/estado', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ mensaje: 'Servidor y base de datos conectados.', estado: 'ok', base_datos: true });
  } catch (error) {
    console.error('No fue posible conectar con MariaDB:', error.code || error.message);
    res.status(503).json({ mensaje: 'El servidor está activo, pero no logra conectar con la base de datos.', estado: 'error', base_datos: false });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const correo = typeof req.body?.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';
  const contrasena = typeof req.body?.contrasena === 'string' ? req.body.contrasena : '';

  if (!correo || !contrasena || contrasena.length > 200) {
    return res.status(400).json({ mensaje: 'Escribe tu correo y contraseña.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT u.id_usuario, u.nombres, u.apellidos, u.correo, u.contrasena_hash, u.estado, r.codigo AS rol
       FROM usuarios AS u
       INNER JOIN roles AS r ON r.id_rol = u.id_rol
       WHERE u.correo = ?
       LIMIT 1`,
      [correo]
    );

    const usuario = rows[0];
    const contrasenaValida = usuario && await bcrypt.compare(contrasena, usuario.contrasena_hash);
    if (!contrasenaValida || usuario.estado !== 'activo') {
      return res.status(401).json({ mensaje: 'Correo o contraseña incorrectos, o cuenta inactiva.' });
    }

    const rutasPorRol = {
      administrador: '/administrador',
      instructor: '/instructor',
      aprendiz: '/aprendiz',
    };
    const ruta = rutasPorRol[usuario.rol];
    if (!ruta) return res.status(403).json({ mensaje: 'El rol de esta cuenta no tiene acceso a la plataforma.' });

    const codigo = generarCodigoOTP();
    otpStore.set(usuario.correo, {
      codigo,
      expiraEn: Date.now() + OTP_TTL_MS,
      usuario: {
        id_usuario: usuario.id_usuario,
        nombres: usuario.nombres,
        apellidos: usuario.apellidos,
        correo: usuario.correo,
        rol: usuario.rol,
      },
      ruta,
    });

    const mensajeCorreo = construirMensajeOTP({
      nombres: usuario.nombres,
      codigo,
      metodoTexto: 'acceso clásico',
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: usuario.correo,
      subject: mensajeCorreo.subject,
      text: mensajeCorreo.text,
    });

    return res.json({
      requiereOTP: true,
      correo: usuario.correo,
      mensaje: 'Te enviamos un código de verificación a tu correo.',
    });
  } catch (error) {
    console.error('Error al consultar el inicio de sesión o enviar OTP:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo procesar el inicio de sesión o enviar el código.' });
  }
});

app.post('/api/auth/login-sena', async (req, res) => {
  const correo = typeof req.body?.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';
  const senaDetectada = typeof req.body?.senaDetectada === 'string'
    ? req.body.senaDetectada.trim().toUpperCase()
    : '';

  if (!correo || !senaDetectada) {
    return res.status(400).json({ mensaje: 'Escribe tu correo y realiza tu seña clave frente a la cámara.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT u.id_usuario, u.nombres, u.apellidos, u.correo, u.estado, u.sena_clave, r.codigo AS rol
       FROM usuarios AS u
       INNER JOIN roles AS r ON r.id_rol = u.id_rol
       WHERE u.correo = ?
       LIMIT 1`,
      [correo]
    );

    const usuario = rows[0];
    if (!usuario || usuario.estado !== 'activo') {
      return res.status(401).json({ mensaje: 'Correo no encontrado o cuenta inactiva.' });
    }

    if (!usuario.sena_clave) {
      return res.status(400).json({
        mensaje: 'Esta cuenta aún no tiene una seña clave configurada. Entra por Clásico para registrarla.',
      });
    }

    if (usuario.sena_clave !== senaDetectada) {
      return res.status(401).json({
        mensaje: 'La seña detectada no coincide con la seña registrada para este usuario.',
      });
    }

    const rutasPorRol = {
      administrador: '/administrador',
      instructor: '/instructor',
      aprendiz: '/aprendiz',
    };
    const ruta = rutasPorRol[usuario.rol];
    if (!ruta) {
      return res.status(403).json({ mensaje: 'El rol de esta cuenta no tiene acceso a la plataforma.' });
    }

    const codigo = generarCodigoOTP();
    otpStore.set(usuario.correo, {
      codigo,
      expiraEn: Date.now() + OTP_TTL_MS,
      usuario: {
        id_usuario: usuario.id_usuario,
        nombres: usuario.nombres,
        apellidos: usuario.apellidos,
        correo: usuario.correo,
        rol: usuario.rol,
      },
      ruta,
    });

    const mensajeCorreo = construirMensajeOTP({
      nombres: usuario.nombres,
      codigo,
      metodoTexto: `acceso por señas (${senaDetectada})`,
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: usuario.correo,
      subject: mensajeCorreo.subject,
      text: mensajeCorreo.text,
    });

    return res.json({
      requiereOTP: true,
      correo: usuario.correo,
      mensaje: 'Seña validada. Te enviamos un código de verificación a tu correo.',
    });
  } catch (error) {
    console.error('Error en login por señas:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo validar el acceso por lenguaje de señas.' });
  }
});

app.post('/api/auth/login-visual', async (req, res) => {
  const correo = typeof req.body?.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';
  const patronNormalizado = normalizarPatronVisual(req.body?.patron);

  if (!correo || !patronNormalizado) {
    return res.status(400).json({ mensaje: 'Escribe tu correo y selecciona un patrón visual válido.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT u.id_usuario, u.nombres, u.apellidos, u.correo, u.estado, u.patron_visual, r.codigo AS rol
       FROM usuarios AS u
       INNER JOIN roles AS r ON r.id_rol = u.id_rol
       WHERE u.correo = ?
       LIMIT 1`,
      [correo]
    );

    const usuario = rows[0];
    if (!usuario || usuario.estado !== 'activo') {
      return res.status(401).json({ mensaje: 'Correo no encontrado o cuenta inactiva.' });
    }

    if (!usuario.patron_visual) {
      return res.status(400).json({
        mensaje: 'Esta cuenta aún no tiene un patrón visual registrado. Entra por Clásico o Señas para configurarlo.',
      });
    }

    if (usuario.patron_visual !== patronNormalizado) {
      return res.status(401).json({
        mensaje: 'El patrón visual no coincide con el registrado para este usuario.',
      });
    }

    const rutasPorRol = {
      administrador: '/administrador',
      instructor: '/instructor',
      aprendiz: '/aprendiz',
    };
    const ruta = rutasPorRol[usuario.rol];
    if (!ruta) {
      return res.status(403).json({ mensaje: 'El rol de esta cuenta no tiene acceso a la plataforma.' });
    }

    const codigo = generarCodigoOTP();
    otpStore.set(usuario.correo, {
      codigo,
      expiraEn: Date.now() + OTP_TTL_MS,
      usuario: {
        id_usuario: usuario.id_usuario,
        nombres: usuario.nombres,
        apellidos: usuario.apellidos,
        correo: usuario.correo,
        rol: usuario.rol,
      },
      ruta,
    });

    const mensajeCorreo = construirMensajeOTP({
      nombres: usuario.nombres,
      codigo,
      metodoTexto: 'acceso visual',
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: usuario.correo,
      subject: mensajeCorreo.subject,
      text: mensajeCorreo.text,
    });

    return res.json({
      requiereOTP: true,
      correo: usuario.correo,
      mensaje: 'Patrón visual validado. Te enviamos un código de verificación a tu correo.',
    });
  } catch (error) {
    console.error('Error en login visual:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo validar el acceso con patrón visual.' });
  }
});

app.post('/api/auth/login-voz', async (req, res) => {
  const correo = typeof req.body?.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';

  if (!correo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    return res.status(400).json({ mensaje: 'Escribe o dicta un correo válido.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT u.id_usuario, u.nombres, u.apellidos, u.correo, u.estado, r.codigo AS rol
       FROM usuarios AS u
       INNER JOIN roles AS r ON r.id_rol = u.id_rol
       WHERE u.correo = ?
       LIMIT 1`,
      [correo]
    );

    const usuario = rows[0];
    if (!usuario || usuario.estado !== 'activo') {
      return res.status(401).json({ mensaje: 'Correo no encontrado o cuenta inactiva.' });
    }

    const rutasPorRol = {
      administrador: '/administrador',
      instructor: '/instructor',
      aprendiz: '/aprendiz',
    };
    const ruta = rutasPorRol[usuario.rol];
    if (!ruta) {
      return res.status(403).json({ mensaje: 'El rol de esta cuenta no tiene acceso a la plataforma.' });
    }

    const codigo = generarCodigoOTP();
    otpStore.set(usuario.correo, {
      codigo,
      expiraEn: Date.now() + OTP_TTL_MS,
      usuario: {
        id_usuario: usuario.id_usuario,
        nombres: usuario.nombres,
        apellidos: usuario.apellidos,
        correo: usuario.correo,
        rol: usuario.rol,
      },
      ruta,
    });

    const mensajeCorreo = construirMensajeOTP({
      nombres: usuario.nombres,
      codigo,
      metodoTexto: 'acceso asistido por voz',
    });

    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: usuario.correo,
      subject: mensajeCorreo.subject,
      text: mensajeCorreo.text,
    });

    return res.json({
      requiereOTP: true,
      correo: usuario.correo,
      mensaje: 'Te enviamos un código de verificación a tu correo para escucharlo con lector de pantalla.',
    });
  } catch (error) {
    console.error('Error en login por voz:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo enviar el código de verificación por voz.' });
  }
});

// =========================================================================
// MÓDULO NUEVO: RETOS ROTATIVOS POR VOZ (usuario_preguntas_voz)
// =========================================================================

app.get('/api/voz/preguntas', async (req, res) => {
  try {
    const usuario = await resolverUsuarioVoz({
      req,
      usuarioIdInput: req.query?.usuario_id,
      correoInput: req.query?.correo,
    });

    if (!usuario || usuario.estado !== 'activo') {
      return res.status(404).json({ ok: false, mensaje: 'Usuario no encontrado o cuenta inactiva.' });
    }

    const [preguntas] = await pool.execute(
      `SELECT id, clave_pregunta, texto_pregunta, veces_usada, ultimo_uso, actualizado_en
       FROM usuario_preguntas_voz
       WHERE usuario_id = ?
       ORDER BY id ASC`,
      [usuario.id_usuario]
    );

    return res.json({
      ok: true,
      usuario_id: usuario.id_usuario,
      preguntas,
    });
  } catch (error) {
    console.error('Error en GET /api/voz/preguntas:', error.code || error.message);
    return res.status(503).json({ ok: false, mensaje: 'No se pudieron consultar las preguntas de voz.' });
  }
});

app.post('/api/voz/preguntas', async (req, res) => {
  const preguntasInput = Array.isArray(req.body?.preguntas) ? req.body.preguntas : [];

  try {
    const usuario = await resolverUsuarioVoz({
      req,
      usuarioIdInput: req.body?.usuario_id,
      correoInput: req.body?.correo,
    });

    if (!usuario || usuario.estado !== 'activo') {
      return res.status(404).json({ ok: false, mensaje: 'Usuario no encontrado o cuenta inactiva.' });
    }

    if (preguntasInput.length === 0) {
      return res.status(400).json({
        ok: false,
        mensaje: 'Debes enviar al menos una pregunta clave con su respuesta.',
      });
    }

    const guardadas = [];

    for (const item of preguntasInput) {
      const clavePregunta = typeof item?.clave_pregunta === 'string'
        ? item.clave_pregunta.trim().toLowerCase().slice(0, 50)
        : '';
      const textoPregunta = typeof item?.texto_pregunta === 'string'
        ? item.texto_pregunta.trim().slice(0, 255)
        : '';
      const respuestaLimpia = normalizarRespuestaVoz(item?.respuesta);

      if (!clavePregunta || !textoPregunta || !respuestaLimpia) {
        return res.status(400).json({
          ok: false,
          mensaje: `Completa la clave, el texto de la pregunta y una respuesta válida para "${clavePregunta || 'pregunta'}".`,
        });
      }

      const respuestaHash = hashearRespuestaVoz(respuestaLimpia);

      const [existente] = await pool.execute(
        `SELECT id
         FROM usuario_preguntas_voz
         WHERE usuario_id = ? AND clave_pregunta = ?
         LIMIT 1`,
        [usuario.id_usuario, clavePregunta]
      );

      if (existente.length > 0) {
        await pool.execute(
          `UPDATE usuario_preguntas_voz
           SET texto_pregunta = ?, respuesta_hash = ?, actualizado_en = CURRENT_TIMESTAMP
           WHERE id = ? AND usuario_id = ?`,
          [textoPregunta, respuestaHash, existente[0].id, usuario.id_usuario]
        );
        guardadas.push({ id: existente[0].id, clave_pregunta: clavePregunta, texto_pregunta: textoPregunta });
      } else {
        const [insertado] = await pool.execute(
          `INSERT INTO usuario_preguntas_voz
             (usuario_id, clave_pregunta, texto_pregunta, respuesta_hash)
           VALUES (?, ?, ?, ?)`,
          [usuario.id_usuario, clavePregunta, textoPregunta, respuestaHash]
        );
        guardadas.push({ id: insertado.insertId, clave_pregunta: clavePregunta, texto_pregunta: textoPregunta });
      }
    }

    return res.status(201).json({
      ok: true,
      mensaje: 'Preguntas clave de voz guardadas correctamente.',
      usuario_id: usuario.id_usuario,
      preguntas: guardadas,
    });
  } catch (error) {
    console.error('Error en POST /api/voz/preguntas:', error.code || error.message);
    return res.status(503).json({ ok: false, mensaje: 'No se pudieron guardar las preguntas de voz.' });
  }
});

app.post('/api/voz/reto', async (req, res) => {
  try {
    const usuario = await resolverUsuarioVoz({
      req,
      usuarioIdInput: req.body?.usuario_id,
      correoInput: req.body?.correo,
    });

    if (!usuario || usuario.estado !== 'activo') {
      return res.status(404).json({ ok: false, mensaje: 'Usuario no encontrado o cuenta inactiva.' });
    }

    const [todas] = await pool.execute(
      `SELECT id, clave_pregunta, texto_pregunta, ultimo_uso
       FROM usuario_preguntas_voz
       WHERE usuario_id = ?
       ORDER BY (ultimo_uso IS NULL) DESC, ultimo_uso ASC, id ASC`,
      [usuario.id_usuario]
    );

    if (todas.length === 0) {
      return res.json({
        ok: true,
        tiene_retos: false,
        reto: null,
        mensaje: 'Este usuario aún no tiene preguntas clave de voz configuradas.',
      });
    }

    let candidatos = todas;

    if (todas.length > 1) {
      const [ultimaUsada] = await pool.execute(
        `SELECT id
         FROM usuario_preguntas_voz
         WHERE usuario_id = ? AND ultimo_uso IS NOT NULL
         ORDER BY ultimo_uso DESC, id DESC
         LIMIT 1`,
        [usuario.id_usuario]
      );

      if (ultimaUsada.length > 0) {
        const sinUltima = todas.filter((fila) => fila.id !== ultimaUsada[0].id);
        if (sinUltima.length > 0) {
          candidatos = sinUltima;
        }
      }
    }

    const elegido = candidatos[Math.floor(Math.random() * candidatos.length)];

    await pool.execute(
      `UPDATE usuario_preguntas_voz
       SET ultimo_uso = CURRENT_TIMESTAMP, veces_usada = veces_usada + 1
       WHERE id = ? AND usuario_id = ?`,
      [elegido.id, usuario.id_usuario]
    );

    return res.json({
      ok: true,
      tiene_retos: true,
      usuario_id: usuario.id_usuario,
      reto: {
        desafio_id: elegido.id,
        clave_pregunta: elegido.clave_pregunta,
        texto_pregunta: elegido.texto_pregunta,
      },
    });
  } catch (error) {
    console.error('Error en POST /api/voz/reto:', error.code || error.message);
    return res.status(503).json({ ok: false, mensaje: 'No se pudo generar el reto por voz.' });
  }
});

app.post('/api/voz/validar', async (req, res) => {
  const desafioId = Number(req.body?.desafio_id);
  const respuestaVoz = typeof req.body?.respuesta_voz === 'string' ? req.body.respuesta_voz : '';

  if (!Number.isInteger(desafioId) || desafioId < 1 || !respuestaVoz.trim()) {
    return res.status(400).json({
      ok: false,
      valido: false,
      mensaje: 'Indica el reto y pronuncia o escribe tu respuesta clave.',
    });
  }

  try {
    const usuario = await resolverUsuarioVoz({
      req,
      usuarioIdInput: req.body?.usuario_id,
      correoInput: req.body?.correo,
    });

    if (!usuario || usuario.estado !== 'activo') {
      return res.status(404).json({ ok: false, valido: false, mensaje: 'Usuario no encontrado o cuenta inactiva.' });
    }

    const [filas] = await pool.execute(
      `SELECT id, respuesta_hash
       FROM usuario_preguntas_voz
       WHERE id = ? AND usuario_id = ?
       LIMIT 1`,
      [desafioId, usuario.id_usuario]
    );

    if (filas.length === 0) {
      return res.status(404).json({ ok: false, valido: false, mensaje: 'El reto de voz no corresponde a este usuario.' });
    }

    const respuestaLimpia = normalizarRespuestaVoz(respuestaVoz);
    if (!respuestaLimpia) {
      return res.status(400).json({
        ok: false,
        valido: false,
        mensaje: 'No se detectó una palabra o respuesta válida. Inténtalo de nuevo.',
      });
    }

    const hashIntento = hashearRespuestaVoz(respuestaLimpia);
    const hashGuardado = String(filas[0].respuesta_hash || '');

    const bufIntento = Buffer.from(hashIntento, 'utf8');
    const bufGuardado = Buffer.from(hashGuardado, 'utf8');
    const coincide = bufIntento.length === bufGuardado.length && crypto.timingSafeEqual(bufIntento, bufGuardado);

    if (!coincide) {
      return res.status(401).json({
        ok: false,
        valido: false,
        mensaje: 'La respuesta dictada no coincide con tu palabra clave registrada.',
      });
    }

    return res.json({
      ok: true,
      valido: true,
      mensaje: 'Respuesta clave por voz verificada correctamente.',
    });
  } catch (error) {
    console.error('Error en POST /api/voz/validar:', error.code || error.message);
    return res.status(503).json({ ok: false, valido: false, mensaje: 'No se pudo validar la respuesta por voz.' });
  }
});

app.post('/api/auth/verificar-otp', (req, res) => {
  const correo = typeof req.body?.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';
  const codigo = typeof req.body?.codigo === 'string' ? req.body.codigo.trim() : '';

  if (!correo || !/^\d{6}$/.test(codigo)) {
    return res.status(400).json({ mensaje: 'Ingresa un correo válido y el código de 6 dígitos.' });
  }

  const entrada = otpStore.get(correo);
  if (!entrada || Date.now() > entrada.expiraEn) {
    otpStore.delete(correo);
    return res.status(401).json({ mensaje: 'El código expiró o no existe. Inicia sesión de nuevo.' });
  }

  if (entrada.codigo !== codigo) {
    return res.status(401).json({ mensaje: 'El código ingresado es incorrecto.' });
  }

  otpStore.delete(correo);

  req.session.regenerate((error) => {
    if (error) {
      console.error('No fue posible iniciar sesión:', error.message);
      return res.status(500).json({ mensaje: 'No fue posible iniciar sesión. Inténtalo de nuevo.' });
    }

    req.session.usuario = entrada.usuario;
    req.session.save((saveError) => {
      if (saveError) {
        console.error('No fue posible guardar la sesión:', saveError.message);
        return res.status(500).json({ mensaje: 'No fue posible iniciar sesión. Inténtalo de nuevo.' });
      }
      return res.json({
        mensaje: 'Código verificado. Ingreso correcto.',
        usuario: req.session.usuario,
        ruta: entrada.ruta,
      });
    });
  });
});

app.get('/api/auth/me', (req, res) => {
  if (!req.session.usuario) return res.status(401).json({ mensaje: 'No hay una sesión iniciada.' });
  res.json({ usuario: req.session.usuario });
});

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy((error) => {
    if (error) return res.status(500).json({ mensaje: 'No se pudo cerrar la sesión.' });
    res.clearCookie('duas.sid', { httpOnly: true, sameSite: 'lax', secure: false });
    return res.json({ mensaje: 'Sesión cerrada.' });
  });
});

function requireAdmin(req, res, next) {
  if (req.session.usuario?.rol !== 'administrador') {
    return res.status(403).json({ mensaje: 'Necesitas una sesión de administrador.' });
  }
  return next();
}

function requireRole(rol) {
  return (req, res, next) => {
    if (req.session.usuario?.rol !== rol) return res.status(403).json({ mensaje: 'Tu cuenta no tiene permiso para esta acción.' });
    return next();
  };
}
const requireInstructor = requireRole('instructor');
const requireAprendiz = requireRole('aprendiz');

async function asegurarTablaObservaciones() {
  await pool.query(`CREATE TABLE IF NOT EXISTS observaciones_usuarios (
    id_observacion BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT UNSIGNED NOT NULL,
    id_administrador INT UNSIGNED NOT NULL,
    observacion TEXT NOT NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_observaciones_usuario (id_usuario, creado_en)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

async function asegurarTablaPreguntasVoz() {
  await pool.query(`CREATE TABLE IF NOT EXISTS usuario_preguntas_voz (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT UNSIGNED NOT NULL,
    clave_pregunta VARCHAR(50) NOT NULL,
    texto_pregunta VARCHAR(255) NOT NULL,
    respuesta_hash VARCHAR(255) NOT NULL,
    veces_usada INT UNSIGNED NOT NULL DEFAULT 0,
    ultimo_uso DATETIME NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_usuario_ultimo_uso (usuario_id, ultimo_uso),
    CONSTRAINT fk_voz_usuario
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id_usuario)
      ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

app.get('/api/perfil', async (req, res) => {
  const usuario = req.session.usuario;
  if (!usuario) return res.status(401).json({ mensaje: 'Inicia sesión para ver tu perfil.' });
  try {
    const [[perfil]] = await pool.execute(
      `SELECT u.id_usuario, u.tipo_documento, u.numero_documento, u.nombres, u.apellidos,
              u.correo, u.telefono, u.estado, u.sena_clave, r.codigo AS rol,
              GROUP_CONCAT(DISTINCT f.codigo ORDER BY f.codigo SEPARATOR ', ') AS fichas,
              GROUP_CONCAT(DISTINCT p.nombre ORDER BY p.nombre SEPARATOR ', ') AS programas,
              pa.preset_visual_dua
       FROM usuarios u INNER JOIN roles r ON r.id_rol = u.id_rol
       LEFT JOIN inscripciones i ON i.id_usuario_aprendiz = u.id_usuario AND i.estado = 'activa'
       LEFT JOIN fichas f ON f.id_ficha = i.id_ficha
       LEFT JOIN programas p ON p.id_programa = f.id_programa
       LEFT JOIN preferencias_accesibilidad pa ON pa.id_usuario_aprendiz = u.id_usuario
       WHERE u.id_usuario = ?
       GROUP BY u.id_usuario, u.tipo_documento, u.numero_documento, u.nombres, u.apellidos,
                u.correo, u.telefono, u.estado, u.sena_clave, r.codigo, pa.preset_visual_dua`,
      [usuario.id_usuario]
    );
    if (!perfil) return res.status(404).json({ mensaje: 'No se encontró tu perfil.' });
    return res.json({ perfil });
  } catch (error) {
    console.error('Error al consultar perfil:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo cargar tu perfil.' });
  }
});

app.patch('/api/perfil/sena-clave', async (req, res) => {
  const usuarioSesion = req.session.usuario;
  if (!usuarioSesion) {
    return res.status(401).json({ mensaje: 'Inicia sesión para configurar tu seña clave.' });
  }

  const senaClave = typeof req.body?.sena_clave === 'string'
    ? req.body.sena_clave.trim().toUpperCase()
    : '';

  if (!senaClave || senaClave.length > 20 || !/^[A-Z0-9_-]+$/.test(senaClave)) {
    return res.status(400).json({ mensaje: 'Indica una seña/letra válida (letras, números, _ o -, máx. 20 caracteres).' });
  }

  try {
    const [result] = await pool.execute(
      'UPDATE usuarios SET sena_clave = ? WHERE id_usuario = ?',
      [senaClave, usuarioSesion.id_usuario]
    );

    if (!result.affectedRows) {
      return res.status(404).json({ mensaje: 'No se encontró tu cuenta.' });
    }

    return res.json({
      mensaje: `Tu seña clave (${senaClave}) quedó guardada en tu cuenta.`,
      sena_clave: senaClave,
    });
  } catch (error) {
    console.error('Error al guardar seña clave:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo guardar tu seña clave.' });
  }
});

app.patch('/api/perfil/patron-visual', async (req, res) => {
  const usuarioSesion = req.session.usuario;
  if (!usuarioSesion) {
    return res.status(401).json({ mensaje: 'Inicia sesión para configurar tu patrón visual.' });
  }

  const patronNormalizado = normalizarPatronVisual(req.body?.patron);
  if (!patronNormalizado || patronNormalizado.length > 120) {
    return res.status(400).json({ mensaje: 'Selecciona un patrón visual válido de al menos 3 puntos.' });
  }

  try {
    const [result] = await pool.execute(
      'UPDATE usuarios SET patron_visual = ? WHERE id_usuario = ?',
      [patronNormalizado, usuarioSesion.id_usuario]
    );

    if (!result.affectedRows) {
      return res.status(404).json({ mensaje: 'No se encontró tu cuenta.' });
    }

    return res.json({
      mensaje: 'Tu patrón visual quedó guardado en tu cuenta.',
      patron_visual: patronNormalizado,
    });
  } catch (error) {
    console.error('Error al guardar patrón visual:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo guardar tu patrón visual.' });
  }
});

app.get('/api/regionales', requireAdmin, async (_req, res) => {
  try {
    const [regionales] = await pool.query(
      `SELECT id_regional, codigo, nombre, departamento, municipio, activa
       FROM regionales
       ORDER BY activa DESC, nombre ASC`
    );
    return res.json({ regionales });
  } catch (error) {
    console.error('Error al consultar regionales:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar las regionales.' });
  }
});

app.post('/api/regionales', requireAdmin, async (req, res) => {
  const codigo = typeof req.body?.codigo === 'string' ? req.body.codigo.trim() : '';
  const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
  const departamento = typeof req.body?.departamento === 'string' ? req.body.departamento.trim() : '';
  const municipio = typeof req.body?.municipio === 'string' ? req.body.municipio.trim() : '';

  if (!codigo || !nombre || !departamento || codigo.length > 20 || nombre.length > 120 || departamento.length > 80 || municipio.length > 80) {
    return res.status(400).json({ mensaje: 'Completa código, nombre y departamento con una longitud válida.' });
  }

  try {
    const [result] = await pool.execute(
      `INSERT INTO regionales (codigo, nombre, departamento, municipio)
       VALUES (?, ?, ?, ?)`,
      [codigo, nombre, departamento, municipio || null]
    );
    return res.status(201).json({
      regional: { id_regional: result.insertId, codigo, nombre, departamento, municipio: municipio || null, activa: 1 },
      mensaje: 'Regional creada.',
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensaje: 'Ya existe una regional con ese código.' });
    console.error('Error al crear regional:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo guardar la regional.' });
  }
});

app.get('/api/programas', requireAdmin, async (_req, res) => {
  try {
    const [programas] = await pool.query(
      `SELECT p.id_programa, p.id_regional, p.codigo, p.nombre, p.tipo_oferta,
              p.modalidad, p.duracion_horas, p.descripcion, p.activo,
              p.creado_en, r.nombre AS regional,
              COUNT(DISTINCT CASE WHEN i.estado = 'activa' THEN i.id_usuario_aprendiz END) AS aprendices
       FROM programas AS p
       INNER JOIN regionales AS r ON r.id_regional = p.id_regional
       LEFT JOIN fichas AS f ON f.id_programa = p.id_programa
       LEFT JOIN inscripciones AS i ON i.id_ficha = f.id_ficha
       GROUP BY p.id_programa, p.id_regional, p.codigo, p.nombre, p.tipo_oferta,
                p.modalidad, p.duracion_horas, p.descripcion, p.activo, p.creado_en, r.nombre
       ORDER BY p.creado_en DESC, p.id_programa DESC`
    );
    return res.json({ programas });
  } catch (error) {
    console.error('Error al consultar programas:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar los programas.' });
  }
});

app.post('/api/programas', requireAdmin, async (req, res) => {
  const codigo = typeof req.body?.codigo === 'string' ? req.body.codigo.trim() : '';
  const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
  const idRegional = Number(req.body?.id_regional);
  const tipoOferta = req.body?.tipo_oferta;
  const modalidad = req.body?.modalidad;
  const duracionHoras = req.body?.duracion_horas === '' || req.body?.duracion_horas == null
    ? null
    : Number(req.body.duracion_horas);
  const descripcion = typeof req.body?.descripcion === 'string' ? req.body.descripcion.trim() : '';
  const activo = req.body?.activo === false || req.body?.activo === 0 ? 0 : 1;
  const tiposPermitidos = ['tecnico', 'tecnologia', 'curso_corto'];
  const modalidadesPermitidas = ['presencial', 'virtual', 'mixta'];

  if (!codigo || codigo.length > 30 || !nombre || nombre.length > 150 || !Number.isInteger(idRegional) || idRegional < 1 ||
      !tiposPermitidos.includes(tipoOferta) || !modalidadesPermitidas.includes(modalidad) ||
      (duracionHoras !== null && (!Number.isInteger(duracionHoras) || duracionHoras < 1 || duracionHoras > 65535))) {
    return res.status(400).json({ mensaje: 'Revisa código, nombre, regional, tipo, modalidad y duración del programa.' });
  }

  try {
    const [result] = await pool.execute(
      `INSERT INTO programas (id_regional, codigo, nombre, tipo_oferta, modalidad, duracion_horas, descripcion, activo)
       SELECT id_regional, ?, ?, ?, ?, ?, ?, ?
       FROM regionales
       WHERE id_regional = ? AND activa = 1`,
      [codigo, nombre, tipoOferta, modalidad, duracionHoras, descripcion || null, activo, idRegional]
    );
    if (result.affectedRows === 0) return res.status(400).json({ mensaje: 'Selecciona una regional activa.' });
    return res.status(201).json({ mensaje: 'Programa creado.', id_programa: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensaje: 'Ya existe un programa con ese código.' });
    console.error('Error al crear programa:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo guardar el programa.' });
  }
});

app.patch('/api/programas/:id/estado', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const activo = req.body?.activo === true || req.body?.activo === 1 ? 1 : 0;
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ mensaje: 'Identificador de programa inválido.' });

  try {
    const [result] = await pool.execute(
      'UPDATE programas SET activo = ? WHERE id_programa = ?',
      [activo, id]
    );
    if (!result.affectedRows) return res.status(404).json({ mensaje: 'No se encontró el programa.' });
    return res.json({ mensaje: activo ? 'Programa activado.' : 'Programa desactivado.' });
  } catch (error) {
    console.error('Error al actualizar estado del programa:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo actualizar el programa.' });
  }
});

app.get('/api/fichas', requireAdmin, async (_req, res) => {
  try {
    const [[fichas], [programas], [columnasEnum], [instructores]] = await Promise.all([
      pool.query(
        `SELECT f.id_ficha, f.id_programa, f.codigo, f.jornada, f.fecha_inicio,
                f.fecha_fin, f.estado, p.nombre AS programa,
                COUNT(DISTINCT CASE WHEN i.estado = 'activa' THEN i.id_inscripcion END) AS aprendices,
                GROUP_CONCAT(DISTINCT CASE WHEN fi.activo = 1 THEN CONCAT(ui.nombres, ' ', ui.apellidos) END ORDER BY ui.apellidos SEPARATOR ', ') AS instructores_asignados,
                GROUP_CONCAT(DISTINCT CASE WHEN fi.activo = 1 THEN ui.id_usuario END) AS id_instructores
         FROM fichas AS f
         INNER JOIN programas AS p ON p.id_programa = f.id_programa
         LEFT JOIN inscripciones AS i ON i.id_ficha = f.id_ficha
         LEFT JOIN ficha_instructores AS fi ON fi.id_ficha = f.id_ficha
         LEFT JOIN usuarios AS ui ON ui.id_usuario = fi.id_usuario_instructor
         GROUP BY f.id_ficha, f.id_programa, f.codigo, f.jornada,
                  f.fecha_inicio, f.fecha_fin, f.estado, p.nombre
         ORDER BY f.fecha_inicio DESC, f.id_ficha DESC`
      ),
      pool.query('SELECT id_programa, codigo, nombre FROM programas WHERE activo = 1 ORDER BY nombre'),
      pool.execute(
        `SELECT COLUMN_NAME, COLUMN_TYPE FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fichas'
           AND COLUMN_NAME IN ('jornada', 'estado') AND DATA_TYPE = 'enum'`
      ),
      pool.query(
        `SELECT u.id_usuario, u.nombres, u.apellidos
         FROM usuarios AS u INNER JOIN roles AS r ON r.id_rol = u.id_rol
         WHERE r.codigo = 'instructor' AND u.estado = 'activo'
         ORDER BY u.apellidos, u.nombres`
      ),
    ]);
    const enumOpciones = {};
    for (const columna of columnasEnum) {
      const valores = columna.COLUMN_TYPE.match(/'(?:[^'\\]|\\.)*'/g) || [];
      enumOpciones[columna.COLUMN_NAME] = valores.map((valor) => valor.slice(1, -1).replace(/\\'/g, "'"));
    }
    return res.json({ fichas, programas, opciones: enumOpciones, instructores });
  } catch (error) {
    console.error('Error al consultar fichas:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar las fichas. Revisa que la tabla fichas exista.' });
  }
});

app.post('/api/fichas', requireAdmin, async (req, res) => {
  const idPrograma = Number(req.body?.id_programa);
  const codigo = typeof req.body?.codigo === 'string' ? req.body.codigo.trim() : '';
  const jornada = typeof req.body?.jornada === 'string' ? req.body.jornada : '';
  const fechaInicio = typeof req.body?.fecha_inicio === 'string' ? req.body.fecha_inicio : '';
  const fechaFin = typeof req.body?.fecha_fin === 'string' && req.body.fecha_fin ? req.body.fecha_fin : null;
  const estado = typeof req.body?.estado === 'string' ? req.body.estado : '';
  const fechaValida = (fecha) => /^\d{4}-\d{2}-\d{2}$/.test(fecha) && !Number.isNaN(Date.parse(`${fecha}T00:00:00`));

  if (!Number.isInteger(idPrograma) || idPrograma < 1 || !codigo || codigo.length > 30 ||
      !jornada || !estado || !fechaValida(fechaInicio) || (fechaFin && !fechaValida(fechaFin)) ||
      (fechaFin && fechaFin < fechaInicio)) {
    return res.status(400).json({ mensaje: 'Completa programa, código, jornada, estado y fechas válidas. La fecha final debe ser igual o posterior a la inicial.' });
  }

  try {
    const [columnas] = await pool.execute(
      `SELECT COLUMN_NAME, COLUMN_TYPE FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fichas'
         AND COLUMN_NAME IN ('jornada', 'estado') AND DATA_TYPE = 'enum'`
    );
    const enumOpciones = Object.fromEntries(columnas.map((columna) => [
      columna.COLUMN_NAME,
      (columna.COLUMN_TYPE.match(/'(?:[^'\\]|\\.)*'/g) || []).map((valor) => valor.slice(1, -1).replace(/\\'/g, "'")),
    ]));
    if (!enumOpciones.jornada?.includes(jornada) || !enumOpciones.estado?.includes(estado)) {
      return res.status(400).json({ mensaje: 'La jornada o el estado seleccionado no corresponde a las opciones de la base de datos.' });
    }

    const [result] = await pool.execute(
      `INSERT INTO fichas (id_programa, codigo, jornada, fecha_inicio, fecha_fin, estado)
       SELECT id_programa, ?, ?, ?, ?, ? FROM programas WHERE id_programa = ? AND activo = 1`,
      [codigo, jornada, fechaInicio, fechaFin, estado, idPrograma]
    );
    if (!result.affectedRows) return res.status(400).json({ mensaje: 'Selecciona un programa activo.' });
    return res.status(201).json({ mensaje: 'Ficha creada y guardada en la base de datos.', id_ficha: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensaje: 'Ya existe una ficha con ese código.' });
    console.error('Error al crear ficha:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo guardar la ficha.' });
  }
});

app.post('/api/fichas/:id/instructores', requireAdmin, async (req, res) => {
  const idFicha = Number(req.params.id);
  const idInstructor = Number(req.body?.id_usuario_instructor);
  const rolEnFicha = req.body?.rol_en_ficha;
  if (!Number.isInteger(idFicha) || idFicha < 1 || !Number.isInteger(idInstructor) || idInstructor < 1 ||
      !['titular', 'apoyo'].includes(rolEnFicha)) {
    return res.status(400).json({ mensaje: 'Selecciona una ficha, un instructor activo y su rol.' });
  }

  try {
    const [result] = await pool.execute(
      `INSERT INTO ficha_instructores (id_ficha, id_usuario_instructor, id_asignado_por, rol_en_ficha)
       SELECT f.id_ficha, u.id_usuario, ?, ?
       FROM fichas AS f
       INNER JOIN usuarios AS u ON u.id_usuario = ?
       INNER JOIN roles AS r ON r.id_rol = u.id_rol AND r.codigo = 'instructor'
       WHERE f.id_ficha = ? AND u.estado = 'activo'
       ON DUPLICATE KEY UPDATE rol_en_ficha = VALUES(rol_en_ficha), fecha_retiro = NULL, activo = 1`,
      [req.session.usuario.id_usuario, rolEnFicha, idInstructor, idFicha]
    );
    if (!result.affectedRows) return res.status(400).json({ mensaje: 'No se encontró la ficha o el instructor activo.' });
    return res.json({ mensaje: 'Instructor asignado a la ficha.' });
  } catch (error) {
    console.error('Error al asignar instructor a ficha:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo asignar el instructor a la ficha.' });
  }
});

app.get('/api/instructores', requireAdmin, async (_req, res) => {
  try {
    const [instructores] = await pool.query(
      `SELECT u.id_usuario, u.tipo_documento, u.numero_documento, u.nombres,
              u.apellidos, u.correo, u.telefono, u.estado, u.creado_en
       FROM usuarios AS u
       INNER JOIN roles AS r ON r.id_rol = u.id_rol
       WHERE r.codigo = 'instructor'
       ORDER BY u.nombres, u.apellidos`
    );
    return res.json({ instructores });
  } catch (error) {
    console.error('Error al consultar instructores:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar los instructores.' });
  }
});

app.post('/api/instructores', requireAdmin, async (req, res) => {
  const tipoDocumento = typeof req.body?.tipo_documento === 'string' ? req.body.tipo_documento.trim() : '';
  const numeroDocumento = typeof req.body?.numero_documento === 'string' ? req.body.numero_documento.trim() : '';
  const nombres = typeof req.body?.nombres === 'string' ? req.body.nombres.trim() : '';
  const apellidos = typeof req.body?.apellidos === 'string' ? req.body.apellidos.trim() : '';
  const correo = typeof req.body?.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';
  const contrasena = typeof req.body?.contrasena === 'string' ? req.body.contrasena : '';
  const telefono = typeof req.body?.telefono === 'string' ? req.body.telefono.trim() : '';

  if (!tipoDocumento || tipoDocumento.length > 20 || !numeroDocumento || numeroDocumento.length > 30 ||
      !nombres || nombres.length > 100 || !apellidos || apellidos.length > 100 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 150 ||
      contrasena.length < 8 || contrasena.length > 200 || telefono.length > 30) {
    return res.status(400).json({ mensaje: 'Completa los datos requeridos; la contraseña debe tener al menos 8 caracteres.' });
  }

  try {
    const [[roles]] = await pool.execute("SELECT id_rol FROM roles WHERE codigo = 'instructor' LIMIT 1");
    if (!roles) return res.status(503).json({ mensaje: 'No se encontró el rol instructor en la tabla roles.' });
    const contrasenaHash = await bcrypt.hash(contrasena, 10);
    const [result] = await pool.execute(
      `INSERT INTO usuarios
       (id_rol, id_creado_por, tipo_documento, numero_documento, nombres, apellidos, correo, contrasena_hash, telefono, estado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'activo')`,
      [roles.id_rol, req.session.usuario.id_usuario, tipoDocumento, numeroDocumento, nombres, apellidos, correo, contrasenaHash, telefono || null]
    );
    return res.status(201).json({ mensaje: 'Instructor registrado en la base de datos.', id_usuario: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensaje: 'Ya existe una cuenta con ese correo o documento.' });
    console.error('Error al crear instructor:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo registrar el instructor.' });
  }
});

app.get('/api/admin/resumen', requireAdmin, async (_req, res) => {
  try {
    const [[resumen]] = await pool.query(
      `SELECT
        (SELECT COUNT(*) FROM usuarios u INNER JOIN roles r ON r.id_rol = u.id_rol WHERE r.codigo = 'instructor' AND u.estado = 'activo') AS instructores,
        (SELECT COUNT(*) FROM programas WHERE activo = 1) AS programas,
        (SELECT COUNT(*) FROM usuarios u INNER JOIN roles r ON r.id_rol = u.id_rol WHERE r.codigo = 'aprendiz' AND u.estado = 'activo') AS aprendices,
        (SELECT COUNT(*) FROM ficha_cursos WHERE estado = 'activo') AS clases`
    );
    return res.json({ resumen });
  } catch (error) {
    console.error('Error al consultar resumen administrador:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar las cifras del panel.' });
  }
});

app.get('/api/admin/estadisticas', requireAdmin, async (_req, res) => {
  try {
    const [[[resumen]], [distribucion], [mensual]] = await Promise.all([
      pool.query(
        `SELECT
          (SELECT COUNT(*) FROM usuarios u INNER JOIN roles r ON r.id_rol = u.id_rol WHERE r.codigo = 'aprendiz' AND u.estado = 'activo') AS aprendices,
          (SELECT COUNT(*) FROM usuarios u INNER JOIN roles r ON r.id_rol = u.id_rol WHERE r.codigo = 'instructor' AND u.estado = 'activo') AS instructores,
          (SELECT COUNT(*) FROM programas WHERE activo = 1) AS programas,
          (SELECT COUNT(*) FROM ficha_cursos WHERE estado = 'activo') AS clases`
      ),
      pool.query(
        `SELECT p.nombre AS label,
                COUNT(DISTINCT CASE WHEN i.estado = 'activa' AND u.estado = 'activo' THEN i.id_usuario_aprendiz END) AS value
         FROM programas p
         LEFT JOIN fichas f ON f.id_programa = p.id_programa
         LEFT JOIN inscripciones i ON i.id_ficha = f.id_ficha
         LEFT JOIN usuarios u ON u.id_usuario = i.id_usuario_aprendiz
         WHERE p.activo = 1
         GROUP BY p.id_programa, p.nombre
         ORDER BY value DESC, p.nombre ASC`
      ),
      pool.query(
        `SELECT DATE_FORMAT(i.fecha_inscripcion, '%b') AS mes,
                COUNT(*) AS valor
         FROM inscripciones i
         WHERE i.fecha_inscripcion IS NOT NULL
         GROUP BY YEAR(i.fecha_inscripcion), MONTH(i.fecha_inscripcion), DATE_FORMAT(i.fecha_inscripcion, '%b')
         ORDER BY YEAR(i.fecha_inscripcion) ASC, MONTH(i.fecha_inscripcion) ASC
         LIMIT 6`
      ),
    ]);

    return res.json({
      resumen: resumen || { aprendices: 0, instructores: 0, programas: 0, clases: 0 },
      distribucion: distribucion || [],
      mensual: mensual || [],
    });
  } catch (error) {
    console.error('Error al consultar estadísticas globales:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar las estadísticas globales.' });
  }
});

app.get('/api/aprendices', requireAdmin, async (_req, res) => {
  try {
    const [aprendices] = await pool.query(
      `SELECT u.id_usuario, u.tipo_documento, u.numero_documento, u.nombres, u.apellidos,
              u.correo, u.telefono, u.estado, GROUP_CONCAT(DISTINCT f.codigo ORDER BY f.codigo SEPARATOR ', ') AS fichas
       FROM usuarios u INNER JOIN roles r ON r.id_rol = u.id_rol AND r.codigo = 'aprendiz'
       LEFT JOIN inscripciones i ON i.id_usuario_aprendiz = u.id_usuario AND i.estado = 'activa'
       LEFT JOIN fichas f ON f.id_ficha = i.id_ficha
       GROUP BY u.id_usuario, u.tipo_documento, u.numero_documento, u.nombres, u.apellidos,
                u.correo, u.telefono, u.estado
       ORDER BY u.apellidos, u.nombres`
    );
    const [fichas] = await pool.query("SELECT id_ficha, codigo FROM fichas WHERE estado = 'en_formacion' ORDER BY codigo");
    return res.json({ aprendices, fichas });
  } catch (error) {
    console.error('Error al consultar aprendices:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar los aprendices.' });
  }
});

app.post('/api/aprendices', requireAdmin, async (req, res) => {
  const tipoDocumento = typeof req.body?.tipo_documento === 'string' ? req.body.tipo_documento.trim() : '';
  const numeroDocumento = typeof req.body?.numero_documento === 'string' ? req.body.numero_documento.trim() : '';
  const nombres = typeof req.body?.nombres === 'string' ? req.body.nombres.trim() : '';
  const apellidos = typeof req.body?.apellidos === 'string' ? req.body.apellidos.trim() : '';
  const correo = typeof req.body?.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';
  const contrasena = typeof req.body?.contrasena === 'string' ? req.body.contrasena : '';
  const telefono = typeof req.body?.telefono === 'string' ? req.body.telefono.trim() : '';
  const idFicha = Number(req.body?.id_ficha);
  if (!tipoDocumento || tipoDocumento.length > 20 || !numeroDocumento || numeroDocumento.length > 30 ||
      !nombres || nombres.length > 100 || !apellidos || apellidos.length > 100 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 150 ||
      contrasena.length < 8 || contrasena.length > 200 || telefono.length > 30 || !Number.isInteger(idFicha) || idFicha < 1) {
    return res.status(400).json({ mensaje: 'Completa los datos, elige una ficha y usa una contraseña de al menos 8 caracteres.' });
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[ficha]] = await connection.execute("SELECT id_ficha FROM fichas WHERE id_ficha = ? AND estado = 'en_formacion'", [idFicha]);
    const [[rol]] = await connection.execute("SELECT id_rol FROM roles WHERE codigo = 'aprendiz' LIMIT 1");
    if (!ficha || !rol) {
      await connection.rollback();
      return res.status(400).json({ mensaje: 'La ficha no está disponible o falta el rol de aprendiz.' });
    }
    const contrasenaHash = await bcrypt.hash(contrasena, 10);
    const [usuario] = await connection.execute(
      `INSERT INTO usuarios (id_rol, id_creado_por, tipo_documento, numero_documento, nombres, apellidos, correo, contrasena_hash, telefono, estado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'activo')`,
      [rol.id_rol, req.session.usuario.id_usuario, tipoDocumento, numeroDocumento, nombres, apellidos, correo, contrasenaHash, telefono || null]
    );
    await connection.execute(
      "INSERT INTO inscripciones (id_usuario_aprendiz, id_ficha, id_registrado_por, estado) VALUES (?, ?, ?, 'activa')",
      [usuario.insertId, idFicha, req.session.usuario.id_usuario]
    );
    await connection.commit();
    return res.status(201).json({ mensaje: 'Aprendiz registrado e inscrito en la ficha.', id_usuario: usuario.insertId });
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensaje: 'Ya existe una cuenta con ese correo o documento.' });
    console.error('Error al registrar aprendiz:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo registrar e inscribir al aprendiz.' });
  } finally {
    connection.release();
  }
});

app.patch('/api/admin/usuarios/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const tipoDocumento = typeof req.body?.tipo_documento === 'string' ? req.body.tipo_documento.trim() : '';
  const numeroDocumento = typeof req.body?.numero_documento === 'string' ? req.body.numero_documento.trim() : '';
  const nombres = typeof req.body?.nombres === 'string' ? req.body.nombres.trim() : '';
  const apellidos = typeof req.body?.apellidos === 'string' ? req.body.apellidos.trim() : '';
  const correo = typeof req.body?.correo === 'string' ? req.body.correo.trim().toLowerCase() : '';
  const telefono = typeof req.body?.telefono === 'string' ? req.body.telefono.trim() : '';
  const estado = typeof req.body?.estado === 'string' ? req.body.estado.trim() : 'activo';
  const estadosPermitidos = ['activo', 'suspendido', 'inactivo'];

  if (
    !Number.isInteger(id) || id < 1 ||
    !tipoDocumento || tipoDocumento.length > 20 ||
    !numeroDocumento || numeroDocumento.length > 30 ||
    !nombres || nombres.length > 100 ||
    !apellidos || apellidos.length > 100 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 150 ||
    telefono.length > 30 ||
    !estadosPermitidos.includes(estado)
  ) {
    return res.status(400).json({ mensaje: 'Revisa los datos del usuario antes de guardar.' });
  }

  try {
    const [result] = await pool.execute(
      `UPDATE usuarios
       SET tipo_documento = ?, numero_documento = ?, nombres = ?, apellidos = ?,
           correo = ?, telefono = ?, estado = ?
       WHERE id_usuario = ?`,
      [tipoDocumento, numeroDocumento, nombres, apellidos, correo, telefono || null, estado, id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({ mensaje: 'No se encontró el usuario.' });
    }

    return res.json({ mensaje: 'Datos del usuario actualizados correctamente.' });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ mensaje: 'Ya existe otro usuario con ese correo o documento.' });
    }
    console.error('Error al actualizar usuario:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron guardar los cambios del usuario.' });
  }
});

app.delete('/api/admin/usuarios/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ mensaje: 'Identificador de usuario inválido.' });
  }

  try {
    const [result] = await pool.execute(
      "UPDATE usuarios SET estado = 'inactivo' WHERE id_usuario = ?",
      [id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({ mensaje: 'No se encontró el usuario.' });
    }

    return res.json({ mensaje: 'Cuenta desactivada. El historial se conservó.' });
  } catch (error) {
    console.error('Error al desactivar usuario:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo desactivar la cuenta.' });
  }
});

app.get('/api/admin/usuarios/:id/observaciones', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ mensaje: 'Identificador de usuario inválido.' });
  }

  try {
    const [observaciones] = await pool.execute(
      `SELECT o.id_observacion, o.observacion, o.creado_en,
              CONCAT(u.nombres, ' ', u.apellidos) AS autor
       FROM observaciones_usuarios AS o
       LEFT JOIN usuarios AS u ON u.id_usuario = o.id_administrador
       WHERE o.id_usuario = ?
       ORDER BY o.creado_en DESC, o.id_observacion DESC`,
      [id]
    );

    return res.json({ observaciones });
  } catch (error) {
    console.error('Error al consultar observaciones:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar las observaciones.' });
  }
});

app.post('/api/admin/usuarios/:id/observaciones', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const observacion = typeof req.body?.observacion === 'string' ? req.body.observacion.trim() : '';

  if (!Number.isInteger(id) || id < 1 || !observacion || observacion.length > 5000) {
    return res.status(400).json({ mensaje: 'Escribe una observación válida antes de guardar.' });
  }

  try {
    await pool.execute(
      `INSERT INTO observaciones_usuarios (id_usuario, id_administrador, observacion)
       VALUES (?, ?, ?)`,
      [id, req.session.usuario.id_usuario, observacion]
    );

    return res.status(201).json({ mensaje: 'Observación registrada.' });
  } catch (error) {
    console.error('Error al guardar observación:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo guardar la observación.' });
  }
});

app.get('/api/instructor/fichas', requireInstructor, async (req, res) => {
  try {
    const [filas] = await pool.execute(
      `SELECT f.id_ficha, f.codigo AS ficha, f.estado AS estado_ficha, p.nombre AS programa,
              fc.id_ficha_curso, c.codigo AS codigo_curso, c.nombre AS curso, fc.estado AS estado_curso
       FROM ficha_instructores fi
       INNER JOIN fichas f ON f.id_ficha = fi.id_ficha
       INNER JOIN programas p ON p.id_programa = f.id_programa
       LEFT JOIN ficha_cursos fc ON fc.id_ficha = f.id_ficha AND fc.estado = 'activo'
       LEFT JOIN cursos c ON c.id_curso = fc.id_curso
       WHERE fi.id_usuario_instructor = ? AND fi.activo = 1
       ORDER BY f.codigo, c.nombre`,
      [req.session.usuario.id_usuario]
    );
    return res.json({ fichas: filas });
  } catch (error) {
    console.error('Error al consultar fichas del instructor:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar tus fichas.' });
  }
});

app.get('/api/instructor/resumen', requireInstructor, async (req, res) => {
  try {
    const [[resumen]] = await pool.execute(
      `SELECT
        (SELECT COUNT(DISTINCT fi.id_ficha) FROM ficha_instructores fi WHERE fi.id_usuario_instructor = ? AND fi.activo = 1) AS fichas,
        (SELECT COUNT(DISTINCT i.id_usuario_aprendiz) FROM ficha_instructores fi INNER JOIN inscripciones i ON i.id_ficha = fi.id_ficha AND i.estado = 'activa' WHERE fi.id_usuario_instructor = ? AND fi.activo = 1) AS aprendices,
        (SELECT COUNT(DISTINCT fc.id_ficha_curso) FROM ficha_cursos fc INNER JOIN ficha_instructores fi ON fi.id_ficha = fc.id_ficha WHERE fi.id_usuario_instructor = ? AND fi.activo = 1 AND fc.estado = 'activo') AS clases,
        (SELECT COALESCE(ROUND(100 * SUM(CASE WHEN al.completada = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(DISTINCT CONCAT(l.id_leccion, '-', i.id_usuario_aprendiz)), 0)), 0)
         FROM ficha_instructores fi INNER JOIN inscripciones i ON i.id_ficha = fi.id_ficha AND i.estado = 'activa'
         INNER JOIN ficha_cursos fc ON fc.id_ficha = fi.id_ficha AND fc.estado = 'activo'
         INNER JOIN lecciones l ON l.id_ficha_curso = fc.id_ficha_curso AND l.publicada = 1
         LEFT JOIN avance_lecciones al ON al.id_leccion = l.id_leccion AND al.id_usuario_aprendiz = i.id_usuario_aprendiz AND al.id_usuario_instructor = fi.id_usuario_instructor
         WHERE fi.id_usuario_instructor = ? AND fi.activo = 1) AS progreso`,
      [req.session.usuario.id_usuario, req.session.usuario.id_usuario, req.session.usuario.id_usuario, req.session.usuario.id_usuario]
    );
    return res.json({ resumen });
  } catch (error) {
    console.error('Error al consultar resumen instructor:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar las cifras del panel.' });
  }
});

app.get('/api/instructor/estadisticas', requireInstructor, async (req, res) => {
  const idInstructor = req.session.usuario.id_usuario;
  try {
    const [[[resumen]], [progresoClases]] = await Promise.all([
      pool.execute(
        `SELECT
          (SELECT COUNT(DISTINCT i.id_usuario_aprendiz)
           FROM ficha_instructores fi
           INNER JOIN inscripciones i ON i.id_ficha = fi.id_ficha AND i.estado = 'activa'
           WHERE fi.id_usuario_instructor = ? AND fi.activo = 1) AS aprendices,
          (SELECT COUNT(DISTINCT fc.id_ficha_curso)
           FROM ficha_cursos fc
           INNER JOIN ficha_instructores fi ON fi.id_ficha = fc.id_ficha
           WHERE fi.id_usuario_instructor = ? AND fi.activo = 1 AND fc.estado = 'activo') AS clases,
          (SELECT COALESCE(
             ROUND(
               100 * SUM(CASE WHEN al.completada = 1 THEN 1 ELSE 0 END)
               / NULLIF(COUNT(DISTINCT CONCAT(l.id_leccion, '-', i.id_usuario_aprendiz)), 0)
             ),
             0
           )
           FROM ficha_instructores fi
           INNER JOIN inscripciones i ON i.id_ficha = fi.id_ficha AND i.estado = 'activa'
           INNER JOIN ficha_cursos fc ON fc.id_ficha = fi.id_ficha AND fc.estado = 'activo'
           INNER JOIN lecciones l ON l.id_ficha_curso = fc.id_ficha_curso AND l.publicada = 1
           LEFT JOIN avance_lecciones al
             ON al.id_leccion = l.id_leccion
            AND al.id_usuario_aprendiz = i.id_usuario_aprendiz
           WHERE fi.id_usuario_instructor = ? AND fi.activo = 1) AS progreso`,
        [idInstructor, idInstructor, idInstructor]
      ),
      pool.execute(
        `SELECT c.nombre,
                COALESCE(
                  ROUND(
                    100 * COUNT(DISTINCT CASE WHEN al.completada = 1 THEN CONCAT(l.id_leccion, '-', i.id_usuario_aprendiz) END)
                    / NULLIF(COUNT(DISTINCT CONCAT(l.id_leccion, '-', i.id_usuario_aprendiz)), 0)
                  ),
                  0
                ) AS progreso
         FROM ficha_instructores fi
         INNER JOIN ficha_cursos fc ON fc.id_ficha = fi.id_ficha AND fc.estado = 'activo'
         INNER JOIN cursos c ON c.id_curso = fc.id_curso
         LEFT JOIN inscripciones i ON i.id_ficha = fi.id_ficha AND i.estado = 'activa'
         LEFT JOIN lecciones l ON l.id_ficha_curso = fc.id_ficha_curso AND l.publicada = 1
         LEFT JOIN avance_lecciones al
           ON al.id_leccion = l.id_leccion
          AND al.id_usuario_aprendiz = i.id_usuario_aprendiz
         WHERE fi.id_usuario_instructor = ? AND fi.activo = 1
         GROUP BY fc.id_ficha_curso, c.nombre
         ORDER BY c.nombre ASC`,
        [idInstructor]
      ),
    ]);

    return res.json({
      resumen: resumen || { aprendices: 0, clases: 0, progreso: 0 },
      progresoClases: progresoClases || [],
    });
  } catch (error) {
    console.error('Error al consultar estadísticas del instructor:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar tus estadísticas.' });
  }
});

app.get('/api/instructor/aprendices', requireInstructor, async (req, res) => {
  try {
    const [aprendices] = await pool.execute(
      `SELECT u.id_usuario, u.nombres, u.apellidos, u.correo, u.telefono,
              GROUP_CONCAT(DISTINCT f.codigo ORDER BY f.codigo SEPARATOR ', ') AS fichas,
              COUNT(DISTINCT l.id_leccion) AS lecciones_totales,
              COUNT(DISTINCT CASE WHEN al.completada = 1 THEN l.id_leccion END) AS lecciones_completadas
       FROM ficha_instructores fi
       INNER JOIN inscripciones i ON i.id_ficha = fi.id_ficha AND i.estado = 'activa'
       INNER JOIN fichas f ON f.id_ficha = i.id_ficha
       INNER JOIN usuarios u ON u.id_usuario = i.id_usuario_aprendiz
       LEFT JOIN ficha_cursos fc ON fc.id_ficha = f.id_ficha AND fc.estado = 'activo'
       LEFT JOIN lecciones l ON l.id_ficha_curso = fc.id_ficha_curso AND l.publicada = 1
       LEFT JOIN avance_lecciones al ON al.id_leccion = l.id_leccion AND al.id_usuario_aprendiz = u.id_usuario
       WHERE fi.id_usuario_instructor = ? AND fi.activo = 1
       GROUP BY u.id_usuario, u.nombres, u.apellidos, u.correo, u.telefono
       ORDER BY u.apellidos, u.nombres`,
      [req.session.usuario.id_usuario]
    );
    return res.json({ aprendices });
  } catch (error) {
    console.error('Error al consultar aprendices del instructor:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar tus aprendices.' });
  }
});

app.post('/api/instructor/fichas/:id/cursos', requireInstructor, async (req, res) => {
  const idFicha = Number(req.params.id);
  const codigo = typeof req.body?.codigo === 'string' ? req.body.codigo.trim() : '';
  const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
  const descripcion = typeof req.body?.descripcion === 'string' ? req.body.descripcion.trim() : '';

  if (!Number.isInteger(idFicha) || idFicha < 1 || !codigo || codigo.length > 30 || !nombre || nombre.length > 150) {
    return res.status(400).json({ mensaje: 'Completa código y nombre válidos para el curso.' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [acceso] = await connection.execute(
      `SELECT fi.id_ficha
       FROM ficha_instructores fi
       WHERE fi.id_ficha = ? AND fi.id_usuario_instructor = ? AND fi.activo = 1
       LIMIT 1`,
      [idFicha, req.session.usuario.id_usuario]
    );
    if (!acceso.length) {
      await connection.rollback();
      return res.status(403).json({ mensaje: 'No tienes asignada esta ficha.' });
    }

    const [cursoRes] = await connection.execute(
      `INSERT INTO cursos (codigo, nombre, descripcion)
       VALUES (?, ?, ?)`,
      [codigo, nombre, descripcion || null]
    );

    const [fcRes] = await connection.execute(
      `INSERT INTO ficha_cursos (id_ficha, id_curso, estado)
       VALUES (?, ?, 'activo')`,
      [idFicha, cursoRes.insertId]
    );

    await connection.commit();
    return res.status(201).json({ mensaje: 'Curso creado y asociado a la ficha.', id_ficha_curso: fcRes.insertId });
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ mensaje: 'Ya existe un curso con ese código.' });
    }
    console.error('Error al crear curso de instructor:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo guardar el curso.' });
  } finally {
    connection.release();
  }
});

app.delete('/api/instructor/cursos/:id', requireInstructor, async (req, res) => {
  const idFichaCurso = Number(req.params.id);
  if (!Number.isInteger(idFichaCurso) || idFichaCurso < 1) {
    return res.status(400).json({ mensaje: 'Identificador de curso inválido.' });
  }

  try {
    const [result] = await pool.execute(
      `UPDATE ficha_cursos fc
       INNER JOIN ficha_instructores fi ON fi.id_ficha = fc.id_ficha AND fi.id_usuario_instructor = ? AND fi.activo = 1
       SET fc.estado = 'inactivo'
       WHERE fc.id_ficha_curso = ?`,
      [req.session.usuario.id_usuario, idFichaCurso]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ mensaje: 'No se encontró el curso en tus fichas.' });
    }
    return res.json({ mensaje: 'Curso retirado de la ficha.' });
  } catch (error) {
    console.error('Error al retirar curso:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo retirar el curso.' });
  }
});

app.get('/api/instructor/cursos/:id/lecciones', requireInstructor, async (req, res) => {
  const idFichaCurso = Number(req.params.id);
  if (!Number.isInteger(idFichaCurso) || idFichaCurso < 1) {
    return res.status(400).json({ mensaje: 'Identificador de curso inválido.' });
  }

  try {
    const [lecciones] = await pool.execute(
      `SELECT l.id_leccion, l.titulo, l.contenido, l.duracion_minutos, l.orden
       FROM lecciones l
       INNER JOIN ficha_cursos fc ON fc.id_ficha_curso = l.id_ficha_curso
       INNER JOIN ficha_instructores fi ON fi.id_ficha = fc.id_ficha AND fi.id_usuario_instructor = ? AND fi.activo = 1
       WHERE l.id_ficha_curso = ? AND l.publicada = 1
       ORDER BY l.orden ASC, l.id_leccion ASC`,
      [req.session.usuario.id_usuario, idFichaCurso]
    );
    return res.json({ lecciones });
  } catch (error) {
    console.error('Error al consultar lecciones del instructor:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar las lecciones.' });
  }
});

app.post('/api/instructor/cursos/:id/lecciones', requireInstructor, async (req, res) => {
  const idFichaCurso = Number(req.params.id);
  const titulo = typeof req.body?.titulo === 'string' ? req.body.titulo.trim() : '';
  const contenido = typeof req.body?.contenido === 'string' ? req.body.contenido.trim() : '';
  const duracion = req.body?.duracion_minutos === '' || req.body?.duracion_minutos == null
    ? null
    : Number(req.body.duracion_minutos);

  if (!Number.isInteger(idFichaCurso) || idFichaCurso < 1 || !titulo || titulo.length > 150 ||
      (duracion !== null && (!Number.isInteger(duracion) || duracion < 1 || duracion > 65535))) {
    return res.status(400).json({ mensaje: 'Completa el título y una duración válida si la indicas.' });
  }

  try {
    const [acceso] = await pool.execute(
      `SELECT fc.id_ficha_curso
       FROM ficha_cursos fc
       INNER JOIN ficha_instructores fi ON fi.id_ficha = fc.id_ficha AND fi.id_usuario_instructor = ? AND fi.activo = 1
       WHERE fc.id_ficha_curso = ? AND fc.estado = 'activo'
       LIMIT 1`,
      [req.session.usuario.id_usuario, idFichaCurso]
    );
    if (!acceso.length) {
      return res.status(403).json({ mensaje: 'No tienes permiso para publicar en este curso.' });
    }

    const [[ord]] = await pool.execute(
      'SELECT COALESCE(MAX(orden), 0) + 1 AS siguiente FROM lecciones WHERE id_ficha_curso = ?',
      [idFichaCurso]
    );

    const [result] = await pool.execute(
      `INSERT INTO lecciones (id_ficha_curso, titulo, contenido, duracion_minutos, orden, publicada)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [idFichaCurso, titulo, contenido || null, duracion, ord?.siguiente || 1]
    );

    return res.status(201).json({ mensaje: 'Lección publicada.', id_leccion: result.insertId });
  } catch (error) {
    console.error('Error al crear lección:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo publicar la lección.' });
  }
});

app.delete('/api/instructor/lecciones/:id', requireInstructor, async (req, res) => {
  const idLeccion = Number(req.params.id);
  if (!Number.isInteger(idLeccion) || idLeccion < 1) {
    return res.status(400).json({ mensaje: 'Identificador de lección inválido.' });
  }

  try {
    const [result] = await pool.execute(
      `UPDATE lecciones l
       INNER JOIN ficha_cursos fc ON fc.id_ficha_curso = l.id_ficha_curso
       INNER JOIN ficha_instructores fi ON fi.id_ficha = fc.id_ficha AND fi.id_usuario_instructor = ? AND fi.activo = 1
       SET l.publicada = 0
       WHERE l.id_leccion = ?`,
      [req.session.usuario.id_usuario, idLeccion]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ mensaje: 'No se encontró la lección.' });
    }
    return res.json({ mensaje: 'Lección retirada.' });
  } catch (error) {
    console.error('Error al retirar lección:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo retirar la lección.' });
  }
});

app.get('/api/instructor/cursos/:id/actividades', requireInstructor, async (req, res) => {
  const idFichaCurso = Number(req.params.id);
  if (!Number.isInteger(idFichaCurso) || idFichaCurso < 1) {
    return res.status(400).json({ mensaje: 'Identificador de curso inválido.' });
  }

  try {
    const [actividades] = await pool.execute(
      `SELECT a.id_actividad, a.titulo, a.instrucciones, a.tipo_actividad, a.fecha_limite,
              COUNT(ie.id_intento_entrega) AS entregas
       FROM actividades a
       INNER JOIN ficha_cursos fc ON fc.id_ficha_curso = a.id_ficha_curso
       INNER JOIN ficha_instructores fi ON fi.id_ficha = fc.id_ficha AND fi.id_usuario_instructor = ? AND fi.activo = 1
       LEFT JOIN intentos_entrega ie ON ie.id_actividad = a.id_actividad
       WHERE a.id_ficha_curso = ?
       GROUP BY a.id_actividad, a.titulo, a.instrucciones, a.tipo_actividad, a.fecha_limite
       ORDER BY a.id_actividad DESC`,
      [req.session.usuario.id_usuario, idFichaCurso]
    );
    return res.json({ actividades });
  } catch (error) {
    console.error('Error al consultar actividades del instructor:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar las actividades.' });
  }
});

app.post('/api/instructor/cursos/:id/actividades', requireInstructor, async (req, res) => {
  const idFichaCurso = Number(req.params.id);
  const titulo = typeof req.body?.titulo === 'string' ? req.body.titulo.trim() : '';
  const instrucciones = typeof req.body?.instrucciones === 'string' ? req.body.instrucciones.trim() : '';
  const tipoActividad = typeof req.body?.tipo_actividad === 'string' ? req.body.tipo_actividad.trim() : 'evidencia';
  const fechaLimite = typeof req.body?.fecha_limite === 'string' && req.body.fecha_limite ? req.body.fecha_limite : null;

  if (!Number.isInteger(idFichaCurso) || idFichaCurso < 1 || !titulo || titulo.length > 150 || !instrucciones) {
    return res.status(400).json({ mensaje: 'Completa título e instrucciones de la actividad.' });
  }

  try {
    const [acceso] = await pool.execute(
      `SELECT fc.id_ficha_curso
       FROM ficha_cursos fc
       INNER JOIN ficha_instructores fi ON fi.id_ficha = fc.id_ficha AND fi.id_usuario_instructor = ? AND fi.activo = 1
       WHERE fc.id_ficha_curso = ? AND fc.estado = 'activo'
       LIMIT 1`,
      [req.session.usuario.id_usuario, idFichaCurso]
    );
    if (!acceso.length) {
      return res.status(403).json({ mensaje: 'No tienes permiso para crear actividades en este curso.' });
    }

    const [result] = await pool.execute(
      `INSERT INTO actividades (id_ficha_curso, titulo, instrucciones, tipo_actividad, fecha_limite)
       VALUES (?, ?, ?, ?, ?)`,
      [idFichaCurso, titulo, instrucciones, tipoActividad, fechaLimite]
    );
    return res.status(201).json({ mensaje: 'Actividad publicada.', id_actividad: result.insertId });
  } catch (error) {
    console.error('Error al crear actividad:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo guardar la actividad.' });
  }
});

app.get('/api/instructor/entregas', requireInstructor, async (req, res) => {
  try {
    const [entregas] = await pool.execute(
      `SELECT ie.id_intento_entrega, ie.numero_intento,
              a.titulo AS actividad,
              c.nombre AS curso,
              f.codigo AS ficha,
              u.nombres, u.apellidos
       FROM intentos_entrega ie
       INNER JOIN actividades a ON a.id_actividad = ie.id_actividad
       INNER JOIN ficha_cursos fc ON fc.id_ficha_curso = a.id_ficha_curso
       INNER JOIN ficha_instructores fi ON fi.id_ficha = fc.id_ficha AND fi.id_usuario_instructor = ? AND fi.activo = 1
       INNER JOIN fichas f ON f.id_ficha = fc.id_ficha
       INNER JOIN cursos c ON c.id_curso = fc.id_curso
       INNER JOIN usuarios u ON u.id_usuario = ie.id_usuario_aprendiz
       ORDER BY ie.id_intento_entrega DESC`,
      [req.session.usuario.id_usuario]
    );
    return res.json({ entregas });
  } catch (error) {
    console.error('Error al consultar entregas del instructor:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar las entregas.' });
  }
});

app.post('/api/instructor/entregas/:id/evaluacion', requireInstructor, async (req, res) => {
  const idEntrega = Number(req.params.id);
  const resultado = req.body?.resultado === 'desaprobado' ? 'desaprobado' : 'aprobado';
  const retroalimentacion = typeof req.body?.retroalimentacion === 'string' ? req.body.retroalimentacion.trim() : '';

  if (!Number.isInteger(idEntrega) || idEntrega < 1) {
    return res.status(400).json({ mensaje: 'Identificador de entrega inválido.' });
  }

  try {
    const [acceso] = await pool.execute(
      `SELECT ie.id_intento_entrega
       FROM intentos_entrega ie
       INNER JOIN actividades a ON a.id_actividad = ie.id_actividad
       INNER JOIN ficha_cursos fc ON fc.id_ficha_curso = a.id_ficha_curso
       INNER JOIN ficha_instructores fi ON fi.id_ficha = fc.id_ficha AND fi.id_usuario_instructor = ? AND fi.activo = 1
       WHERE ie.id_intento_entrega = ?
       LIMIT 1`,
      [req.session.usuario.id_usuario, idEntrega]
    );
    if (!acceso.length) {
      return res.status(404).json({ mensaje: 'No se encontró la entrega.' });
    }

    await pool.execute(
      `INSERT INTO evaluaciones_intento (id_intento_entrega, id_usuario_instructor, resultado, retroalimentacion)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE resultado = VALUES(resultado), retroalimentacion = VALUES(retroalimentacion)`,
      [idEntrega, req.session.usuario.id_usuario, resultado, retroalimentacion || null]
    );

    return res.json({ mensaje: 'Evaluación guardada.' });
  } catch (error) {
    console.error('Error al evaluar entrega:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo guardar la evaluación.' });
  }
});

app.get('/api/aprendiz/progreso', requireAprendiz, async (req, res) => {
  const idAprendiz = req.session.usuario.id_usuario;
  try {
    const [cursos] = await pool.execute(
      `SELECT fc.id_ficha_curso,
              c.nombre,
              COUNT(DISTINCT l.id_leccion) AS lecciones_totales,
              COUNT(DISTINCT CASE WHEN al.completada = 1 THEN l.id_leccion END) AS lecciones_completadas,
              COALESCE(
                ROUND(
                  100 * COUNT(DISTINCT CASE WHEN al.completada = 1 THEN l.id_leccion END)
                  / NULLIF(COUNT(DISTINCT l.id_leccion), 0)
                ),
                0
              ) AS porcentaje
       FROM inscripciones i
       INNER JOIN ficha_cursos fc ON fc.id_ficha = i.id_ficha AND fc.estado = 'activo'
       INNER JOIN cursos c ON c.id_curso = fc.id_curso
       LEFT JOIN lecciones l ON l.id_ficha_curso = fc.id_ficha_curso AND l.publicada = 1
       LEFT JOIN avance_lecciones al ON al.id_leccion = l.id_leccion AND al.id_usuario_aprendiz = i.id_usuario_aprendiz
       WHERE i.id_usuario_aprendiz = ? AND i.estado = 'activa'
       GROUP BY fc.id_ficha_curso, c.nombre
       ORDER BY c.nombre ASC`,
      [idAprendiz]
    );

    const leccionesTotales = cursos.reduce((acc, item) => acc + Number(item.lecciones_totales || 0), 0);
    const leccionesCompletadas = cursos.reduce((acc, item) => acc + Number(item.lecciones_completadas || 0), 0);
    const progreso = leccionesTotales > 0 ? Math.round((100 * leccionesCompletadas) / leccionesTotales) : 0;

    return res.json({
      resumen: {
        progreso,
        entregadas: leccionesCompletadas,
        actividades: leccionesTotales,
        lecciones_completadas: leccionesCompletadas,
        lecciones_totales: leccionesTotales,
      },
      cursos,
    });
  } catch (error) {
    console.error('Error al consultar progreso del aprendiz:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo cargar tu progreso.' });
  }
});

app.get('/api/aprendiz/cursos', requireAprendiz, async (req, res) => {
  const idAprendiz = req.session.usuario.id_usuario;
  try {
    const [cursos] = await pool.execute(
      `SELECT fc.id_ficha_curso,
              c.nombre,
              p.nombre AS programa,
              f.codigo AS ficha,
              GROUP_CONCAT(DISTINCT CONCAT(ui.nombres, ' ', ui.apellidos) ORDER BY ui.apellidos SEPARATOR ', ') AS instructores,
              COUNT(DISTINCT l.id_leccion) AS lecciones_totales,
              COUNT(DISTINCT CASE WHEN al.completada = 1 THEN l.id_leccion END) AS lecciones_completadas
       FROM inscripciones i
       INNER JOIN fichas f ON f.id_ficha = i.id_ficha
       INNER JOIN programas p ON p.id_programa = f.id_programa
       INNER JOIN ficha_cursos fc ON fc.id_ficha = f.id_ficha AND fc.estado = 'activo'
       INNER JOIN cursos c ON c.id_curso = fc.id_curso
       LEFT JOIN ficha_instructores fi ON fi.id_ficha = f.id_ficha AND fi.activo = 1
       LEFT JOIN usuarios ui ON ui.id_usuario = fi.id_usuario_instructor
       LEFT JOIN lecciones l ON l.id_ficha_curso = fc.id_ficha_curso AND l.publicada = 1
       LEFT JOIN avance_lecciones al ON al.id_leccion = l.id_leccion AND al.id_usuario_aprendiz = i.id_usuario_aprendiz
       WHERE i.id_usuario_aprendiz = ? AND i.estado = 'activa'
       GROUP BY fc.id_ficha_curso, c.nombre, p.nombre, f.codigo
       ORDER BY c.nombre ASC`,
      [idAprendiz]
    );

    const [lecciones] = await pool.execute(
      `SELECT l.id_leccion,
              l.titulo,
              l.contenido,
              l.duracion_minutos,
              c.nombre AS curso,
              CASE WHEN al.completada = 1 THEN 1 ELSE 0 END AS completada
       FROM inscripciones i
       INNER JOIN ficha_cursos fc ON fc.id_ficha = i.id_ficha AND fc.estado = 'activo'
       INNER JOIN cursos c ON c.id_curso = fc.id_curso
       INNER JOIN lecciones l ON l.id_ficha_curso = fc.id_ficha_curso AND l.publicada = 1
       LEFT JOIN avance_lecciones al ON al.id_leccion = l.id_leccion AND al.id_usuario_aprendiz = i.id_usuario_aprendiz
       WHERE i.id_usuario_aprendiz = ? AND i.estado = 'activa'
       ORDER BY l.id_leccion ASC`,
      [idAprendiz]
    );

    let actividades = [];
    try {
      const [filasAct] = await pool.execute(
        `SELECT a.id_actividad,
                a.titulo,
                a.tipo_actividad,
                a.instrucciones,
                a.fecha_limite,
                a.permite_multiples_intentos,
                c.nombre AS curso,
                ie.id_intento_entrega,
                ie.numero_intento,
                ev.resultado,
                ev.retroalimentacion
         FROM inscripciones i
         INNER JOIN ficha_cursos fc ON fc.id_ficha = i.id_ficha AND fc.estado = 'activo'
         INNER JOIN cursos c ON c.id_curso = fc.id_curso
         INNER JOIN actividades a ON a.id_ficha_curso = fc.id_ficha_curso
         LEFT JOIN intentos_entrega ie
           ON ie.id_actividad = a.id_actividad
          AND ie.id_usuario_aprendiz = i.id_usuario_aprendiz
         LEFT JOIN evaluaciones_intento ev
           ON ev.id_intento_entrega = ie.id_intento_entrega
         WHERE i.id_usuario_aprendiz = ? AND i.estado = 'activa'
         ORDER BY a.id_actividad DESC`,
        [idAprendiz]
      );
      actividades = filasAct;
    } catch (_errAct) {
      actividades = [];
    }

    return res.json({ cursos, lecciones, actividades });
  } catch (error) {
    console.error('Error al consultar cursos del aprendiz:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudieron cargar tus clases.' });
  }
});

app.post('/api/aprendiz/lecciones/:id/completar', requireAprendiz, async (req, res) => {
  const idLeccion = Number(req.params.id);
  const idAprendiz = req.session.usuario.id_usuario;
  if (!Number.isInteger(idLeccion) || idLeccion < 1) {
    return res.status(400).json({ mensaje: 'Identificador de lección inválido.' });
  }

  try {
    const [existe] = await pool.execute(
      `SELECT l.id_leccion
       FROM lecciones l
       INNER JOIN ficha_cursos fc ON fc.id_ficha_curso = l.id_ficha_curso AND fc.estado = 'activo'
       INNER JOIN inscripciones i ON i.id_ficha = fc.id_ficha AND i.estado = 'activa'
       WHERE l.id_leccion = ? AND i.id_usuario_aprendiz = ? AND l.publicada = 1
       LIMIT 1`,
      [idLeccion, idAprendiz]
    );
    if (!existe.length) {
      return res.status(404).json({ mensaje: 'No se encontró la lección para tu inscripción.' });
    }

    await pool.execute(
      `INSERT INTO avance_lecciones (id_leccion, id_usuario_aprendiz, completada)
       VALUES (?, ?, 1)
       ON DUPLICATE KEY UPDATE completada = 1`,
      [idLeccion, idAprendiz]
    );

    return res.json({ mensaje: 'Lección marcada como completada.' });
  } catch (error) {
    console.error('Error al marcar lección completada:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo guardar el avance.' });
  }
});

app.post('/api/aprendiz/actividades/:id/entregas', requireAprendiz, async (req, res) => {
  const idActividad = Number(req.params.id);
  const idAprendiz = req.session.usuario.id_usuario;
  const comentario = typeof req.body?.comentario === 'string' ? req.body.comentario.trim() : '';
  const enlace = typeof req.body?.enlace === 'string' ? req.body.enlace.trim() : '';

  if (!Number.isInteger(idActividad) || idActividad < 1 || (!comentario && !enlace)) {
    return res.status(400).json({ mensaje: 'Escribe una respuesta o agrega un enlace antes de enviar.' });
  }

  try {
    const [[conteo]] = await pool.execute(
      `SELECT COALESCE(MAX(numero_intento), 0) + 1 AS siguiente_intento
       FROM intentos_entrega
       WHERE id_actividad = ? AND id_usuario_aprendiz = ?`,
      [idActividad, idAprendiz]
    );

    await pool.execute(
      `INSERT INTO intentos_entrega
       (id_actividad, id_usuario_aprendiz, numero_intento)
       VALUES (?, ?, ?)`,
      [idActividad, idAprendiz, conteo?.siguiente_intento || 1]
    );

    return res.status(201).json({ mensaje: 'Entrega enviada correctamente.' });
  } catch (error) {
    console.error('Error al guardar entrega:', error.code || error.message);
    return res.status(503).json({ mensaje: 'No se pudo guardar la entrega.' });
  }
});

Promise.all([asegurarTablaObservaciones(), asegurarTablaPreguntasVoz()])
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Servidor DUAS+ escuchando en http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Error al inicializar tablas auxiliares:', error.code || error.message);
    app.listen(PORT, () => {
      console.log(`Servidor DUAS+ escuchando en http://localhost:${PORT}`);
    });
  });