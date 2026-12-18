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
  opcionDelNombre,
  type PixelesPagina,
  recorteSugerido,
  tieneOpcion,
  unirZonas,
} from '../../dominio/lectura/aspecto-revista.js';
import type { ZonaPagina } from '../../dominio/lectura/texto-pagina.js';
import { colorPorNombre } from '../../dominio/lectura/color-por-nombre.js';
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

  /**
   * Los ids de los códigos de cada página, contando también las otras páginas donde aparecen
   * (D-138), y los códigos por id (vacío si no se inyectó el repositorio).
   */
  private async codigosPorPagina(
    idCatalogo: string,
  ): Promise<{ porPagina: Map<number, string[]>; actuales: Map<string, CodigoCatalogo> }> {
    const porPagina = new Map<number, string[]>();
    const actuales = new Map<string, CodigoCatalogo>();
    for (const codigo of (await this.codigos?.listar(idCatalogo)) ?? []) {
      actuales.set(codigo.id, codigo);
      for (const pagina of [codigo.pagina, ...codigo.ubicaciones.map((u) => u.pagina)]) {
        porPagina.set(pagina, [...(porPagina.get(pagina) ?? []), codigo.id]);
      }
    }
    return { porPagina, actuales };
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
      const { porPagina, actuales } = await this.codigosPorPagina(catalogo.id);
      const cambiados = new Set<string>();
      const total = await this.renderizador.dibujar(await aBytes(archivo.contenido), async (numero, imagenes, pixeles) => {
        for (const [tamanio, contenido] of Object.entries(imagenes) as [TamanioPagina, Uint8Array][]) {
          await this.almacen.guardarPagina(catalogo.carpetaPaginas, nombreArchivoPagina(numero, tamanio), contenido);
        }
        const ids = porPagina.get(numero);
        if (pixeles !== undefined && ids !== undefined) {
          const deLaPagina = ids.map((id) => actuales.get(id)).filter((c): c is CodigoCatalogo => c !== undefined);
          for (const codigo of aspectosDePagina(numero, deLaPagina, pixeles)) {
            actuales.set(codigo.id, codigo);
            cambiados.add(codigo.id);
          }
        }
      });
      if (total === 0) {
        throw new Error('El PDF no tiene páginas.');
      }
      for (const id of cambiados) {
        const codigo = actuales.get(id);
        if (codigo !== undefined) await this.codigos?.actualizar(codigo);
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

/** Cómo aparece un código en una página: su zona y su recorte allí (D-138). */
function aparicion(codigo: CodigoCatalogo, numero: number): { zona: ZonaPagina | null; recorte: ZonaPagina | null; principal: boolean } {
  if (codigo.pagina === numero) return { zona: codigo.zona, recorte: codigo.recorte, principal: true };
  const otra = codigo.ubicaciones.find((u) => u.pagina === numero);
  return { zona: otra?.zona ?? null, recorte: otra?.recorte ?? null, principal: false };
}

/**
 * REV2 (D-130, D-131, D-139): calcula el color de cada tono y el recorte de la foto de cada producto
 * de la página `numero`, también para los códigos que aparecen aquí y tienen su página principal en
 * otra (D-138). Solo llena lo que
 * está vacío: así no se pierde lo que el Vendedor corrigió (D-134).
 */
export function aspectosDePagina(
  numero: number,
  codigos: readonly CodigoCatalogo[],
  pixeles: PixelesPagina,
): CodigoCatalogo[] {
  const conZona = codigos
    .map((c) => ({ c, ...aparicion(c, numero) }))
    .filter((a): a is typeof a & { zona: ZonaPagina } => a.zona !== null);
  if (conZona.length === 0) return [];
  const grupos = new Map<string, typeof conZona>();
  for (const a of conZona) {
    const clave = `${nombreDelProducto(a.c.nombre)}|${a.c.precio ?? ''}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), a]);
  }
  let generales: ReturnType<typeof coloresDePagina> | null = null;
  const cambiados: CodigoCatalogo[] = [];
  for (const grupo of grupos.values()) {
    // D-139: el recorte se calcula al leer el PDF (área sin texto); esto es solo el respaldo.
    const recorte = recorteSugerido(unirZonas(grupo.map((a) => a.zona)));
    for (const a of grupo) {
      if (!a.principal) {
        if (a.recorte === null) cambiados.push(a.c.conRecorteEn(numero, recorte));
        continue;
      }
      let color = a.c.color;
      // Un producto con varias opciones (tonos, colores, tallas) lleva muestra en todos sus códigos,
      // también en el que se llama solo como el producto (p. ej. «Hydra-Lip» sin el nombre del tono).
      // D-157: primero el color que dice el nombre («– Azul», «– Negro Mate»); si no dice ninguno,
      // el de la foto (D-131).
      if (color === null && (grupo.length > 1 || tieneOpcion(a.c.nombre))) {
        color = colorPorNombre(opcionDelNombre(a.c.nombre));
        if (color === null) {
          generales ??= coloresDePagina(pixeles);
          color = colorDeTono(pixeles, a.zona, generales);
        }
      }
      if (color !== a.c.color || a.c.recorte === null) {
        cambiados.push(a.c.conAspecto({ color, recorte: a.c.recorte ?? recorte }));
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
