import type { Readable } from 'node:stream';
import type { GeneradorId } from '../../../../compartido/aplicacion/generador-id.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import { codigosDesdeLectura } from '../../dominio/codigo-catalogo.js';
import { leerCatalogo } from '../../dominio/lectura/lector-catalogo.js';
import { textosPorPagina } from '../../dominio/lectura/texto-pagina.js';
import type { AlmacenCatalogos } from '../puertos/almacen-catalogos.puerto.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import type { CodigoCatalogoRepositorio } from '../puertos/codigo-catalogo.repositorio.js';
import type { LectorPdf } from '../puertos/lector-pdf.puerto.js';

/** Resultado de una lectura, para el registro técnico (sin datos del PDF). */
export type ResultadoLectura =
  | { estado: 'LISTA'; codigos: number }
  | { estado: 'FALLIDA'; motivo: string }
  | { estado: 'OMITIDA' };

async function aBytes(contenido: Readable): Promise<Uint8Array> {
  const partes: Buffer[] = [];
  for await (const parte of contenido) {
    partes.push(Buffer.isBuffer(parte) ? parte : Buffer.from(parte as Uint8Array));
  }
  return new Uint8Array(Buffer.concat(partes));
}

/**
 * Lee el PDF de un catálogo y guarda su índice de códigos (D-91, D-92). Corre en segundo
 * plano tras publicar (y al arrancar, para lo que quedó pendiente).
 *
 * 1. Marca la lectura `PROCESANDO`.
 * 2. Lee el texto del PDF (pdfjs, sin ejecutar nada del PDF) y lo pasa por los perfiles de
 *    Yanbal y Leonisa (`leerCatalogo`).
 * 3. Reemplaza el índice en una transacción y marca `LISTA`, conservando lo que el Vendedor
 *    ajustó a mano en la lectura anterior (botón fijo y correcciones, D-167). Si el archivo falta, no se
 *    puede leer o no tiene códigos, marca `FALLIDA` y no deja un índice a medias.
 */
export class LeerCodigosCatalogoCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly codigos: CodigoCatalogoRepositorio,
    private readonly almacen: AlmacenCatalogos,
    private readonly lector: LectorPdf,
    private readonly generadorId: GeneradorId,
    private readonly unidadTrabajo: UnidadDeTrabajo,
  ) {}

  async ejecutar(idCatalogo: string): Promise<ResultadoLectura> {
    const catalogo = await this.catalogos.buscarPorId(idCatalogo);
    if (catalogo === null) {
      // Se eliminó antes de que le tocara el turno.
      return { estado: 'OMITIDA' };
    }
    await this.catalogos.actualizarLectura(catalogo.conLectura('PROCESANDO'));
    try {
      const archivo = await this.almacen.abrir(catalogo.nombreArchivo);
      if (archivo === null) {
        await this.catalogos.actualizarLectura(catalogo.conLectura('FALLIDA'));
        return { estado: 'FALLIDA', motivo: 'Falta el archivo PDF en el almacenamiento.' };
      }
      const paginas = await this.lector.leer(await aBytes(archivo.contenido));
      const indice = codigosDesdeLectura(
        catalogo.id,
        leerCatalogo(paginas).borradores,
        () => this.generadorId.generar(),
        textosPorPagina(paginas),
      );
      if (indice.length === 0) {
        await this.catalogos.actualizarLectura(catalogo.conLectura('FALLIDA'));
        return { estado: 'FALLIDA', motivo: 'El PDF no tiene códigos reconocibles.' };
      }
      // D-167: lo que el Vendedor ajustó en la lectura anterior (botón fijo, correcciones) se conserva.
      const anteriores = new Map((await this.codigos.listar(catalogo.id)).map((c) => [c.codigo, c]));
      const conAjustes = indice.map((codigo) => {
        const anterior = anteriores.get(codigo.codigo);
        return anterior === undefined ? codigo : codigo.conAjustesDe(anterior);
      });
      await this.unidadTrabajo.ejecutar(async () => {
        await this.codigos.reemplazar(catalogo.id, conAjustes);
        await this.catalogos.actualizarLectura(catalogo.conLectura('LISTA'));
      });
      return { estado: 'LISTA', codigos: indice.length };
    } catch (error) {
      await this.catalogos.actualizarLectura(catalogo.conLectura('FALLIDA'));
      return {
        estado: 'FALLIDA',
        motivo: error instanceof Error ? error.message : 'Error desconocido.',
      };
    }
  }
}
