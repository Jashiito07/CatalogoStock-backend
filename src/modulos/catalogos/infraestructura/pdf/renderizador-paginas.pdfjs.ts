import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import type { PixelesPagina } from '../../dominio/lectura/aspecto-revista.js';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type {
  ImagenesPagina,
  RenderizadorPaginas,
} from '../../aplicacion/puertos/renderizador-paginas.puerto.js';
import { ANCHO_PAGINA, CALIDAD_PAGINA, TAMANIOS_PAGINA } from '../../dominio/catalogo.js';
import { MAXIMO_PAGINAS_PDF } from '../../dominio/lectura/limites-lectura.js';
import { PdfIlegibleError } from '../../dominio/errores-catalogo.js';
import { OPCIONES_SEGURAS_PDFJS } from './lector-pdf.pdfjs.js';

/** Carpeta de pdfjs-dist: sus decodificadores WASM (JPX) y las fuentes estándar. */
const carpetaPdfjs = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const aUrl = (carpeta: string): string => `${join(carpetaPdfjs, carpeta).replaceAll('\\', '/')}/`;

/**
 * D-119: dibuja las páginas del PDF con pdfjs sobre `@napi-rs/canvas` (ya en el proyecto) y las
 * guarda en WebP (D-82): grande de 1400 px de ancho para el visor y miniatura de 320 px. Fondo
 * blanco, sin ejecutar código del PDF (`isEvalSupported: false`), de una página a la vez.
 */
export class RenderizadorPaginasPdfjs implements RenderizadorPaginas {
  async dibujar(
    pdf: Uint8Array,
    alDibujar: (numero: number, imagenes: ImagenesPagina, pixeles?: PixelesPagina) => Promise<void>,
  ): Promise<number> {
    // Mismas opciones seguras que el lector de texto; además, los decodificadores de imágenes.
    const opciones = {
      ...OPCIONES_SEGURAS_PDFJS,
      wasmUrl: aUrl('wasm'),
      standardFontDataUrl: aUrl('standard_fonts'),
      // pdfjs puede apropiarse del búfer: se le entrega una copia.
      data: Uint8Array.from(pdf),
    };
    const tarea = pdfjs.getDocument(opciones);
    try {
      const documento = await tarea.promise;
      if (documento.numPages > MAXIMO_PAGINAS_PDF) {
        throw new PdfIlegibleError(`El PDF no puede tener más de ${MAXIMO_PAGINAS_PDF} páginas.`);
      }
      for (let numero = 1; numero <= documento.numPages; numero++) {
        const pagina = await documento.getPage(numero);
        try {
          const base = pagina.getViewport({ scale: 1 });
          const vista = pagina.getViewport({ scale: ANCHO_PAGINA.grande / base.width });
          const lienzo = createCanvas(Math.round(vista.width), Math.round(vista.height));
          const contexto = lienzo.getContext('2d');
          contexto.fillStyle = '#fff';
          contexto.fillRect(0, 0, lienzo.width, lienzo.height);
          await pagina.render({
            canvas: lienzo as unknown as HTMLCanvasElement,
            canvasContext: contexto as unknown as CanvasRenderingContext2D,
            viewport: vista,
          }).promise;
          const imagenes: Partial<Record<(typeof TAMANIOS_PAGINA)[number], Uint8Array>> = {};
          for (const tamanio of TAMANIOS_PAGINA) {
            const ancho = ANCHO_PAGINA[tamanio];
            let destino = lienzo;
            if (ancho !== lienzo.width) {
              destino = createCanvas(ancho, Math.round((ancho * lienzo.height) / lienzo.width));
              destino.getContext('2d').drawImage(lienzo, 0, 0, destino.width, destino.height);
            }
            imagenes[tamanio] = new Uint8Array(await destino.encode('webp', CALIDAD_PAGINA[tamanio]));
          }
          // REV2: los píxeles de la página grande, para el color de los tonos y el recorte de la foto.
          const pixeles = contexto.getImageData(0, 0, lienzo.width, lienzo.height);
          await alDibujar(numero, imagenes as ImagenesPagina, {
            datos: pixeles.data,
            ancho: lienzo.width,
            alto: lienzo.height,
          });
        } finally {
          pagina.cleanup();
        }
      }
      return documento.numPages;
    } finally {
      await tarea.destroy().catch(() => undefined);
    }
  }
}
