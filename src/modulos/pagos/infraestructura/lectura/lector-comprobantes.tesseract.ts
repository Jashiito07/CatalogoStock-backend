import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { exigirDimensionesAdmitidas } from '../../../productos/index.js';
import type { LectorComprobantes } from '../../aplicacion/puertos/pagos.puertos.js';
import type { TipoComprobante } from '../../dominio/pago.js';

/** Los datos del idioma vienen en el paquete: nada se descarga y la imagen no sale del servidor. */
const { resolve: ubicar } = createRequire(import.meta.url);
const RUTA_IDIOMA = join(dirname(ubicar('@tesseract.js-data/spa/package.json')), '4.0.0_best_int');

/**
 * Tesseract abre su propio hilo y no atiende sus fallos: un error allí cerraría todo el servidor. Por eso
 * corre dentro de este otro hilo, que se puede cerrar en cualquier momento sin afectar a nadie.
 */
const HILO_LECTOR = `
const { parentPort, workerData } = require('node:worker_threads');
const { createWorker, OEM } = require(workerData.modulo);
(async () => {
  const lector = await createWorker('spa', OEM.LSTM_ONLY, {
    langPath: workerData.idioma,
    cacheMethod: 'none',
    gzip: true,
  });
  const { data } = await lector.recognize(Buffer.from(workerData.imagen));
  parentPort.postMessage(data.text);
})();`;

/** Suficiente para leer una captura de celular; una foto de 12 MP tardaría y gastaría de más. */
const LADO_LECTURA = 1600;
const TIEMPO_MAXIMO_MS = 15_000;
/** Si se acumulan más, no se leen: el aviso es una ayuda, no una obligación. */
const MAXIMO_EN_ESPERA = 10;

/**
 * D-194: lee el texto del comprobante con Tesseract (gratuito, dentro del servidor) y el de un PDF con
 * pdfjs. De uno en uno y cerrando el lector al terminar, porque el servidor tiene poca memoria: cada lectura
 * usa hasta unos 170 MB con una foto grande durante cerca de un segundo.
 */
export class LectorComprobantesTesseract implements LectorComprobantes {
  private turno: Promise<unknown> = Promise.resolve();
  private enEspera = 0;

  constructor(private readonly tiempoMaximoMs = TIEMPO_MAXIMO_MS) {}

  async leer(contenido: Uint8Array, tipo: TipoComprobante): Promise<string | null> {
    if (this.enEspera >= MAXIMO_EN_ESPERA) {
      return null;
    }
    this.enEspera++;
    const lectura = this.turno.then(() =>
      tipo === 'application/pdf' ? this.leerPdf(contenido) : this.leerImagen(contenido, tipo),
    );
    this.turno = lectura.catch(() => undefined);
    try {
      return await lectura;
    } catch {
      return null;
    } finally {
      this.enEspera--;
    }
  }

  private async leerImagen(contenido: Uint8Array, tipo: 'image/jpeg' | 'image/png'): Promise<string> {
    // DEC-06: antes de abrirla, para que una imagen enorme no agote la memoria.
    exigirDimensionesAdmitidas(contenido, tipo === 'image/png' ? 'png' : 'jpg');
    const reducida = await reducir(contenido);
    const hilo = new Worker(HILO_LECTOR, {
      eval: true,
      workerData: { modulo: ubicar('tesseract.js'), idioma: RUTA_IDIOMA, imagen: reducida },
    });
    try {
      return await this.conLimite(
        new Promise<string>((resolver, rechazar) => {
          hilo.once('message', resolver);
          hilo.on('error', rechazar);
          hilo.once('exit', () => rechazar(new Error('El lector se cerró')));
        }),
      );
    } finally {
      await hilo.terminate();
    }
  }

  /** Los bancos entregan PDF con texto; uno escaneado no tiene y no se dice nada de él. */
  private async leerPdf(contenido: Uint8Array): Promise<string | null> {
    const opciones = {
      data: Uint8Array.from(contenido),
      isEvalSupported: false,
      enableXfa: false,
      useSystemFonts: false,
      disableFontFace: true,
      useWorkerFetch: false,
      verbosity: 0,
    };
    const tarea = pdfjs.getDocument(opciones);
    try {
      const texto = await this.conLimite(
        tarea.promise.then(async (documento) => {
          const { items } = await (await documento.getPage(1)).getTextContent();
          return items.map((item) => ('str' in item ? item.str : '')).join(' ');
        }),
      );
      return texto.trim() === '' ? null : texto;
    } finally {
      await tarea.destroy();
    }
  }

  private async conLimite<T>(trabajo: Promise<T>): Promise<T> {
    let reloj: NodeJS.Timeout | undefined;
    const limite = new Promise<never>((_, rechazar) => {
      reloj = setTimeout(() => rechazar(new Error('Lectura demasiado lenta')), this.tiempoMaximoMs);
    });
    try {
      return await Promise.race([trabajo, limite]);
    } finally {
      clearTimeout(reloj);
      trabajo.catch(() => undefined);
    }
  }
}

async function reducir(contenido: Uint8Array): Promise<Buffer> {
  const imagen = await loadImage(Buffer.from(contenido.buffer, contenido.byteOffset, contenido.byteLength));
  const escala = Math.min(1, LADO_LECTURA / Math.max(imagen.width, imagen.height));
  const ancho = Math.max(1, Math.round(imagen.width * escala));
  const alto = Math.max(1, Math.round(imagen.height * escala));
  const lienzo = createCanvas(ancho, alto);
  const contexto = lienzo.getContext('2d');
  contexto.fillStyle = 'white';
  contexto.fillRect(0, 0, ancho, alto);
  contexto.imageSmoothingQuality = 'high';
  contexto.drawImage(imagen, 0, 0, ancho, alto);
  return lienzo.encode('png');
}
