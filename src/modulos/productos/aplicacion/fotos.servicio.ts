import type { GeneradorId } from '../../../compartido/aplicacion/generador-id.puerto.js';
import {
  exigirDimensionesAdmitidas,
  nombreDeArchivo,
  nombreDeMiniatura,
  TIPO_IMAGEN_GUARDADA,
  validarArchivoImagen,
} from '../dominio/imagen.js';
import type { AlmacenImagenes } from './puertos/almacen-imagenes.puerto.js';
import type { ProcesadorImagenes } from './puertos/procesador-imagenes.puerto.js';

/**
 * Fotos de catálogo que no son de un producto registrado (D-187: la foto propia de un código de la
 * revista). Mismas reglas que las imágenes de producto (D-46, DEC-06): tipo real, tamaño y
 * dimensiones validados aquí, WebP sin metadatos y servidas en `GET /imagenes/{archivo}`.
 */
export class FotosServicio {
  constructor(
    private readonly almacen: AlmacenImagenes,
    private readonly procesador: ProcesadorImagenes,
    private readonly generadorId: GeneradorId,
  ) {}

  /** Guarda la foto y devuelve su id. Con `id` (réplica, D-174), repetir el envío no la duplica. */
  async guardar(contenido: Uint8Array, id: string = this.generadorId.generar()): Promise<string> {
    exigirDimensionesAdmitidas(contenido, validarArchivoImagen(contenido));
    if ((await this.leer(id)) !== null) return id;
    const { detalle, miniatura } = await this.procesador.procesar(contenido);
    try {
      // El detalle va al final: si existe, la foto está completa.
      const nombreMiniatura = nombreDeMiniatura(id, TIPO_IMAGEN_GUARDADA);
      await this.almacen.eliminar(nombreMiniatura);
      await this.almacen.guardar(nombreMiniatura, miniatura.contenido);
      await this.almacen.guardar(nombreDeArchivo(id, TIPO_IMAGEN_GUARDADA), detalle.contenido);
    } catch (error) {
      await this.eliminar(id);
      throw error;
    }
    return id;
  }

  leer(id: string): Promise<Uint8Array | null> {
    return this.almacen.leer(nombreDeArchivo(id, TIPO_IMAGEN_GUARDADA));
  }

  async eliminar(id: string): Promise<void> {
    await this.almacen.eliminar(nombreDeArchivo(id, TIPO_IMAGEN_GUARDADA));
    await this.almacen.eliminar(nombreDeMiniatura(id, TIPO_IMAGEN_GUARDADA));
  }
}
