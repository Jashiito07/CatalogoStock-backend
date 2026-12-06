import { createCanvas } from '@napi-rs/canvas';

/**
 * Generador de PDF sintéticos mínimos para las pruebas (D-49, D-55): el PDF
 * real de referencia no se versiona y las pruebas no llevan binarios. El
 * nombre termina en `spec.ts` para que no se compile en `dist/`, pero no en
 * `.spec.ts`, para que Vitest no lo tome como archivo de pruebas.
 *
 * Cada línea es un texto Helvetica (WinAnsi) con su posición **desde el borde
 * superior** de la página; las páginas miden 510 x 708 puntos. Una página
 * puede llevar además una imagen JPEG de fondo que la cubre entera, como las
 * páginas del catálogo real (D-64: de ahí se recortan las fotos propuestas).
 */
export interface LineaSintetica {
  texto: string;
  x: number;
  /** Línea base, medida desde el borde superior. */
  y: number;
  tamanio?: number;
}

/** Imagen JPEG (`/DCTDecode`, RGB de 8 bits) que se dibuja de fondo en toda la página. */
export interface FondoSintetico {
  jpeg: Uint8Array;
  /** Píxeles de la imagen (no los puntos de la página). */
  ancho: number;
  alto: number;
}

/** Página con su texto y, si se da, su imagen de fondo. */
export interface PaginaSintetica {
  lineas: readonly LineaSintetica[];
  fondo?: FondoSintetico;
}

/** Rectángulo o elipse de color, en **puntos** de la página y desde el borde superior. */
export interface FiguraSintetica {
  forma: 'rectangulo' | 'elipse';
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: string;
}

export const ANCHO_PAGINA_SINTETICA = 510;
export const ALTO_PAGINA_SINTETICA = 708;
const ANCHO = ANCHO_PAGINA_SINTETICA;
const ALTO = ALTO_PAGINA_SINTETICA;

/** Literal PDF en WinAnsi: escapa `( ) \` y escribe los caracteres no ASCII en octal. */
function literal(texto: string): string {
  let resultado = '';
  for (const caracter of texto) {
    const codigo = caracter.codePointAt(0) ?? 63;
    if (caracter === '(' || caracter === ')' || caracter === '\\') {
      resultado += `\\${caracter}`;
    } else if (codigo >= 32 && codigo < 127) {
      resultado += caracter;
    } else if (codigo < 256) {
      resultado += `\\${codigo.toString(8).padStart(3, '0')}`;
    } else {
      resultado += '?';
    }
  }
  return resultado;
}

function contenidoDePagina(lineas: readonly LineaSintetica[]): string {
  return lineas
    .map(
      (linea) =>
        `BT /F1 ${linea.tamanio ?? 8} Tf ${linea.x} ${ALTO - linea.y} Td (${literal(linea.texto)}) Tj ET`,
    )
    .join('\n');
}

/** PDF válido de una o más páginas de texto, con la tabla `xref` calculada. */
export function crearPdfSintetico(
  paginas: readonly (readonly LineaSintetica[])[],
  extraTrailer = '',
): Buffer {
  return crearPdfSinteticoConFondos(
    paginas.map((lineas) => ({ lineas })),
    extraTrailer,
  );
}

/**
 * Como `crearPdfSintetico`, pero cada página puede llevar una imagen JPEG de
 * fondo (`/Im1`), dibujada antes del texto y estirada a toda la página. Los
 * bytes del JPEG viajan tal cual dentro del flujo (`latin1` los conserva).
 */
export function crearPdfSinteticoConFondos(
  paginas: readonly PaginaSintetica[],
  extraTrailer = '',
): Buffer {
  const objetos: string[] = [];
  const idsPagina: number[] = [];
  let siguienteId = 4;
  const ids = paginas.map((pagina) => {
    const idPagina = siguienteId++;
    const idContenido = siguienteId++;
    const idImagen = pagina.fondo === undefined ? null : siguienteId++;
    idsPagina.push(idPagina);
    return { idPagina, idContenido, idImagen };
  });
  objetos[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objetos[2] = `<< /Type /Pages /Kids [${idsPagina.map((id) => `${id} 0 R`).join(' ')}] /Count ${paginas.length} >>`;
  objetos[3] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  paginas.forEach((pagina, i) => {
    const { idPagina, idContenido, idImagen } = ids[i];
    const imagenes =
      idImagen === null ? '' : ` /XObject << /Im1 ${idImagen} 0 R >>`;
    objetos[idPagina] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHO} ${ALTO}] /Resources << /Font << /F1 3 0 R >>${imagenes} >> /Contents ${idContenido} 0 R >>`;
    const fondo =
      idImagen === null ? '' : `q ${ANCHO} 0 0 ${ALTO} 0 0 cm /Im1 Do Q\n`;
    const contenido = fondo + contenidoDePagina(pagina.lineas);
    objetos[idContenido] = `<< /Length ${Buffer.byteLength(contenido, 'latin1')} >>\nstream\n${contenido}\nendstream`;
    if (idImagen !== null && pagina.fondo !== undefined) {
      const { jpeg, ancho, alto } = pagina.fondo;
      objetos[idImagen] =
        `<< /Type /XObject /Subtype /Image /Width ${ancho} /Height ${alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n${Buffer.from(jpeg).toString('latin1')}\nendstream`;
    }
  });

  let cuerpo = '%PDF-1.4\n';
  const desplazamientos: number[] = [];
  for (let id = 1; id < objetos.length; id++) {
    desplazamientos[id] = Buffer.byteLength(cuerpo, 'latin1');
    cuerpo += `${id} 0 obj\n${objetos[id]}\nendobj\n`;
  }
  const inicioXref = Buffer.byteLength(cuerpo, 'latin1');
  cuerpo += `xref\n0 ${objetos.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objetos.length; id++) {
    cuerpo += `${String(desplazamientos[id]).padStart(10, '0')} 00000 n \n`;
  }
  cuerpo += `trailer\n<< /Size ${objetos.length} /Root 1 0 R ${extraTrailer} >>\nstartxref\n${inicioXref}\n%%EOF\n`;
  return Buffer.from(cuerpo, 'latin1');
}

/** PDF marcado como cifrado (tráiler con `/Encrypt`): el servidor lo rechaza sin leerlo. */
export function crearPdfCifradoSintetico(): Buffer {
  return crearPdfSintetico(
    [[{ texto: 'Texto', x: 50, y: 50 }]],
    '/Encrypt << /Filter /Standard /V 1 /R 2 >>',
  );
}

/** Empieza con `%PDF-` pero no tiene estructura: pdfjs no puede leerlo. */
export function crearPdfDanadoSintetico(): Buffer {
  return Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Tipo roto\nesto no es un PDF valido\n%%EOF\n',
    'latin1',
  );
}

/** PDF válido de una página sin ningún texto. */
export function crearPdfSinTextoSintetico(): Buffer {
  return crearPdfSintetico([[]]);
}

/**
 * Catálogo sintético estilo Yanbal con 3 productos (contrato, «Pruebas
 * mínimas»): uno con oferta y precio normal, uno sin precio y uno sin código.
 *
 *   1. Crema Hidratante Mani · CÓD. 43873 · US$ 35.00 (normal US$ 44.00)
 *   2. Esmalte Color Rosa    · CÓD. 5054  · sin precio
 *   3. Jabón Líquido Avena   · sin código · US$ 5.50
 */
export function crearPdfYanbalSintetico(): Buffer {
  return crearPdfSintetico([
    [
      { texto: 'Crema Hidratante Mani', x: 50, y: 100 },
      { texto: 'OFERTA US$ 35.00', x: 50, y: 112 },
      { texto: 'P. Normal US$ 44.00', x: 50, y: 122 },
      { texto: 'CÓD. 43873', x: 50, y: 134 },
      { texto: 'Pág. 12', x: 50, y: 144 },
      { texto: 'Esmalte Color Rosa', x: 50, y: 200 },
      { texto: 'CÓD. 5054', x: 50, y: 212 },
      { texto: 'Jabón Líquido Avena', x: 50, y: 300 },
      { texto: 'OFERTA US$ 5.50', x: 50, y: 312 },
      { texto: 'Pág. 54', x: 50, y: 322 },
    ],
  ]);
}

/**
 * Catálogo sintético estilo Yanbal con un SET de combinación (D-111): «SET US$ 19.50» con
 * «1. Rímel Alargador + 2. Delineador Tattoo»; el rímel en Negro (CÓD. 4683) y el
 * delineador (CÓD. 5104), cada uno con su propio código y sin precio propio.
 */
export function crearPdfSetCombinacionSintetico(): Buffer {
  return crearPdfSintetico([
    [
      { texto: 'SET', x: 40, y: 40 },
      { texto: 'US$ 19.50', x: 40, y: 60, tamanio: 14 },
      { texto: 'P. Normal US$ 39.00', x: 40, y: 72 },
      { texto: '1. Rímel Alargador', x: 40, y: 92 },
      { texto: 'Cont. 9 g', x: 40, y: 102 },
      { texto: '+', x: 40, y: 112 },
      { texto: '2. Delineador Tattoo', x: 40, y: 122 },
      { texto: 'Elige 1 tono de rímel', x: 40, y: 136 },
      { texto: 'Rímel Alargador', x: 250, y: 300 },
      { texto: 'Negro', x: 250, y: 320 },
      { texto: 'CÓD. 4683', x: 250, y: 330 },
      { texto: 'Delineador Tattoo', x: 420, y: 300 },
      { texto: 'CÓD. 5104', x: 420, y: 330 },
    ],
  ]);
}

/**
 * Catálogo sintético estilo Leonisa con 2 productos: «A. Magic Corset» con
 * dos referencias y «B. Panty clásico» con una y precio normal.
 */
export function crearPdfLeonisaSintetico(): Buffer {
  return crearPdfSintetico([
    [
      { texto: 'A. Magic Corset', x: 40, y: 100, tamanio: 10 },
      { texto: '$48.99', x: 40, y: 116, tamanio: 16 },
      { texto: 'Con arco. Varillas laterales.', x: 40, y: 126, tamanio: 7 },
      { texto: 'Multiusos: cruzado.', x: 40, y: 134, tamanio: 7 },
      { texto: 'Ref. 091183 / Copa B.', x: 40, y: 150 },
      { texto: 'Tallas', x: 40, y: 159, tamanio: 7 },
      { texto: '32', x: 95, y: 159, tamanio: 7 },
      { texto: '34', x: 120, y: 159, tamanio: 7 },
      { texto: 'Blanco', x: 40, y: 167, tamanio: 7 },
      { texto: '21006 21014', x: 90, y: 167, tamanio: 7 },
      { texto: 'Ref. 091183C / Copa C.', x: 40, y: 183 },
      { texto: 'Tallas', x: 40, y: 192, tamanio: 7 },
      { texto: '36', x: 95, y: 192, tamanio: 7 },
      { texto: 'Negro', x: 40, y: 200, tamanio: 7 },
      { texto: '03525 03533', x: 90, y: 200, tamanio: 7 },
      { texto: 'B. Panty clásico', x: 260, y: 100, tamanio: 10 },
      { texto: '$12.99', x: 260, y: 116, tamanio: 16 },
      { texto: 'Tiro medio. Elástico suave.', x: 260, y: 126, tamanio: 7 },
      { texto: 'Ref. 72323', x: 260, y: 150 },
      { texto: 'Antes$15.99', x: 340, y: 150, tamanio: 7 },
    ],
  ]);
}

/**
 * Fondo JPEG de una página: blanco con figuras de color (las «fotos» de los
 * productos). `escala` = píxeles por punto (las páginas reales vienen a más
 * resolución que 1:1).
 */
export function crearFondoSintetico(
  figuras: readonly FiguraSintetica[],
  escala = 2,
): FondoSintetico {
  const ancho = ANCHO * escala;
  const alto = ALTO * escala;
  const lienzo = createCanvas(ancho, alto);
  const contexto = lienzo.getContext('2d');
  contexto.fillStyle = '#FFFFFF';
  contexto.fillRect(0, 0, ancho, alto);
  for (const figura of figuras) {
    contexto.fillStyle = figura.color;
    const x0 = figura.x0 * escala;
    const y0 = figura.y0 * escala;
    const x1 = figura.x1 * escala;
    const y1 = figura.y1 * escala;
    if (figura.forma === 'rectangulo') {
      contexto.fillRect(x0, y0, x1 - x0, y1 - y0);
    } else {
      contexto.beginPath();
      contexto.ellipse(
        (x0 + x1) / 2,
        (y0 + y1) / 2,
        (x1 - x0) / 2,
        (y1 - y0) / 2,
        0,
        0,
        Math.PI * 2,
      );
      contexto.fill();
    }
  }
  return {
    jpeg: new Uint8Array(lienzo.toBuffer('image/jpeg', 90)),
    ancho,
    alto,
  };
}

/** Figuras del catálogo con fotos: una por ficha, al lado de su texto (en puntos). */
export const FIGURAS_YANBAL_CON_FOTOS: readonly FiguraSintetica[] = [
  // Crema (CÓD. 43873): rectángulo rojo encima de su texto.
  { forma: 'rectangulo', x0: 40, y0: 150, x1: 190, y1: 280, color: '#DC2626' },
  // Perfume (CÓD. 11111): círculo azul encima de su texto.
  { forma: 'elipse', x0: 300, y0: 150, x1: 430, y1: 280, color: '#2563EB' },
  // Ficha de esmaltes (CÓD. 6232 y 6233, dos tonos): rectángulo verde al lado.
  { forma: 'rectangulo', x0: 100, y0: 480, x1: 180, y1: 620, color: '#16A34A' },
];

/**
 * Catálogo sintético estilo Yanbal **con imagen de fondo** (D-64): 4
 * borradores en una página, con una figura de color junto a cada ficha.
 *
 *   1. Crema Hidratante Mani · CÓD. 43873 · US$ 35.00 → rectángulo rojo
 *   2. Perfume Floral Ciel   · CÓD. 11111 · US$ 20.00 → círculo azul
 *   3. Esmalte Tono Rosa     · CÓD. 6232  · sin precio ┐ misma ficha: rectángulo
 *   4. Esmalte Tono Coral    · CÓD. 6233  · sin precio ┘ verde (el 4 lo hereda)
 *
 * `variante` cambia un texto invisible para el lector (otra huella, mismo contenido).
 */
export function crearPdfYanbalConFotosSintetico(
  variante = 0,
  figuras: readonly FiguraSintetica[] = FIGURAS_YANBAL_CON_FOTOS,
): Buffer {
  const lineas: LineaSintetica[] = [
    { texto: 'Crema Hidratante Mani', x: 40, y: 300 },
    { texto: 'OFERTA US$ 35.00', x: 40, y: 312 },
    { texto: 'CÓD. 43873', x: 40, y: 324 },
    { texto: 'Perfume Floral Ciel', x: 290, y: 300 },
    { texto: 'OFERTA US$ 20.00', x: 290, y: 312 },
    { texto: 'CÓD. 11111', x: 290, y: 324 },
    { texto: 'Esmalte Tono Rosa', x: 40, y: 520 },
    { texto: 'CÓD. 6232', x: 40, y: 530 },
    { texto: 'Esmalte Tono Coral', x: 40, y: 550 },
    { texto: 'CÓD. 6233', x: 40, y: 560 },
  ];
  if (variante > 0) {
    lineas.push({ texto: `Pág. ${variante}`, x: 470, y: 700, tamanio: 6 });
  }
  return crearPdfSinteticoConFondos([
    { lineas, fondo: crearFondoSintetico(figuras) },
  ]);
}
