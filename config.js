// Datos propios de la fundación. Se pueden cambiar sin tocar el resto de la app.

// Correo al que se envía el detalle. Está en base64 solo para que no lo junten los programas que
// buscan direcciones en internet; no es un secreto. Si queda vacío, la app se lo pide al profesional.
export const CORREO_FUNDACION = atob('ZnVuZGFjaW9udmFsaWVudGUyMDIxQGdtYWlsLmNvbQ==');

// Los mismos tipos de prestación del catálogo del sistema de gestión.
export const PRESTACIONES = [
  'Apoyo escolar', 'Clases de apoyo', 'Entrevista', 'Estimulación', 'Estimulación temprana', 'Evaluación',
  'Fonoaudiología', 'Integración', 'Módulo maestro de apoyo', 'Psicología', 'Psicopedagogía',
];
