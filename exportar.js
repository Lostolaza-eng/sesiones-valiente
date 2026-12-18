// Arma el PDF y el Excel del detalle semanal, sin librerías, para que funcione sin conexión.
import { fechaCorta, fechaDe, fechaLarga, pesos, rangoSemana, totales } from './logica.js';

export function nombreArchivo(detalle, extension) {
  const quien = `${detalle.profesional.apellido} ${detalle.profesional.nombre}`
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `Sesiones_${quien}_${detalle.desde}.${extension}`;
}

const importe = (cents) => pesos(cents).replace('\u00a0', ' ');
const quienCobra = (s) => (s.cobro === 'profesional' ? 'Profesional, en efectivo' : 'Fundación');

// --- PDF ---------------------------------------------------------------------

// Anchos de Helvetica (milésimas) de los caracteres 32 a 126.
const ANCHOS = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556,
  556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667,
  556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556,
  500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500,
  500, 334, 260, 334, 584];

const ancho = (texto, cuerpo) => [...texto.normalize('NFD').replace(/[̀-ͯ]/g, '')]
  .reduce((t, c) => t + (ANCHOS[c.charCodeAt(0) - 32] ?? 556), 0) * cuerpo / 1000;

function recortar(texto, maximo, cuerpo) {
  if (ancho(texto, cuerpo) <= maximo) return texto;
  let t = texto;
  while (t && ancho(`${t}...`, cuerpo) > maximo) t = t.slice(0, -1);
  return `${t}...`;
}

// Texto a la codificación del PDF (Latin-1); lo que no existe ahí se reemplaza por '?'.
const literal = (texto) => `(${[...texto.normalize('NFC')].map((c) => {
  const n = c.codePointAt(0);
  if (n > 255 || n < 32 || (n > 126 && n < 160)) return '?';
  return '()\\'.includes(c) ? `\\${c}` : c;
}).join('')})`;

const bytesLatin1 = (t) => Uint8Array.from(t, (c) => c.charCodeAt(0));

function base64(texto) {
  let binario = '';
  for (const b of new TextEncoder().encode(texto)) binario += String.fromCharCode(b);
  return btoa(binario);
}

const VIOLETA = '0.294 0.165 0.478';
const TINTA = '0.141 0.106 0.2';
const GRIS = '0.431 0.392 0.502';

export function armarPdf(detalle, generado = new Date()) {
  const ALTO = 595;
  const ANCHO = 842; // A4 apaisada
  const M = 36;
  const COLUMNAS = [
    ['Fecha', 62], ['Inicio', 40], ['Paciente', 190], ['DNI', 66], ['Prestación', 140], ['Valor', 76, true],
    ['Quién cobra', 116], ['Importe cobrado', 80, true],
  ];
  const paginas = [];
  let y;
  let c;
  const texto = (t, x, yy, cuerpo, { negrita = false, color = TINTA } = {}) => c.push(
    `BT /${negrita ? 'F2' : 'F1'} ${cuerpo} Tf ${color} rg ${x.toFixed(2)} ${yy.toFixed(2)} Td ${literal(t)} Tj ET`);
  const fila = (celdas, opciones) => {
    let x = M;
    COLUMNAS.forEach(([, w, derecha], i) => {
      const t = recortar(celdas[i], w - 8, opciones?.negrita ? 9.6 : 9);
      const corrimiento = derecha ? w - 6 - ancho(t, opciones?.negrita ? 9.4 : 9) : 6;
      texto(t, x + corrimiento, y - 12, 9, opciones);
      x += w;
    });
  };
  const anchoTabla = COLUMNAS.reduce((t, [, w]) => t + w, 0);
  const encabezadoTabla = () => {
    c.push(`${VIOLETA} rg ${M} ${y - 18} ${anchoTabla} 18 re f`);
    fila(COLUMNAS.map(([t]) => t), { negrita: true, color: '1 1 1' });
    y -= 18;
  };
  const nuevaPagina = () => {
    c = [];
    paginas.push(c);
    y = ALTO - M;
  };

  nuevaPagina();
  texto('Fundación Valiente', M, y - 10, 10, { negrita: true, color: GRIS });
  texto('Detalle semanal de sesiones particulares', M, y - 32, 18, { negrita: true, color: VIOLETA });
  texto(`Profesional: ${detalle.profesional.apellido}, ${detalle.profesional.nombre}`, M, y - 52, 11);
  texto(`Semana del ${rangoSemana(detalle.desde)} de ${detalle.hasta.slice(0, 4)}`, M, y - 67, 11);
  y -= 84;
  encabezadoTabla();
  if (!detalle.sesiones.length) {
    texto('No hay sesiones registradas en esta semana.', M + 6, y - 14, 10, { color: GRIS });
    y -= 20;
  }
  detalle.sesiones.forEach((s, i) => {
    if (y < M + 40) {
      nuevaPagina();
      encabezadoTabla();
    }
    if (i % 2) c.push(`0.965 0.953 0.973 rg ${M} ${y - 18} ${anchoTabla} 18 re f`);
    fila([fechaCorta(s.fecha), s.hora, `${s.paciente.apellido}, ${s.paciente.nombre}`, s.paciente.dni ?? '-',
      s.prestacion, importe(s.valor_cents), quienCobra(s), s.cobro === 'profesional' ? importe(s.cobrado_cents) : '-']);
    y -= 18;
  });
  if (y < M + 60) nuevaPagina();
  const t = totales(detalle.sesiones);
  y -= 20;
  texto(`Sesiones: ${t.cantidad}`, M, y, 11, { negrita: true });
  texto(`Cobrado en efectivo por el profesional: ${importe(t.efectivo)}`, M, y - 16, 11, { negrita: true });
  texto(`Sesiones que cobra la fundación: ${t.porFundacion}`, M, y - 32, 11);
  const pie = `Generado el ${fechaCorta(fechaDe(generado))}. Reemplaza cualquier detalle anterior de esta semana.`;
  paginas.forEach((p, i) => {
    c = p;
    texto(`${pie}  Página ${i + 1} de ${paginas.length}`, M, 20, 8, { color: GRIS });
  });

  const objetos = ['<< /Type /Catalog /Pages 2 0 R >>', '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    // Los datos exactos viajan dentro del PDF: el sistema los lee de acá, no del dibujo de la tabla.
    `<< /Title ${literal('Detalle semanal de sesiones')} /ValienteDatos (${base64(JSON.stringify(detalle))}) >>`];
  const hijos = paginas.map((p) => {
    const contenido = p.join('\n');
    objetos.push(`<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`);
    objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHO} ${ALTO}] /Contents ${objetos.length} 0 R `
      + '/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>');
    return `${objetos.length} 0 R`;
  });
  objetos[1] = `<< /Type /Pages /Kids [${hijos.join(' ')}] /Count ${hijos.length} >>`;

  let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const posiciones = objetos.map((o, i) => {
    const pos = pdf.length;
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return pos;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`
    + posiciones.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
    + `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return bytesLatin1(pdf);
}

// --- Excel -------------------------------------------------------------------

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (datos) => (datos.reduce((c, b) => TABLA_CRC[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

/** Un .zip sin compresión, que es lo que es por dentro un .xlsx. */
function zip(archivos) {
  const partes = [];
  const indice = [];
  let pos = 0;
  const numeros = (...pares) => {
    const v = new DataView(new ArrayBuffer(pares.reduce((t, [, n]) => t + n, 0)));
    let i = 0;
    for (const [valor, n] of pares) {
      if (n === 4) v.setUint32(i, valor, true); else v.setUint16(i, valor, true);
      i += n;
    }
    return new Uint8Array(v.buffer);
  };
  for (const [nombre, contenido] of archivos) {
    const n = new TextEncoder().encode(nombre);
    const d = new TextEncoder().encode(contenido);
    const comun = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [0x21, 2], [crc32(d), 4], [d.length, 4], [d.length, 4],
      [n.length, 2], [0, 2]];
    indice.push(numeros([0x02014b50, 4], [20, 2], ...comun, [0, 2], [0, 2], [0, 2], [0, 4], [pos, 4]), n);
    const cabecera = numeros([0x04034b50, 4], ...comun);
    partes.push(cabecera, n, d);
    pos += cabecera.length + n.length + d.length;
  }
  const largo = indice.reduce((t, p) => t + p.length, 0);
  partes.push(...indice, numeros([0x06054b50, 4], [0, 2], [0, 2], [archivos.length, 2], [archivos.length, 2],
    [largo, 4], [pos, 4], [0, 2]));
  const salida = new Uint8Array(partes.reduce((t, p) => t + p.length, 0));
  partes.reduce((i, p) => { salida.set(p, i); return i + p.length; }, 0);
  return salida;
}

const xml = (t) => String(t).replace(/[\u0000-\u001f]/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const serieFecha = (fecha) => Math.round(Date.parse(`${fecha}T00:00:00Z`) / 86400000) + 25569;

/** Una fila por sesión. Recibe el detalle de un profesional o una lista con los de varios. */
export function armarExcel(detalles) {
  const sesiones = [].concat(detalles).flatMap((d) => d.sesiones.map((s) => ({ ...s, profesional: d.profesional })));
  // estilos: 0 común, 1 encabezado, 2 fecha, 3 hora, 4 importe
  const columnas = [
    ['Profesional', 26, 0, (s) => `${s.profesional.apellido}, ${s.profesional.nombre}`],
    ['Fecha', 12, 2, (s) => serieFecha(s.fecha)],
    ['Día', 12, 0, (s) => fechaLarga(s.fecha).split(' ')[0]],
    ['Inicio', 9, 3, (s) => { const [h, m] = s.hora.split(':'); return (h * 60 + Number(m)) / 1440; }],
    ['Apellido', 20, 0, (s) => s.paciente.apellido],
    ['Nombre', 20, 0, (s) => s.paciente.nombre],
    ['DNI', 13, 0, (s) => s.paciente.dni],
    ['Prestación', 25, 0, (s) => s.prestacion],
    ['Valor de la sesión', 18, 4, (s) => (s.valor_cents === null ? null : s.valor_cents / 100)],
    ['Quién cobra', 24, 0, quienCobra],
    ['Importe cobrado en efectivo', 27, 4, (s) => (s.cobrado_cents === null ? null : s.cobrado_cents / 100)],
    ['Código sesión', 38, 0, (s) => s.id],
    ['Código paciente', 38, 0, (s) => s.paciente.id],
    ['Código profesional', 38, 0, (s) => s.profesional.id],
  ];
  const letra = (i) => String.fromCharCode(65 + i);
  const celda = (valor, estilo, i, fila) => {
    if (valor === null || valor === undefined) return '';
    const ref = `r="${letra(i)}${fila}" s="${estilo}"`;
    return typeof valor === 'number' ? `<c ${ref}><v>${valor}</v></c>`
      : `<c ${ref} t="inlineStr"><is><t>${xml(valor)}</t></is></c>`;
  };
  const filas = [
    `<row r="1">${columnas.map(([t], i) => celda(t, 1, i, 1)).join('')}</row>`,
    ...sesiones.map((s, n) => `<row r="${n + 2}">${columnas.map(([, , e, v], i) => celda(v(s), e, i, n + 2))
      .join('')}</row>`),
  ];
  const ns = 'http://schemas.openxmlformats.org';
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return zip([
    ['[Content_Types].xml', `${cab}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${cab}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${cab}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Sesiones" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${cab}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${cab}<styleSheet xmlns="${ns}/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="hh:mm"/><numFmt numFmtId="166" formatCode="&quot;$&quot;\\ #,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4B2A7A"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${cab}<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columnas.map(([, w], i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${filas.join('')}</sheetData></worksheet>`],
  ]);
}
