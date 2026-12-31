const secciones = [
  { titulo: "Inicio", enlace: "index.html#inicio", paginas: ["index.html#inicio"] },
  { titulo: "Auditorías", enlace: "index.html#auditorias", paginas: [
    "index.html#auditorias", "auditoria.html", "acompanamiento.html", "clausurado.html", "prospecto.html"
  ] },
  { titulo: "Lotes", enlace: "Lotes.html", paginas: ["lotes.html"] },
  { titulo: "Promociones", enlace: "promociones.html", paginas: ["promociones.html"] },
  { titulo: "Planificación", enlace: "planificacion.html", paginas: ["planificacion.html", "agendar.html", "consulta-agenda.html"] },
  { titulo: "SMAX", enlace: "index.html#reclamos-smax", paginas: ["index.html#reclamos-smax"], restringida: true }
];

let barra;
let perfilVisual;
let enlaces;
let botonMenu;
let cabecera;

function desplegarMenu(abierto) {
  botonMenu.setAttribute("aria-expanded", String(abierto));
  botonMenu.setAttribute("aria-label", abierto ? "Cerrar menú" : "Abrir menú");
  barra.toggleAttribute("data-menu-abierto", abierto);
}

function actualizarUbicacion() {
  const archivo = location.pathname.split("/").pop().toLowerCase() || "index.html";
  const pagina = archivo === "index.html" ? archivo + (location.hash || "#inicio") : archivo;
  for (const [seccion, enlace] of enlaces) {
    if (seccion.paginas.includes(pagina)) enlace.setAttribute("aria-current", "page");
    else enlace.removeAttribute("aria-current");
  }
}

function crearBarra() {
  barra = document.createElement("aside");
  barra.className = "barra-escritorio-auditoria";
  barra.id = "navegacion-auditoria";
  barra.setAttribute("aria-label", "Auditoría");
  barra.innerHTML = `
    <a class="marca-escritorio-auditoria" href="index.html#inicio" aria-label="Inicio de Auditoría">
      <img src="logo_claro-removebg-preview.png" alt="Claro" width="56" height="56">
    </a>
    <nav aria-label="Menú lateral"></nav>
    <button type="button" class="salir-escritorio-auditoria">Cerrar sesión</button>
  `;
  botonMenu = document.createElement("button");
  botonMenu.type = "button";
  botonMenu.className = "menu-hamburguesa-auditoria";
  botonMenu.setAttribute("aria-controls", barra.id);
  botonMenu.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"
    fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
    <path d="M4 6h16M4 12h16M4 18h16"/>
  </svg>`;
  desplegarMenu(false);
  botonMenu.addEventListener("click", () => desplegarMenu(!barra.hasAttribute("data-menu-abierto")));
  document.addEventListener("click", event => {
    if (!barra.contains(event.target) && !botonMenu.contains(event.target)) desplegarMenu(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && barra.hasAttribute("data-menu-abierto")) {
      desplegarMenu(false);
      botonMenu.focus();
    }
  });
  window.matchMedia("(min-width: 64rem)").addEventListener("change", () => desplegarMenu(false));
  perfilVisual = document.createElement("div");
  perfilVisual.className = "usuario-escritorio-auditoria";
  perfilVisual.innerHTML = `
      <span></span>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="8" r="3.5"/>
        <path d="M4.5 20v-1.5a4 4 0 0 1 4-4h7a4 4 0 0 1 4 4V20"/>
      </svg>
  `;
  const menu = barra.querySelector("nav");
  enlaces = secciones.map(seccion => {
    const enlace = document.createElement("a");
    enlace.href = seccion.enlace;
    enlace.textContent = seccion.titulo;
    enlace.addEventListener("click", () => desplegarMenu(false));
    menu.append(enlace);
    return [seccion, enlace];
  });
  barra.querySelector("button").addEventListener("click", async event => {
    const botonSalir = event.currentTarget;
    botonSalir.disabled = true;
    const cerrarSesion = sesionAuditoria.salir();
    const volverAlInicio = window.dispatchEvent(new Event("auditoria:salir", { cancelable: true }));
    await cerrarSesion;
    botonSalir.disabled = false;
    if (volverAlInicio) location.replace("index.html");
  });
  window.addEventListener("hashchange", actualizarUbicacion);
  cabecera = document.createElement("header");
  cabecera.className = "cabecera-auditoria";
  cabecera.append(perfilVisual, botonMenu);
  document.body.prepend(cabecera, barra);
}

export function mostrarEscritorio(perfil) {
  if (!perfil) {
    if (barra) {
      desplegarMenu(false);
      barra.hidden = cabecera.hidden = true;
    }
    document.body.classList.remove("auditoria-con-barra");
    return;
  }
  if (!barra) crearBarra();
  perfilVisual.querySelector("span").textContent = perfil.nombre || "";
  const puedeVerSmax = ["gerencia", "backoffice"].includes(perfil.rol);
  for (const [seccion, enlace] of enlaces) enlace.hidden = seccion.restringida === true && !puedeVerSmax;
  actualizarUbicacion();
  barra.hidden = cabecera.hidden = false;
  document.body.classList.add("auditoria-con-barra");
}
