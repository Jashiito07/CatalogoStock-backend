import type { Readable } from 'node:stream';
import type { ActorAutenticado } from '../../../usuarios/index.js';
import { nombreArchivoPagina, type TamanioPagina } from '../../dominio/catalogo.js';
import { CatalogoNoEncontradoError } from '../../dominio/errores-catalogo.js';
import type { AlmacenCatalogos, ArchivoCatalogo } from '../puertos/almacen-catalogos.puerto.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import type { DirectorioMarcasCatalogos } from '../puertos/directorio-marcas.puerto.js';
import type { RenderizadorPaginas } from '../puertos/renderizador-paginas.puerto.js';
import type { Catalogo } from '../../dominio/catalogo.js';
import type { CodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import {
  colorDeTono,
  coloresDePagina,
  nombreDelProducto,
  type PixelesPagina,
  recorteSugerido,
  tieneOpcion,
  unirZonas,
} from '../../dominio/lectura/aspecto-revista.js';
import type { ZonaPagina } from '../../dominio/lectura/texto-pagina.js';
import type { CodigoCatalogoRepositorio } from '../puertos/codigo-catalogo.repositorio.js';

export type ResultadoPaginas =
  | { estado: 'LISTA'; paginas: number }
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
 * D-119: dibuja las páginas del PDF como imágenes para la revista, en segundo plano después de
 * leer los códigos. Marca `PROCESANDO`, borra las páginas viejas, guarda cada una (grande y
 * miniatura) y marca `LISTA` con el total; si algo falla marca `FALLIDA` y borra lo que quedó a
 * medias, sin tocar el índice de códigos.
 */
export class GenerarPaginasCatalogoCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly almacen: AlmacenCatalogos,
    private readonly renderizador: RenderizadorPaginas,
    /** REV2: para guardar el color de los tonos y el recorte de la foto (D-130, D-131). */
    private readonly codigos?: CodigoCatalogoRepositorio,
  ) {}

  /** Los códigos del catálogo agrupados por página (vacío si no se inyectó el repositorio). */
  private async codigosPorPagina(idCatalogo: string): Promise<Map<number, CodigoCatalogo[]>> {
    const porPagina = new Map<number, CodigoCatalogo[]>();
    for (const codigo of (await this.codigos?.listar(idCatalogo)) ?? []) {
      porPagina.set(codigo.pagina, [...(porPagina.get(codigo.pagina) ?? []), codigo]);
    }
    return porPagina;
  }

  async ejecutar(idCatalogo: string): Promise<ResultadoPaginas> {
    const catalogo = await this.catalogos.buscarPorId(idCatalogo);
    if (catalogo === null) {
      return { estado: 'OMITIDA' };
    }
    await this.catalogos.actualizarPaginas(catalogo.conPaginas('PROCESANDO'));
    try {
      const archivo = await this.almacen.abrir(catalogo.nombreArchivo);
      if (archivo === null) {
        await this.catalogos.actualizarPaginas(catalogo.conPaginas('FALLIDA'));
        return { estado: 'FALLIDA', motivo: 'Falta el archivo PDF en el almacenamiento.' };
      }
      await this.almacen.eliminarPaginas(catalogo.carpetaPaginas);
      const porPagina = await this.codigosPorPagina(catalogo.id);
      const cambiados: CodigoCatalogo[] = [];
      const total = await this.renderizador.dibujar(await aBytes(archivo.contenido), async (numero, imagenes, pixeles) => {
        for (const [tamanio, contenido] of Object.entries(imagenes) as [TamanioPagina, Uint8Array][]) {
          await this.almacen.guardarPagina(catalogo.carpetaPaginas, nombreArchivoPagina(numero, tamanio), contenido);
        }
        const deLaPagina = porPagina.get(numero);
        if (pixeles !== undefined && deLaPagina !== undefined) {
          cambiados.push(...aspectosDePagina(deLaPagina, pixeles));
        }
      });
      if (total === 0) {
        throw new Error('El PDF no tiene páginas.');
      }
      for (const codigo of cambiados) {
        await this.codigos?.actualizar(codigo);
      }
      await this.catalogos.actualizarPaginas(catalogo.conPaginas('LISTA', total));
      return { estado: 'LISTA', paginas: total };
    } catch (error) {
      await this.almacen.eliminarPaginas(catalogo.carpetaPaginas);
      await this.catalogos.actualizarPaginas(catalogo.conPaginas('FALLIDA'));
      return { estado: 'FALLIDA', motivo: error instanceof Error ? error.message : 'Error desconocido.' };
    }
  }
}

/**
 * REV2 (D-130, D-131): calcula el color de cada tono y el recorte de la foto de cada producto de la
 * página. Solo llena lo que está vacío: así no se pierde lo que el Vendedor corrigió (D-134).
 */
export function aspectosDePagina(codigos: readonly CodigoCatalogo[], pixeles: PixelesPagina): CodigoCatalogo[] {
  const conZona = codigos.filter((c) => c.zona !== null);
  if (conZona.length === 0) return [];
  const grupos = new Map<string, CodigoCatalogo[]>();
  for (const c of conZona) {
    const clave = `${nombreDelProducto(c.nombre)}|${c.precio ?? ''}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), c]);
  }
  let generales: ReturnType<typeof coloresDePagina> | null = null;
  const cambiados: CodigoCatalogo[] = [];
  for (const grupo of grupos.values()) {
    const recorte = recorteSugerido(unirZonas(grupo.map((c) => c.zona as ZonaPagina)));
    for (const c of grupo) {
      let color = c.color;
      // Un producto con varias opciones (tonos, colores, tallas) lleva muestra en todos sus códigos,
      // también en el que se llama solo como el producto (p. ej. «Hydra-Lip» sin el nombre del tono).
      if (color === null && (grupo.length > 1 || tieneOpcion(c.nombre))) {
        generales ??= coloresDePagina(pixeles);
        color = colorDeTono(pixeles, c.zona as ZonaPagina, generales);
      }
      const nuevoRecorte = c.recorte ?? recorte;
      if (color !== c.color || c.recorte === null) {
        cambiados.push(c.conAspecto({ color, recorte: nuevoRecorte }));
      }
    }
  }
  return cambiados;
}

export interface ImagenPagina extends ArchivoCatalogo {
  idCatalogo: string;
  numero: number;
}

/**
 * D-119: entrega la imagen de una página con las mismas reglas que el PDF (D-65): el Vendedor
 * dueño, o el Cliente si el catálogo está VIGENTE y su marca activa. Lo demás responde 404 sin
 * revelar si existe.
 */
export class ObtenerPaginaCatalogoCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly marcas: DirectorioMarcasCatalogos,
    private readonly almacen: AlmacenCatalogos,
  ) {}

  /** El catálogo si quien pregunta puede verlo (para el estado de sus páginas). */
  async catalogoVisible(actor: ActorAutenticado, idCatalogo: string): Promise<Catalogo> {
    const catalogo = await this.catalogos.buscarPorId(idCatalogo.toLowerCase());
    if (catalogo === null) {
      throw new CatalogoNoEncontradoError();
    }
    if (actor.rol === 'VENDEDOR') {
      if (!catalogo.perteneceA(actor.id)) {
        throw new CatalogoNoEncontradoError();
      }
    } else {
      const marca = await this.marcas.buscarPorId(catalogo.marcaId);
      if (marca === null || !catalogo.visibleParaCliente(marca.activa)) {
        throw new CatalogoNoEncontradoError();
      }
    }
    return catalogo;
  }

  async ejecutar(
    actor: ActorAutenticado,
    idCatalogo: string,
    numero: number,
    tamanio: TamanioPagina,
  ): Promise<ImagenPagina> {
    const catalogo = await this.catalogoVisible(actor, idCatalogo);
    if (!catalogo.tienePagina(numero)) {
      throw new CatalogoNoEncontradoError();
    }
    const archivo = await this.almacen.abrirPagina(catalogo.carpetaPaginas, nombreArchivoPagina(numero, tamanio));
    if (archivo === null) {
      throw new CatalogoNoEncontradoError();
    }
    return { idCatalogo: catalogo.id, numero, ...archivo };
  }
}
