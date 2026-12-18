import { CORREO_FUNDACION, PRESTACIONES, SERVIDOR } from './config.js';
import { armarExcel, armarPdf, nombreArchivo } from './exportar.js';
import * as L from './logica.js';

// --- Datos guardados en el celular -------------------------------------------

const CLAVE = 'valiente.sesiones';

function leerDatos() {
  const texto = localStorage.getItem(CLAVE);
  const vacio = { perfil: null, pacientes: [], sesiones: [], envios: {} };
  if (!texto) return vacio;
  try {
    return { ...vacio, ...JSON.parse(texto) };
  } catch {
    localStorage.setItem(`${CLAVE}.danado.${Date.now()}`, texto); // no se pierde lo que había
    return vacio;
  }
}

let datos = leerDatos();

/** Aplica un cambio y lo guarda; si el celular no puede guardarlo, no queda a medias. */
function guardar(cambio) {
  const copia = structuredClone(datos);
  cambio(copia);
  try {
    localStorage.setItem(CLAVE, JSON.stringify(copia));
  } catch {
    preguntar({
      titulo: 'No se pudo guardar',
      cuerpo: ['El celular no tiene espacio disponible o no permite guardar datos. El cambio no quedó registrado.'],
      botones: [['Entendido', true, 'principal']],
    });
    return false;
  }
  datos = copia;
  return true;
}

function nuevoId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const hoy = () => L.fechaDe(new Date());
const paciente = (id) => datos.pacientes.find((p) => p.id === id);

// --- Ayudas de pantalla ------------------------------------------------------

const $ = (s) => document.querySelector(s);
let cuentaIds = 0;

function h(etiqueta, atributos = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v === 'boolean') el[k] = v;
    else if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v);
  }
  el.append(...hijos.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

const boton = (texto, clase, onclick) => h('button', { type: 'button', class: clase, onclick }, texto);

let relojMensaje;
function avisar(texto) {
  const m = $('#mensaje');
  m.textContent = texto;
  m.classList.add('visible');
  clearTimeout(relojMensaje);
  relojMensaje = setTimeout(() => m.classList.remove('visible'), 3500);
}

/** Ventana sobre la pantalla. contenido recibe cerrar(valor); devuelve lo elegido (undefined si se cierra). */
function ventana(contenido) {
  return new Promise((resolver) => {
    let valor;
    const d = h('dialog');
    const cerrar = (v) => { valor = v; d.close(); };
    d.append(h('div', {}, contenido(cerrar)));
    const titulo = d.querySelector('h2');
    titulo.id = `t${cuentaIds += 1}`;
    d.setAttribute('aria-labelledby', titulo.id);
    d.addEventListener('close', () => { d.remove(); resolver(valor); });
    document.body.append(d);
    d.showModal();
  });
}

const preguntar = ({ titulo, cuerpo, botones }) => ventana((cerrar) => [
  h('h2', {}, titulo),
  ...cuerpo.map((c) => h('p', {}, c)),
  h('div', { class: 'botones' }, botones.map(([texto, valor, clase = '']) => boton(texto, `boton ${clase}`,
    () => cerrar(valor)))),
]);

/** Un campo con su etiqueta y lugar para el error. */
function campo(nombre, etiqueta, control, ayuda) {
  const id = `c${cuentaIds += 1}`;
  const entrada = control.matches('input, select') ? control : control.querySelector('input');
  entrada.id = id;
  entrada.setAttribute('aria-describedby', `${id}e`);
  return h('div', { class: 'campo', 'data-campo': nombre },
    h('label', { for: id }, etiqueta), control, ayuda ? h('p', { class: 'ayuda' }, ayuda) : null,
    h('p', { class: 'error', id: `${id}e`, hidden: true }));
}

function mostrarErrores(form, errores) {
  let primero = null;
  for (const c of form.querySelectorAll('[data-campo]')) {
    const error = errores[c.dataset.campo];
    const p = c.querySelector('.error');
    p.hidden = !error;
    p.textContent = error ?? '';
    for (const i of c.querySelectorAll('input, select')) {
      if (error) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
    }
    if (error && !primero) primero = c.querySelector('input, select');
  }
  primero?.focus();
  return !primero;
}

// Al corregir un campo se borra su error.
document.addEventListener('input', (e) => {
  const c = e.target.closest('[data-campo]');
  if (!c) return;
  c.querySelector('.error').hidden = true;
  c.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
});

const opcionesDe = (lista, vacio) => [h('option', { value: '' }, vacio),
  ...lista.map(([v, t]) => h('option', { value: v }, t))];

function entradaImporte(cents) {
  const i = h('input', { inputmode: 'decimal', autocomplete: 'off', value: L.escribirImporte(cents) });
  i.addEventListener('blur', () => {
    const v = L.leerImporte(i.value);
    if (v !== null && !Number.isNaN(v)) i.value = L.escribirImporte(v);
  });
  return i;
}

const listaPrestaciones = (actual) => (actual && !PRESTACIONES.includes(actual) ? [...PRESTACIONES, actual]
  : PRESTACIONES).map((p) => [p, p]);

// --- Formulario de una sesión (nueva o a corregir) -----------------------------

function formularioSesion({ sesion = null, alGuardar, alEliminar, alCancelar }) {
  const ahora = new Date();
  const s = sesion ?? { fecha: L.fechaDe(ahora), hora: L.horaDe(ahora), valor: null, cobro: null, cobrado: null };
  const visibles = L.ordenarPacientes(datos.pacientes.filter((p) => p.activo || p.id === s.pacienteId));

  const iPaciente = h('select', {}, opcionesDe(visibles.map((p) => [p.id, L.nombrePaciente(p)]), 'Seleccionar paciente'));
  const iPrestacion = h('select', {}, opcionesDe(listaPrestaciones(s.prestacion), 'Seleccionar prestación'));
  const iFecha = h('input', { type: 'date', max: hoy(), value: s.fecha });
  const iHora = h('input', { type: 'time', value: s.hora });
  const iValor = entradaImporte(s.valor);
  const iCobrado = entradaImporte(s.cobrado);
  const grupo = `cobro${cuentaIds += 1}`;
  const radio = (valor, texto) => h('label', {},
    h('input', { type: 'radio', name: grupo, value: valor, checked: s.cobro === valor }), h('span', {}, texto));
  iPaciente.value = s.pacienteId ?? '';
  iPrestacion.value = s.prestacion ?? '';

  const diaElegido = h('p', { class: 'ayuda' });
  const diferencia = h('p', { class: 'ayuda' });
  const cFecha = campo('fecha', 'Fecha', iFecha);
  cFecha.insertBefore(diaElegido, cFecha.lastChild);
  const cCobrado = campo('cobrado', 'Importe cobrado en efectivo', h('div', { class: 'importe' }, iCobrado));
  cCobrado.insertBefore(diferencia, cCobrado.lastChild);

  // Lo sugerido se actualiza solo mientras no se lo haya cambiado a mano.
  const tocado = { fecha: !!sesion, hora: !!sesion, valor: !!sesion, cobrado: sesion?.cobro === 'profesional' };
  const quien = () => form.querySelector('input[type=radio]:checked')?.value ?? null;

  function actualizar() {
    const f = iFecha.value;
    diaElegido.textContent = !f ? '' : (f === hoy() ? 'Hoy, ' : '') + L.fechaLarga(f);
    cCobrado.hidden = quien() !== 'profesional';
    if (!tocado.cobrado) iCobrado.value = iValor.value;
    const v = L.leerImporte(iValor.value);
    const c = L.leerImporte(iCobrado.value);
    if (!v || !c || v === c) diferencia.textContent = '';
    else if (c < v) diferencia.textContent = `Quedan ${L.pesos(v - c)} pendientes de cobro.`;
    else diferencia.textContent = `Supera en ${L.pesos(c - v)} el valor de la sesión.`;
  }

  const form = h('form', {
    novalidate: 'novalidate',
    async onsubmit(e) {
      e.preventDefault();
      const cobro = quien();
      const nueva = {
        id: sesion?.id ?? nuevoId(),
        pacienteId: iPaciente.value,
        prestacion: iPrestacion.value,
        fecha: iFecha.value,
        hora: iHora.value,
        valor: L.leerImporte(iValor.value),
        cobro,
        cobrado: cobro === 'profesional' ? L.leerImporte(iCobrado.value) : null,
      };
      if (!mostrarErrores(form, L.erroresSesion(nueva, hoy()))) return;
      const avisos = L.avisosSesion(nueva, datos.sesiones, hoy());
      if (avisos.length) {
        const seguir = await preguntar({
          titulo: 'Revisar antes de guardar',
          cuerpo: avisos,
          botones: [['Volver y revisar', false, 'principal'], ['Guardar de todos modos', true]],
        });
        if (!seguir) return;
      }
      const ok = guardar((d) => {
        d.sesiones = [...d.sesiones.filter((x) => x.id !== nueva.id), nueva];
      });
      if (ok) alGuardar(nueva);
    },
  },
  campo('paciente', 'Paciente', iPaciente),
  campo('prestacion', 'Prestación', iPrestacion),
  h('div', { class: 'par' }, cFecha, campo('hora', 'Horario de inicio', iHora)),
  campo('valor', 'Valor de la sesión', h('div', { class: 'importe' }, iValor)),
  h('fieldset', { class: 'campo', 'data-campo': 'cobro' }, h('legend', {}, 'Quién cobra la sesión'),
    h('div', { class: 'opciones' }, radio('fundacion', 'La fundación'),
      radio('profesional', 'El profesional, en efectivo')),
    h('p', { class: 'error', hidden: true })),
  cCobrado,
  h('div', { class: 'botones' },
    h('button', { class: 'boton principal' }, sesion ? 'Guardar cambios' : 'Registrar sesión'),
    alCancelar && boton('Cancelar', 'boton', alCancelar),
    alEliminar && boton('Eliminar sesión', 'boton peligro', alEliminar)));

  iPaciente.addEventListener('change', () => {
    const p = paciente(iPaciente.value);
    if (!p) return;
    iPrestacion.value = p.prestacion;
    iPrestacion.dispatchEvent(new Event('input', { bubbles: true }));
    if (!tocado.valor) iValor.value = L.escribirImporte(p.valor);
  });
  iFecha.addEventListener('input', () => { tocado.fecha = true; });
  iHora.addEventListener('input', () => { tocado.hora = true; });
  iValor.addEventListener('input', () => { tocado.valor = true; });
  iCobrado.addEventListener('input', () => { tocado.cobrado = true; });
  for (const evento of ['input', 'change', 'focusout']) form.addEventListener(evento, actualizar);
  form.alDia = () => {
    iFecha.max = hoy();
    if (!tocado.fecha) iFecha.value = hoy();
    if (!tocado.hora) iHora.value = L.horaDe(new Date());
    actualizar();
  };
  actualizar();
  return form;
}

// --- Formulario de paciente ----------------------------------------------------

function editarPaciente(p = null) {
  return ventana((cerrar) => {
    const iApellido = h('input', { autocomplete: 'off', autocapitalize: 'words', value: p?.apellido ?? '' });
    const iNombre = h('input', { autocomplete: 'off', autocapitalize: 'words', value: p?.nombre ?? '' });
    const iDni = h('input', { autocomplete: 'off', inputmode: 'numeric', value: p?.dni ?? '' });
    const iPrestacion = h('select', {}, opcionesDe(listaPrestaciones(p?.prestacion), 'Seleccionar prestación'));
    iPrestacion.value = p?.prestacion ?? '';
    const iValor = entradaImporte(p?.valor);
    const conSesiones = !!p && datos.sesiones.some((s) => s.pacienteId === p.id);

    async function quitar() {
      const seguir = await preguntar({
        titulo: conSesiones ? 'Dar de baja al paciente' : 'Eliminar paciente',
        cuerpo: [conSesiones
          ? `${L.nombrePaciente(p)} dejará de aparecer al registrar sesiones. Las sesiones ya registradas se conservan.`
          : `Se eliminará a ${L.nombrePaciente(p)} de la lista.`],
        botones: [[conSesiones ? 'Dar de baja' : 'Eliminar', true, 'principal peligro'], ['Cancelar', false]],
      });
      if (!seguir) return;
      const ok = guardar((d) => {
        if (conSesiones) d.pacientes.find((x) => x.id === p.id).activo = false;
        else d.pacientes = d.pacientes.filter((x) => x.id !== p.id);
      });
      if (ok) cerrar(p);
    }

    const form = h('form', {
      novalidate: 'novalidate',
      async onsubmit(e) {
        e.preventDefault();
        const limpio = (i) => i.value.trim().replace(/\s+/g, ' ');
        const nuevo = {
          id: p?.id ?? nuevoId(),
          apellido: limpio(iApellido),
          nombre: limpio(iNombre),
          dni: iDni.value.replace(/\D/g, ''),
          prestacion: iPrestacion.value,
          valor: L.leerImporte(iValor.value),
          activo: true,
        };
        const errores = {};
        if (!nuevo.apellido) errores.apellido = 'Debe indicarse el apellido.';
        if (!nuevo.nombre) errores.nombre = 'Debe indicarse el nombre.';
        if (iDni.value.trim() && !/^\d{7,8}$/.test(nuevo.dni)) errores.dni = 'El DNI debe tener 7 u 8 números.';
        if (!nuevo.prestacion) errores.prestacion = 'Debe seleccionarse la prestación.';
        if (Number.isNaN(nuevo.valor)) errores.valor = 'El valor no es correcto. Ejemplo: 25.000';
        if (!mostrarErrores(form, errores)) return;
        const repetido = L.pacienteRepetido(datos.pacientes, nuevo);
        if (repetido) {
          const seguir = await preguntar({
            titulo: 'Paciente ya cargado',
            cuerpo: [`Ya existe ${L.nombrePaciente(repetido)}${repetido.dni ? `, DNI ${repetido.dni}` : ''}`
              + `${repetido.activo ? '' : ' (dado de baja)'}. Conviene utilizar ese registro.`],
            botones: [['Volver y revisar', false, 'principal'], ['Guardar de todos modos', true]],
          });
          if (!seguir) return;
        }
        const ok = guardar((d) => {
          const i = d.pacientes.findIndex((x) => x.id === nuevo.id);
          if (i < 0) d.pacientes.push(nuevo); else d.pacientes[i] = nuevo;
        });
        if (ok) cerrar(nuevo);
      },
    },
    campo('apellido', 'Apellido', iApellido),
    campo('nombre', 'Nombre', iNombre),
    campo('dni', 'DNI (opcional)', iDni, 'Permite identificar al paciente sin errores en el sistema de la fundación.'),
    campo('prestacion', 'Prestación', iPrestacion),
    campo('valor', 'Valor habitual de la sesión (opcional)', h('div', { class: 'importe' }, iValor),
      'Se sugiere al registrar cada sesión y puede modificarse. No cambia las sesiones ya registradas.'),
    h('div', { class: 'botones' },
      h('button', { class: 'boton principal' }, p && !p.activo ? 'Guardar y reactivar' : 'Guardar paciente'),
      boton('Cancelar', 'boton', () => cerrar()),
      p?.activo && boton(conSesiones ? 'Dar de baja' : 'Eliminar paciente', 'boton peligro', quitar)));
    return [h('h2', {}, p ? 'Datos del paciente' : 'Agregar paciente particular'), form];
  });
}

// --- Datos del profesional -------------------------------------------------------

function formularioPerfil(alGuardar, alCancelar) {
  const p = datos.perfil;
  const iApellido = h('input', { autocomplete: 'family-name', autocapitalize: 'words', value: p?.apellido ?? '' });
  const iNombre = h('input', { autocomplete: 'given-name', autocapitalize: 'words', value: p?.nombre ?? '' });
  const iCorreo = h('input', { type: 'email', autocomplete: 'off', value: p?.correo ?? '' });
  const pideClave = !!SERVIDOR && !p;
  const iClave = h('input', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
  const form = h('form', {
    novalidate: 'novalidate',
    onsubmit(e) {
      e.preventDefault();
      const perfil = {
        ...p,
        id: p?.id ?? nuevoId(),
        apellido: iApellido.value.trim(),
        nombre: iNombre.value.trim(),
        correo: CORREO_FUNDACION ? '' : iCorreo.value.trim(),
        clave: pideClave ? iClave.value.trim() : p?.clave,
      };
      const errores = {};
      if (!perfil.apellido) errores.apellido = 'Debe indicarse el apellido.';
      if (!perfil.nombre) errores.nombre = 'Debe indicarse el nombre.';
      if (pideClave && !perfil.clave) errores.clave = 'Debe indicarse la clave.';
      if (!CORREO_FUNDACION && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(perfil.correo)) errores.correo = 'Debe indicarse un correo válido.';
      if (mostrarErrores(form, errores) && guardar((d) => { d.perfil = perfil; })) alGuardar();
    },
  },
  campo('apellido', 'Apellido del profesional', iApellido),
  campo('nombre', 'Nombre del profesional', iNombre),
  pideClave && campo('clave', 'Clave de la fundación', iClave, 'La entrega la fundación junto con la aplicación.'),
  !CORREO_FUNDACION && campo('correo', 'Correo de la fundación', iCorreo, 'A esta dirección se envía el detalle semanal.'),
  h('div', { class: 'botones' }, h('button', { class: 'boton principal' }, p ? 'Guardar' : 'Comenzar'),
    alCancelar && boton('Cancelar', 'boton', alCancelar)));
  return form;
}

// --- Envío -------------------------------------------------------------------------

function descargar(bytes, nombre, tipo) {
  const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
  const a = h('a', { href: url, download: nombre });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Pide la clave de la fundación (una sola vez, o de nuevo si no es correcta). */
function pedirClave(incorrecta) {
  return ventana((cerrar) => {
    const iClave = h('input', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
    const form = h('form', {
      novalidate: 'novalidate',
      onsubmit(e) {
        e.preventDefault();
        const clave = iClave.value.trim();
        if (!mostrarErrores(form, clave ? {} : { clave: 'Debe indicarse la clave.' })) return;
        if (guardar((d) => { d.perfil.clave = clave; })) cerrar(true);
      },
    },
    campo('clave', 'Clave de la fundación', iClave, 'La entrega la fundación. Se solicita una sola vez.'),
    h('div', { class: 'botones' }, h('button', { class: 'boton principal' }, 'Continuar'),
      boton('Cancelar', 'boton', () => cerrar())));
    return [h('h2', {}, incorrecta ? 'La clave no es correcta' : 'Clave de la fundación'), form];
  });
}

/** Envía y devuelve la respuesta; motivo 'conexion' si no hubo una respuesta clara. */
async function pedirAlServidor(pedido) {
  try {
    // Sin encabezado de tipo: así el navegador no hace una consulta previa, que Google no contesta.
    const r = await fetch(SERVIDOR, {
      method: 'POST',
      body: JSON.stringify({ clave: datos.perfil.clave, ...pedido }),
      signal: AbortSignal.timeout?.(60000),
    });
    return await r.json();
  } catch {
    return { ok: false, motivo: 'conexion' };
  }
}

// --- Recordatorio de los viernes ------------------------------------------------------

const admiteAvisos = () => !!SERVIDOR && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Informa a la fundación quién usa la app y, si activó el recordatorio, adónde enviarlo. */
function informarProfesional(aviso) {
  const { id, apellido, nombre } = datos.perfil;
  return pedirAlServidor({ tipo: 'profesional', profesional: { id, apellido, nombre }, aviso });
}

async function suscribir() {
  const { avisos } = await (await fetch(SERVIDOR)).json();
  const clave = Uint8Array.from(atob(avisos.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const registro = await navigator.serviceWorker.ready;
  return (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave })).endpoint;
}

/** Debe llamarse al tocar un botón: el teléfono pide el permiso en ese momento. */
async function activarRecordatorio() {
  let texto = 'No se pudo activar el recordatorio. Puede intentarse más tarde desde «Mis datos».';
  try {
    if (await Notification.requestPermission() !== 'granted') {
      texto = 'El teléfono no autorizó las notificaciones. Pueden habilitarse en los ajustes del teléfono.';
    } else {
      const aviso = await suscribir();
      const r = await informarProfesional(aviso);
      if (r.ok && guardar((d) => { d.perfil.aviso = aviso; })) texto = 'El recordatorio de los viernes quedó activado.';
      else if (r.motivo === 'clave') texto = 'La clave de la fundación no es correcta. El recordatorio no se activó.';
    }
  } catch { /* queda el mensaje general */ }
  avisar(texto);
}

async function desactivarRecordatorio() {
  const r = await informarProfesional(null);
  if (!r.ok) { avisar('No se pudo desactivar. Conviene revisar la conexión a internet.'); return; }
  guardar((d) => { d.perfil.aviso = null; });
  avisar('El recordatorio quedó desactivado.');
}

/** Se ofrece una sola vez; después se maneja desde «Mis datos». */
async function ofrecerRecordatorio() {
  if (!admiteAvisos() || datos.perfil.avisoOfrecido) return;
  guardar((d) => { d.perfil.avisoOfrecido = true; });
  let activacion;
  await ventana((cerrar) => [
    h('h2', {}, 'Recordatorio semanal'),
    h('p', {}, 'Los viernes a la noche, el teléfono puede recordar el envío de las sesiones a la fundación.'),
    h('div', { class: 'botones' },
      boton('Activar recordatorio', 'boton principal', () => { activacion = activarRecordatorio(); cerrar(); }),
      boton('Ahora no', 'boton', () => cerrar())),
  ]);
  await activacion;
}

/** Al comenzar: comprueba la clave y ofrece el recordatorio. Sin conexión, se resuelve al primer envío. */
async function presentarse() {
  if (!SERVIDOR) return;
  let r = await informarProfesional(null);
  while (r.motivo === 'clave') {
    if (!await pedirClave(true)) return;
    r = await informarProfesional(null);
  }
  if (r.ok) await ofrecerRecordatorio();
}

// El teléfono puede cambiar la dirección de las notificaciones: se actualiza al abrir la app.
async function renovarRecordatorio() {
  if (!datos.perfil?.aviso || !admiteAvisos() || Notification.permission !== 'granted') return;
  try {
    const aviso = await suscribir();
    if (aviso !== datos.perfil.aviso && (await informarProfesional(aviso)).ok) guardar((d) => { d.perfil.aviso = aviso; });
  } catch { /* se vuelve a intentar la próxima vez */ }
}

async function enviarDirecto(lunes) {
  const detalle = L.detalleSemana(datos, lunes);
  const firma = L.firmaSemana(datos, lunes);
  const t = L.totales(detalle.sesiones);
  const seguir = await preguntar({
    titulo: 'Enviar a la fundación',
    cuerpo: [`Semana del ${L.rangoSemana(lunes)}: ${t.cantidad} ${t.cantidad === 1 ? 'sesión' : 'sesiones'}, `
      + `${L.pesos(t.efectivo)} cobrados en efectivo.`],
    botones: [['Enviar', true, 'principal'], ['Cancelar', false]],
  });
  if (!seguir) return;
  let modo;
  let incorrecta = false;
  for (;;) {
    if ((!datos.perfil.clave || incorrecta) && !await pedirClave(incorrecta)) return;
    let terminar;
    const espera = ventana((cerrar) => { terminar = cerrar; return [h('h2', {}, 'Enviando'), h('p', {}, 'Puede demorar unos segundos.')]; });
    const r = await pedirAlServidor({ detalle, modo });
    terminar();
    await espera;
    if (r.ok) {
      if (guardar((d) => { d.envios[lunes] = { firma, fecha: hoy() }; })) {
        dibujar();
        avisar('La fundación recibió el detalle de la semana.');
        await ofrecerRecordatorio();
      }
      return;
    }
    incorrecta = r.motivo === 'clave';
    if (r.motivo === 'otro_telefono') {
      modo = await preguntar({
        titulo: 'Ya existe un envío de esta semana',
        cuerpo: [`La fundación tiene ${r.cantidad} ${r.cantidad === 1 ? 'sesión' : 'sesiones'} a nombre de `
          + `${datos.perfil.nombre} ${datos.perfil.apellido} en esta semana, enviadas desde otro teléfono o antes de reinstalar la aplicación.`,
        'Si esas sesiones no figuran en este teléfono, deben conservarse.'],
        botones: [['Conservarlas y agregar estas', 'agregar', 'principal'], ['Reemplazarlas por estas', 'reemplazar'],
          ['Cancelar', undefined]],
      });
      if (!modo) return;
    } else if (!incorrecta) {
      const otraVez = await preguntar({
        titulo: 'No se pudo enviar',
        cuerpo: [r.motivo === 'conexion' ? 'No hubo respuesta. Conviene revisar la conexión a internet.'
          : 'El envío no pudo guardarse. Si continúa ocurriendo, debe avisarse a la fundación.',
        'Las sesiones siguen guardadas en este teléfono y la semana queda sin enviar.'],
        botones: [['Reintentar', true, 'principal'], ['Cerrar', false]],
      });
      if (!otraVez) return;
    }
  }
}

async function enviarSemana(lunes) {
  if (SERVIDOR) {
    await enviarDirecto(lunes);
    return;
  }
  const detalle = L.detalleSemana(datos, lunes);
  const firma = L.firmaSemana(datos, lunes);
  const t = L.totales(detalle.sesiones);
  const pdf = armarPdf(detalle);
  const archivo = new File([pdf], nombreArchivo(detalle, 'pdf'), { type: 'application/pdf' });
  const asunto = `Sesiones de ${detalle.profesional.nombre} ${detalle.profesional.apellido}, semana del ${L.rangoSemana(lunes)}`;
  const texto = `Se adjunta el detalle de sesiones de la semana del ${L.rangoSemana(lunes)}. Cantidad de sesiones: `
    + `${t.cantidad}. Cobrado en efectivo por el profesional: ${L.pesos(t.efectivo)}.`;
  const correo = CORREO_FUNDACION || datos.perfil.correo;
  const puedeCompartir = !!navigator.canShare?.({ files: [archivo] });

  const abierto = await ventana((cerrar) => {
    function porDescarga() {
      descargar(pdf, archivo.name, archivo.type);
      location.href = `mailto:${correo}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(texto)}`;
      cerrar(true);
    }
    async function compartir() {
      navigator.clipboard?.writeText(correo).catch(() => {});
      try {
        await navigator.share({ files: [archivo], title: asunto, text: texto });
        cerrar(true);
      } catch (e) {
        if (e.name !== 'AbortError') porDescarga();
      }
    }
    return [
      h('h2', {}, 'Enviar a la fundación'),
      h('p', {}, `Semana del ${L.rangoSemana(lunes)}: ${t.cantidad} ${t.cantidad === 1 ? 'sesión' : 'sesiones'}, `
        + `${L.pesos(t.efectivo)} cobrados en efectivo.`),
      h('p', { class: 'correo' }, correo),
      h('p', {}, puedeCompartir
        ? 'Al continuar, debe elegirse la aplicación de correo. La dirección queda copiada para pegarla como destinatario.'
        : 'Se descargará el PDF y se abrirá el correo. El archivo descargado debe adjuntarse antes de enviar.'),
      h('div', { class: 'botones' },
        boton(puedeCompartir ? 'Elegir correo y enviar' : 'Descargar PDF y abrir correo', 'boton principal',
          puedeCompartir ? compartir : porDescarga),
        boton('Cancelar', 'boton', () => cerrar())),
    ];
  });
  if (!abierto) return;
  // Compartir solo abre el correo: la app no puede saber si finalmente se envió.
  const enviado = await preguntar({
    titulo: '¿Se envió el correo?',
    cuerpo: ['Al confirmar, la semana queda marcada como enviada.'],
    botones: [['Sí, se envió', true, 'principal'], ['Todavía no', false]],
  });
  if (enviado && guardar((d) => { d.envios[lunes] = { firma, fecha: hoy() }; })) avisar('Semana marcada como enviada.');
  dibujar();
}

function guardarExcel(lunes) {
  const detalle = L.detalleSemana(datos, lunes);
  descargar(armarExcel(detalle), nombreArchivo(detalle, 'xlsx'),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  avisar('El Excel se guardó en las descargas del celular.');
}

// --- Secciones -----------------------------------------------------------------------

let seccion = 'registrar';
let semanaVista = L.lunesDe(hoy());
let formularioVigente = null;

function seccionRegistrar() {
  if (!datos.pacientes.some((p) => p.activo)) {
    return [h('div', { class: 'vacio' }, h('p', {}, 'Para registrar sesiones, primero deben agregarse los pacientes particulares.'),
      boton('Agregar paciente', 'boton principal', nuevoPaciente))];
  }
  const pendientes = L.semanasPendientes(datos, hoy());
  formularioVigente = formularioSesion({
    alGuardar(s) {
      dibujar();
      scrollTo(0, 0);
      avisar(`Sesión registrada: ${L.nombrePaciente(paciente(s.pacienteId))}, ${L.fechaCorta(s.fecha)}, ${s.hora} h.`);
    },
  });
  return [
    pendientes.length > 0 && h('div', { class: 'aviso' },
      h('p', {}, pendientes.length === 1 ? `La semana del ${L.rangoSemana(pendientes[0])} está pendiente de envío.`
        : `Hay ${pendientes.length} semanas pendientes de envío.`),
      boton(pendientes.length === 1 ? 'Ver la semana' : 'Ver la más antigua', 'enlace', () => {
        [semanaVista] = pendientes;
        ir('sesiones');
      })),
    formularioVigente,
  ];
}

async function corregir(s) {
  const resultado = await ventana((cerrar) => [
    h('h2', {}, 'Corregir sesión'),
    formularioSesion({
      sesion: s,
      alGuardar: () => cerrar('Los cambios quedaron guardados.'),
      alCancelar: () => cerrar(),
      async alEliminar() {
        const seguir = await preguntar({
          titulo: 'Eliminar sesión',
          cuerpo: [`Se eliminará la sesión de ${L.nombrePaciente(paciente(s.pacienteId))} del ${L.fechaLarga(s.fecha)}, `
            + `${s.hora} h. Esta acción no puede deshacerse.`],
          botones: [['Eliminar', true, 'principal peligro'], ['Cancelar', false]],
        });
        if (seguir && guardar((d) => { d.sesiones = d.sesiones.filter((x) => x.id !== s.id); })) {
          cerrar('La sesión quedó eliminada.');
        }
      },
    }),
  ]);
  if (!resultado) return;
  dibujar();
  avisar(resultado);
}

function seccionSesiones() {
  const lunes = semanaVista;
  const sesiones = L.sesionesDeSemana(datos.sesiones, lunes);
  const estado = L.estadoSemana(datos, lunes);
  const t = L.totales(sesiones);
  const actual = L.lunesDe(hoy());
  const textos = {
    sin_enviar: 'Sin enviar',
    enviada: `Enviada el ${L.fechaCorta(datos.envios[lunes]?.fecha ?? hoy())}`,
    con_cambios: 'Con cambios sin enviar',
  };
  const mover = (dias) => () => { semanaVista = L.sumarDias(lunes, dias); dibujar(); };
  const fila = (s) => h('li', {}, h('button', { type: 'button', onclick: () => corregir(s) },
    h('span', { class: 'hora' }, s.hora),
    h('span', { class: 'datos' }, h('b', {}, L.nombrePaciente(paciente(s.pacienteId))),
      h('span', {}, `${s.prestacion}. Valor: ${L.pesos(s.valor)}`),
      h('span', {}, s.cobro === 'profesional' ? `Cobrado en efectivo: ${L.pesos(s.cobrado)}` : 'Cobra la fundación')),
    h('span', { class: 'accion' }, 'Corregir')));
  const dias = [...new Set(sesiones.map((s) => s.fecha))];
  return [
    h('div', { class: 'semana' },
      h('button', { type: 'button', 'aria-label': 'Semana anterior', onclick: mover(-7) }, '‹'),
      h('div', {}, h('p', { class: 'ayuda' }, lunes === actual ? 'Esta semana' : 'Semana'),
        h('h2', {}, L.rangoSemana(lunes)),
        textos[estado] && h('span', { class: `estado ${estado}` }, textos[estado])),
      h('button', { type: 'button', 'aria-label': 'Semana siguiente', disabled: lunes >= actual, onclick: mover(7) }, '›')),
    ...(sesiones.length ? [
      h('dl', { class: 'totales' },
        h('div', {}, h('dt', {}, 'Sesiones'), h('dd', {}, String(t.cantidad))),
        h('div', {}, h('dt', {}, 'Cobrado en efectivo'), h('dd', {}, L.pesos(t.efectivo)))),
      ...dias.flatMap((dia) => [h('h3', { class: 'dia' }, L.fechaLarga(dia)),
        h('ul', { class: 'lista' }, sesiones.filter((s) => s.fecha === dia).map(fila))]),
    ] : [h('p', { class: 'vacio' }, 'No hay sesiones registradas en esta semana.')]),
    estado !== 'vacia' && h('div', { class: 'botones separado' },
      estado === 'con_cambios' && h('p', { class: 'ayuda' },
        'Hubo correcciones después del envío. El nuevo detalle reemplaza al anterior.'),
      boton(estado === 'enviada' ? 'Volver a enviar' : 'Enviar a la fundación',
        `boton ${estado === 'enviada' ? '' : 'principal'}`, () => enviarSemana(lunes)),
      sesiones.length > 0 && boton('Guardar en Excel', 'boton', () => guardarExcel(lunes))),
  ];
}

async function nuevoPaciente() {
  const p = await editarPaciente();
  if (!p) return;
  dibujar();
  avisar('Paciente guardado.');
}

function seccionPacientes() {
  const lista = (pacientes) => h('ul', { class: 'lista' }, L.ordenarPacientes(pacientes).map((p) => h('li', {},
    h('button', {
      type: 'button',
      async onclick() {
        if (!await editarPaciente(p)) return;
        dibujar();
        avisar('Los cambios quedaron guardados.');
      },
    },
    h('span', { class: 'datos' }, h('b', {}, L.nombrePaciente(p)),
      h('span', {}, `${p.prestacion}${p.valor ? `. Valor habitual: ${L.pesos(p.valor)}` : ''}`)),
    h('span', { class: 'accion' }, 'Editar')))));
  const activos = datos.pacientes.filter((p) => p.activo);
  const bajas = datos.pacientes.filter((p) => !p.activo);
  return [
    activos.length ? lista(activos) : h('p', { class: 'vacio' }, 'Todavía no hay pacientes cargados. Se registran solo los pacientes particulares.'),
    h('div', { class: 'botones separado' }, boton('Agregar paciente', 'boton principal', nuevoPaciente)),
    ...(bajas.length ? [h('h3', { class: 'dia separado' }, 'Dados de baja'), lista(bajas)] : []),
  ];
}

const SECCIONES = {
  registrar: ['Registrar', 'Registrar sesión', seccionRegistrar],
  sesiones: ['Sesiones', 'Sesiones', seccionSesiones],
  pacientes: ['Pacientes', 'Pacientes particulares', seccionPacientes],
};

function ir(nueva) {
  seccion = nueva;
  dibujar();
  scrollTo(0, 0);
}

// --- Instalación en la pantalla de inicio ----------------------------------------------

let instalador = null;
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esIphone = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const esAndroid = /Android/.test(navigator.userAgent);

const TRAZO = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const DIBUJOS = {
  compartir: `<svg ${TRAZO}><path d="M8 9H6v12h12V9h-2M12 15V2.5M8 6l4-4 4 4"/></svg>`,
  agregar: `<svg ${TRAZO}><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>`,
  puntos: `<svg ${TRAZO} style="stroke-width:4"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg>`,
};

function dibujo(nombre) {
  const d = h('span', { class: 'dibujo' });
  d.innerHTML = DIBUJOS[nombre];
  return d;
}

/** En iPhone no existe un botón para instalar: se muestra qué tocar, paso por paso. */
function pantallaInstalarIphone() {
  const paso = (titulo, muestra, nota) => h('li', {}, h('p', { class: 'titulo' }, titulo), muestra,
    nota && h('p', { class: 'ayuda' }, nota));
  return [
    h('h2', {}, 'Instalar la aplicación'),
    h('p', { class: 'intro' }, 'Son tres toques y se hace una sola vez.'),
    h('ol', { class: 'pasos' },
      paso('Tocar Compartir', h('div', { class: 'muestra' }, dibujo('compartir'), 'Compartir'),
        h('span', {}, 'Está en la barra del navegador, fuera de esta página. Si no se ve, aparece al tocar los tres puntos ',
          dibujo('puntos'), '.')),
      paso('Elegir «Agregar a inicio»', h('div', { class: 'muestra fila' }, 'Agregar a inicio', dibujo('agregar')),
        'Está más abajo en la lista. Si no aparece, se debe tocar «Ver más».'),
      paso('Tocar «Agregar»', h('div', { class: 'muestra azul' }, 'Agregar'), 'Está arriba, a la derecha. Si figura «Abrir como app web», debe quedar activado.')),
    h('div', { class: 'final' }, h('img', { src: 'iconos/icono-180.png', alt: '' }),
      h('p', {}, 'Listo. Desde ese momento se ingresa con este ícono, en la pantalla de inicio del teléfono.')),
  ];
}

function avisoInstalar() {
  if (instalada()) return null;
  if (esIphone) {
    return h('div', { class: 'aviso' }, 'Esta es la versión del navegador. Se debe ingresar desde el ícono de la pantalla '
      + 'de inicio: los datos cargados aquí no pasan a la aplicación instalada.');
  }
  if (instalador) {
    return h('div', { class: 'aviso' }, h('p', { style: 'margin-bottom:12px' }, 'Para ingresar siempre con un toque, conviene instalar la aplicación.'),
      boton('Instalar la aplicación', 'boton principal ancho', async () => {
        const i = instalador;
        instalador = null;
        await i.prompt();
        dibujar();
      }));
  }
  if (esAndroid && !datos.perfil) {
    return h('div', { class: 'aviso' }, 'Para instalar la aplicación, se debe abrir esta página en Chrome, tocar los tres '
      + 'puntos de arriba y elegir «Agregar a la pantalla principal».');
  }
  return null;
}

// Redibujar borraría lo escrito: solo se hace si no hay una carga en curso.
const sinCargaEnCurso = () => !$('dialog') && ![...document.querySelectorAll('#contenido input, #contenido select')]
  .some((i) => i === document.activeElement || (i.matches('input:not([type=date], [type=time], [type=radio])') && i.value));

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  instalador = e;
  if (sinCargaEnCurso()) dibujar();
});

// --- Dibujo general ------------------------------------------------------------------------

const misDatos = () => ventana((cerrar) => [h('h2', {}, 'Mis datos'),
  formularioPerfil(() => {
    cerrar();
    dibujar();
    avisar('Los datos quedaron guardados.');
    if (SERVIDOR) informarProfesional(datos.perfil.aviso ?? null);
  }, () => cerrar()),
  admiteAvisos() && h('div', { class: 'botones' },
    h('p', { class: 'ayuda' }, `Recordatorio de los viernes a la noche: ${datos.perfil.aviso ? 'activado' : 'desactivado'}.`),
    boton(datos.perfil.aviso ? 'Desactivar recordatorio' : 'Activar recordatorio', 'boton', async () => {
      const listo = datos.perfil.aviso ? desactivarRecordatorio() : activarRecordatorio();
      cerrar();
      await listo;
    })),
  h('p', { class: 'ayuda' }, `Versión ${VERSION_APP}${medidas ? ` (${medidas})` : ''}`)].filter(Boolean));

function dibujar() {
  formularioVigente = null;
  const { perfil } = datos;
  const [, titulo, contenido] = SECCIONES[seccion];
  $('#encabezado').replaceChildren(
    h('img', { src: 'iconos/icono-192.png', alt: '' }),
    h('div', {}, h('h1', {}, perfil ? titulo : 'Sesiones'),
      h('p', {}, perfil ? `${perfil.nombre} ${perfil.apellido}` : 'Fundación Valiente')),
    ...(perfil ? [boton('Mis datos', '', misDatos)] : []));
  $('#menu').hidden = !perfil;
  $('#menu').replaceChildren(...Object.entries(SECCIONES).map(([clave, [texto]]) => h('button', {
    type: 'button', 'aria-current': clave === seccion ? 'page' : null, onclick: () => ir(clave),
  }, texto)));
  const cuerpo = perfil ? contenido() : [
    h('p', { style: 'margin-bottom:18px' },
      'Estos datos se solicitan una sola vez e identifican el detalle que se envía a la fundación.'),
    formularioPerfil(() => { navigator.storage?.persist?.(); ir('pacientes'); presentarse(); })];
  // Sin datos todavía, en iPhone no se deja cargar nada hasta instalarla: quedaría en el lugar equivocado.
  const instalarAntes = esIphone && !instalada() && !perfil;
  $('#contenido').replaceChildren(...(instalarAntes ? pantallaInstalarIphone()
    : [avisoInstalar(), ...cuerpo].filter(Boolean)));
}

// Algunos Android (por ejemplo Samsung) muestran la app instalada detrás de las barras del teléfono
// sin informar su tamaño. Si la app ocupa toda la pantalla y no hay medida, se deja un lugar fijo.
// Debe coincidir con VERSION de sw.js. Se muestra en «Mis datos» para saber qué versión tiene cada teléfono.
const VERSION_APP = 8;
let medidas = '';

function lugarDeBarras() {
  const raiz = document.documentElement;
  raiz.style.removeProperty('--arriba');
  raiz.style.removeProperty('--abajo');
  if (!/Android/i.test(navigator.userAgent)) return;
  const prueba = h('div', { style: 'position:fixed;top:0;height:var(--arriba);visibility:hidden' });
  document.body.append(prueba);
  const informado = prueba.offsetHeight > 0;
  prueba.remove();
  const pantallaCompleta = window.innerHeight >= screen.height - 2;
  medidas = `${window.innerWidth}×${window.innerHeight} de ${screen.width}×${screen.height}, ${informado ? 'informa' : 'no informa'}`;
  if (!informado && pantallaCompleta) {
    raiz.style.setProperty('--arriba', '34px');
    raiz.style.setProperty('--abajo', '48px');
  }
}
lugarDeBarras();
window.addEventListener('resize', lugarDeBarras);

if (location.hash === '#sesiones') seccion = 'sesiones';
dibujar();
renovarRecordatorio();
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data === 'sesiones' && datos.perfil && sinCargaEnCurso()) ir('sesiones');
});
setInterval(() => formularioVigente?.alDia(), 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) formularioVigente?.alDia(); });
addEventListener('storage', (e) => {
  if (e.key !== CLAVE) return;
  datos = leerDatos();
  if (sinCargaEnCurso()) dibujar();
});
// Al llegar una versión nueva, se recarga sola (si no hay nada a medio cargar), así alcanza con abrir la app una vez.
if (navigator.serviceWorker?.controller) {
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (sinCargaEnCurso()) location.reload(); });
}
navigator.serviceWorker?.register('sw.js').catch(() => {});
