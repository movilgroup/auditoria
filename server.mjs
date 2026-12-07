import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const produccion = process.env.NODE_ENV === 'production';
const puerto = Number(process.env.PORT ?? process.env.PROMOS_PORT ?? 5518);
const destino = process.env.PROMOS_SCRIPT_URL ??
  'https://script.google.com/macros/s/AKfycbyx9HLCDQbNaNLhOi2nN-0pGWg1puowkPwzFCPZJA0Z9Xv93cbyV6GpgS384NWZ-eqM/exec';
const origen = new URL(process.env.PROMOS_ORIGIN ?? `http://127.0.0.1:${puerto}`).origin;
const destinoValido = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(destino);
if (produccion && (!origen.startsWith('https://') || !process.env.PROMOS_CUENTAS_JSON || !destinoValido)) {
  throw new Error('Producción requiere PROMOS_ORIGIN con HTTPS, PROMOS_CUENTAS_JSON y un Apps Script configurado.');
}

const normalizar = valor => String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const claveInterna = randomBytes(32);
const huella = clave => createHmac('sha256', claveInterna).update(clave).digest();
const cuentas = new Map();
const sesiones = new Map();
const intentos = new Map();
const duracionSesion = 8 * 60 * 60 * 1000;
const ventanaIntentos = 15 * 60 * 1000;

const datosCuentas = process.env.PROMOS_CUENTAS_JSON ?? await readFile(new URL('caminantes.json', import.meta.url), 'utf8');
for (const fila of JSON.parse(datosCuentas.replace(/^\uFEFF/, ''))) {
  if (!fila.Usuario?.trim() || !fila.Clave?.trim() || !fila.Caminante?.trim() || !fila.Supervisor?.trim()) continue;
  const usuario = fila.Usuario.trim();
  if (cuentas.has(usuario)) throw new Error('Hay usuarios duplicados en las cuentas de Promo.');
  cuentas.set(usuario, { huella: huella(fila.Clave), vendedor: fila.Caminante.trim(), supervisor: fila.Supervisor.trim() });
}
if (produccion && !cuentas.size) throw new Error('No hay cuentas completas para habilitar Promo.');

const archivoPSR = process.env.PROMOS_PSR_FILE ?? new URL('psragencia.json', import.meta.url);
const datosPSR = JSON.parse((await readFile(archivoPSR, 'utf8')).replace(/^\uFEFF/, ''));
const psrPorVendedor = new Map();
for (const fila of datosPSR) {
  const vendedor = normalizar(fila.Caminante);
  const zona = String(fila.Zona ?? '').trim();
  const codigo = String(fila['Codigo PSR'] ?? '').trim();
  if (!vendedor || !zona || !codigo) continue;
  if (!psrPorVendedor.has(vendedor)) psrPorVendedor.set(vendedor, []);
  psrPorVendedor.get(vendedor).push({ zona, codigo, nombre: fila['Nombre PSR'] ?? '' });
}

setInterval(() => {
  const ahora = Date.now();
  for (const [id, sesion] of sesiones) if (sesion.vence <= ahora) sesiones.delete(id);
  for (const [id, intento] of intentos) if (intento.vence <= ahora) intentos.delete(id);
}, 60000).unref();

const archivosPublicos = new Set([
  'index.html', 'Promo.html', 'promo-api.js', 'logo claro.png', 'logo_movil.png', 'loader.css', 'logo-loader.png'
]);
const tipos = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

function enviarJson(respuesta, estado, datos) {
  respuesta.writeHead(estado, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  respuesta.end(JSON.stringify(datos));
}

async function consultarScript(carga) {
  const respuesta = await fetch(destino, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ carga }),
    signal: AbortSignal.timeout(18000)
  });
  if (!respuesta.ok) throw new Error('Apps Script no respondió correctamente.');
  return respuesta.json();
}

async function leerJson(peticion) {
  let cuerpo = '';
  peticion.setEncoding('utf8');
  for await (const fragmento of peticion) {
    cuerpo += fragmento;
    if (cuerpo.length > 4096) throw new Error('Cuerpo demasiado grande');
  }
  return JSON.parse(cuerpo);
}

function idSesion(peticion) {
  return /(?:^|;\s*)promo_sesion=([a-f0-9]{64})(?:;|$)/.exec(peticion.headers.cookie ?? '')?.[1];
}

function perfilActivo(peticion) {
  const sesion = sesiones.get(idSesion(peticion));
  return sesion?.vence > Date.now() ? sesion.perfil : null;
}

function establecerCookie(respuesta, id, segundos) {
  respuesta.setHeader('Set-Cookie', `promo_sesion=${id}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${segundos}${produccion ? '; Secure' : ''}`);
}

function limitarIntentos(clave, maximo) {
  const ahora = Date.now();
  let intento = intentos.get(clave);
  if (!intento || intento.vence <= ahora) {
    intento = { cantidad: 0, vence: ahora + ventanaIntentos };
    intentos.set(clave, intento);
  }
  intento.cantidad += 1;
  return intento.cantidad > maximo;
}

async function gestionarSesion(peticion, respuesta) {
  if (peticion.method === 'GET') {
    return enviarJson(respuesta, perfilActivo(peticion) ? 200 : 401, {});
  }
  if (peticion.method === 'DELETE') {
    sesiones.delete(idSesion(peticion));
    establecerCookie(respuesta, '', 0);
    return enviarJson(respuesta, 200, {});
  }
  if (peticion.method !== 'POST') return enviarJson(respuesta, 405, { error: 'method_not_allowed' });

  const datos = await leerJson(peticion).catch(() => null);
  if (typeof datos?.usuario !== 'string' || typeof datos.clave !== 'string' || datos.clave.length > 200) {
    return enviarJson(respuesta, 400, { error: 'invalid_credentials' });
  }
  const usuario = datos.usuario.trim();
  const cuenta = cuentas.get(usuario);
  if (limitarIntentos('total', 300) || (cuenta && limitarIntentos(`usuario:${usuario}`, 8))) {
    return enviarJson(respuesta, 429, { error: 'too_many_attempts' });
  }
  if (!cuenta || !timingSafeEqual(huella(datos.clave), cuenta.huella)) {
    return enviarJson(respuesta, 401, { error: 'invalid_credentials' });
  }
  intentos.delete(`usuario:${usuario}`);
  sesiones.delete(idSesion(peticion));
  const id = randomBytes(32).toString('hex');
  const { vendedor, supervisor } = cuenta;
  sesiones.set(id, { perfil: { vendedor, supervisor }, vence: Date.now() + duracionSesion });
  establecerCookie(respuesta, id, duracionSesion / 1000);
  return enviarJson(respuesta, 200, {});
}

async function guardarPromo(peticion, respuesta) {
  if (peticion.method !== 'POST') return enviarJson(respuesta, 405, { error: 'method_not_allowed' });
  const perfil = perfilActivo(peticion);
  if (!perfil) return enviarJson(respuesta, 401, { error: 'authentication_required' });
  if (!destinoValido) return enviarJson(respuesta, 501, { error: 'not_configured' });

  const datos = await leerJson(peticion).catch(() => null);
  if (!datos || typeof datos.id !== 'string') {
    return enviarJson(respuesta, 400, { error: 'invalid_record' });
  }
  const { id, fecha, zona, codigoPSR, lote, linea, promo } = datos;
  const opciones = psrPorVendedor.get(normalizar(perfil.vendedor)) ?? [];
  const psr = opciones.findLast(opcion => opcion.zona === zona && opcion.codigo === codigoPSR);
  if (!psr) {
    return enviarJson(respuesta, 400, { error: 'invalid_psr' });
  }
  const carga = { id, fecha, zona, codigoPSR, nombrePSR: String(psr.nombre).trim(), lote, linea, promo, ...perfil };

  try {
    if ((await consultarScript(carga))?.id === carga.id) {
      return enviarJson(respuesta, 201, { id: carga.id });
    }
  } catch {
    // Si venció el plazo, un reintento con el mismo ID no duplica la fila.
  }
  enviarJson(respuesta, 502, { error: 'unconfirmed_write' });
}

createServer(async (peticion, respuesta) => {
  try {
    const ruta = new URL(peticion.url, origen).pathname;
    if (ruta.startsWith('/api/') && peticion.method !== 'GET' && peticion.headers.origin !== origen) {
      return enviarJson(respuesta, 403, { error: 'invalid_origin' });
    }
    if (ruta === '/api/sesion') return await gestionarSesion(peticion, respuesta);
    if (ruta === '/api/contexto' && peticion.method === 'GET') {
      const perfil = perfilActivo(peticion);
      if (!perfil) return enviarJson(respuesta, 401, { error: 'authentication_required' });
      const psr = psrPorVendedor.get(normalizar(perfil.vendedor)) ?? [];
      return enviarJson(respuesta, 200, { ...perfil, psr });
    }
    if (ruta === '/api/promos') return await guardarPromo(peticion, respuesta);
    const archivo = ruta === '/' ? 'index.html' : decodeURIComponent(ruta.slice(1));
    if (peticion.method !== 'GET' || !archivosPublicos.has(archivo)) {
      return enviarJson(respuesta, 404, { error: 'not_found' });
    }
    const contenido = await readFile(new URL(encodeURIComponent(archivo), import.meta.url));
    respuesta.writeHead(200, { 'Content-Type': tipos[extname(archivo)], 'Cache-Control': 'no-store' });
    respuesta.end(contenido);
  } catch {
    enviarJson(respuesta, 500, { error: 'request_failed' });
  }
}).listen(puerto, produccion ? '0.0.0.0' : '127.0.0.1', async () => {
  console.log(`Promo: ${origen}`);
  if (!destinoValido) return;

  try {
    const prueba = await consultarScript(null);
    if (['invalid_record', 'authentication_required'].includes(prueba?.error)) {
      console.log('Apps Script respondió correctamente. La prueba no escribió filas.');
    } else {
      console.error('Apps Script no aceptó la prueba. Revisá que esté publicada la versión actual.');
    }
  } catch {
    console.error('No se pudo comprobar Apps Script. Revisá la conexión y el despliegue.');
  }
});
