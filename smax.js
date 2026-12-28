const formularioSmax = document.getElementById("formulario-smax");
const guardarSmax = document.getElementById("guardar-smax");
const agregarSmax = document.getElementById("nuevo-smax");
const dialogoSmax = document.getElementById("dialogo-smax");
const estadoFormularioSmax = document.getElementById("estado-formulario-smax");
const estadoSmax = document.getElementById("estado-smax");
const loaderHistorialSmax = document.getElementById("loader-historial-smax");
const loaderGuardadoSmax = document.getElementById("loader-guardado-smax");
const cantidadSmax = document.getElementById("cantidad-smax");
const filtroNumeroSmax = document.getElementById("filtro-numero-smax");
const filtroAnioSmax = document.getElementById("filtro-anio-smax");
const filtroMesSmax = document.getElementById("filtro-mes-smax");
const filtroEstadoSmax = document.getElementById("filtro-estado-smax");
const listaSmax = document.getElementById("lista-smax");
const sinReclamosSmax = document.getElementById("sin-reclamos-smax");
const supervisorSmax = document.getElementById("supervisor-smax");
const caminanteSmax = document.getElementById("caminante-smax");
const tipoSmax = document.getElementById("tipo-smax");
const etapasSmax = document.getElementById("etapas-smax");
const plantillaSmax = document.getElementById("plantilla-etapa-smax");
const plantillaEditarSmax = document.getElementById("plantilla-editar-smax");
const cierreSmax = document.getElementById("cierre-smax");
const fechaCierreSmax = document.getElementById("fecha-cierre-smax");
let vistaSmax = 0;
let equiposSmax = [];
let historialSmax = [];
let reclamoEnEdicionSmax = null;
const fechaLocalSmax = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Argentina/Buenos_Aires"
});
const nombreMesSmax = new Intl.DateTimeFormat("es-AR", { month: "long", timeZone: "UTC" });
const tiposSmaxLocales = [
  "Claro Pay - Modificación de datos personales",
  "Claro Pay - Pedidos varios",
  "Claro Comercios - Incentivos no acreditados",
  "Claro Comercios - Ajuste de saldo de PSR",
  "ITEC - ICB que no figuran en reportes",
  "ITEC - Baja de usuarios"
];
const mensajesSmax = {
  datos: "Publicá el Apps Script actualizado para habilitar SMAX.",
  smaxConfiguracion: "Todavía no está configurada la conexión a Turso.",
  smaxToken: "Turso rechazó el acceso. Revisá que TURSO_AUTH_TOKEN sea de esta base y permita leer y guardar.",
  smaxEsquema: "Faltan las tablas de SMAX. Ejecutá smax.sql en la base de Turso.",
  smaxSinIds: "Falta la actualización de los IDs de reclamo. Ejecutá el smax.sql actualizado en Turso.",
  smaxConexion: "Apps Script no pudo completar la conexión con Turso.",
  smaxSql: "Turso rechazó la operación SQL de SMAX. Verificá que se haya ejecutado el esquema completo.",
  smaxRespuesta: "Turso respondió, pero no devolvió un resultado válido para SMAX.",
  smaxServicio: "No se pudo completar la consulta de SMAX. Volvé a abrir la sección para reintentar.",
  smaxDatos: "Revisá los campos del reclamo, los números SMAX y la fecha de cierre.",
  smaxDuplicado: "Ya existe un reclamo con ese número.",
  smaxNoEncontrado: "El reclamo ya no está disponible. Volvé a abrir SMAX para actualizar el historial.",
  smaxCambioNumero: "Para cambiar el número SMAX inicial, aplicá el smax.sql actualizado en Turso.",
  sesion: "Tu sesión venció. Ingresá nuevamente.",
  permisos: "Tu rol no tiene acceso a SMAX."
};

function mensajeErrorSmax(codigo) {
  const http = /^smaxHttp:(\d{3})$/.exec(codigo ?? "");
  return http ? "Turso devolvió el error HTTP " + http[1] + "." : mensajesSmax[codigo];
}

function limpiarSmax() {
  vistaSmax++;
  dialogoSmax.close();
  reclamoEnEdicionSmax = null;
  reiniciarFormularioSmax();
  restablecerHistorialSmax();
  equiposSmax = [];
  completarSelectSmax(supervisorSmax, [], "Seleccioná un supervisor");
  completarSelectSmax(tipoSmax, [], "Seleccioná un tipo de reclamo");
  supervisorSmax.disabled = tipoSmax.disabled = true;
  formularioSmax.inert = false;
  loaderHistorialSmax.hidden = loaderGuardadoSmax.hidden = true;
  guardarSmax.disabled = true;
  agregarSmax.disabled = true;
  estadoSmax.textContent = "";
  estadoFormularioSmax.textContent = "";
  sinReclamosSmax.hidden = true;
  listaSmax.replaceChildren();
}

function restablecerHistorialSmax() {
  historialSmax = [];
  filtroNumeroSmax.value = "";
  filtroNumeroSmax.classList.remove("filtro-smax-activo");
  completarSelectSmax(filtroAnioSmax, [], "Todos");
  completarSelectSmax(filtroMesSmax, [], "Todos");
  filtroEstadoSmax.value = "";
  filtroNumeroSmax.disabled = filtroAnioSmax.disabled = filtroMesSmax.disabled = filtroEstadoSmax.disabled = true;
  cantidadSmax.textContent = "—";
}

function etiquetaTipoSmax(tipo) {
  return tipo === "Claro Comercioes - Incentivos no acreditados"
    ? "Claro Comercios - Incentivos no acreditados" : tipo;
}

function completarSelectSmax(selector, opciones, placeholder, etiqueta = nombre => nombre) {
  selector.replaceChildren(new Option(placeholder, ""), ...opciones.map(nombre => new Option(etiqueta(nombre), nombre)));
}

function actualizarCaminantesSmax() {
  const nombres = equiposSmax.filter(equipo => equipo.supervisor === supervisorSmax.value)
    .map(equipo => equipo.vendedor);
  if (reclamoEnEdicionSmax?.supervisor === supervisorSmax.value) nombres.push(reclamoEnEdicionSmax.caminante);
  completarSelectSmax(caminanteSmax, [...new Set(nombres)].sort(new Intl.Collator("es-AR").compare),
    "Seleccioná un caminante");
  caminanteSmax.disabled = !nombres.length;
}

function agregarEtapaSmax() {
  const indice = etapasSmax.children.length + 1;
  const etapa = plantillaSmax.content.firstElementChild.cloneNode(true);
  etapa.querySelector("legend").textContent = indice === 1 ? "Reclamo inicial" : "Seguimiento " + (indice - 1);
  const numero = etapa.querySelector("input");
  const estado = etapa.querySelector("select");
  numero.id = "numero-etapa-smax-" + indice;
  estado.id = "estado-etapa-smax-" + indice;
  etapa.querySelector(".etiqueta-numero-smax").htmlFor = numero.id;
  etapa.querySelector(".etiqueta-estado-smax").htmlFor = estado.id;
  estado.addEventListener("change", () => {
    while (etapa.nextElementSibling) etapa.nextElementSibling.remove();
    if (estado.value === "Sin cierre") agregarEtapaSmax();
    cierreSmax.hidden = estado.value !== "Terminado";
    fechaCierreSmax.disabled = cierreSmax.hidden;
    fechaCierreSmax.value = "";
  });
  etapasSmax.append(etapa);
  return etapa;
}

function reiniciarFormularioSmax() {
  formularioSmax.reset();
  actualizarCaminantesSmax();
  etapasSmax.replaceChildren();
  agregarEtapaSmax();
  cierreSmax.hidden = fechaCierreSmax.disabled = true;
  fechaCierreSmax.value = "";
}

supervisorSmax.addEventListener("change", actualizarCaminantesSmax);
reiniciarFormularioSmax();
document.getElementById("borrar-smax").addEventListener("click", () => {
  reiniciarFormularioSmax();
  estadoFormularioSmax.textContent = "";
  supervisorSmax.focus();
});
agregarSmax.addEventListener("click", () => {
  reclamoEnEdicionSmax = null;
  supervisorSmax.querySelector("[data-historico]")?.remove();
  reiniciarFormularioSmax();
  document.getElementById("titulo-dialogo-smax").textContent = "Agregar reclamo";
  guardarSmax.disabled = supervisorSmax.disabled;
  estadoFormularioSmax.textContent = "";
  dialogoSmax.showModal();
});
document.getElementById("cancelar-smax").addEventListener("click", () => dialogoSmax.close());
dialogoSmax.addEventListener("cancel", event => {
  if (formularioSmax.inert) event.preventDefault();
});

function actualizarMesesSmax() {
  const anterior = filtroMesSmax.value;
  const meses = [...new Set(historialSmax.filter(registro => !filtroAnioSmax.value || registro.anio === filtroAnioSmax.value)
    .map(registro => registro.mes).filter(Boolean))].sort();
  completarSelectSmax(filtroMesSmax, meses, "Todos",
    mes => nombreMesSmax.format(new Date(Date.UTC(2000, Number(mes) - 1, 1))));
  if (meses.includes(anterior)) filtroMesSmax.value = anterior;
  filtroMesSmax.disabled = !meses.length;
}

function mostrarHistorialSmax() {
  const numero = filtroNumeroSmax.value.trim().toUpperCase();
  filtroNumeroSmax.classList.toggle("filtro-smax-activo", Boolean(numero));
  const reclamos = historialSmax.filter(registro =>
    (!filtroAnioSmax.value || registro.anio === filtroAnioSmax.value)
    && (!filtroMesSmax.value || registro.mes === filtroMesSmax.value)
    && (!filtroEstadoSmax.value || registro.estado === filtroEstadoSmax.value)
    && (!numero || [registro.numero, ...registro.etapas.map(etapa => etapa.numero)]
      .some(valor => String(valor ?? "").toUpperCase().includes(numero))));
  cantidadSmax.textContent = reclamos.length.toLocaleString("es-AR");
  sinReclamosSmax.hidden = reclamos.length > 0 || historialSmax.length === 0;
  listaSmax.replaceChildren();
  for (const registro of reclamos) {
    const cierre = registro.fechaCierre?.split("-").reverse().join("/");
    const fila = listaSmax.insertRow();
    for (const valor of [registro.fechaCarga, registro.supervisor, registro.caminante, registro.numero,
      etiquetaTipoSmax(registro.tipoReclamo)]) {
      fila.insertCell().textContent = valor || "—";
    }
    const estado = document.createElement("span");
    estado.className = "estado-reclamo-smax";
    estado.dataset.estado = registro.estado ?? "";
    estado.textContent = registro.estado || "—";
    fila.insertCell().append(estado);
    fila.insertCell().textContent = cierre || "—";
    const acciones = fila.insertCell();
    if (registro.id && registro.supervisor && registro.caminante && registro.tipoReclamo) {
      const boton = plantillaEditarSmax.content.firstElementChild.cloneNode(true);
      boton.setAttribute("aria-label", "Editar reclamo " + registro.numero);
      boton.disabled = agregarSmax.disabled;
      boton.addEventListener("click", () => abrirEdicionSmax(registro));
      acciones.append(boton);
    } else {
      acciones.textContent = "—";
    }
  }
}

function abrirEdicionSmax(registro) {
  reclamoEnEdicionSmax = registro;
  supervisorSmax.querySelector("[data-historico]")?.remove();
  reiniciarFormularioSmax();
  if (![...supervisorSmax.options].some(opcion => opcion.value === registro.supervisor)) {
    const opcion = new Option(registro.supervisor, registro.supervisor);
    opcion.dataset.historico = "";
    supervisorSmax.add(opcion);
  }
  supervisorSmax.value = registro.supervisor;
  actualizarCaminantesSmax();
  caminanteSmax.value = registro.caminante;
  tipoSmax.value = registro.tipoReclamo;
  etapasSmax.replaceChildren();
  const etapas = registro.etapas.length ? registro.etapas : [{ numero: registro.numero, estado: registro.estado }];
  for (const datos of etapas) {
    const etapa = agregarEtapaSmax();
    etapa.querySelector("input").value = datos.numero;
    etapa.querySelector("select").value = datos.estado;
  }
  if (etapas.at(-1).estado === "Sin cierre") agregarEtapaSmax();
  cierreSmax.hidden = fechaCierreSmax.disabled = registro.estado !== "Terminado";
  fechaCierreSmax.value = registro.fechaCierre || "";
  document.getElementById("titulo-dialogo-smax").textContent = "Editar reclamo";
  estadoFormularioSmax.textContent = "";
  guardarSmax.disabled = false;
  dialogoSmax.showModal();
}

function estadoVisibleSmax(estado) {
  return estado === "Pendiente" || estado === "Enviado" ? "En proceso" : estado;
}

filtroAnioSmax.addEventListener("change", () => {
  actualizarMesesSmax();
  mostrarHistorialSmax();
});
filtroMesSmax.addEventListener("change", mostrarHistorialSmax);
filtroEstadoSmax.addEventListener("change", mostrarHistorialSmax);
filtroNumeroSmax.addEventListener("input", mostrarHistorialSmax);

async function cargarReclamosSmax(vista) {
  loaderHistorialSmax.hidden = false;
  let respuesta;
  try {
    respuesta = await sesionAuditoria.consultar("listarSmax", { soloHistorial: true });
  } catch {
    respuesta = { error: "smaxServicio" };
  } finally {
    if (vista === vistaSmax) loaderHistorialSmax.hidden = true;
  }
  if (vista !== vistaSmax) return "";
  const { reclamos, error, errorReclamos } = respuesta ?? {};
  const disponibles = Array.isArray(reclamos);
  if (!disponibles) {
    restablecerHistorialSmax();
    listaSmax.replaceChildren();
    return mensajeErrorSmax(errorReclamos || error) || mensajesSmax.smaxServicio;
  }
  historialSmax = reclamos.map(registro => {
    const fecha = new Date(registro.fecha);
    const fechaCarga = isNaN(fecha.getTime()) ? "" : fechaLocalSmax.format(fecha);
    const [, mes = "", anio = ""] = fechaCarga.split("/");
    const etapas = (registro.etapas ?? []).map(etapa => ({ ...etapa, estado: estadoVisibleSmax(etapa.estado) }));
    return { ...registro, estado: estadoVisibleSmax(registro.estado), etapas, fechaCarga, anio, mes };
  });
  const anioAnterior = filtroAnioSmax.value;
  const anios = [...new Set(historialSmax.map(registro => registro.anio).filter(Boolean))].sort().reverse();
  completarSelectSmax(filtroAnioSmax, anios, "Todos");
  if (anios.includes(anioAnterior)) filtroAnioSmax.value = anioAnterior;
  filtroAnioSmax.disabled = !anios.length;
  filtroNumeroSmax.disabled = filtroEstadoSmax.disabled = !historialSmax.length;
  actualizarMesesSmax();
  mostrarHistorialSmax();
  return errorReclamos ? mensajeErrorSmax(errorReclamos) || mensajesSmax.smaxServicio : "";
}

async function cargarCatalogoSmax(vista) {
  const catalogo = await sesionAuditoria.consultar("catalogoSmax");
  if (vista !== vistaSmax) return "";
  if (["sesion", "permisos"].includes(catalogo.error)) return mensajesSmax[catalogo.error];
  let equipos = catalogo.equipos;
  if (!Array.isArray(equipos)) {
    try {
      const respuesta = await fetch("supervisor-caminante.json", { signal: AbortSignal.timeout(5000) });
      if (!respuesta.ok) throw new Error("padron");
      const padron = await respuesta.json();
      equipos = Object.entries(padron).flatMap(([supervisor, vendedores]) =>
        vendedores.map(vendedor => ({ supervisor, vendedor })));
    } catch {
      return "No se pudo cargar la lista de supervisores y caminantes.";
    }
  }
  if (vista !== vistaSmax) return "";
  equiposSmax = equipos;
  const supervisores = [...new Set(equipos.map(equipo => equipo.supervisor))]
    .sort(new Intl.Collator("es-AR").compare);
  completarSelectSmax(supervisorSmax, supervisores, "Seleccioná un supervisor");
  completarSelectSmax(tipoSmax, catalogo.tipos ?? tiposSmaxLocales, "Seleccioná un tipo de reclamo", etiquetaTipoSmax);
  actualizarCaminantesSmax();
  supervisorSmax.disabled = !supervisores.length;
  tipoSmax.disabled = false;
  return supervisores.length ? "" : "No hay equipos disponibles para cargar reclamos.";
}

async function iniciarSmax() {
  const vista = ++vistaSmax;
  guardarSmax.disabled = true;
  estadoSmax.textContent = "";
  const errores = await Promise.all([cargarCatalogoSmax(vista), cargarReclamosSmax(vista)]);
  if (vista !== vistaSmax) return;
  estadoSmax.textContent = [...new Set(errores.filter(Boolean))].join(" ");
  agregarSmax.disabled = supervisorSmax.disabled;
  listaSmax.querySelectorAll(".editar-smax").forEach(boton => { boton.disabled = agregarSmax.disabled; });
}

formularioSmax.addEventListener("submit", async event => {
  event.preventDefault();
  if (guardarSmax.disabled) return;
  const datos = new FormData(formularioSmax);
  const etapas = [...etapasSmax.children].map(etapa => {
    const estado = etapa.querySelector("select").value;
    return {
      numero: etapa.querySelector("input").value.trim(),
      // Conserva la compatibilidad con las implementaciones de SMAX ya publicadas.
      estado: estado === "En proceso" ? "Enviado" : estado
    };
  });
  if (etapas.some(etapa => !etapa.numero)
    || new Set(etapas.map(etapa => etapa.numero.toUpperCase())).size !== etapas.length) {
    estadoFormularioSmax.textContent = mensajesSmax.smaxDatos;
    return;
  }

  guardarSmax.disabled = true;
  agregarSmax.disabled = true;
  formularioSmax.inert = true;
  loaderGuardadoSmax.hidden = false;
  estadoFormularioSmax.textContent = "";
  const vista = vistaSmax;
  const id = reclamoEnEdicionSmax?.id;
  let resultado;
  try {
    resultado = await sesionAuditoria.consultar(id ? "editarSmax" : "guardarSmax", {
      ...(id ? { id } : {}),
      supervisor: datos.get("supervisor"), caminante: datos.get("caminante"),
      tipoReclamo: datos.get("tipoReclamo"), etapas, fechaCierre: datos.get("fechaCierre") || null
    });
  } catch {
    resultado = {};
  } finally {
    if (vista === vistaSmax) loaderGuardadoSmax.hidden = true;
  }
  if (vista !== vistaSmax) return;
  if (resultado?.ok) {
    reiniciarFormularioSmax();
    dialogoSmax.close();
    reclamoEnEdicionSmax = null;
    const mensaje = id ? "Reclamo actualizado." : "Reclamo guardado.";
    estadoSmax.textContent = mensaje;
    const error = await cargarReclamosSmax(vista);
    if (vista !== vistaSmax) return;
    estadoSmax.textContent = error ? mensaje + " " + error : mensaje;
  } else {
    estadoFormularioSmax.textContent = mensajeErrorSmax(resultado?.error) || "No se pudo confirmar el guardado. Podés reintentar.";
  }
  formularioSmax.inert = false;
  agregarSmax.disabled = supervisorSmax.disabled;
  guardarSmax.disabled = supervisorSmax.disabled;
  listaSmax.querySelectorAll(".editar-smax").forEach(boton => { boton.disabled = agregarSmax.disabled; });
});
