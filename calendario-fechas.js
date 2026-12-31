function iniciarCalendarioFechas({ abrir, dialogo, fechas, periodoInicial, alConfirmar,
  admitePeriodo = () => true, paso = () => 1 }) {
  dialogo.classList.add("calendario-fechas");
  const tituloId = dialogo.id + "-titulo";
  dialogo.setAttribute("aria-labelledby", tituloId);
  dialogo.innerHTML = `
    <h3 id="${tituloId}">Seleccionar fechas</h3>
    <div class="calendario-fechas-nav">
      <button type="button" data-paso="-1" aria-label="Período anterior">‹</button>
      <strong data-periodo aria-live="polite"></strong>
      <button type="button" data-paso="1" aria-label="Período siguiente">›</button>
    </div>
    <div class="calendario-fechas-dias" role="group" aria-label="Días del calendario"></div>
    <div class="calendario-fechas-acciones">
      <output></output>
      <form method="dialog"><button class="btn-menu" type="submit">Cancelar</button></form>
      <button class="btn-menu" type="button" data-confirmar>Agregar fechas</button>
    </div>`;

  const dias = dialogo.querySelector(".calendario-fechas-dias");
  const navegacion = dialogo.querySelectorAll("[data-paso]");
  const contador = dialogo.querySelector("output");
  const formatoMes = new Intl.DateTimeFormat("es-AR", { year: "numeric", month: "long", timeZone: "UTC" });
  let pendientes;
  let mesVisible;

  function moverMes(direccion) {
    return new Date(Date.UTC(mesVisible.getUTCFullYear(), mesVisible.getUTCMonth() + direccion * paso(), 1));
  }

  function actualizarContador() {
    contador.textContent = pendientes.size === 1 ? "1 fecha" : `${pendientes.size} fechas`;
  }

  function pintarMes() {
    const periodo = mesVisible.toISOString().slice(0, 7);
    dialogo.querySelector("[data-periodo]").textContent = formatoMes.format(mesVisible);
    for (const boton of navegacion) {
      boton.disabled = !admitePeriodo(moverMes(Number(boton.dataset.paso)).toISOString().slice(0, 7));
    }
    dias.replaceChildren();
    for (const nombre of ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"]) {
      const etiqueta = document.createElement("span");
      etiqueta.textContent = nombre;
      dias.append(etiqueta);
    }
    const cantidad = new Date(Date.UTC(mesVisible.getUTCFullYear(), mesVisible.getUTCMonth() + 1, 0)).getUTCDate();
    for (let dia = 1; dia <= cantidad; dia++) {
      const fecha = `${periodo}-${String(dia).padStart(2, "0")}`;
      const boton = document.createElement("button");
      boton.type = "button";
      boton.textContent = dia;
      boton.setAttribute("aria-label", fecha.split("-").reverse().join("/"));
      boton.setAttribute("aria-pressed", pendientes.has(fecha));
      if (dia === 1) boton.style.gridColumnStart = (mesVisible.getUTCDay() + 6) % 7 + 1;
      boton.addEventListener("click", () => {
        if (pendientes.has(fecha)) pendientes.delete(fecha);
        else pendientes.add(fecha);
        boton.setAttribute("aria-pressed", pendientes.has(fecha));
        actualizarContador();
      });
      dias.append(boton);
    }
  }

  abrir.addEventListener("click", () => {
    pendientes = new Set(fechas);
    mesVisible = new Date(periodoInicial() + "-01T00:00:00Z");
    pintarMes();
    actualizarContador();
    dialogo.showModal();
  });
  for (const boton of navegacion) {
    boton.addEventListener("click", () => {
      mesVisible = moverMes(Number(boton.dataset.paso));
      pintarMes();
    });
  }
  dialogo.querySelector("[data-confirmar]").addEventListener("click", () => {
    fechas.clear();
    for (const fecha of pendientes) fechas.add(fecha);
    dialogo.close();
    alConfirmar();
  });
}
