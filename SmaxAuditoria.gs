const TIPOS_RECLAMO_SMAX = [
  "Claro Pay - Modificación de datos personales",
  "Claro Pay - Pedidos varios",
  "Claro Comercios - Incentivos no acreditados",
  "Claro Comercios - Ajuste de saldo de PSR",
  "ITEC - ICB que no figuran en reportes",
  "ITEC - Baja de usuarios"
];
const ESTADOS_SMAX = ["En proceso", "Terminado", "Sin cierre"];
const TURSO_SMAX_URL_PREDETERMINADA = "libsql://auditoria-smax-movilgroup.aws-sa-east-1.turso.io";

function atenderSmax_(accion, cuenta, solicitud) {
  if (!["gerencia", "backoffice"].includes(cuenta.rol)) throw new Error("permisos");
  const propiedades = PropertiesService.getScriptProperties();
  const configEquipos = { equipos: propiedades.getProperty("AUDITORIA_EQUIPOS_URL") };
  if (accion === "guardarSmax" || accion === "editarSmax") {
    const equipos = equipoAgendaAutorizado_(cuenta, configEquipos);
    let reclamo;
    if (accion === "editarSmax") {
      reclamo = buscarReclamoEditableSmax_(solicitud.id);
      if (!reclamo) return { error: "smaxNoEncontrado" };
      equipos.push({ supervisor: reclamo.supervisor, vendedor: reclamo.caminante });
    }
    const { supervisor, caminante, tipoReclamo, etapas, fechaCierre } = validarGestionSmax_(solicitud, equipos);
    const numero = etapas[0].numero;
    const estadoFinal = etapas.at(-1).estado;
    // El CHECK de Turso conserva el código histórico para no requerir una migración.
    const estado = estadoFinal === "En proceso" ? "Enviado" : estadoFinal;
    if (reclamo) {
      if (numero !== reclamo.numero && !reclamo.puedeCambiarNumero) return { error: "smaxCambioNumero" };
      const resultado = consultarTursoSmax_(
        `UPDATE reclamos_smax_gestion
         SET numero = ?, supervisor = ?, caminante = ?, tipo_reclamo = ?, estado = ?, etapas = ?, fecha_cierre = ?
         WHERE numero = ? AND numero = (SELECT numero FROM reclamos_smax_ids WHERE id = ?)
           AND (numero = ? OR NOT EXISTS (SELECT 1 FROM reclamos_smax_ids WHERE numero = ?))
           AND NOT EXISTS (SELECT 1 FROM reclamos_smax WHERE numero = ?)`,
        [numero, supervisor, caminante, tipoReclamo, estado, JSON.stringify(etapas), fechaCierre,
          reclamo.numero, reclamo.id, numero, numero, numero]
      );
      if (resultado.affected_row_count === 1) return { ok: true };
      return { error: "smaxDuplicado" };
    }
    const resultado = consultarTursoSmax_(
      `INSERT INTO reclamos_smax_gestion
         (numero, supervisor, caminante, tipo_reclamo, estado, etapas, fecha_cierre, creado_por)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM reclamos_smax WHERE numero = ?)
         AND NOT EXISTS (SELECT 1 FROM reclamos_smax_ids WHERE numero = ?)
       ON CONFLICT(numero) DO NOTHING`,
      [numero, supervisor, caminante, tipoReclamo, estado, JSON.stringify(etapas), fechaCierre, cuenta.usuario, numero, numero]
    );
    return resultado.affected_row_count === 1 ? { ok: true } : { error: "smaxDuplicado" };
  }

  const respuesta = accion === "catalogoSmax" || solicitud.soloHistorial !== true
    ? catalogoGestionSmax_(cuenta, configEquipos) : {};
  if (accion === "catalogoSmax") return respuesta;
  try {
    respuesta.reclamos = listarReclamosTursoSmax_();
  } catch (error) {
    if (error.message === "smaxSinIds") {
      try {
        respuesta.reclamos = listarReclamosTursoSmax_(false);
        respuesta.puedeGuardar = false;
      } catch (alternativo) {
        error = alternativo;
      }
    }
    respuesta.errorReclamos = errorSmax_(error);
  }
  return respuesta;
}

function buscarReclamoEditableSmax_(id) {
  if (typeof id !== "string" || !/^[1-9]\d{0,18}$/.test(id)) throw new Error("smaxDatos");
  const resultado = consultarTursoSmax_(
    `SELECT gestion.numero, gestion.supervisor, gestion.caminante,
            EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = 'reclamos_smax_gestion_renombrar')
     FROM reclamos_smax_ids AS ids JOIN reclamos_smax_gestion AS gestion USING (numero)
     WHERE ids.id = ?`, [id]
  );
  const fila = resultado.rows[0];
  if (!fila) return null;
  const [numero, supervisor, caminante, migrado] = fila.map(celda => celda.value);
  return { id, numero, supervisor, caminante, puedeCambiarNumero: migrado === "1" };
}

function catalogoGestionSmax_(cuenta, configEquipos) {
  const respuesta = { tipos: TIPOS_RECLAMO_SMAX };
  try {
    respuesta.equipos = equipoAgendaAutorizado_(cuenta, configEquipos);
  } catch {
    respuesta.errorEquipos = "padronEquipo";
  }
  return respuesta;
}

function listarReclamosTursoSmax_(conIds = true) {
  const resultado = consultarTursoSmax_(
    `WITH historial AS (
       SELECT numero, '' AS descripcion, supervisor, caminante, tipo_reclamo, estado, etapas,
              fecha_cierre, creado_en, creado_por FROM reclamos_smax_gestion
       UNION ALL
       SELECT numero, descripcion, '', '', '', '', '[]', NULL, creado_en, creado_por FROM reclamos_smax
     )
     SELECT historial.*, ${conIds ? "ids.id" : "NULL"} FROM historial
     ${conIds ? "LEFT JOIN reclamos_smax_ids AS ids ON ids.numero = historial.numero" : ""}
     ORDER BY historial.creado_en DESC, historial.numero DESC`,
    []
  );
  return resultado.rows.map(fila => {
    const [numero, descripcion, supervisor, caminante, tipoReclamo, estado, etapas, fechaCierre, fecha, usuario, id]
      = fila.map(celda => celda.value ?? "");
    return { numero, descripcion, supervisor, caminante, tipoReclamo: corregirTipoSmax_(tipoReclamo),
      estado: normalizarEstadoSmax_(estado),
      etapas: leerEtapasSmax_(etapas), fechaCierre, fecha, usuario, id };
  });
}

function leerEtapasSmax_(texto) {
  try {
    const etapas = JSON.parse(texto);
    return Array.isArray(etapas) ? etapas.filter(etapa => etapa?.numero && etapa?.estado)
      .map(etapa => ({ ...etapa, estado: normalizarEstadoSmax_(etapa.estado) })) : [];
  } catch {
    return [];
  }
}

function normalizarEstadoSmax_(estado) {
  return estado === "Pendiente" || estado === "Enviado" ? "En proceso" : estado;
}

function errorSmax_(error) {
  if (/^smaxHttp:[1-5]\d{2}$/.test(error.message)) return error.message;
  return ["smaxConfiguracion", "smaxToken", "smaxEsquema", "smaxSinIds", "smaxConexion", "smaxSql", "smaxRespuesta"].includes(error.message)
    ? error.message : "smaxServicio";
}

function corregirTipoSmax_(tipo) {
  return tipo === "Claro Comercioes - Incentivos no acreditados"
    ? "Claro Comercios - Incentivos no acreditados" : tipo;
}

function validarGestionSmax_(solicitud, equipos) {
  const { supervisor, caminante } = solicitud;
  const tipoReclamo = corregirTipoSmax_(solicitud.tipoReclamo);
  if (!equipos.some(equipo => equipo.supervisor === supervisor && equipo.vendedor === caminante)
    || !TIPOS_RECLAMO_SMAX.includes(tipoReclamo)
    || !Array.isArray(solicitud.etapas) || !solicitud.etapas.length) throw new Error("smaxDatos");
  const numeros = new Set();
  const etapas = solicitud.etapas.map((etapa, i) => {
    const numero = campoSmax_(etapa?.numero, 80).toUpperCase();
    const estado = normalizarEstadoSmax_(etapa?.estado);
    const necesitaSeguimiento = i < solicitud.etapas.length - 1;
    if (numeros.has(numero) || !ESTADOS_SMAX.includes(estado)
      || necesitaSeguimiento !== (estado === "Sin cierre")) throw new Error("smaxDatos");
    numeros.add(numero);
    return { numero, estado };
  });
  const fechaCierre = solicitud.fechaCierre || null;
  if (etapas.at(-1).estado === "Terminado") {
    const dia = new Date(fechaCierre + "T00:00:00Z");
    if (typeof fechaCierre !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fechaCierre)
      || isNaN(dia.getTime()) || dia.toISOString().slice(0, 10) !== fechaCierre) throw new Error("smaxDatos");
  } else if (fechaCierre) {
    throw new Error("smaxDatos");
  }
  return { supervisor, caminante, tipoReclamo, etapas, fechaCierre };
}

function campoSmax_(valor, maximo) {
  if (typeof valor !== "string" || valor.length > maximo || !valor.trim()) throw new Error("smaxDatos");
  return valor.trim();
}

// Ejecutar desde el editor de Apps Script. No lee reclamos ni modifica la base.
function diagnosticarConexionSmax_() {
  let paso = "Conexión a Turso";
  try {
    consultarTursoSmax_("SELECT 1", []);
    paso = "Acceso a las tablas SMAX";
    consultarTursoSmax_(`SELECT gestion.numero, legado.numero, ids.id
      FROM reclamos_smax_gestion AS gestion, reclamos_smax AS legado, reclamos_smax_ids AS ids LIMIT 0`, []);
    console.log("SMAX: conexión y acceso a las tablas correctos.");
  } catch (error) {
    console.log(paso + ": " + errorSmax_(error));
  }
}

function consultarTursoSmax_(sql, parametros) {
  const propiedades = PropertiesService.getScriptProperties();
  const url = (propiedades.getProperty("TURSO_DATABASE_URL")?.trim() || TURSO_SMAX_URL_PREDETERMINADA)
    .replace(/^libsql:\/\//i, "https://");
  const token = propiedades.getProperty("TURSO_AUTH_TOKEN")?.trim();
  if (!/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+turso\.io\/?$/i.test(url) || !token) {
    throw new Error("smaxConfiguracion");
  }
  let respuesta;
  try {
    respuesta = UrlFetchApp.fetch(url.replace(/\/$/, "") + "/v2/pipeline", {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + token },
      followRedirects: false,
      muteHttpExceptions: true,
      payload: JSON.stringify({
        requests: [{
          type: "execute",
          stmt: { sql, args: parametros.map(value => value === null ? { type: "null" } : { type: "text", value }) }
        }, { type: "close" }]
      })
    });
  } catch {
    throw new Error("smaxConexion");
  }
  const codigo = respuesta.getResponseCode();
  if (codigo === 401 || codigo === 403) throw new Error("smaxToken");
  if (codigo !== 200) throw new Error("smaxHttp:" + codigo);
  let resultado;
  try {
    resultado = JSON.parse(respuesta.getContentText())?.results?.[0];
  } catch {
    throw new Error("smaxRespuesta");
  }
  if (resultado?.type === "error") {
    const mensaje = resultado.error?.message ?? "";
    if (/no such table.*\breclamos_smax_ids\b/i.test(mensaje)) throw new Error("smaxSinIds");
    if (/no such table|no such column/i.test(mensaje)) throw new Error("smaxEsquema");
    if (/authoriz|permission|read.?only/i.test(mensaje)) throw new Error("smaxToken");
    throw new Error("smaxSql");
  }
  if (resultado?.type !== "ok" || resultado.response?.type !== "execute" || !resultado.response.result) {
    throw new Error("smaxRespuesta");
  }
  return resultado.response.result;
}
