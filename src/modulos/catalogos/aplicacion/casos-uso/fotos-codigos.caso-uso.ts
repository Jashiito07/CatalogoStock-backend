import { errorDeCampo } from '../../../../compartido/dominio/error-campo.js';
import { ConflictoError } from '../../../../compartido/dominio/errores.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import type { Catalogo } from '../../dominio/catalogo.js';
import { type CodigoCatalogo, esIdFoto, validarCodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import { CatalogoNoEncontradoError, CodigoNoEncontradoError } from '../../dominio/errores-catalogo.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import type { CodigoCatalogoRepositorio } from '../puertos/codigo-catalogo.repositorio.js';
import type { FotosCodigos } from '../puertos/fotos-codigos.puerto.js';
import { type ReplicaCatalogos, SIN_REPLICA } from '../puertos/replica-catalogos.puerto.js';

/** Un botón «Pedir» junta los tonos de un producto: comparten la foto. */
export const MAXIMO_CODIGOS_FOTO = 50;
export const MENSAJE_CODIGOS_FOTO = `Indica de 1 a ${MAXIMO_CODIGOS_FOTO} códigos separados por comas, sin repetir.`;

/** Lista separada por comas (el campo va en un formulario con el archivo). */
function lista(texto: unknown): string[] {
  const partes = typeof texto === 'string' ? texto.split(',').map((t) => t.trim()) : [];
  if (partes.length === 0 || partes.length > MAXIMO_CODIGOS_FOTO || new Set(partes).size !== partes.length) {
    throw errorDeCampo('codigos', MENSAJE_CODIGOS_FOTO);
  }
  return partes;
}

function idsDe(texto: unknown): string[] {
  const ids = lista(typeof texto === 'string' ? texto.toLowerCase() : texto);
  if (!ids.every(esIdFoto)) throw errorDeCampo('codigos', MENSAJE_CODIGOS_FOTO);
  return ids;
}

export interface DatosFoto {
  idVendedor: string;
  idCatalogo: string;
  /** Ids de los códigos, separados por comas. */
  codigos: unknown;
}

/** La foto de un código que llega de Pruebas (D-174). */
export interface DatosFotoReplica {
  tamanioBytes: unknown;
  foto: unknown;
  /** Códigos impresos (los ids cambian entre entornos), separados por comas. */
  codigos: unknown;
  contenido: Uint8Array;
}

/**
 * D-187 (DEC-118): el Vendedor sube la foto de un producto de la revista y la app la muestra en el
 * cuadro de «Pedir» en lugar del recorte de la página. La comparten los tonos del mismo botón. No
 * cambia nombre ni precios, así que no cuenta como revisión. Solo en sus catálogos (D-60).
 */
export class FotosCodigosCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly codigos: CodigoCatalogoRepositorio,
    private readonly fotos: FotosCodigos,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
    private readonly replica: ReplicaCatalogos = SIN_REPLICA,
  ) {}

  async poner(datos: DatosFoto & { contenido: Uint8Array }): Promise<CodigoCatalogo[]> {
    const { catalogo, elegidos } = await this.elegir(datos);
    const cambiados = await this.guardarYAsignar(catalogo, elegidos, datos.contenido, 'FOTO');
    this.replica.programar(catalogo.id, cambiados.map((c) => c.id));
    return cambiados;
  }

  /** Vuelve el recorte de la página. No se quita sola en el otro entorno: allí se quita en su panel. */
  async quitar(datos: DatosFoto): Promise<CodigoCatalogo[]> {
    const { catalogo, elegidos } = await this.elegir(datos);
    return this.asignar(catalogo, elegidos, null, 'FOTO_QUITADA');
  }

  /** Producción recibe la foto subida en Pruebas. El catálogo es el VIGENTE con el mismo PDF. */
  async recibir(datos: DatosFotoReplica): Promise<{ cambiados: number }> {
    const tamanio = Number(datos.tamanioBytes);
    if (!Number.isSafeInteger(tamanio) || tamanio < 1) throw errorDeCampo('tamanioBytes', 'Falta el tamaño del PDF.');
    if (!esIdFoto(datos.foto)) throw errorDeCampo('foto', 'El id de la foto no es válido.');
    const { foto } = datos;
    const pedidos = lista(datos.codigos).map((c) => validarCodigoCatalogo(c));
    const catalogo = (await this.catalogos.listarVigentes()).find((c) => c.tamanioBytes === tamanio);
    if (catalogo === undefined) throw new CatalogoNoEncontradoError();
    if (catalogo.estadoLectura !== 'LISTA') {
      throw new ConflictoError('CATALOGO_OCUPADO', 'El catálogo se está leyendo; inténtalo en unos minutos.');
    }
    const elegidos: CodigoCatalogo[] = [];
    for (const codigo of pedidos) {
      const actual = await this.codigos.buscarPorCodigo(catalogo.id, codigo);
      if (actual !== null && actual.foto !== foto) elegidos.push(actual);
    }
    if (elegidos.length === 0) return { cambiados: 0 };
    const cambiados = await this.guardarYAsignar(catalogo, elegidos, datos.contenido, 'FOTO_DESDE_PRUEBAS', foto);
    return { cambiados: cambiados.length };
  }

  private async elegir(datos: DatosFoto): Promise<{ catalogo: Catalogo; elegidos: CodigoCatalogo[] }> {
    const ids = idsDe(datos.codigos);
    const catalogo = await this.catalogos.buscarPorId(datos.idCatalogo);
    if (catalogo === null || !catalogo.perteneceA(datos.idVendedor)) throw new CatalogoNoEncontradoError();
    const elegidos: CodigoCatalogo[] = [];
    for (const id of ids) {
      const codigo = await this.codigos.buscarPorId(catalogo.id, id);
      if (codigo === null) throw new CodigoNoEncontradoError();
      elegidos.push(codigo);
    }
    return { catalogo, elegidos };
  }

  private async guardarYAsignar(
    catalogo: Catalogo,
    elegidos: readonly CodigoCatalogo[],
    contenido: Uint8Array,
    ajuste: string,
    id?: string,
  ): Promise<CodigoCatalogo[]> {
    const foto = await this.fotos.guardar(contenido, id);
    try {
      return await this.asignar(catalogo, elegidos, foto, ajuste);
    } catch (error) {
      // Nadie la usa: no debe quedar el archivo suelto. Con `id` puede ser de otro código: se deja.
      if (id === undefined) await this.fotos.eliminar(foto);
      throw error;
    }
  }

  private async asignar(
    catalogo: Catalogo,
    elegidos: readonly CodigoCatalogo[],
    foto: string | null,
    ajuste: string,
  ): Promise<CodigoCatalogo[]> {
    const anteriores = new Set<string>();
    const cambiados = await this.unidadTrabajo.ejecutar(async () => {
      const nuevos: CodigoCatalogo[] = [];
      for (const { id } of elegidos) {
        // Se vuelve a leer: guardar la foto tarda y otro ajuste pudo entrar mientras tanto.
        const actual = await this.codigos.buscarPorId(catalogo.id, id);
        if (actual === null) throw new CodigoNoEncontradoError();
        if (actual.foto !== null) anteriores.add(actual.foto);
        const nuevo = actual.conFoto(foto);
        await this.codigos.actualizar(nuevo);
        nuevos.push(nuevo);
      }
      await this.auditoria.registrar({
        accion: 'CODIGO_CATALOGO_CORREGIDO',
        idUsuario: catalogo.idVendedor,
        entidad: 'CATALOGO',
        idEntidad: catalogo.id,
        detalle: { ajuste, codigos: nuevos.map((c) => c.codigo) },
      });
      return nuevos;
    });
    await this.borrarSinUso(catalogo.id, anteriores);
    return cambiados;
  }

  /** Ya guardado el cambio: un fallo aquí solo deja un archivo huérfano, no debe romper la respuesta. */
  private async borrarSinUso(idCatalogo: string, anteriores: ReadonlySet<string>): Promise<void> {
    if (anteriores.size === 0) return;
    try {
      const enUso = new Set((await this.codigos.listar(idCatalogo)).map((c) => c.foto));
      for (const vieja of anteriores) {
        if (!enUso.has(vieja)) await this.fotos.eliminar(vieja);
      }
    } catch {
      // Sin consecuencias para el Vendedor.
    }
  }
}
