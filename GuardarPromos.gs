const PLANILLA_PROMOS = '14-2Ckyvn9vVv-NCQzeSb7as-j33Ttk2CfpbgQUHZWh0';
const PESTANA_PROMOS = 'Seguimiento';
const ZONA_HORARIA_PROMOS = 'America/Argentina/Buenos_Aires';
const OPCIONES_PROMO = ['$5.000', 'Carga $5.000 y llevate $9.000'];
const MAX_OBSERVACIONES = 500;
const VIGENCIA_SESION = 8 * 60 * 60 * 1000;
const VENTANA_INTENTOS = 15 * 60 * 1000;

function doPost(evento) {
  const responder = datos => ContentService.createTextOutput(JSON.stringify(datos))
    .setMimeType(ContentService.MimeType.JSON);

  try {
    const cuerpo = evento?.postData?.contents;
    if (!cuerpo || cuerpo.length > 4096) return responder({ error: 'invalid_request' });
    const { accion, usuario, clave, token, carga, lote } = JSON.parse(cuerpo);
    const propiedades = PropertiesService.getScriptProperties();
    if (accion === 'login') return responder(iniciarSesion(propiedades, usuario, clave));

    const claveSesion = typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)
      ? 'sesion:' + huella(token)
      : null;
    const sesion = claveSesion && JSON.parse(propiedades.getProperty(claveSesion));
    if (!sesion || sesion.vence <= Date.now()) return responder({ error: 'authentication_required' });

    if (accion === 'sesion') return responder({ ok: true });
    if (accion === 'logout') {
      propiedades.deleteProperty(claveSesion);
      return responder({ ok: true });
    }
    const { vendedor, supervisor } = sesion;
    if (accion === 'contexto') return responder({ vendedor, supervisor, psr: buscarPSR(propiedades, vendedor) });
    if (accion === 'contar_lotes') return responder({ cantidad: contarLotes(vendedor) });
    if (accion === 'contar_promociones_exitosas') {
      return responder({ cantidad: contarPromocionesExitosas(vendedor) });
    }
    if (accion === 'consultar_lote') {
      if (!loteValido(lote)) return responder({ error: 'invalid_lot' });
      const hoja = SpreadsheetApp.openById(PLANILLA_PROMOS).getSheetByName(PESTANA_PROMOS);
      return responder({ duplicado: loteCargado(hoja, hoja.getLastRow(), lote) });
    }
    if (accion !== 'guardar' || !cargaValida(carga, true)) return responder({ error: 'invalid_record' });

    const psr = buscarPSR(propiedades, vendedor).reverse()
      .find(opcion => opcion.zona === carga.zona && opcion.codigo === carga.codigoPSR);
    if (!psr) return responder({ error: 'invalid_psr' });
    const registro = { ...carga, vendedor, supervisor, nombrePSR: psr.nombre };
    return responder(guardarRegistro(registro));
  } catch {
    return responder({ error: 'request_failed' });
  }
}

function guardarRegistro(carga) {
  if (!cargaValida(carga)) return { error: 'invalid_record' };
  const bloqueo = LockService.getScriptLock();
  bloqueo.waitLock(10000);
  try {
    const hoja = SpreadsheetApp.openById(PLANILLA_PROMOS).getSheetByName(PESTANA_PROMOS);
    const ultimaFila = hoja.getLastRow();
    const [[columnaID, columnaNombre]] = hoja.getRange('I1:J1').getValues();
    if (columnaID !== 'ID de carga' || columnaNombre !== 'Nombre PSR') {
      return { error: 'invalid_headers' };
    }
    const repetida = ultimaFila > 1 && hoja.getRange(2, 9, ultimaFila - 1, 1)
      .createTextFinder(carga.id).matchEntireCell(true).findNext();
    if (!repetida) {
      if (loteCargado(hoja, ultimaFila, carga.lote)) return { error: 'duplicate_lot' };
      if (hoja.getMaxColumns() === 10) hoja.insertColumnsAfter(10, 1);
      const encabezado = hoja.getRange('K1');
      const nombreColumna = encabezado.getValue();
      if (nombreColumna === '') encabezado.setValue('Observaciones');
      else if (nombreColumna !== 'Observaciones') return { error: 'invalid_headers' };

      const fechaRegistro = Utilities.formatDate(new Date(), ZONA_HORARIA_PROMOS, 'yyyy-MM-dd HH:mm:ss');
      const valores = [fechaRegistro, carga.vendedor, carga.supervisor, carga.zona,
        carga.codigoPSR, carga.lote, carga.linea, carga.promo, carga.id, carga.nombrePSR,
        carga.observaciones?.trim() ?? ''];
      const fila = hoja.getRange(ultimaFila + 1, 1, 1, valores.length);
      fila.setNumberFormat('@');
      fila.setValues([valores.map(valor => /^[=+\-@]/.test(valor) ? "'" + valor : valor)]);
      SpreadsheetApp.flush();
    }
    return { id: carga.id };
  } finally {
    bloqueo.releaseLock();
  }
}

function loteValido(lote) {
  return typeof lote === 'string' && /^[A-Z]{3}[0-9]{4}$/.test(lote);
}

function contarLotes(vendedor) {
  const hoja = SpreadsheetApp.openById(PLANILLA_PROMOS).getSheetByName(PESTANA_PROMOS);
  const filas = hoja.getLastRow() - 1;
  if (filas <= 0) return 0;

  const nombreVendedor = normalizarNombre(vendedor);
  const registros = hoja.getRange(2, 2, filas, 5).getDisplayValues(); // Vendedor (B) a lote (F).
  let cantidad = 0;
  for (const [nombre, , , , lote] of registros) {
    if (lote.trim() && normalizarNombre(nombre) === nombreVendedor) cantidad++;
  }
  return cantidad;
}

function contarPromocionesExitosas(vendedor) {
  const hoja = SpreadsheetApp.openById(PLANILLA_PROMOS).getSheetByName(PESTANA_PROMOS);
  const ultimaFila = hoja.getLastRow();
  const registros = hoja.getRange(1, 2, ultimaFila, 15).getDisplayValues(); // Vendedor (B) a resultado (P).
  const [encabezados, ...filas] = registros;
  if (normalizarNombre(encabezados[14]) !== '¿cumplio cargando la promo?') {
    throw new Error('No se encontró el resultado de la promoción en la columna P');
  }

  const nombreVendedor = normalizarNombre(vendedor);
  let cantidad = 0;
  for (const fila of filas) {
    if (normalizarNombre(fila[0]) === nombreVendedor && normalizarNombre(fila[14]) === 'si') cantidad++;
  }
  return cantidad;
}

function loteCargado(hoja, ultimaFila, lote) {
  if (ultimaFila <= 1) return false;
  const coincidencia = hoja.getRange(2, 6, ultimaFila - 1, 1)
    .createTextFinder('^\\s*' + lote + '\\s*$')
    .useRegularExpression(true).matchCase(false).matchEntireCell(true).findNext();
  return Boolean(coincidencia);
}

function cargaValida(carga, parcial = false) {
  if (!carga || typeof carga !== 'object') return false;
  const observaciones = carga.observaciones ?? '';
  if (typeof observaciones !== 'string' || observaciones.length > MAX_OBSERVACIONES) return false;
  const campos = ['fecha', 'zona', 'codigoPSR', 'lote', 'linea', 'promo', 'id'];
  if (!parcial) campos.push('vendedor', 'supervisor', 'nombrePSR');
  return campos.every(campo => typeof carga[campo] === 'string' && carga[campo].trim() && carga[campo].length <= 200)
    && /^\d{4}-\d{2}-\d{2}$/.test(carga.fecha)
    && loteValido(carga.lote)
    && /^[0-9]{10}$/.test(carga.linea)
    && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(carga.id)
    && OPCIONES_PROMO.includes(carga.promo);
}

function iniciarSesion(propiedades, usuario, clave) {
  if (typeof usuario !== 'string' || usuario.length > 200 || typeof clave !== 'string' || clave.length > 200) {
    return { error: 'invalid_credentials' };
  }
  const usuarioNormalizado = usuario.trim().toUpperCase();
  const bloqueo = LockService.getScriptLock();
  bloqueo.waitLock(10000);
  try {
    const configuracion = propiedades.getProperties();
    if (!configuracion.PROMOS_DATOS_DRIVE_ID) {
      return { error: 'not_configured' };
    }
    const ahora = Date.now();
    if (excedeIntentos(propiedades, configuracion, 'intentos:total', 300, ahora)) {
      return { error: 'too_many_attempts' };
    }
    let cuentas;
    try {
      cuentas = leerDatos(propiedades, 'caminantes.json');
    } catch {
      return { error: 'not_configured' };
    }
    const cuenta = cuentas.find(fila => fila.Usuario?.trim().toUpperCase() === usuarioNormalizado &&
      fila.Clave?.trim() && fila.Caminante?.trim() && fila.Supervisor?.trim());
    const claveIntentos = 'intentos:' + huella(usuarioNormalizado);
    if (cuenta && excedeIntentos(propiedades, configuracion, claveIntentos, 8, ahora)) {
      return { error: 'too_many_attempts' };
    }
    const verificador = huella(cuenta?.Clave ?? Utilities.getUuid());
    const ingresado = huella(clave);
    let diferencia = 0;
    for (let i = 0; i < verificador.length; i++) diferencia |= verificador.charCodeAt(i) ^ ingresado.charCodeAt(i);
    if (!cuenta || diferencia) return { error: 'invalid_credentials' };

    propiedades.deleteProperty(claveIntentos);
    for (const [nombre, valor] of Object.entries(configuracion)) {
      if ((nombre.startsWith('sesion:') || nombre.startsWith('intentos:')) &&
          JSON.parse(valor).vence <= ahora) propiedades.deleteProperty(nombre);
    }
    const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').toLowerCase();
    propiedades.setProperty('sesion:' + huella(token), JSON.stringify({
      vendedor: cuenta.Caminante.trim(),
      supervisor: cuenta.Supervisor.trim(),
      vence: ahora + VIGENCIA_SESION
    }));
    return { token };
  } finally {
    bloqueo.releaseLock();
  }
}

function excedeIntentos(propiedades, configuracion, nombre, maximo, ahora) {
  const guardado = JSON.parse(configuracion[nombre] ?? 'null');
  const intento = guardado?.vence > ahora ? guardado : { cantidad: 0, vence: ahora + VENTANA_INTENTOS };
  if (intento.cantidad >= maximo) return true;
  intento.cantidad++;
  configuracion[nombre] = JSON.stringify(intento);
  propiedades.setProperty(nombre, configuracion[nombre]);
  return false;
}

function huella(texto) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes);
}

function leerDatos(propiedades, nombre) {
  const carpeta = DriveApp.getFolderById(propiedades.getProperty('PROMOS_DATOS_DRIVE_ID'));
  const archivos = carpeta.getFilesByName(nombre);
  if (!archivos.hasNext()) throw new Error('Falta el archivo ' + nombre);
  const archivo = archivos.next();
  if (archivos.hasNext()) throw new Error('Hay más de un archivo llamado ' + nombre);
  const datos = JSON.parse(archivo.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, ''));
  if (!Array.isArray(datos)) throw new Error('JSON inválido: ' + nombre);
  return datos;
}

function normalizarNombre(valor) {
  return String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}

function buscarPSR(propiedades, vendedor) {
  const nombreVendedor = normalizarNombre(vendedor);
  const filas = leerDatos(propiedades, 'psragencia.json');
  const opciones = [];
  for (const fila of filas) {
    if (normalizarNombre(fila.Caminante) !== nombreVendedor) continue;
    const zona = String(fila.Zona ?? '').trim();
    const codigo = String(fila['Codigo PSR'] ?? '').trim();
    if (zona && codigo) opciones.push({ zona, codigo, nombre: String(fila['Nombre PSR'] ?? '').trim() });
  }
  return opciones;
}
