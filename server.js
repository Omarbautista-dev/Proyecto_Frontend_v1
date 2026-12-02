'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, 'Maquetado');
const USUARIOS_PATH = path.join(ROOT_DIR, 'mUsuarios.txt');
const MAX_BODY_BYTES = 4096;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

let colaEscritura = Promise.resolve();

function enviarJson(res, statusCode, payload, extraHeaders) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(body)
  }, extraHeaders || {}));
  res.end(body);
}

function enviarTexto(res, statusCode, texto) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(texto)
  });
  res.end(texto);
}

function leerCuerpoJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let terminado = false;

    req.on('data', (chunk) => {
      if (terminado) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        terminado = true;
        const error = new Error('Cuerpo demasiado grande.');
        error.statusCode = 413;
        req.pause();
        reject(error);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (terminado) return;
      terminado = true;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        const error = new Error('Cuerpo JSON vacío.');
        error.statusCode = 400;
        reject(error);
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const error = new Error('El cuerpo debe ser un objeto JSON.');
          error.statusCode = 400;
          reject(error);
          return;
        }
        resolve(parsed);
      } catch (_err) {
        const error = new Error('JSON inválido.');
        error.statusCode = 400;
        reject(error);
      }
    });

    req.on('error', (err) => {
      if (terminado) return;
      terminado = true;
      reject(err);
    });
  });
}

function validarPayloadEstado(body) {
  if (typeof body.usuario !== 'string') {
    return { ok: false, error: 'El campo "usuario" es obligatorio.' };
  }

  const usuario = body.usuario.trim();
  if (!usuario || usuario.length > 100 || /[|\r\n\0]/.test(usuario)) {
    return { ok: false, error: 'El campo "usuario" contiene caracteres inválidos.' };
  }

  const estadoNormalizado = body.estado === false
    ? 'false'
    : (typeof body.estado === 'string' ? body.estado.trim().toLowerCase() : '');

  if (estadoNormalizado !== 'false') {
    return { ok: false, error: 'El campo "estado" debe ser "false".' };
  }

  return { ok: true, usuario, estado: 'false' };
}

function encolarEscritura(operacion) {
  const siguiente = colaEscritura.then(operacion, operacion);
  colaEscritura = siguiente.catch(() => {});
  return siguiente;
}

async function escribirUsuariosAtomico(nuevoContenido, mode) {
  const tmpPath = path.join(
    ROOT_DIR,
    `.mUsuarios.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`
  );

  try {
    await fs.promises.writeFile(tmpPath, nuevoContenido, { encoding: 'utf8', mode });
    await fs.promises.rename(tmpPath, USUARIOS_PATH);
  } catch (err) {
    await fs.promises.unlink(tmpPath).catch(() => {});
    throw err;
  }
}

function validarPasswordServidor(valor) {
  if (typeof valor !== 'string') {
    return { ok: false, error: 'El PassWord debe ser una cadena de texto.' };
  }
  if (valor.length !== 16) {
    return {
      ok: false,
      error: `Longitud: debe tener mínima y máxima de 16 caracteres (se capturaron ${valor.length}).`
    };
  }
  if (!/^[A-Z]/.test(valor)) {
    return { ok: false, error: 'Debe comenzar con una letra mayúscula (A-Z), sin incluir Ñ.' };
  }
  if (!/^[A-Z][a-z]{2}/.test(valor)) {
    return { ok: false, error: 'Debe continuar con 2 letras minúsculas (a-z), sin incluir ñ.' };
  }
  if (!/^[A-Z][a-z]{2}\d{2}/.test(valor)) {
    return { ok: false, error: 'Debe continuar con 2 dígitos entre el cero y el nueve (0-9).' };
  }
  if (!/^[A-Z][a-z]{2}\d{2}[A-Za-z]{3}/.test(valor)) {
    return { ok: false, error: 'Debe continuar con 3 letras mayúsculas y/o minúsculas (a-z, A-Z), sin incluir ñ/Ñ.' };
  }
  if (!/^[A-Z][a-z]{2}\d{2}[A-Za-z]{3}\d{2}/.test(valor)) {
    return { ok: false, error: 'Debe continuar con 2 dígitos entre el cero y el nueve (0-9).' };
  }
  if (!/^[A-Z][a-z]{2}\d{2}[A-Za-z]{3}\d{2}[A-Za-z]{3}/.test(valor)) {
    return { ok: false, error: 'Debe continuar con 3 letras mayúsculas y/o minúsculas (a-z, A-Z), sin incluir ñ/Ñ.' };
  }
  if (!/^[A-Z][a-z]{2}\d{2}[A-Za-z]{3}\d{2}[A-Za-z]{3}\d{2}/.test(valor)) {
    return { ok: false, error: 'Debe continuar con 2 dígitos entre el cero y el nueve (0-9).' };
  }
  if (!/^[A-Za-z0-9+.*$@;%]+$/.test(valor)) {
    return {
      ok: false,
      error: 'Solo se permiten letras, dígitos y los caracteres especiales: + . * $ @ ; % (sin espacios ni ñ/Ñ).'
    };
  }
  if (!/[+.*$@;%]/.test(valor)) {
    return {
      ok: false,
      error: 'Debe contener al menos uno de los caracteres especiales: + . * $ @ ; %.'
    };
  }
  return { ok: true };
}

function validarPayloadPassword(body) {
  if (typeof body.usuario !== 'string') {
    return { ok: false, error: 'El campo "usuario" es obligatorio.' };
  }

  const usuario = body.usuario.trim();
  if (!usuario || usuario.length > 100 || /[|\r\n\0]/.test(usuario)) {
    return { ok: false, error: 'El campo "usuario" contiene caracteres inválidos.' };
  }

  const campos = [
    ['passwordAnterior', body.passwordAnterior],
    ['passwordNuevo', body.passwordNuevo],
    ['repetirPassword', body.repetirPassword]
  ];

  for (const [nombre, valor] of campos) {
    if (typeof valor !== 'string' || !valor) {
      return { ok: false, error: `El campo "${nombre}" es obligatorio.` };
    }
    if (valor.length > 200 || /[|\r\n\0]/.test(valor)) {
      return { ok: false, error: `El campo "${nombre}" contiene caracteres inválidos.` };
    }
  }

  const reglaNueva = validarPasswordServidor(body.passwordNuevo);
  if (!reglaNueva.ok) {
    return { ok: false, error: `Formato inválido en "passwordNuevo": ${reglaNueva.error}` };
  }

  if (body.passwordNuevo === body.passwordAnterior) {
    return { ok: false, error: 'El PassWord Nuevo debe ser distinto al PassWord anterior.' };
  }

  if (body.passwordNuevo !== body.repetirPassword) {
    return { ok: false, error: 'Repetir PassWord Nuevo no coincide con el PassWord Nuevo.' };
  }

  return {
    ok: true,
    usuario,
    passwordAnterior: body.passwordAnterior,
    passwordNuevo: body.passwordNuevo,
    repetirPassword: body.repetirPassword
  };
}

function actualizarEstadoEnArchivo(usuario, nuevoEstado) {
  return encolarEscritura(async () => {
    const stat = await fs.promises.stat(USUARIOS_PATH);
    const contenido = await fs.promises.readFile(USUARIOS_PATH, 'utf8');
    const eol = contenido.includes('\r\n') ? '\r\n' : '\n';
    const lineas = contenido.split(/\r?\n/);

    let encontrado = false;
    let actualizado = false;

    const nuevasLineas = lineas.map((linea) => {
      const limpia = linea.trim();
      if (!limpia || limpia.startsWith('#')) return linea;

      const partes = linea.split('|');
      if (partes.length < 4) return linea;

      if (partes[0].trim() === usuario) {
        encontrado = true;
        const estadoActual = (partes[4] || '').trim().toLowerCase();
        if (estadoActual !== nuevoEstado) {
          if (partes.length >= 5) {
            partes[4] = nuevoEstado;
          } else {
            partes.push(nuevoEstado);
          }
          actualizado = true;
          return partes.join('|');
        }
      }

      return linea;
    });

    if (!encontrado) {
      return { encontrado: false, actualizado: false };
    }

    if (actualizado) {
      await escribirUsuariosAtomico(nuevasLineas.join(eol), stat.mode);
    }

    return { encontrado: true, actualizado };
  });
}

function actualizarPasswordEnArchivo(usuario, passwordAnterior, passwordNuevo, repetirPassword) {
  return encolarEscritura(async () => {
    const reglaNueva = validarPasswordServidor(passwordNuevo);
    if (!reglaNueva.ok) {
      return { ok: false, statusCode: 400, error: `Formato inválido en "passwordNuevo": ${reglaNueva.error}` };
    }

    const stat = await fs.promises.stat(USUARIOS_PATH);
    const contenido = await fs.promises.readFile(USUARIOS_PATH, 'utf8');
    const eol = contenido.includes('\r\n') ? '\r\n' : '\n';
    const lineas = contenido.split(/\r?\n/);

    let indiceUsuario = -1;
    let partesUsuario = null;
    let duplicadoEnOtro = false;

    for (let i = 0; i < lineas.length; i += 1) {
      const limpia = lineas[i].trim();
      if (!limpia || limpia.startsWith('#')) continue;

      const partes = lineas[i].split('|');
      if (partes.length < 4) continue;

      const loginLinea = partes[0].trim();
      const claveLinea = partes[1].trim();

      if (loginLinea === usuario) {
        indiceUsuario = i;
        partesUsuario = partes;
      } else if (claveLinea === passwordNuevo) {
        duplicadoEnOtro = true;
      }
    }

    if (indiceUsuario === -1) {
      return { ok: false, statusCode: 404, error: 'Usuario no encontrado.' };
    }

    const passwordActual = partesUsuario[1].trim();
    if (passwordActual !== passwordAnterior) {
      return { ok: false, statusCode: 400, error: 'El PassWord Anterior no coincide con el registrado.' };
    }

    if (passwordNuevo === passwordAnterior || passwordNuevo === passwordActual) {
      return { ok: false, statusCode: 400, error: 'El PassWord Nuevo debe ser distinto al PassWord anterior.' };
    }

    if (passwordNuevo !== repetirPassword) {
      return { ok: false, statusCode: 400, error: 'Repetir PassWord Nuevo no coincide con el PassWord Nuevo.' };
    }

    if (duplicadoEnOtro) {
      return { ok: false, statusCode: 409, error: 'El PassWord Nuevo ya está registrado en otro usuario.' };
    }

    partesUsuario[1] = passwordNuevo;
    lineas[indiceUsuario] = partesUsuario.join('|');
    await escribirUsuariosAtomico(lineas.join(eol), stat.mode);

    return { ok: true, usuario };
  });
}

async function resolverRutaSegura(pathname) {
  if (pathname.includes('\0')) {
    return { errorStatus: 400, errorMsg: 'Ruta inválida.' };
  }

  const segmento = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const rutaObjetivo = path.resolve(ROOT_DIR, segmento || 'index.html');
  const relativa = path.relative(ROOT_DIR, rutaObjetivo);

  if (relativa.startsWith('..') || path.isAbsolute(relativa)) {
    return { errorStatus: 403, errorMsg: 'Acceso denegado.' };
  }

  let rootReal;
  let objetivoReal;
  try {
    rootReal = await fs.promises.realpath(ROOT_DIR);
    objetivoReal = await fs.promises.realpath(rutaObjetivo);
  } catch (_err) {
    return { errorStatus: 404, errorMsg: 'Archivo no encontrado.' };
  }

  const relReal = path.relative(rootReal, objetivoReal);
  if (relReal.startsWith('..') || path.isAbsolute(relReal)) {
    return { errorStatus: 403, errorMsg: 'Acceso denegado.' };
  }

  const stat = await fs.promises.stat(objetivoReal);
  if (stat.isDirectory()) {
    const indexPath = path.join(objetivoReal, 'index.html');
    try {
      const indexReal = await fs.promises.realpath(indexPath);
      const relIndex = path.relative(rootReal, indexReal);
      if (relIndex.startsWith('..') || path.isAbsolute(relIndex)) {
        return { errorStatus: 403, errorMsg: 'Acceso denegado.' };
      }
      const indexStat = await fs.promises.stat(indexReal);
      if (!indexStat.isFile()) {
        return { errorStatus: 404, errorMsg: 'Archivo no encontrado.' };
      }
      return { filePath: indexReal, size: indexStat.size };
    } catch (_err) {
      return { errorStatus: 404, errorMsg: 'Archivo no encontrado.' };
    }
  }

  if (!stat.isFile()) {
    return { errorStatus: 404, errorMsg: 'Archivo no encontrado.' };
  }

  return { filePath: objetivoReal, size: stat.size };
}

async function manejarPeticion(req, res) {
  const rawUrl = String(req.url || '/');
  if (/^https?:\/\//i.test(rawUrl)) {
    enviarTexto(res, 400, 'URL inválida.');
    return;
  }

  const rawPathname = rawUrl.split(/[?#]/)[0] || '/';
  let pathname;
  try {
    pathname = decodeURIComponent(rawPathname);
  } catch (_err) {
    enviarTexto(res, 400, 'Ruta mal codificada.');
    return;
  }

  if (pathname === '/api/usuarios/estado') {
    if (req.method !== 'POST') {
      enviarJson(res, 405, { ok: false, error: 'Método no permitido.' }, { Allow: 'POST' });
      return;
    }

    let body;
    try {
      body = await leerCuerpoJson(req);
    } catch (err) {
      const headers = err.statusCode === 413 ? { Connection: 'close' } : undefined;
      enviarJson(res, err.statusCode || 400, { ok: false, error: err.message || 'Solicitud inválida.' }, headers);
      return;
    }

    const validacion = validarPayloadEstado(body);
    if (!validacion.ok) {
      enviarJson(res, 400, { ok: false, error: validacion.error });
      return;
    }

    try {
      const resultado = await actualizarEstadoEnArchivo(validacion.usuario, validacion.estado);
      if (!resultado.encontrado) {
        enviarJson(res, 404, { ok: false, error: 'Usuario no encontrado.' });
        return;
      }

      enviarJson(res, 200, {
        ok: true,
        usuario: validacion.usuario,
        estado: validacion.estado,
        actualizado: resultado.actualizado
      });
    } catch (err) {
      console.error('Error al actualizar mUsuarios.txt:', err);
      enviarJson(res, 500, { ok: false, error: 'Error interno al actualizar el archivo de usuarios.' });
    }
    return;
  }

  if (pathname === '/api/usuarios/password') {
    if (req.method !== 'POST') {
      enviarJson(res, 405, { ok: false, error: 'Método no permitido.' }, { Allow: 'POST' });
      return;
    }

    let body;
    try {
      body = await leerCuerpoJson(req);
    } catch (err) {
      const headers = err.statusCode === 413 ? { Connection: 'close' } : undefined;
      enviarJson(res, err.statusCode || 400, { ok: false, error: err.message || 'Solicitud inválida.' }, headers);
      return;
    }

    const validacion = validarPayloadPassword(body);
    if (!validacion.ok) {
      enviarJson(res, 400, { ok: false, error: validacion.error });
      return;
    }

    try {
      const resultado = await actualizarPasswordEnArchivo(
        validacion.usuario,
        validacion.passwordAnterior,
        validacion.passwordNuevo,
        validacion.repetirPassword
      );
      if (!resultado.ok) {
        enviarJson(res, resultado.statusCode || 400, { ok: false, error: resultado.error });
        return;
      }

      enviarJson(res, 200, {
        ok: true,
        usuario: resultado.usuario
      });
    } catch (err) {
      console.error('Error al actualizar contraseña en mUsuarios.txt:', err);
      enviarJson(res, 500, { ok: false, error: 'Error interno al actualizar el archivo de usuarios.' });
    }
    return;
  }

  if (pathname.startsWith('/api/')) {
    enviarJson(res, 404, { ok: false, error: 'Ruta de API no encontrada.' });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    enviarTexto(res, 405, 'Método no permitido.');
    return;
  }

  const resolucion = await resolverRutaSegura(pathname);
  if (resolucion.errorStatus) {
    enviarTexto(res, resolucion.errorStatus, resolucion.errorMsg);
    return;
  }

  const ext = path.extname(resolucion.filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl = ext === '.txt' ? 'no-store' : 'no-cache';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': resolucion.size,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff'
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(resolucion.filePath);
  stream.on('error', (err) => {
    console.error('Error al leer archivo estático:', err);
    if (!res.headersSent) {
      enviarTexto(res, 500, 'Error interno al leer el archivo.');
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
}

function crearServidor() {
  return http.createServer((req, res) => {
    manejarPeticion(req, res).catch((err) => {
      console.error('Error no controlado en petición:', err);
      if (!res.headersSent) {
        enviarTexto(res, 500, 'Error interno del servidor.');
      } else {
        res.destroy();
      }
    });
  });
}

if (require.main === module) {
  const portRaw = process.env.PORT || '8000';
  const port = Number(portRaw);
  const host = process.env.HOST || '127.0.0.1';

  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`Puerto inválido: ${portRaw}`);
    process.exit(1);
  }

  const server = crearServidor();
  server.listen(port, host, () => {
    const addr = server.address();
    const puertoActivo = addr && typeof addr === 'object' ? addr.port : port;
    console.log(`NutriZoo LT disponible en http://${host}:${puertoActivo}/login.html`);
  });
}

module.exports = { crearServidor, actualizarEstadoEnArchivo, actualizarPasswordEnArchivo };
