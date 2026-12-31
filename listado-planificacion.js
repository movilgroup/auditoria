function iniciarListadoPlanificacion(perfil) {
  const formulario = document.getElementById("consulta-agenda");
  const loader = document.getElementById("loader");
  const fecha = document.getElementById("fecha-consulta");
  const listaFechas = document.getElementById("fechas-consulta-seleccionadas");
  const fechasSeleccionadas = new Set();
  const buscar = document.getElementById("buscar");
  const verTodasFechas = document.getElementById("ver-todas-fechas");
  const descargar = document.getElementById("descargar-agenda");
  const estado = document.getElementById("estado-consulta");
  const tabla = document.getElementById("tabla-consulta");
  const resultados = document.getElementById("resultados-consulta");
  const dialogoObservacion = document.getElementById("observacion-agenda");
  const textoObservacion = document.getElementById("texto-observacion");
  const fechaReagendar = document.getElementById("fecha-reagendar-observacion");
  const cumplimientoObservacion = document.getElementById("cumplimiento-observacion");
  const radiosCumplimiento = cumplimientoObservacion.querySelectorAll("input[type=radio]");
  const campoReagendamiento = document.getElementById("reagendamiento-observacion");
  const nuevaFecha = document.getElementById("nueva-fecha-observacion");
  const notaReagendamiento = document.getElementById("nota-reagendamiento");
  const calendarioObservacion = document.getElementById("calendario-observacion");
  const formularioCumplimiento = document.getElementById("formulario-cumplimiento");
  const guardarCumplimiento = document.getElementById("guardar-cumplimiento");
  const cerrarCumplimiento = document.getElementById("cerrar-cumplimiento");
  const borrarCumplimiento = document.getElementById("borrar-cumplimiento");
  const loaderCumplimiento = document.getElementById("loader-cumplimiento");
  const estadoCumplimiento = document.getElementById("estado-cumplimiento");
  const plantillaObservacion = document.getElementById("boton-observacion");
  const supervisor = document.getElementById("supervisor-consulta");
  const vendedor = document.getElementById("vendedor-consulta");
  const estadoFiltros = document.getElementById("estado-filtros");
  const esAdmin = perfil?.rol === "gerencia";
  const esSupervisor = perfil?.rol === "supervisor";
  const puedeExportar = esAdmin || esSupervisor;
  const puedeGuardar = esAdmin || esSupervisor;
  const etiquetasCumplimiento = new Map([
    ["si", "Cumplió"],
    ["no", "No cumplió"]
  ]);
  let equipos = [];
  let filtrosListos = false;
  let registroAbierto;
  let guardandoCumplimiento = false;

  function claveCumplimiento(estadoRegistro) {
    const valor = String(estadoRegistro ?? "").trim().toLowerCase();
    return valor === "sí" ? "si" : valor;
  }

  function pintarEstado(filaAgenda) {
    const { registro, celdaEstado } = filaAgenda;
    const clave = claveCumplimiento(registro.estado);
    const texto = etiquetasCumplimiento.get(clave);
    if (puedeGuardar && registro.id) {
      const selector = document.createElement("select");
      selector.className = "insignia-cumplimiento selector-cumplimiento";
      selector.setAttribute("aria-label", `Estado de ${registro.nombrePsr || registro.vendedor}`);
      const pendiente = new Option("Sin indicar", "");
      pendiente.disabled = true;
      selector.append(pendiente, ...[...etiquetasCumplimiento].map(([valor, etiqueta]) => new Option(etiqueta, valor)));
      selector.value = texto ? clave : "";
      selector.dataset.estado = selector.value;
      selector.addEventListener("change", () => {
        const elegido = selector.value;
        selector.value = texto ? clave : "";
        abrirObservacion(filaAgenda, elegido);
      });
      celdaEstado.replaceChildren(selector);
      return;
    }
    celdaEstado.textContent = texto ?? "Sin indicar";
    if (!texto) return;
    const insignia = document.createElement("span");
    insignia.className = "insignia-cumplimiento";
    insignia.dataset.estado = clave;
    insignia.textContent = texto;
    celdaEstado.replaceChildren(insignia);
  }

  function fechaVisible(valor = "") {
    return valor.split("-").reverse().join("/");
  }

  function abrirObservacion(filaAgenda, estadoElegido) {
    registroAbierto = filaAgenda;
    const { registro } = filaAgenda;
    guardarCumplimiento.hidden = borrarCumplimiento.hidden = !puedeGuardar;
    guardarCumplimiento.disabled = borrarCumplimiento.disabled = cumplimientoObservacion.disabled = !puedeGuardar || !registro.id;
    estadoCumplimiento.textContent = puedeGuardar && !registro.id
      ? "Este registro no está disponible para editar. Verificá que el Apps Script esté actualizado." : "";
    textoObservacion.textContent = String(registro.observacion ?? "").trim() || "Sin observación.";
    fechaReagendar.textContent = registro.fechaReagendar
      ? fechaVisible(registro.fechaReagendar)
      : (registro.fechaReagendar === undefined ? "No disponible" : "Sin fecha de reprogramación");
    fechaReagendar.classList.toggle("con-fecha", Boolean(registro.fechaReagendar));
    for (const radio of radiosCumplimiento) {
      radio.checked = radio.value === (estadoElegido ?? claveCumplimiento(registro.estado));
    }
    nuevaFecha.value = fechaVisible(registro.fechaReagendar || "");
    notaReagendamiento.value = "";
    actualizarReagendamiento();
    dialogoObservacion.showModal();
    if (estadoElegido === "no") nuevaFecha.focus();
    else if (estadoElegido === "si") guardarCumplimiento.focus();
  }

  function pintarItems(celda, valor) {
    const items = valor.split(",").map(item => item.trim()).filter(Boolean);
    if (!items.length) return;
    const grupo = document.createElement("span");
    grupo.className = "items-trabajo-agenda";
    for (const item of items) {
      const insignia = document.createElement("span");
      insignia.className = "item-trabajo-agenda";
      insignia.dataset.item = item.toLowerCase();
      insignia.textContent = item;
      grupo.append(insignia);
    }
    celda.replaceChildren(grupo);
  }

  function cargarOpciones(selector, nombres) {
    const anterior = selector.value;
    const opciones = [...new Set(nombres)].sort(new Intl.Collator("es-AR").compare);
    selector.replaceChildren(new Option("Todos", ""), ...opciones.map(nombre => new Option(nombre, nombre)));
    if (opciones.includes(anterior)) selector.value = anterior;
  }

  function actualizarVendedores() {
    const disponibles = equipos.filter(equipo => !supervisor.value || equipo.supervisor === supervisor.value);
    cargarOpciones(vendedor, disponibles.map(equipo => equipo.vendedor));
  }

  async function cargarFiltros() {
    supervisor.parentElement.hidden = !esAdmin;
    vendedor.parentElement.hidden = false;
    try {
      const resultado = await sesionAuditoria.consultar(esAdmin ? "filtrosAgenda" : "equipo");
      if (resultado.error === "sesion") {
        window.location.replace("index.html");
        return;
      }
      const opciones = esAdmin ? resultado.equipos : resultado.caminantes;
      if (!Array.isArray(opciones)) {
        estadoFiltros.textContent = esAdmin && resultado.error === "datos"
          ? "Publicá la versión actualizada del Apps Script para usar los filtros."
          : "No se pudieron cargar los filtros.";
        estadoFiltros.hidden = false;
        return;
      }
      if (esAdmin) {
        equipos = opciones;
        cargarOpciones(supervisor, equipos.map(equipo => equipo.supervisor));
        actualizarVendedores();
      } else {
        cargarOpciones(vendedor, opciones);
      }
      filtrosListos = true;
      supervisor.disabled = !esAdmin || fecha.disabled;
      vendedor.disabled = fecha.disabled;
    } catch {
      estadoFiltros.textContent = "No se pudieron cargar los filtros.";
      estadoFiltros.hidden = false;
    }
  }

  function validarFecha(campo, selector) {
    const texto = campo.value.trim();
    const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
    selector.value = partes ? `${partes[3]}-${partes[2]}-${partes[1]}` : "";
    campo.setCustomValidity(campo.value && !selector.value ? "Ingresá una fecha válida en formato dd/mm/aaaa." : "");
  }

  function validarFechaReagendamiento() {
    const hoy = hoyAgenda();
    const fechaRegistro = registroAbierto?.registro.fecha ?? "";
    calendarioObservacion.min = fechaRegistro > hoy ? fechaRegistro : hoy;
    validarFecha(nuevaFecha, calendarioObservacion);
    if (calendarioObservacion.validity.rangeUnderflow) {
      const minimo = calendarioObservacion.min.split("-").reverse().join("/");
      nuevaFecha.setCustomValidity(`Elegí una fecha desde el ${minimo}.`);
    }
  }

  function actualizarReagendamiento() {
    campoReagendamiento.hidden = !cumplimientoObservacion.querySelector('[value="no"]').checked;
    nuevaFecha.disabled = calendarioObservacion.disabled = notaReagendamiento.disabled = campoReagendamiento.hidden;
    if (!campoReagendamiento.hidden) validarFechaReagendamiento();
  }

  cumplimientoObservacion.addEventListener("change", actualizarReagendamiento);
  nuevaFecha.addEventListener("input", validarFechaReagendamiento);
  calendarioObservacion.addEventListener("focus", validarFechaReagendamiento);
  calendarioObservacion.addEventListener("change", () => {
    nuevaFecha.value = calendarioObservacion.value.split("-").reverse().join("/");
    validarFechaReagendamiento();
  });

  dialogoObservacion.addEventListener("cancel", event => {
    if (guardandoCumplimiento) event.preventDefault();
  });

  cerrarCumplimiento.addEventListener("click", () => dialogoObservacion.close());
  borrarCumplimiento.addEventListener("click", () => {
    formularioCumplimiento.reset();
    actualizarReagendamiento();
    estadoCumplimiento.textContent = "";
    radiosCumplimiento[0].focus();
  });

  formularioCumplimiento.addEventListener("submit", async event => {
    event.preventDefault();
    if (guardandoCumplimiento || guardarCumplimiento.disabled || !puedeGuardar || !registroAbierto?.registro.id) return;
    if (!campoReagendamiento.hidden) validarFechaReagendamiento();
    if (!formularioCumplimiento.reportValidity()) return;
    const { registro, celdaEstado, celdaFecha, celdaReagendamiento } = registroAbierto;
    const datos = new FormData(formularioCumplimiento);
    const cumplio = datos.get("cumplio");
    const fechaReagendar = cumplio === "no" ? calendarioObservacion.value : "";
    const observacion = String(datos.get("observacion") ?? "").trim();
    if (observacion && !registro.permiteObservacionReagenda) {
      estadoCumplimiento.textContent = "Actualizá el Apps Script para guardar la observación de reagendamiento.";
      return;
    }
    guardandoCumplimiento = true;
    guardarCumplimiento.disabled = borrarCumplimiento.disabled = cerrarCumplimiento.disabled = cumplimientoObservacion.disabled = true;
    estadoCumplimiento.textContent = "";
    loaderCumplimiento.hidden = false;
    let respuesta;
    try {
      respuesta = await sesionAuditoria.consultar("actualizarCumplimientoAgenda", {
        id: registro.id, cumplio, fechaReagendar, observacion
      });
    } catch {
      respuesta = {};
    } finally {
      guardandoCumplimiento = false;
      loaderCumplimiento.hidden = true;
      guardarCumplimiento.disabled = borrarCumplimiento.disabled = cerrarCumplimiento.disabled = cumplimientoObservacion.disabled = false;
    }
    if (!respuesta?.ok) {
      const errores = {
        datos: "No se pudo guardar. Revisá la fecha y verificá que el Apps Script esté actualizado.",
        fechaReagendar: "Elegí una fecha igual o posterior a hoy y a la fecha programada.",
        sesion: "Tu sesión venció. Volvé al menú e ingresá nuevamente.",
        permisos: "Tu usuario no tiene permiso para guardar este registro.",
        registroAgenda: "El registro ya no está disponible para editar. Volvé a consultar la agenda."
      };
      estadoCumplimiento.textContent = errores[respuesta?.error] ?? "No se pudo guardar el registro. Volvé a intentar.";
      return;
    }
    Object.assign(registro, { estado: respuesta.estado, fecha: respuesta.fecha, fechaReagendar: respuesta.fechaReagendar });
    if (typeof respuesta.observacion === "string") registro.observacion = respuesta.observacion;
    dialogoObservacion.close();
    pintarEstado(registroAbierto);
    if (registro.fecha) celdaFecha.textContent = fechaVisible(registro.fecha);
    celdaReagendamiento.textContent = fechaVisible(registro.fechaReagendar || "") || "—";
    celdaEstado.querySelector("select")?.focus();
    estado.textContent = "Registro guardado.";
  });

  function limpiarResultados() {
    tabla.hidden = true;
    resultados.replaceChildren();
    estado.textContent = "";
  }

  function hoyAgenda() {
    const partes = new Intl.DateTimeFormat("es-AR", {
      year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Argentina/Buenos_Aires"
    }).formatToParts(new Date());
    const { year, month, day } = Object.fromEntries(partes.map(({ type, value }) => [type, value]));
    return `${year}-${month}-${day}`;
  }

  function pintarFechasSeleccionadas() {
    listaFechas.replaceChildren();
    for (const elegida of [...fechasSeleccionadas].sort()) {
      const quitar = document.createElement("button");
      quitar.type = "button";
      quitar.className = "btn btn-menu";
      quitar.textContent = `${fechaVisible(elegida)} ×`;
      quitar.setAttribute("aria-label", `Quitar fecha ${fechaVisible(elegida)}`);
      quitar.addEventListener("click", () => {
        fechasSeleccionadas.delete(elegida);
        pintarFechasSeleccionadas();
        limpiarResultados();
        fecha.focus();
      });
      listaFechas.append(quitar);
    }
    listaFechas.hidden = !fechasSeleccionadas.size;
  }

  iniciarCalendarioFechas({
    abrir: fecha,
    dialogo: document.getElementById("dialogo-fechas-consulta"),
    fechas: fechasSeleccionadas,
    periodoInicial: () => ([...fechasSeleccionadas][0] || hoyAgenda()).slice(0, 7),
    alConfirmar() {
      pintarFechasSeleccionadas();
      limpiarResultados();
    }
  });
  supervisor.addEventListener("change", () => {
    actualizarVendedores();
    limpiarResultados();
  });
  vendedor.addEventListener("change", limpiarResultados);

  formulario.addEventListener("submit", event => {
    event.preventDefault();
    void consultarAgenda(event.submitter);
  });
  verTodasFechas.addEventListener("click", () => void consultarAgenda(verTodasFechas));

  async function consultarFechasAgenda(fechas, filtros) {
    const inicial = await sesionAuditoria.consultar("consultaAgenda", {
      fecha: fechas[0] ?? "", ...filtros, ...(fechas.length > 1 ? { fechas } : {})
    });
    if (inicial.error || inicial.incluyeConsultaMultiple || fechas.length < 2 || !Array.isArray(inicial.registros)) return inicial;

    // Las implementaciones anteriores reciben una fecha por solicitud.
    const registros = [...inicial.registros];
    for (let i = 1; i < fechas.length; i += 5) {
      const respuestas = await Promise.all(fechas.slice(i, i + 5).map(fecha =>
        sesionAuditoria.consultar("consultaAgenda", { fecha, ...filtros })));
      for (const respuesta of respuestas) {
        if (respuesta.error || !Array.isArray(respuesta.registros)) return respuesta;
        registros.push(...respuesta.registros);
      }
    }
    return { registros };
  }

  async function consultarAgenda(accion) {
    if (buscar.disabled) return;
    const exportar = puedeExportar && accion === descargar;
    const verHistorial = esAdmin && (accion === verTodasFechas
      || (exportar && !fechasSeleccionadas.size));
    if (verHistorial) {
      fechasSeleccionadas.clear();
      pintarFechasSeleccionadas();
    }
    if (!verHistorial && !fechasSeleccionadas.size) {
      estado.textContent = "Seleccioná al menos una fecha.";
      fecha.focus();
      return;
    }

    const elegidas = [...fechasSeleccionadas].sort();
    const filtros = filtrosListos ? { supervisor: supervisor.value, vendedor: vendedor.value } : {};
    const filtrosRemotos = esAdmin ? filtros : {};
    limpiarResultados();
    loader.hidden = false;
    buscar.disabled = true;
    verTodasFechas.disabled = true;
    descargar.disabled = true;
    fecha.disabled = true;
    for (const quitar of listaFechas.querySelectorAll("button")) quitar.disabled = true;
    supervisor.disabled = vendedor.disabled = true;
    try {
      const { registros, error } = await consultarFechasAgenda(elegidas, filtrosRemotos);
      if (["sesion", "permisos"].includes(error)) {
        window.location.replace("index.html");
        return;
      }
      if (!Array.isArray(registros)) {
        estado.textContent = "No se pudo consultar la planificación.";
        return;
      }
      // El servicio ya limita la consulta del supervisor a su equipo.
      const equipo = esSupervisor && filtros.vendedor
        ? registros.filter(registro => sesionAuditoria.normalizarNombre(registro.vendedor)
          === sesionAuditoria.normalizarNombre(filtros.vendedor))
        : registros;
      const coincidencias = equipo.sort((a, b) => String(b.fecha ?? "").localeCompare(String(a.fecha ?? "")));
      if (!coincidencias.length) {
        estado.textContent = verHistorial ? "No hay registros con los filtros seleccionados."
          : "No hay registros para las fechas seleccionadas.";
        if (esAdmin && !verHistorial) estado.textContent += " Podés consultar todas las fechas.";
        return;
      }
      const datosCompletos = Object.hasOwn(coincidencias[0], "observacion");
      const filasExcel = [];
      const filasTabla = document.createDocumentFragment();
      for (const registro of coincidencias) {
        const fila = document.createElement("tr");
        const diaVisible = fechaVisible(registro.fecha || elegidas[0] || "");
        const cumplimiento = claveCumplimiento(registro.estado);
        const estadoVisible = etiquetasCumplimiento.get(cumplimiento) ?? "Sin indicar";
        const prefijoDetalle = registro.nombrePsr + " — ";
        const itemAnterior = registro.tipo !== "prospecto" && registro.nombrePsr && registro.detalle?.startsWith(prefijoDetalle)
          ? registro.detalle.slice(prefijoDetalle.length) : "";
        const valores = [diaVisible, registro.vendedor, registro.codigoPsr, registro.nombrePsr,
          registro.item ?? itemAnterior, registro.acciones ?? registro.detalle, estadoVisible,
          fechaVisible(registro.fechaReagendar || "")].map(valor => String(valor ?? ""));
        for (const valor of valores) {
          const celda = document.createElement("td");
          celda.textContent = valor || "—";
          fila.append(celda);
        }
        const [celdaFecha, , , , celdaItem, , celdaEstado, celdaReagendamiento] = fila.cells;
        const filaAgenda = { registro, celdaEstado, celdaFecha, celdaReagendamiento };
        pintarItems(celdaItem, valores[4]);
        pintarEstado(filaAgenda);
        const celdaObservacion = document.createElement("td");
        celdaObservacion.className = "columna-observacion";
        const boton = plantillaObservacion.content.firstElementChild.cloneNode(true);
        boton.addEventListener("click", () => abrirObservacion(filaAgenda));
        if (datosCompletos) celdaObservacion.append(boton);
        else celdaObservacion.textContent = "—";
        fila.append(celdaObservacion);
        filasTabla.append(fila);
        if (exportar) filasExcel.push([...valores, String(registro.devolucion ?? registro.observacion ?? "")]);
      }
      resultados.append(filasTabla);
      tabla.hidden = false;
      if (!datosCompletos) {
        estado.textContent = "Actualizá el Apps Script para ver los datos completos y exportar a Excel.";
      } else if (exportar) {
        const encabezados = [...tabla.querySelectorAll("thead th:not(.columna-observacion)")]
          .map(columna => columna.textContent);
        encabezados.push("Devolución");
        const periodoExportado = elegidas.length > 1 ? "fechas-seleccionadas" : elegidas[0] || "todas-las-fechas";
        try {
          const { descargarExcel } = await import("./exportar-excel.js");
          await descargarExcel({
            encabezados, filas: filasExcel, anchos: [14, 30, 15, 32, 24, 42, 18, 24, 48],
            nombreHoja: "Planificación",
            archivo: `planificacion-${periodoExportado}.xlsx`
          });
        } catch {
          estado.textContent = "No se pudo descargar el Excel. Volvé a intentar.";
        }
      }
    } catch {
      estado.textContent = "No se pudo consultar la planificación.";
    } finally {
      loader.hidden = true;
      buscar.disabled = false;
      verTodasFechas.disabled = !esAdmin;
      descargar.disabled = !puedeExportar;
      fecha.disabled = false;
      for (const quitar of listaFechas.querySelectorAll("button")) quitar.disabled = false;
      supervisor.disabled = !esAdmin || !filtrosListos;
      vendedor.disabled = !filtrosListos;
    }
  }

  buscar.disabled = !sesionAuditoria.configurada;
  fecha.disabled = buscar.disabled;
  verTodasFechas.hidden = !esAdmin;
  verTodasFechas.disabled = !esAdmin || buscar.disabled;
  descargar.hidden = !puedeExportar;
  descargar.disabled = !puedeExportar || buscar.disabled;
  if (buscar.disabled) estado.textContent = "El servicio de agenda no está configurado.";
  if ((esAdmin || esSupervisor) && !buscar.disabled) void cargarFiltros();
}
