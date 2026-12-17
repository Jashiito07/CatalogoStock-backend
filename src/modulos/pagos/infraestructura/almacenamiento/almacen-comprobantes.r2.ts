import { Logger } from '@nestjs/common';
import type { AlmacenObjetos } from '../../../../compartido/infraestructura/almacenamiento/almacen-objetos.js';
import { tipoContenidoDe } from '../../../../compartido/infraestructura/almacenamiento/almacen-objetos.js';
import type {
  AlmacenComprobantes,
  ArchivoComprobante,
} from '../../aplicacion/puertos/pagos.puertos.js';
import { FORMATO_NOMBRE_COMPROBANTE } from '../../dominio/pago.js';
import { CARPETA_COMPROBANTES } from './almacen-comprobantes.disco.js';

/**
 * Comprobantes en el bucket **privado** de Cloudflare R2 (D-148, D-150), bajo
 * `comprobantes/<uuid>.<jpg|png|pdf>`. No hay ningún enlace público: solo se leen por el endpoint
 * con sesión que comprueba al dueño (PA-13, RNF-04, D-122).
 */
export class AlmacenComprobantesR2 implements AlmacenComprobantes {
  private readonly logger = new Logger('AlmacenComprobantes');

  constructor(private readonly objetos: AlmacenObjetos) {}

  private claveDe(nombreArchivo: string): string {
    if (!FORMATO_NOMBRE_COMPROBANTE.test(nombreArchivo)) {
      throw new Error('Nombre de archivo de comprobante no válido.');
    }
    return `${CARPETA_COMPROBANTES}/${nombreArchivo}`;
  }

  async guardar(nombreArchivo: string, contenido: Uint8Array): Promise<void> {
    await this.objetos.poner(
      this.claveDe(nombreArchivo),
      contenido,
      tipoContenidoDe(nombreArchivo),
    );
  }

  async abrir(nombreArchivo: string): Promise<ArchivoComprobante | null> {
    return this.objetos.obtener(this.claveDe(nombreArchivo));
  }

  async eliminar(nombreArchivo: string): Promise<void> {
    const clave = this.claveDe(nombreArchivo);
    try {
      await this.objetos.borrar(clave);
    } catch {
      // La fila ya no existe: un archivo huérfano no debe romper la operación.
      this.logger.warn(
        'No se pudo borrar un comprobante que no llegó a registrarse.',
      );
    }
  }
}
