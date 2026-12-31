const ZONA_AGENDA = "America/Argentina/Buenos_Aires";
const PLANILLA_AGENDA_PREDETERMINADA = "1ICQXuGuZ8x4AQ-Zb7bZBxKIja3cFE0R4pA_Ajghdh4s";
const PADRON_AGENDA_PREDETERMINADO = "https://raw.githubusercontent.com/maximilianobboo/auditoria/main/psragencia.json";
const CLAVE_SECRETO_AGENDA = "AUDITORIA_AGENDA_SECRETO";
const ITEMS_AGENDA = ["ICB", "VCF", "Compra", "Claro Pay", "Referidos", "Inactivo"];
const ENCABEZADOS_AGENDA = [
  "Fecha y hora", "Mes", "Caminante", "Supervisor", "Zona", "Código PSR",
  "Nombre PSR", "Ítems a trabajar", "Acción a realizar", "ID de carga",
  "Cumplió", "Observaciones", "Agenda", "Fecha de modificación",
  "Tipo de registro", "Nombre y apellido", "Nombre de fantasía", "Domicilio",
  "Teléfono", "Email", "Modificado por", "Clave de solicitud"
];

function doPost(evento) {
  if (!evento) {
    console.log("doPost se ejecuta desde la aplicación. Para comprobar Turso, usá el diagnóstico de SMAX.");
    return;
  }
  if (/^text\/plain\b/i.test(evento.postData?.type ?? "")) {
    const texto = evento.postData.contents;
    let solicitud = {};
    try {
      if (texto.length <= 16384) solicitud = JSON.parse(texto) ?? {};
    } catch {
      // Cuerpo inválido: se devuelve el error genérico del servicio.
    }
    return responderAcceso_(solicitud.accion, solicitud);
  }
  try {
    const config = configuracionAgenda_();
    const usuario = cuentaDeSesion_(evento.parameter.token);
    const registro = validarAsignacion_(evento.parameter, usuario, config);
    const datos = Utilities.base64EncodeWebSafe(JSON.stringify({
      registro, token: evento.parameter.token, vence: Date.now() + 10 * 60 * 1000
    }));
    const ticket = datos + "." + firmaAgenda_(datos, secretoAgendaParaAsignar_());
    const resumen = escaparAgenda_(registro.vendedor + " · " + registro.fecha + " · "
      + (registro.tipo === "tarea" ? "Tarea: " + registro.nombrePsr : "Prospecto: " + registro.nombre));
    // El POST inicial solo prepara la vista. La escritura exige la confirmación en el sitio de Google.
    return paginaAgenda_(`
      <h1>Confirmar asignación</h1>
      <p>${resumen}</p>
      <button id="confirmar" type="button">${registro.tipo === "tarea" ? "Confirmar tarea" : "Confirmar"}</button>
      <p id="estado" role="status"></p>
      <div id="loader-guardado" role="status" hidden>
        <span class="rueda-guardado" aria-hidden="true"></span>
        Guardando…
      </div>
      <dialog id="carga-exitosa" aria-labelledby="titulo-exito" aria-describedby="mensaje-exito">
        <h2 id="titulo-exito">Carga exitosa</h2>
        <p id="mensaje-exito"></p>
        <form method="dialog">
          <button type="submit" autofocus>Aceptar</button>
        </form>
      </dialog>
      <style>
        #loader-guardado:not([hidden]) {
          position: fixed;
          inset: 0;
          z-index: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 12px;
          background: #000;
          color: #fff;
          font: 16px system-ui, sans-serif;
        }
        .rueda-guardado {
          width: 32px;
          height: 32px;
          border: 3px solid #666;
          border-top-color: #ff3333;
          border-radius: 50%;
        }
        @media (prefers-reduced-motion: no-preference) {
          .rueda-guardado { animation: girar-guardado .8s linear infinite; }
          @keyframes girar-guardado { to { transform: rotate(360deg); } }
        }
        #carga-exitosa {
          width: min(360px, calc(100vw - 32px));
          box-sizing: border-box;
          padding: 16px;
          border: 1px solid rgba(255, 255, 255, .3);
          border-radius: 16px;
          background: #000;
          color: #fff;
          box-shadow: 0 16px 48px rgba(0, 0, 0, .45);
          font: 14px system-ui, sans-serif;
        }
        #carga-exitosa::backdrop {
          background: rgba(0, 0, 0, .75);
          backdrop-filter: blur(3px);
        }
        #carga-exitosa h2 { margin: 0; font-size: 16px; }
        #carga-exitosa button {
          width: 100%;
          padding: 8px;
          border: 1px solid #1565c0;
          border-radius: 8px;
          background: #1565c0;
          color: #fff;
          font: inherit;
          cursor: pointer;
        }
        #carga-exitosa button:hover { background: #1976d2; }
      </style>
      <script>
        const boton = document.getElementById("confirmar");
        const estado = document.getElementById("estado");
        const loader = document.getElementById("loader-guardado");
        const exito = document.getElementById("carga-exitosa");
        const mensajeExito = document.getElementById("mensaje-exito");
        const errorGuardado = "No se pudo confirmar el guardado. Podés reintentar.";

        function finalizarGuardado(respuesta) {
          loader.hidden = true;
          if (respuesta?.ok === true) {
            mensajeExito.textContent = respuesta.mensaje;
            exito.showModal();
          } else {
            estado.textContent = respuesta?.mensaje || errorGuardado;
            boton.disabled = false;
            boton.focus();
          }
        }

        boton.onclick = () => {
          boton.disabled = true;
          estado.textContent = "";
          loader.hidden = false;
          google.script.run
            .withSuccessHandler(finalizarGuardado)
            .withFailureHandler(() => finalizarGuardado())
            .guardarAsignacionAgenda(${JSON.stringify(ticket)});
        };
      </script>`, config.volver);
  } catch (error) {
    return paginaAgenda_("<h1>No se pudo preparar la asignación</h1><p>"
      + escaparAgenda_(mensajeAgenda_(error)) + "</p>", volverAgenda_());
  }
}

function guardarAsignacionAgenda(ticket) {
  try {
    const config = configuracionAgenda_();
    if (typeof ticket !== "string" || !/^[\w=-]+\.[\w=-]+$/.test(ticket)) throw new Error("confirmacion");
    const [datos, firma] = ticket.split(".");
    const secreto = PropertiesService.getScriptProperties().getProperty(CLAVE_SECRETO_AGENDA);
    if (!secreto || secreto.length < 32 || firmaAgenda_(datos, secreto) !== firma) {
      throw new Error("confirmacion");
    }
    const { registro, token, vence } = JSON.parse(Utilities.newBlob(
      Utilities.base64DecodeWebSafe(datos)
    ).getDataAsString("UTF-8"));
    if (vence <= Date.now()) throw new Error("confirmacion");
    const usuario = cuentaDeSesion_(token);
    return asignarAgenda_(usuario, [registro], config);
  } catch (error) {
    return { ok: false, mensaje: mensajeAgenda_(error) };
  }
}

function asignarAgenda_(usuario, cargas, config = configuracionAgenda_()) {
  try {
    if (!Array.isArray(cargas) || !cargas.length || cargas.length > 2
      || cargas.some(carga => !carga || typeof carga !== "object")
      || new Set(cargas.map(carga => carga.tipo)).size !== cargas.length
      || new Set(cargas.map(carga => carga.id)).size !== cargas.length) throw new Error("datos");
    const registros = cargas.map(carga => validarAsignacion_(carga, usuario, config));
    const vendedor = registros[0].vendedor;
    if (registros.some(registro => registro.vendedor !== vendedor || registro.fecha !== registros[0].fecha)) {
      throw new Error("datos");
    }
    escribirAsignacionesAgenda_(registros, usuario, config);
    const mensaje = registros.length === 1 ? "La asignación quedó guardada" : "Las dos asignaciones quedaron guardadas";
    return { ok: true, mensaje: mensaje + " en la agenda de " + vendedor + "." };
  } catch (error) {
    return { ok: false, mensaje: mensajeAgenda_(error) };
  }
}

function escribirAsignacionesAgenda_(registros, usuario, config) {
  const hoja = SpreadsheetApp.openById(config.planilla).getSheetByName("Planificacion");
  if (!hoja) throw new Error("planilla");
  const bloqueo = LockService.getScriptLock();
  bloqueo.waitLock(10000);
  try {
    const encabezados = hoja.getRange(1, 1, 1, ENCABEZADOS_AGENDA.length).getValues()[0];
    if (!ENCABEZADOS_AGENDA.every((titulo, i) => encabezados[i] === titulo)) throw new Error("planilla");
    const ultima = hoja.getLastRow();
    const filasNuevas = [];
    for (const vigente of registros) {
      const existente = ultima > 1 && hoja.getRange(2, 10, ultima - 1, 1)
        .createTextFinder(vigente.id).matchEntireCell(true).findNext();
      if (!existente) {
        const ahora = new Date();
        const fechaAgenda = Utilities.parseDate(vigente.fecha, ZONA_AGENDA, "yyyy-MM-dd");
        // Usa el UUID compatible con Caminantes y no comparte su secuencia de IDs numéricos.
        filasNuevas.push([
          ahora, new Intl.DateTimeFormat("es-AR", { month: "long", timeZone: ZONA_AGENDA }).format(ahora),
          textoAgenda_(vigente.vendedor),
          textoAgenda_(vigente.supervisor), textoAgenda_(vigente.zona), textoAgenda_(vigente.codigo),
          textoAgenda_(vigente.nombrePsr), vigente.item, "", vigente.id, "",
          textoAgenda_(vigente.observaciones), fechaAgenda, "", vigente.tipo,
          ...["nombre", "fantasia", "domicilio", "telefono", "email"].map(campo => textoAgenda_(vigente[campo])),
          textoAgenda_(usuario.usuario), vigente.id
        ]);
      } else {
        const fila = hoja.getRange(existente.getRow(), 1, 1, ENCABEZADOS_AGENDA.length).getValues()[0];
        if (fila[2] !== vigente.vendedor || fila[3] !== vigente.supervisor
          || !(fila[12] instanceof Date) || Utilities.formatDate(fila[12], ZONA_AGENDA, "yyyy-MM-dd") !== vigente.fecha
          || fila[14] !== vigente.tipo || fila[20] !== usuario.usuario) {
          throw new Error("confirmacion");
        }
      }
    }
    if (filasNuevas.length) {
      // Caminantes también agrega filas y no comparte el bloqueo de este proyecto.
      for (const fila of filasNuevas) hoja.appendRow(fila);
      SpreadsheetApp.flush();
    }
  } finally {
    bloqueo.releaseLock();
  }
}

function configuracionAgenda_() {
  const propiedades = PropertiesService.getScriptProperties();
  const planilla = propiedades.getProperty("AGENDA_PLANILLA_ID")?.trim() || PLANILLA_AGENDA_PREDETERMINADA;
  const padron = propiedades.getProperty("AUDITORIA_PADRON_URL")?.trim() || PADRON_AGENDA_PREDETERMINADO;
  const equipos = propiedades.getProperty("AUDITORIA_EQUIPOS_URL");
  if (!/^https:\/\//.test(padron)) throw new Error("configuracion");
  return { planilla, padron, equipos, volver: propiedades.getProperty("AUDITORIA_AGENDAR_URL") };
}

function secretoAgendaParaAsignar_() {
  const propiedades = PropertiesService.getScriptProperties();
  const existente = propiedades.getProperty(CLAVE_SECRETO_AGENDA);
  if (existente?.length >= 32) return existente;

  const bloqueo = LockService.getScriptLock();
  bloqueo.waitLock(10000);
  try {
    const confirmado = propiedades.getProperty(CLAVE_SECRETO_AGENDA);
    if (confirmado?.length >= 32) return confirmado;
    const nuevo = Utilities.getUuid() + Utilities.getUuid();
    propiedades.setProperty(CLAVE_SECRETO_AGENDA, nuevo);
    return nuevo;
  } finally {
    bloqueo.releaseLock();
  }
}

function validarAsignacion_(carga, usuario, config) {
  if (usuario.rol === "backoffice") throw new Error("permisos");
  if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(carga.id ?? "")) throw new Error("datos");
  const fecha = carga.fecha;
  const dia = new Date(fecha + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha ?? "") || isNaN(dia.getTime())
    || dia.toISOString().slice(0, 10) !== fecha) throw new Error("datos");
  if (fecha < Utilities.formatDate(new Date(), ZONA_AGENDA, "yyyy-MM-dd")) throw new Error("fecha");
  if (carga.tipo !== "tarea" && carga.tipo !== "prospecto") throw new Error("datos");
  const equipo = equipoAgendaAutorizado_(usuario, config);
  const nombreVendedor = normalizarNombreAuditoria_(carga.vendedor);
  const titulares = equipo.filter(fila => normalizarNombreAuditoria_(fila.vendedor) === nombreVendedor);
  if (new Set(titulares.map(fila => fila.supervisor)).size !== 1) throw new Error("equipo");

  const registro = {
    id: carga.id, fecha, tipo: carga.tipo, vendedor: titulares[0].vendedor,
    supervisor: titulares[0].supervisor, observaciones: campoAgenda_(carga.observaciones, 500),
    psr: "", codigo: "", zona: "", nombrePsr: "", item: ""
  };
  if (carga.tipo === "tarea") {
    const psr = psrAutorizados_(usuario, config, titulares).find(fila =>
      JSON.stringify([String(fila["Codigo PSR"]).trim(), fila.Zona?.trim()]) === carga.psr);
    const items = carga.items === undefined ? [carga.item] : carga.items;
    if (!psr || !Array.isArray(items) || !items.length || items.length > ITEMS_AGENDA.length
      || new Set(items).size !== items.length || items.some(item => !ITEMS_AGENDA.includes(item))) {
      throw new Error("datos");
    }
    return { ...registro, psr: carga.psr, codigo: String(psr["Codigo PSR"]).trim(),
      zona: psr.Zona.trim(), nombrePsr: String(psr["Nombre PSR"] ?? "").trim(),
      items, item: items.join(", ") };
  }
  for (const campo of ["nombre", "fantasia", "domicilio", "telefono", "email"]) {
    registro[campo] = campoAgenda_(carga[campo], 200);
  }
  if (!registro.nombre || !/^\d*$/.test(registro.telefono)
    || (registro.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registro.email))) throw new Error("datos");
  return registro;
}

function consultarAgendaAuditoria_(cuenta, fecha, filtros = {}) {
  const seleccion = filtros.fechas ?? (fecha === "" || fecha === undefined ? [] : [fecha]);
  if (!Array.isArray(seleccion)) throw new Error("datos");
  for (const elegida of seleccion) {
    if (typeof elegida !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(elegida)) throw new Error("datos");
    const dia = new Date(elegida + "T00:00:00Z");
    if (isNaN(dia.getTime()) || dia.toISOString().slice(0, 10) !== elegida) throw new Error("datos");
  }
  const fechas = new Set(seleccion);
  const propiedades = PropertiesService.getScriptProperties();
  const alcance = alcanceVendedores_(cuenta, { equipos: propiedades.getProperty("AUDITORIA_EQUIPOS_URL") });
  const vendedores = alcance ? new Set(alcance) : null;
  const supervisorFiltro = cuenta.rol === "gerencia"
    ? normalizarNombreAuditoria_(campoAgenda_(filtros.supervisor, 200)) : "";
  const vendedorFiltro = cuenta.rol === "gerencia"
    ? normalizarNombreAuditoria_(campoAgenda_(filtros.vendedor, 200)) : "";
  const hoja = hojaConsultaAgenda_(propiedades);
  const total = hoja.getLastRow();
  if (total < 2) return [];
  const [encabezados, ...filas] = hoja.getRange(1, 1, total, 20).getValues();
  if (!ENCABEZADOS_AGENDA.slice(0, 20).every((titulo, i) => encabezados[i] === titulo)) throw new Error("planilla");
  return filas.flatMap(fila => {
    const vendedor = String(fila[2] ?? "").trim();
    const agenda = normalizarFechaConsulta_(fila[12]);
    const fechaAgenda = agenda || normalizarFechaConsulta_(fila[0]);
    const vendedorNormalizado = normalizarNombreAuditoria_(vendedor);
    if (!vendedor || (vendedores && !vendedores.has(vendedorNormalizado))) return [];
    if (fechas.size && !fechas.has(fechaAgenda)) return [];
    if (vendedorFiltro && vendedorNormalizado !== vendedorFiltro) return [];
    if (supervisorFiltro && normalizarNombreAuditoria_(fila[3]) !== supervisorFiltro) return [];
    const tipo = String(fila[14] || "tarea");
    const nombreProspecto = String(fila[15] ?? "").trim();
    const estado = String(fila[10] ?? "");
    return [{
      id: String(fila[9] ?? "").trim(), vendedor, fecha: fechaAgenda, tipo,
      detalle: tipo === "prospecto" ? nombreProspecto : [fila[6], fila[7]].filter(Boolean).join(" — "),
      codigoPsr: String(fila[5] ?? ""),
      nombrePsr: String(fila[6] ?? ""),
      item: tipo === "prospecto" ? "" : String(fila[7] ?? "").trim(),
      acciones: String(fila[8] ?? "").trim() || (tipo === "prospecto"
        ? (nombreProspecto ? "Prospecto: " + nombreProspecto : "Prospecto")
        : String(fila[7] ?? "")),
      estado,
      fechaReagendar: estado.trim().toLowerCase() === "no" ? agenda : "",
      observacion: String(fila[11] ?? ""),
      permiteObservacionReagenda: true
    }];
  }).sort((a, b) => b.fecha.localeCompare(a.fecha));
}

function hojaConsultaAgenda_(propiedades) {
  const planilla = propiedades.getProperty("AGENDA_PLANILLA_ID")?.trim() || PLANILLA_AGENDA_PREDETERMINADA;
  const hoja = SpreadsheetApp.openById(planilla).getSheetByName("Planificacion");
  if (!hoja) throw new Error("planilla");
  return hoja;
}

function actualizarCumplimientoAgenda_(cuenta, solicitud) {
  if (!["gerencia", "supervisor"].includes(cuenta.rol)) throw new Error("permisos");
  const id = campoAgenda_(solicitud.id, 120);
  const { cumplio, fechaReagendar } = solicitud;
  if (!id || !["si", "no"].includes(cumplio)) throw new Error("datos");
  const nota = cumplio === "no" ? campoAgenda_(solicitud.observacion, 500) : "";
  if (cumplio === "no") {
    if (typeof fechaReagendar !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fechaReagendar)) throw new Error("datos");
    const dia = new Date(fechaReagendar + "T00:00:00Z");
    if (isNaN(dia.getTime()) || dia.toISOString().slice(0, 10) !== fechaReagendar) throw new Error("datos");
  }

  const propiedades = PropertiesService.getScriptProperties();
  const alcance = alcanceVendedores_(cuenta, { equipos: propiedades.getProperty("AUDITORIA_EQUIPOS_URL") });
  const hoja = hojaConsultaAgenda_(propiedades);
  const bloqueo = LockService.getScriptLock();
  bloqueo.waitLock(10000);
  try {
    const encabezados = hoja.getRange(1, 1, 1, 14).getValues()[0];
    if (!ENCABEZADOS_AGENDA.slice(0, 14).every((titulo, i) => encabezados[i] === titulo)) throw new Error("planilla");
    const total = hoja.getLastRow();
    const coincidencias = total > 1
      ? hoja.getRange(2, 10, total - 1, 1).createTextFinder(id).matchEntireCell(true).matchCase(true).findAll()
      : [];
    if (coincidencias.length !== 1) throw new Error("registroAgenda");
    const numeroFila = coincidencias[0].getRow();
    const fila = hoja.getRange(numeroFila, 1, 1, 14).getValues()[0];
    const vendedor = normalizarNombreAuditoria_(fila[2]);
    if (!vendedor || (alcance && !alcance.includes(vendedor))) throw new Error("registroAgenda");

    if (cumplio === "no") {
      const hoy = Utilities.formatDate(new Date(), ZONA_AGENDA, "yyyy-MM-dd");
      const programada = normalizarFechaConsulta_(fila[12]) || normalizarFechaConsulta_(fila[0]);
      if (fechaReagendar < hoy || fechaReagendar < programada) throw new Error("fechaReagendar");
    }
    const estado = cumplio === "si" ? "Si" : "No";
    const agenda = cumplio === "no" ? Utilities.parseDate(fechaReagendar, ZONA_AGENDA, "yyyy-MM-dd") : fila[12];
    const observacionAnterior = String(fila[11] ?? "");
    // Un reintento inmediato no debe agregar otra copia de la misma nota.
    const anexar = nota && observacionAnterior !== nota && !observacionAnterior.endsWith("\n" + nota);
    const observacion = anexar ? [observacionAnterior, nota].filter(Boolean).join("\n") : observacionAnterior;
    const observacionCelda = anexar ? textoAgenda_(observacion) : hoja.getRange(numeroFila, 12).getFormula()
      || (typeof fila[11] === "string" ? textoAgenda_(fila[11]) : fila[11]);
    hoja.getRange(numeroFila, 11, 1, 4).setValues([[estado, observacionCelda, agenda, new Date()]]);
    SpreadsheetApp.flush();
    return {
      ok: true, estado, observacion,
      fecha: normalizarFechaConsulta_(agenda) || normalizarFechaConsulta_(fila[0]),
      fechaReagendar: cumplio === "no" ? fechaReagendar : ""
    };
  } finally {
    bloqueo.releaseLock();
  }
}

function normalizarFechaConsulta_(valor) {
  if (valor instanceof Date) return Utilities.formatDate(valor, ZONA_AGENDA, "yyyy-MM-dd");
  const texto = String(valor ?? "").trim();
  const iso = /^(\d{4}-\d{2}-\d{2})(?:$|[ T])/.exec(texto);
  if (iso) return iso[1];
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:$|\s)/.exec(texto);
  return local ? `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}` : "";
}

function campoAgenda_(valor, maximo) {
  if (valor == null) return "";
  if (typeof valor !== "string" || valor.length > maximo) throw new Error("datos");
  return valor.trim();
}

function firmaAgenda_(datos, secreto) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(datos, secreto));
}

function textoAgenda_(valor = "") {
  return valor ? "'" + valor : "";
}

function escaparAgenda_(valor) {
  const escapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(valor).replace(/[&<>"']/g, caracter => escapes[caracter]);
}

function volverAgenda_() {
  return PropertiesService.getScriptProperties().getProperty("AUDITORIA_AGENDAR_URL");
}

function paginaAgenda_(contenido, volver) {
  const enlace = /^https:\/\//.test(volver ?? "")
    ? '<p><a href="' + escaparAgenda_(volver) + '">Volver a Auditoría</a></p>'
    : "";
  return HtmlService.createHtmlOutput('<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">'
    + '<base target="_top"><title>Agenda de Auditoría</title></head><body><main>'
    + contenido + enlace + '</main></body></html>')
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function mensajeAgenda_(error) {
  const mensajes = {
    permisos: "Tu rol no permite asignar registros en Auditoría.",
    sesion: "Tu sesión no está activa. Volvé al inicio de Auditoría para ingresar.",
    equipo: "El vendedor no pertenece a tu equipo.",
    padronPsr: "No se pudo cargar el padrón de PSR. No se guardó la tarea; volvé a intentar.",
    fecha: "La fecha no puede ser anterior a hoy.",
    datos: "Revisá los datos de la asignación.",
    configuracion: "El servicio de asignación no está configurado.",
    planilla: "La pestaña Planificacion no tiene los encabezados esperados. No se guardó el registro.",
    confirmacion: "La confirmación no es válida o venció. Volvé a Auditoría e iniciá una nueva asignación."
  };
  return Object.hasOwn(mensajes, error.message) ? mensajes[error.message]
    : "No se pudo confirmar el guardado. Reintentá con la misma asignación.";
}
