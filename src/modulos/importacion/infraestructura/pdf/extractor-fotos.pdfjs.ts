import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { type Canvas, createCanvas, ImageData } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { ExtractorFotosPdf } from '../../aplicacion/puertos/extractor-fotos.puerto.js';
import { CALIDAD_FOTO, LADO_MAXIMO_FOTO } from '../../dominio/foto-propuesta.js';
import type { PlanFoto, Rect } from '../../dominio/fotos-borradores.js';
import { OPCIONES_SEGURAS_PDFJS } from './lector-pdf.pdfjs.js';
import {
  aRgba,
  type Caja,
  cajaDeFoto,
  cajaDeRecorte,
  dilatar,
  ESCALA_REDUCCION,
  formaDeFotoAceptable,
  saliencia,
  tamanioDeSalida,
  VARIACION_MINIMA_FOTO,
  variacionGruesa,
} from './saliencia.js';

/** Tiempo máximo de todo el recorte de un PDF: evita trabajos colgados (D-64). */
export const TIEMPO_MAXIMO_RECORTE_MS = 10 * 60 * 1000;

/** Una imagen de página mayor que esto (píxeles) no se procesa: ocuparía demasiada memoria. */
export const PIXELES_MAXIMOS_PAGINA = 50_000_000;

export interface OpcionesExtractorFotos {
  tiempoMaximoMs?: number;
}

/** Imagen ya decodificada que entrega pdfjs (solo lo que usamos). */
interface ImagenPdfjs {
  width: number;
  height: number;
  data?: ArrayLike<number> | null;
}

function esImagenPdfjs(valor: unknown): valor is ImagenPdfjs {
  return (
    typeof valor === 'object' &&
    valor !== null &&
    'width' in valor &&
    typeof valor.width === 'number' &&
    'height' in valor &&
    typeof valor.height === 'number'
  );
}

/**
 * Carpeta de los `.wasm` de pdfjs (OpenJPEG para las imágenes JPX de los
 * catálogos), como ruta del disco terminada en `/`: en Node, pdfjs la lee con
 * `fs.readFile`. Se resuelve desde el paquete instalado, nunca desde la red.
 */
function carpetaWasm(): string {
  const paquete = createRequire(import.meta.url).resolve(
    'pdfjs-dist/package.json',
  );
  return `${dirname(paquete).split('\\').join('/')}/wasm/`;
}

class TiempoAgotadoError extends Error {
  constructor() {
    super('El recorte de las fotos tardó demasiado.');
    this.name = 'TiempoAgotadoError';
  }
}

/** El recorte varía lo suficiente a escala gruesa para no ser solo fondo. */
function tieneVariacion(recorte: Canvas): boolean {
  const { width: ancho, height: alto } = recorte;
  const pixeles = recorte.getContext('2d').getImageData(0, 0, ancho, alto).data;
  return variacionGruesa(pixeles, ancho, alto) >= VARIACION_MINIMA_FOTO;
}

/** Deja correr otras tareas del servidor entre página y página. */
function cederTurno(): Promise<void> {
  return new Promise((resolver) => {
    setImmediate(resolver);
  });
}

/**
 * Adaptador de `ExtractorFotosPdf` con `pdfjs-dist` y `@napi-rs/canvas` (D-64;
 * dependencias ya aprobadas en D-49 y DEC-04). Por cada página con planes:
 *
 * 1. Lista de operadores → la **primera** imagen pintada (`paintImageXObject`)
 *    es la de la página (el catálogo tiene una imagen de fondo por página);
 *    una página sin imagen se salta.
 * 2. Píxeles RGBA → copia reducida a 1/4 → máscara de saliencia dilatada dos
 *    veces (funciones puras de `saliencia.ts`).
 * 3. Por cada plan que no hereda: zona y texto de la ficha pasados de puntos
 *    del PDF a celdas, objeto elegido, caja con margen y JPEG de 800 px como
 *    máximo por lado (calidad 82).
 * 4. Calidad (P-032): se descarta el recorte con un lado < 120 px, más
 *    alargado que 4:1 o sin variación a escala gruesa (solo fondo); ese
 *    borrador queda sin foto propuesta.
 *
 * Seguridad: las mismas opciones que el lector de texto (sin evaluar código
 * del PDF, sin XFA, sin fuentes del sistema ni recursos remotos) y sin
 * `OffscreenCanvas`; los `.wasm` salen del paquete instalado. Tiempo máximo de
 * 10 min (se comprueba entre páginas y en cada espera); el documento se
 * destruye siempre al final. Nunca escribe en disco: devuelve los bytes.
 */
export class ExtractorFotosPdfjs implements ExtractorFotosPdf {
  private readonly tiempoMaximoMs: number;

  constructor(opciones: OpcionesExtractorFotos = {}) {
    this.tiempoMaximoMs = opciones.tiempoMaximoMs ?? TIEMPO_MAXIMO_RECORTE_MS;
  }

  async recortar(
    contenido: Uint8Array,
    planes: readonly PlanFoto[],
  ): Promise<Map<string, Uint8Array>> {
    const resultado = new Map<string, Uint8Array>();
    const porPagina = new Map<number, PlanFoto[]>();
    for (const plan of planes) {
      if (plan.heredaDe === null) {
        porPagina.set(plan.pagina, [...(porPagina.get(plan.pagina) ?? []), plan]);
      }
    }
    if (porPagina.size === 0) {
      return resultado;
    }
    const limite = Date.now() + this.tiempoMaximoMs;
    // pdfjs puede apropiarse del búfer: se le entrega una copia.
    const tarea = pdfjs.getDocument({
      ...OPCIONES_SEGURAS_PDFJS,
      isOffscreenCanvasSupported: false,
      wasmUrl: carpetaWasm(),
      data: Uint8Array.from(contenido),
    });
    try {
      const documento = await this.conTiempo(tarea.promise, limite);
      const numeros = [...porPagina.keys()].toSorted((a, b) => a - b);
      for (const numero of numeros) {
        if (numero < 1 || numero > documento.numPages) {
          continue;
        }
        if (Date.now() > limite) {
          throw new TiempoAgotadoError();
        }
        const pagina = await this.conTiempo(documento.getPage(numero), limite);
        try {
          await this.recortarPagina(
            pagina,
            porPagina.get(numero) ?? [],
            resultado,
            limite,
          );
        } finally {
          pagina.cleanup();
        }
        await cederTurno();
      }
      return resultado;
    } finally {
      // Libera el documento y detiene cualquier trabajo pendiente.
      await tarea.destroy().catch(() => undefined);
    }
  }

  private async recortarPagina(
    pagina: PDFPageProxy,
    planes: readonly PlanFoto[],
    resultado: Map<string, Uint8Array>,
    limite: number,
  ): Promise<void> {
    const imagen = await this.imagenDePagina(pagina, limite);
    if (imagen === null) {
      return;
    }
    const { lienzo, ancho, alto } = imagen;
    const w = Math.max(1, Math.round(ancho / ESCALA_REDUCCION));
    const h = Math.max(1, Math.round(alto / ESCALA_REDUCCION));
    const reducido = createCanvas(w, h);
    const contextoReducido = reducido.getContext('2d');
    contextoReducido.drawImage(lienzo, 0, 0, w, h);
    const mascara = dilatar(
      dilatar(saliencia(contextoReducido.getImageData(0, 0, w, h).data, w, h), w, h),
      w,
      h,
    );

    for (const plan of planes) {
      const sx = ancho / plan.anchoPagina;
      const sy = alto / plan.altoPagina;
      const aCeldas = (r: Rect): Caja => ({
        x0: (r.x0 * sx) / ESCALA_REDUCCION,
        x1: (r.x1 * sx) / ESCALA_REDUCCION,
        y0: (r.y0 * sy) / ESCALA_REDUCCION,
        y1: (r.y1 * sy) / ESCALA_REDUCCION,
      });
      const objeto = cajaDeFoto(
        mascara,
        w,
        h,
        aCeldas(plan.zona),
        aCeldas(plan.referencia),
      );
      if (objeto === null) {
        continue;
      }
      const caja = cajaDeRecorte(objeto, ancho, alto);
      const anchoCaja = Math.round(caja.x1 - caja.x0);
      const altoCaja = Math.round(caja.y1 - caja.y0);
      if (anchoCaja < 1 || altoCaja < 1) {
        continue;
      }
      const salida = tamanioDeSalida(anchoCaja, altoCaja, LADO_MAXIMO_FOTO);
      if (!formaDeFotoAceptable(salida.ancho, salida.alto)) {
        continue; // tira fina o columna cortada: mejor sin foto (P-032)
      }
      const recorte = createCanvas(salida.ancho, salida.alto);
      const contexto = recorte.getContext('2d');
      contexto.imageSmoothingEnabled = true;
      contexto.imageSmoothingQuality = 'high';
      contexto.drawImage(
        lienzo,
        caja.x0,
        caja.y0,
        anchoCaja,
        altoCaja,
        0,
        0,
        salida.ancho,
        salida.alto,
      );
      if (!tieneVariacion(recorte)) {
        continue; // solo fondo o escarcha (P-032)
      }
      const jpeg = await recorte.encode('jpeg', CALIDAD_FOTO);
      resultado.set(plan.idBorrador, new Uint8Array(jpeg));
    }
  }

  /** La primera imagen pintada en la página, ya en un lienzo RGBA; `null` si no tiene. */
  private async imagenDePagina(
    pagina: PDFPageProxy,
    limite: number,
  ): Promise<{ lienzo: Canvas; ancho: number; alto: number } | null> {
    const operadores = await this.conTiempo(pagina.getOperatorList(), limite);
    const indice = operadores.fnArray.indexOf(pdfjs.OPS.paintImageXObject);
    if (indice < 0) {
      return null;
    }
    const argumentos: unknown = operadores.argsArray[indice];
    const id = Array.isArray(argumentos) ? argumentos[0] : undefined;
    if (typeof id !== 'string') {
      return null;
    }
    // Las imágenes compartidas entre páginas viven en `commonObjs` (id `g_…`).
    const objetos = id.startsWith('g_') ? pagina.commonObjs : pagina.objs;
    const imagen: unknown = await this.conTiempo(
      new Promise((resolver, rechazar) => {
        objetos.get(id, resolver, rechazar);
      }),
      limite,
    );
    if (!esImagenPdfjs(imagen) || imagen.data === undefined || imagen.data === null) {
      return null;
    }
    const { width: ancho, height: alto } = imagen;
    if (ancho * alto > PIXELES_MAXIMOS_PAGINA) {
      return null;
    }
    const rgba = aRgba(imagen.data, ancho, alto);
    if (rgba === null) {
      return null;
    }
    const lienzo = createCanvas(ancho, alto);
    lienzo.getContext('2d').putImageData(new ImageData(rgba, ancho, alto), 0, 0);
    return { lienzo, ancho, alto };
  }

  private conTiempo<T>(promesa: Promise<T>, limite: number): Promise<T> {
    const restante = Math.max(1, limite - Date.now());
    let temporizador: NodeJS.Timeout | undefined;
    const espera = new Promise<never>((_resolver, rechazar) => {
      temporizador = setTimeout(() => {
        rechazar(new TiempoAgotadoError());
      }, restante);
    });
    return Promise.race([promesa, espera]).finally(() => {
      clearTimeout(temporizador);
    });
  }
}
