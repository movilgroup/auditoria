function iniciarListadoPlanificacion(perfil) {
  const formulario = document.getElementById("consulta-agenda");
  const loader = document.getElementById("loader");
  const fecha = document.getElementById("fecha-consulta");
  const calendario = document.getElementById("calendario-consulta");
  const semana = document.getElementById("semana-consulta");
  const ayudaSemana = document.getElementById("ayuda-semana-consulta");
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

  function pintarEstado(celda, estadoRegistro) {
    const clave = claveCumplimiento(estadoRegistro);
    const texto = etiquetasCumplimiento.get(clave);
    celda.textContent = texto ?? "Sin indicar";
    if (!texto) return;
    const insignia = document.createElement("span");
    insignia.className = "insignia-cumplimiento";
    insignia.dataset.estado = clave;
    insignia.textContent = texto;
    celda.replaceChildren(insignia);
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

  function validarFecha(campo = fecha, selector = calendario) {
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
    const { registro, celdaEstado, celdaFecha } = registroAbierto;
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
    pintarEstado(celdaEstado, registro.estado);
    if (registro.fecha) celdaFecha.textContent = registro.fecha.split("-").reverse().join("/");
    dialogoObservacion.close();
    estado.textContent = "Registro guardado.";
  });

  function limpiarResultados() {
    tabla.hidden = true;
    resultados.replaceChildren();
    estado.textContent = "";
  }

  function actualizarSemana() {
    fecha.required = !semana.value;
    ayudaSemana.hidden = !semana.value;
  }

  function hoyAgenda() {
    const partes = new Intl.DateTimeFormat("es-AR", {
      year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Argentina/Buenos_Aires"
    }).formatToParts(new Date());
    const { year, month, day } = Object.fromEntries(partes.map(({ type, value }) => [type, value]));
    return `${year}-${month}-${day}`;
  }

  semana.addEventListener("change", () => {
    actualizarSemana();
    limpiarResultados();
  });
  actualizarSemana();

  fecha.addEventListener("input", () => {
    validarFecha();
    limpiarResultados();
  });
  calendario.addEventListener("change", () => {
    fecha.value = calendario.value.split("-").reverse().join("/");
    validarFecha();
    limpiarResultados();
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

  async function consultarAgenda(accion) {
    if (buscar.disabled) return;
    const exportar = puedeExportar && accion === descargar;
    const verHistorial = esAdmin && (accion === verTodasFechas || (exportar && !fecha.value.trim() && !semana.value));
    if (verHistorial) {
      fecha.value = "";
      semana.value = "";
      actualizarSemana();
    }
    validarFecha();
    if (!verHistorial && (!formulario.reportValidity() || (!calendario.value && !semana.value))) return;

    const semanaElegida = Number(semana.value);
    const seleccion = semanaElegida ? "" : calendario.value;
    const periodoSemana = semanaElegida ? (calendario.value || hoyAgenda()).slice(0, 7) : "";
    const filtros = filtrosListos ? { supervisor: supervisor.value, vendedor: vendedor.value } : {};
    const filtrosRemotos = esAdmin ? filtros : {};
    limpiarResultados();
    loader.hidden = false;
    buscar.disabled = true;
    verTodasFechas.disabled = true;
    descargar.disabled = true;
    fecha.disabled = true;
    calendario.disabled = true;
    semana.disabled = true;
    supervisor.disabled = vendedor.disabled = true;
    try {
      const { registros, error } = await sesionAuditoria.consultar("consultaAgenda", { fecha: seleccion, ...filtrosRemotos });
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
      const coincidencias = semanaElegida ? equipo.filter(registro => {
        const [anio, mes, dia] = String(registro.fecha ?? "").split("-");
        return `${anio}-${mes}` === periodoSemana && Math.ceil(Number(dia) / 7) === semanaElegida;
      }) : equipo;
      if (!coincidencias.length) {
        estado.textContent = semanaElegida ? "No hay registros para la semana seleccionada."
          : filtros.supervisor || filtros.vendedor
          ? (verHistorial ? "No hay registros con los filtros seleccionados."
            : "No hay registros para esta fecha con los filtros seleccionados.")
          : (verHistorial ? "No hay registros de planificación." : "No hay registros para esta fecha.");
        if (esAdmin && !verHistorial) estado.textContent += " Podés consultar todas las fechas.";
        return;
      }
      const datosCompletos = Object.hasOwn(coincidencias[0], "observacion");
      const filasExcel = [];
      const filasTabla = document.createDocumentFragment();
      for (const registro of coincidencias) {
        const fila = document.createElement("tr");
        const fechaVisible = (registro.fecha || seleccion).split("-").reverse().join("/");
        const cumplimiento = claveCumplimiento(registro.estado);
        const estadoVisible = etiquetasCumplimiento.get(cumplimiento) ?? "Sin indicar";
        const prefijoDetalle = registro.nombrePsr + " — ";
        const itemAnterior = registro.tipo !== "prospecto" && registro.nombrePsr && registro.detalle?.startsWith(prefijoDetalle)
          ? registro.detalle.slice(prefijoDetalle.length) : "";
        const valores = [fechaVisible, registro.vendedor, registro.codigoPsr, registro.nombrePsr,
          registro.item ?? itemAnterior, registro.acciones ?? registro.detalle, estadoVisible].map(valor => String(valor ?? ""));
        for (const valor of valores) {
          const celda = document.createElement("td");
          celda.textContent = valor || "—";
          fila.append(celda);
        }
        const celdaEstado = fila.lastElementChild;
        const celdaFecha = fila.firstElementChild;
        pintarEstado(celdaEstado, registro.estado);
        const celdaObservacion = document.createElement("td");
        celdaObservacion.className = "columna-observacion";
        const boton = plantillaObservacion.content.firstElementChild.cloneNode(true);
        boton.addEventListener("click", () => {
          registroAbierto = { registro, celdaEstado, celdaFecha };
          guardarCumplimiento.hidden = borrarCumplimiento.hidden = !puedeGuardar;
          guardarCumplimiento.disabled = borrarCumplimiento.disabled = cumplimientoObservacion.disabled = !puedeGuardar || !registro.id;
          estadoCumplimiento.textContent = puedeGuardar && !registro.id
            ? "Este registro no está disponible para editar. Verificá que el Apps Script esté actualizado." : "";
          textoObservacion.textContent = String(registro.observacion ?? "").trim() || "Sin observación.";
          fechaReagendar.textContent = registro.fechaReagendar
            ? registro.fechaReagendar.split("-").reverse().join("/")
            : (registro.fechaReagendar === undefined ? "No disponible" : "Sin fecha de reprogramación");
          fechaReagendar.classList.toggle("con-fecha", Boolean(registro.fechaReagendar));
          for (const radio of radiosCumplimiento) {
            radio.checked = radio.value === claveCumplimiento(registro.estado);
          }
          nuevaFecha.value = registro.fechaReagendar?.split("-").reverse().join("/") ?? "";
          notaReagendamiento.value = "";
          actualizarReagendamiento();
          dialogoObservacion.showModal();
        });
        if (datosCompletos) celdaObservacion.append(boton);
        else celdaObservacion.textContent = "—";
        fila.append(celdaObservacion);
        filasTabla.append(fila);
        if (exportar) filasExcel.push([...valores, String(registro.observacion ?? "")]);
      }
      resultados.append(filasTabla);
      tabla.hidden = false;
      if (!datosCompletos) {
        estado.textContent = "Actualizá el Apps Script para ver los datos completos y exportar a Excel.";
      } else if (exportar) {
        const encabezados = [...tabla.querySelectorAll("th")].map(columna => columna.textContent);
        try {
          const { descargarExcel } = await import("./exportar-excel.js");
          await descargarExcel({
            encabezados, filas: filasExcel, anchos: [14, 30, 15, 32, 24, 42, 18, 48],
            nombreHoja: "Planificación",
            archivo: `planificacion-${semanaElegida ? periodoSemana + "-semana-" + semanaElegida : seleccion || "todas-las-fechas"}.xlsx`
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
      calendario.disabled = false;
      semana.disabled = false;
      supervisor.disabled = !esAdmin || !filtrosListos;
      vendedor.disabled = !filtrosListos;
    }
  }

  buscar.disabled = !sesionAuditoria.configurada;
  verTodasFechas.hidden = !esAdmin;
  verTodasFechas.disabled = !esAdmin || buscar.disabled;
  descargar.hidden = !puedeExportar;
  descargar.disabled = !puedeExportar || buscar.disabled;
  if (buscar.disabled) estado.textContent = "El servicio de agenda no está configurado.";
  if ((esAdmin || esSupervisor) && !buscar.disabled) void cargarFiltros();
}
