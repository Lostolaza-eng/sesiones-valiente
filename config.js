// Datos propios de la fundación. Se pueden cambiar sin tocar el resto de la app.

// Dirección del programa que recibe los envíos (servidor/Codigo.gs, publicado en la cuenta de la fundación).
// Si queda vacía, la app envía el PDF con el correo del profesional.
export const SERVIDOR = 'https://script.google.com/macros/s/AKfycbwAMv6NyxMPVPSMOPNABSiHonKXczGZSqa50EkiP2dy4MVZh5rM_oxPWiiVSS74e4NR/exec';

// Correo al que se envía el detalle. Está en base64 solo para que no lo junten los programas que
// buscan direcciones en internet; no es un secreto. Si queda vacío, la app se lo pide al profesional.
export const CORREO_FUNDACION = atob('ZnVuZGFjaW9udmFsaWVudGUyMDIxQGdtYWlsLmNvbQ==');

// Los mismos tipos de prestación del catálogo del sistema de gestión.
export const PRESTACIONES = [
  'Apoyo escolar', 'Clases de apoyo', 'Entrevista', 'Estimulación', 'Estimulación temprana', 'Evaluación',
  'Fonoaudiología', 'Integración', 'Módulo maestro de apoyo', 'Psicología', 'Psicopedagogía',
];
