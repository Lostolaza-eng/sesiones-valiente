// Reglas de la app, sin pantalla: fechas, importes, controles y semanas.
// Fechas: texto 'AAAA-MM-DD'. Importes: centavos enteros (null = sin indicar).

const dos = (n) => String(n).padStart(2, '0');

export const fechaDe = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
export const horaDe = (d) => `${dos(d.getHours())}:${dos(d.getMinutes())}`;
const aDate = (fecha) => new Date(`${fecha}T12:00:00`);

export function sumarDias(fecha, dias) {
  const d = aDate(fecha);
  d.setDate(d.getDate() + dias);
  return fechaDe(d);
}

/** Lunes de la semana de esa fecha (las semanas van de lunes a domingo). */
export const lunesDe = (fecha) => sumarDias(fecha, -((aDate(fecha).getDay() + 6) % 7));

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
  'noviembre', 'diciembre'];

export function fechaLarga(fecha) {
  const d = aDate(fecha);
  return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
}

export const fechaCorta = (fecha) => fecha.split('-').reverse().join('/');

export function rangoSemana(lunes) {
  const a = aDate(lunes);
  const b = aDate(sumarDias(lunes, 6));
  const inicio = a.getMonth() === b.getMonth() ? `${a.getDate()}` : `${a.getDate()} de ${MESES[a.getMonth()]}`;
  return `${inicio} al ${b.getDate()} de ${MESES[b.getMonth()]}`;
}

/** '25.000', '25000', '25000,50' o '25000.50' a centavos. null si está vacío, NaN si no se entiende. */
export function leerImporte(texto) {
  let t = String(texto ?? '').replace(/[\s$]/g, '');
  if (!t) return null;
  if (t.includes(',')) {
    if (!/^(\d+|\d{1,3}(\.\d{3})+),\d{0,2}$/.test(t)) return NaN;
    t = t.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, '');
  } else if (!/^\d+(\.\d{1,2})?$/.test(t)) {
    return NaN;
  }
  return Math.round(Number(t) * 100);
}

/** 2500000 a '25.000' (con decimales solo si los hay). */
export function escribirImporte(cents) {
  if (cents === null || cents === undefined) return '';
  const entero = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+$)/g, '.');
  return cents % 100 ? `${entero},${dos(cents % 100)}` : entero;
}

export const pesos = (cents) => (cents === null || cents === undefined ? 'Sin indicar' : `$\u00a0${escribirImporte(cents)}`);

const normal = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
  .replace(/\s+/g, ' ');

export const nombrePaciente = (p) => (p ? `${p.apellido}, ${p.nombre}` : 'Paciente sin datos');

export function ordenarPacientes(pacientes) {
  return [...pacientes].sort((a, b) => nombrePaciente(a).localeCompare(nombrePaciente(b), 'es'));
}

/** Paciente ya cargado con el mismo DNI o el mismo nombre y apellido. */
export function pacienteRepetido(pacientes, nuevo) {
  return pacientes.find((p) => p.id !== nuevo.id && (
    (nuevo.dni && p.dni === nuevo.dni) || normal(nombrePaciente(p)) === normal(nombrePaciente(nuevo))));
}

/** Lo que impide guardar una sesión: { campo: mensaje }. */
export function erroresSesion(s, hoy) {
  const e = {};
  if (!s.pacienteId) e.paciente = 'Debe seleccionarse un paciente.';
  if (!s.prestacion) e.prestacion = 'Debe seleccionarse la prestación.';
  if (!s.fecha) e.fecha = 'Debe indicarse la fecha.';
  else if (s.fecha > hoy) e.fecha = 'La fecha no puede ser posterior a hoy.';
  if (!s.hora) e.hora = 'Debe indicarse el horario de inicio.';
  if (Number.isNaN(s.valor)) e.valor = 'El valor no es correcto. Ejemplo: 25.000';
  if (!s.cobro) e.cobro = 'Debe indicarse quién cobra la sesión.';
  if (s.cobro === 'profesional') {
    if (Number.isNaN(s.cobrado)) e.cobrado = 'El importe no es correcto. Ejemplo: 25.000';
    else if (!s.cobrado) e.cobrado = 'Debe indicarse el importe cobrado en efectivo.';
  }
  return e;
}

/** Lo que conviene revisar antes de guardar, aunque se puede continuar igual. */
export function avisosSesion(s, sesiones, hoy) {
  const avisos = [];
  const mismas = sesiones.filter((o) => o.id !== s.id && o.pacienteId === s.pacienteId && o.fecha === s.fecha);
  if (mismas.length) {
    const horas = mismas.map((o) => `${o.hora}\u00a0h (${o.prestacion})`).sort().join(' y ');
    avisos.push(`Este paciente ya tiene registrada ${mismas.length === 1 ? 'una sesión' : `${mismas.length} sesiones`} `
      + `el ${fechaLarga(s.fecha)}: ${horas}.`);
  }
  if (s.fecha < sumarDias(hoy, -31)) avisos.push(`La fecha es de hace más de un mes: ${fechaCorta(s.fecha)}.`);
  if (!s.valor) avisos.push('No se indicó el valor de la sesión.');
  return avisos;
}

export function sesionesDeSemana(sesiones, lunes) {
  const hasta = sumarDias(lunes, 6);
  return sesiones.filter((s) => s.fecha >= lunes && s.fecha <= hasta)
    .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
}

/** El detalle de una semana, tal como se envía. Es también lo que va a leer el sistema de gestión. */
export function detalleSemana(datos, lunes) {
  return {
    formato: 'valiente-sesiones',
    version: 1,
    profesional: { id: datos.perfil.id, apellido: datos.perfil.apellido, nombre: datos.perfil.nombre },
    desde: lunes,
    hasta: sumarDias(lunes, 6),
    sesiones: sesionesDeSemana(datos.sesiones, lunes).map((s) => {
      const p = datos.pacientes.find((x) => x.id === s.pacienteId);
      return {
        id: s.id,
        fecha: s.fecha,
        hora: s.hora,
        paciente: { id: p.id, apellido: p.apellido, nombre: p.nombre, dni: p.dni || null },
        prestacion: s.prestacion,
        valor_cents: s.valor,
        cobro: s.cobro,
        cobrado_cents: s.cobro === 'profesional' ? s.cobrado : null,
      };
    }),
  };
}

export const firmaSemana = (datos, lunes) => JSON.stringify(detalleSemana(datos, lunes).sesiones);

/** 'vacia', 'sin_enviar', 'enviada' o 'con_cambios' (se corrigió algo después de enviarla). */
export function estadoSemana(datos, lunes) {
  const envio = datos.envios[lunes];
  if (envio) return envio.firma === firmaSemana(datos, lunes) ? 'enviada' : 'con_cambios';
  return sesionesDeSemana(datos.sesiones, lunes).length ? 'sin_enviar' : 'vacia';
}

/** Semanas que hay que enviar: las terminadas sin enviar y las enviadas que después cambiaron. */
export function semanasPendientes(datos, hoy) {
  const actual = lunesDe(hoy);
  const semanas = new Set([...datos.sesiones.map((s) => lunesDe(s.fecha)), ...Object.keys(datos.envios)]);
  return [...semanas].sort().filter((l) => {
    const estado = estadoSemana(datos, l);
    return estado === 'con_cambios' || (estado === 'sin_enviar' && l < actual);
  });
}

export function totales(sesiones) {
  const efectivo = sesiones.filter((s) => s.cobro === 'profesional');
  return {
    cantidad: sesiones.length,
    efectivo: efectivo.reduce((t, s) => t + (s.cobrado ?? s.cobrado_cents ?? 0), 0),
    porFundacion: sesiones.length - efectivo.length,
  };
}
