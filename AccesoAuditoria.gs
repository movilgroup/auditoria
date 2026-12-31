const ID_PLANILLA_ACCESO = "1Ff3uHywqnXqFBrVNUyoaWsJLaOsct2HlhshucjopkgI";
const ID_PLANILLA_AUDITORIAS = "1lp5bO7UNnv2qycSZDCnOrv_O-SdzO3Z-XyGpUuZivT8";
const CLAVE_META_AUDITORIAS = "AUDITORIA_META_CANTIDAD";
const DURACION_SESION = 6 * 60 * 60;

function responderAcceso_(accion, solicitud) {
  let respuesta;
  try {
    if (accion === "ingresar") respuesta = ingresarAuditoria_(solicitud);
    else if (["catalogoSmax", "listarSmax", "guardarSmax", "editarSmax"].includes(accion)) {
      respuesta = atenderSmax_(accion, cuentaDeSesion_(solicitud.token), solicitud);
    } else if (accion === "resumenAuditorias") {
      respuesta = resumenAuditorias_(cuentaDeSesion_(solicitud.token));
    } else if (accion === "guardarMetaAuditorias") {
      respuesta = guardarMetaAuditorias_(cuentaDeSesion_(solicitud.token), solicitud.cantidad);
    } else if (accion === "asignarAgenda") {
      const cuenta = cuentaDeSesion_(solicitud.token);
      respuesta = asignarAgenda_(cuenta, solicitud.registros);
    } else if (accion === "actualizarCumplimientoAgenda") {
      respuesta = actualizarCumplimientoAgenda_(cuentaDeSesion_(solicitud.token), solicitud);
    } else if (["sesion", "equipo", "alcance", "consultaAgenda", "filtrosAgenda"].includes(accion)) {
      const cuenta = cuentaDeSesion_(solicitud.token);
      respuesta = { perfil: { nombre: cuenta.nombre, rol: cuenta.rol, auditoria: cuenta.auditoria } };
      if (accion === "equipo") {
        const config = configuracionAgenda_();
        let equipo;
        try {
          equipo = equipoAgendaAutorizado_(cuenta, config);
        } catch (error) {
          if (error.message === "configuracion") throw error;
          throw new Error("padronEquipo");
        }
        respuesta.caminantes = [...new Set(equipo.map(fila => fila.vendedor))];
        respuesta.puedeAsignar = cuenta.rol !== "backoffice";
        try {
          respuesta.psr = psrAutorizados_(cuenta, config, equipo);
        } catch (error) {
          if (error.message !== "padronPsr") throw error;
          respuesta.psr = [];
          respuesta.errorPsr = "padronPsr";
        }
      }
      if (accion === "alcance") respuesta.vendedores = alcanceVendedores_(cuenta);
      if (accion === "filtrosAgenda") {
        if (cuenta.rol !== "gerencia") throw new Error("permisos");
        respuesta.equipos = equipoAgendaAutorizado_(cuenta, configuracionAgenda_());
      }
      if (accion === "consultaAgenda") {
        respuesta.registros = consultarAgendaAuditoria_(cuenta, solicitud.fecha, solicitud);
        respuesta.incluyeConsultaMultiple = true;
      }
    } else if (accion === "salir") {
      if (tokenValido_(solicitud.token)) {
        CacheService.getScriptCache().remove("sesion:" + huellaAcceso_(solicitud.token));
      }
      respuesta = { ok: true };
    } else respuesta = { error: "datos" };
  } catch (error) {
    const conocidos = ["credenciales", "intentos", "permisos", "sesion", "configuracion", "datos", "padronEquipo",
      "smaxDatos", "smaxConfiguracion", "smaxServicio", "smaxToken", "smaxEsquema", "smaxSinIds", "smaxConexion",
      "smaxSql", "smaxRespuesta", "registroAgenda", "fechaReagendar"];
    respuesta = { error: conocidos.includes(error.message) || /^smaxHttp:[1-5]\d{2}$/.test(error.message)
      ? error.message : "servicio" };
  }
  return ContentService.createTextOutput(JSON.stringify(respuesta)).setMimeType(ContentService.MimeType.JSON);
}

function guardarMetaAuditorias_(cuenta, cantidad) {
  if (!["gerencia", "backoffice"].includes(cuenta.rol)) throw new Error("permisos");
  if (!Number.isSafeInteger(cantidad) || cantidad < 0) throw new Error("datos");
  PropertiesService.getScriptProperties().setProperty(CLAVE_META_AUDITORIAS, String(cantidad));
  return { ok: true, metaAuditorias: cantidad };
}

function resumenAuditorias_(cuenta) {
  if (!["gerencia", "backoffice"].includes(cuenta.rol)) throw new Error("permisos");
  const valorMeta = PropertiesService.getScriptProperties().getProperty(CLAVE_META_AUDITORIAS);
  const metaAuditorias = valorMeta === null ? null : Number(valorMeta);
  const hoja = SpreadsheetApp.openById(ID_PLANILLA_AUDITORIAS).getSheetByName("Auditorias");
  if (!hoja) throw new Error("servicio");
  const totalFilas = hoja.getLastRow();
  if (totalFilas < 2) {
    return { supervisores: [], desglose: [], ultimas: [], incluyeSemanas: true, incluyeFechas: true, metaAuditorias };
  }

  // A–D: fecha de carga, supervisor, categoría y caminante (vendedor).
  const filas = hoja.getRange(2, 1, totalFilas - 1, 4).getValues();
  const porSupervisor = new Map();
  const nombresSupervisor = new Map();
  const vendedores = new Map();
  const desglose = new Map();
  const ultimas = new Map();
  for (const [fechaCarga, nombre, categoria, caminante] of filas) {
    const supervisor = String(nombre ?? "").trim().replace(/\s+/g, " ");
    const tipo = String(categoria ?? "").trim();
    if (!supervisor || !tipo) continue;
    const clave = normalizarNombreAuditoria_(supervisor);
    if (!nombresSupervisor.has(clave)) nombresSupervisor.set(clave, supervisor);
    const nombreSupervisor = nombresSupervisor.get(clave);
    const nombreVendedor = String(caminante ?? "").trim().replace(/\s+/g, " ");
    const claveVendedor = normalizarNombreAuditoria_(nombreVendedor);
    if (!vendedores.has(claveVendedor)) vendedores.set(claveVendedor, nombreVendedor);

    const fecha = normalizarFechaConsulta_(fechaCarga);
    const mes = /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(fecha) ? fecha.slice(0, 7) : "";
    const dia = mes ? Number(fecha.slice(8, 10)) : 0;
    const semana = dia >= 1 && dia <= 31 ? Math.ceil(dia / 7) : null;
    const fechaDia = semana === null ? "" : fecha;
    const id = JSON.stringify([clave, claveVendedor, mes, fechaDia]);
    const datos = { supervisor: nombreSupervisor, vendedor: vendedores.get(claveVendedor), mes, semana, fecha: fechaDia };
    if (["auditoria", "auditorias"].includes(normalizarNombreAuditoria_(tipo))) {
      const grupo = porSupervisor.get(clave) || { supervisor: nombreSupervisor, cantidad: 0 };
      grupo.cantidad++;
      porSupervisor.set(clave, grupo);
      const fila = desglose.get(id) || { ...datos, cantidad: 0 };
      fila.cantidad++;
      desglose.set(id, fila);
    }
    if (mes && claveVendedor) {
      const [, hora = "0", minuto = "00", segundo = "00"] =
        /[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(fechaCarga)) || [];
      const momento = fechaCarga instanceof Date
        ? Utilities.formatDate(fechaCarga, ZONA_AGENDA, "yyyy-MM-dd'T'HH:mm:ss.SSS")
        : `${fecha}T${hora.padStart(2, "0")}:${minuto}:${segundo}.000`;
      if (!ultimas.has(id) || ultimas.get(id).momento <= momento) ultimas.set(id, { ...datos, fecha, momento, tipo });
    }
  }
  return { supervisores: [...porSupervisor.values()], desglose: [...desglose.values()],
    ultimas: [...ultimas.values()], incluyeSemanas: true, incluyeFechas: true, metaAuditorias };
}

function ingresarAuditoria_(solicitud) {
  const usuario = typeof solicitud.usuario === "string" ? solicitud.usuario.trim().toLowerCase() : "";
  const clave = solicitud.clave;
  if (!usuario || usuario.length > 120 || typeof clave !== "string" || !clave || clave.length > 256) {
    throw new Error("credenciales");
  }
  const reloj = LockService.getScriptLock();
  reloj.waitLock(10000);
  try {
    const cache = CacheService.getScriptCache();
    const claveIntentos = "intentos:" + huellaAcceso_(usuario);
    const intentos = Number(cache.get(claveIntentos) || "0");
    if (intentos >= 5) throw new Error("intentos");
    const cuenta = buscarCuentaAuditoria_(usuario, true);
    // Se comparan huellas de longitud fija, sin devolver ni registrar las claves.
    const recibida = huellaAcceso_(clave);
    const esperada = huellaAcceso_(cuenta?.clave || Utilities.getUuid());
    let diferencia = 0;
    for (let i = 0; i < recibida.length; i++) diferencia |= recibida.charCodeAt(i) ^ esperada.charCodeAt(i);
    if (!cuenta?.clave || diferencia) {
      cache.put(claveIntentos, String(intentos + 1), 15 * 60);
      throw new Error("credenciales");
    }
    exigirRolAuditoria_(cuenta);
    cache.remove(claveIntentos);
    const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
    cache.put("sesion:" + huellaAcceso_(token), usuario, DURACION_SESION);
    return { token, perfil: { nombre: cuenta.nombre, rol: cuenta.rol, auditoria: cuenta.auditoria } };
  } finally {
    reloj.releaseLock();
  }
}

function cuentaDeSesion_(token) {
  const usuario = tokenValido_(token) && CacheService.getScriptCache().get("sesion:" + huellaAcceso_(token));
  if (!usuario) throw new Error("sesion");
  const cuenta = buscarCuentaAuditoria_(usuario, false);
  if (!cuenta) throw new Error("sesion");
  exigirRolAuditoria_(cuenta);
  return cuenta;
}

function buscarCuentaAuditoria_(usuario, conClave) {
  const propiedades = PropertiesService.getScriptProperties();
  const hoja = SpreadsheetApp.openById(propiedades.getProperty("AUDITORIA_ROL_PLANILLA_ID")
    || ID_PLANILLA_ACCESO).getSheetByName("Rol");
  if (!hoja || hoja.getRange(1, 1, 1, 4).getDisplayValues()[0].join("|") !== "Caminante|Usuario|Clave|Rol") {
    throw new Error("configuracion");
  }
  const filas = hoja.getLastRow() - 1;
  if (filas < 1) return null;
  const indices = hoja.getRange(2, 2, filas, 1).getDisplayValues()
    .flat().map((valor, i) => valor.trim().toLowerCase() === usuario ? i + 2 : 0).filter(Boolean);
  if (indices.length !== 1) return null;
  const fila = indices[0];
  const nombre = hoja.getRange(fila, 1).getDisplayValue().trim();
  const rolEnHoja = hoja.getRange(fila, 4).getDisplayValue().trim().toLowerCase();
  const rol = rolEnHoja === "admin" ? "gerencia" : rolEnHoja;
  const mapeos = JSON.parse(propiedades.getProperty("AUDITORIA_ALIAS_SUPERVISORES") || "{}");
  const alias = Object.hasOwn(mapeos, usuario) ? mapeos[usuario] : {};
  return { usuario, nombre, rol, padron: alias.padron || nombre, auditoria: alias.auditoria || nombre,
    ...(conClave ? { clave: hoja.getRange(fila, 3).getDisplayValue() } : {}) };
}

function exigirRolAuditoria_(cuenta) {
  if (!cuenta.nombre || !["supervisor", "gerencia", "backoffice"].includes(cuenta.rol)) throw new Error("permisos");
}

function alcanceVendedores_(cuenta, config) {
  if (cuenta.rol !== "supervisor") return null;
  return [...new Set(equipoAgendaAutorizado_(cuenta, config ?? configuracionAgenda_())
    .map(fila => normalizarNombreAuditoria_(fila.vendedor)))];
}

function psrAutorizados_(cuenta, config, equipo = equipoAgendaAutorizado_(cuenta, config)) {
  if (!equipo.length) return [];
  const registros = leerPadronPsr_(config);
  const vendedores = new Set(equipo.map(fila => normalizarNombreAuditoria_(fila.vendedor)));
  return registros.filter(fila => fila && vendedores.has(normalizarNombreAuditoria_(fila.Caminante)))
    .map(fila => ({
      Caminante: fila.Caminante, Supervisor: fila.Supervisor, Zona: fila.Zona,
      "Codigo PSR": fila["Codigo PSR"], "Nombre PSR": fila["Nombre PSR"]
    }));
}

function leerPadronPsr_(config) {
  try {
    const respuesta = UrlFetchApp.fetch(config.padron, { muteHttpExceptions: true });
    if (respuesta.getResponseCode() === 200) {
      const registros = JSON.parse(respuesta.getContentText("UTF-8"));
      if (Array.isArray(registros)) return registros;
    }
  } catch {
    // La copia incluida permite consultar y validar aunque falle la descarga.
  }
  if (config.padron !== PADRON_AGENDA_PREDETERMINADO || config.planilla !== PLANILLA_AGENDA_PREDETERMINADA
    || typeof PADRON_PSR_RESPALDO_GZIP !== "string") throw new Error("padronPsr");
  try {
    const comprimido = Utilities.newBlob(Utilities.base64Decode(PADRON_PSR_RESPALDO_GZIP), "application/gzip");
    const filas = JSON.parse(Utilities.ungzip(comprimido).getDataAsString("UTF-8"));
    return filas.map(([Caminante, Supervisor, Zona, codigo, nombre]) => ({
      Caminante, Supervisor, Zona, "Codigo PSR": codigo, "Nombre PSR": nombre
    }));
  } catch {
    throw new Error("padronPsr");
  }
}

function equipoAgendaAutorizado_(cuenta, config) {
  let pares;
  if (config.equipos) {
    const equipos = JSON.parse(UrlFetchApp.fetch(config.equipos).getContentText("UTF-8"));
    pares = Object.entries(equipos).flatMap(([supervisor, vendedores]) =>
      vendedores.map(vendedor => [supervisor, vendedor]));
  } else {
    const origen = PropertiesService.getScriptProperties().getProperty("AUDITORIA_ROL_PLANILLA_ID") || ID_PLANILLA_ACCESO;
    const hoja = SpreadsheetApp.openById(origen).getSheetByName("Caminantes");
    if (!hoja || hoja.getRange(1, 1, 1, 2).getDisplayValues()[0].join("|") !== "Supervisor|Caminante") {
      throw new Error("configuracion");
    }
    const filas = hoja.getLastRow() - 1;
    pares = filas > 0 ? hoja.getRange(2, 1, filas, 2).getDisplayValues() : [];
  }
  const equipo = pares.map(([supervisor, vendedor]) => ({
    supervisor: String(supervisor ?? "").trim(), vendedor: String(vendedor ?? "").trim()
  })).filter(fila => fila.supervisor && fila.vendedor);
  if (cuenta.rol !== "supervisor") return equipo;
  const nombre = normalizarNombreAuditoria_(cuenta.auditoria);
  const nombrePadron = normalizarNombreAuditoria_(cuenta.padron);
  const grupos = [...new Set(equipo.map(fila => fila.supervisor))].filter(grupo => {
    const completo = normalizarNombreAuditoria_(grupo);
    const sinZona = normalizarNombreAuditoria_(grupo.slice(grupo.indexOf("-") + 1));
    return [nombre, nombrePadron].some(alias => alias && [completo, sinZona].includes(alias));
  });
  return grupos.length === 1 ? equipo.filter(fila => fila.supervisor === grupos[0]) : [];
}

function normalizarNombreAuditoria_(nombre) {
  return String(nombre ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().split(/[\s,]+/).filter(Boolean).sort().join(" ");
}

function huellaAcceso_(valor) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, valor));
}

function tokenValido_(token) {
  return typeof token === "string" && /^[a-f0-9]{64}$/i.test(token);
}
