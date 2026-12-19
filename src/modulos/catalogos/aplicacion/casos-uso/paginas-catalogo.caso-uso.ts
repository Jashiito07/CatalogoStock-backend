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
import { type PaginaTexto, type ZonaPagina, zonaDeLineas } from '../../dominio/lectura/texto-pagina.js';
import { recortesPorFoto, type ProductoEnPagina } from '../../dominio/lectura/fotos-pagina.js';
import type { LectorPdf } from '../puertos/lector-pdf.puerto.js';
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
    /** D-160: el texto de cada página, para ubicar las fotos de los productos en la imagen. */
    private readonly lector?: LectorPdf,
  ) {}

  /** D-160: el texto de cada página por número; vacío si no hay lector o el PDF no se pudo leer. */
  private async textosDe(bytes: Uint8Array): Promise<Map<number, PaginaTexto>> {
    if (this.lector === undefined || this.codigos === undefined) return new Map();
    try {
      return new Map((await this.lector.leer(bytes)).map((p) => [p.numero, p]));
    } catch {
      // Sin texto se usa el recorte de la lectura (D-139): las páginas igual se dibujan.
      return new Map();
    }
  }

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
      const bytes = await aBytes(archivo.contenido);
      const textos = await this.textosDe(bytes);
      const total = await this.renderizador.dibujar(bytes, async (numero, imagenes, pixeles) => {
        for (const [tamanio, contenido] of Object.entries(imagenes) as [TamanioPagina, Uint8Array][]) {
          await this.almacen.guardarPagina(catalogo.carpetaPaginas, nombreArchivoPagina(numero, tamanio), contenido);
        }
        const ids = porPagina.get(numero);
        if (pixeles !== undefined && ids !== undefined) {
          const deLaPagina = ids.map((id) => actuales.get(id)).filter((c): c is CodigoCatalogo => c !== undefined);
          for (const codigo of aspectosDePagina(numero, deLaPagina, pixeles, textos.get(numero))) {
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
  /** D-160: el texto de la página; con él, el recorte sale de la foto que se ve en la imagen. */
  texto?: PaginaTexto,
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
  return texto === undefined ? cambiados : conFotosDeLaImagen(numero, conZona, cambiados, pixeles, texto);
}

/** «2. Hidratante Reparador…»: el número de un producto en una lista numerada. */
const PATRON_NUMERADO = /^(\d{1,2})\s*[.)]\s+\p{L}/u;

/**
 * D-160: el recorte de cada producto sale de la foto que se ve en la imagen (`recortesPorFoto`), no
 * solo del área sin texto. Un SET de combinación conserva la foto del SET completo (D-158). Los
 * productos sin una foto clara se quedan con su recorte. Devuelve los códigos cambiados.
 */
function conFotosDeLaImagen(
  numero: number,
  apariciones: readonly { c: CodigoCatalogo; zona: ZonaPagina; principal: boolean }[],
  cambiados: readonly CodigoCatalogo[],
  pixeles: PixelesPagina,
  texto: PaginaTexto,
): CodigoCatalogo[] {
  const zonasTexto = texto.bloques
    .map((b) => zonaDeLineas([b], texto))
    .filter((z): z is ZonaPagina => z !== null);
  const grupos = new Map<string, { zona: ZonaPagina; apariciones: typeof apariciones[number][] }>();
  for (const a of apariciones) {
    if (a.c.combinacion !== null || a.c.precio === null) continue;
    const clave = `${nombreDelProducto(a.c.nombre)}|${a.c.precio}`;
    const grupo = grupos.get(clave);
    if (grupo === undefined) grupos.set(clave, { zona: a.zona, apariciones: [a] });
    else grupos.set(clave, { zona: unirZonas([grupo.zona, a.zona]), apariciones: [...grupo.apariciones, a] });
  }
  if (grupos.size === 0) return [...cambiados];
  const productos: ProductoEnPagina[] = [...grupos].map(([clave, g]) => {
    const marca = marcaDelProducto(g.zona, [...grupos.values()].map((o) => o.zona), texto, zonasTexto);
    return marca === null ? { clave, zona: g.zona } : { clave, zona: g.zona, marca };
  });
  const recortes = recortesPorFoto(pixeles, zonasTexto, productos);
  const porId = new Map(cambiados.map((c) => [c.id, c]));
  for (const [clave, recorte] of recortes) {
    for (const a of grupos.get(clave)?.apariciones ?? []) {
      const actual = porId.get(a.c.id) ?? a.c;
      porId.set(a.c.id, a.principal ? actual.conAspecto({ recorte }) : actual.conRecorteEn(numero, recorte));
    }
  }
  return [...porId.values()];
}

/** El centro de `z` cae dentro de `en`. */
const dentro = (z: ZonaPagina, en: ZonaPagina) =>
  z.x + z.ancho / 2 >= en.x && z.x + z.ancho / 2 <= en.x + en.ancho && z.y + z.alto / 2 >= en.y && z.y + z.alto / 2 <= en.y + en.alto;

/**
 * D-160: la marca con el número del producto sobre la foto («2» junto al tubo de «2. Hidratante»),
 * en % de la página; `null` si el producto no va numerado o no hay una marca suya.
 */
function marcaDelProducto(
  zona: ZonaPagina,
  zonasProductos: readonly ZonaPagina[],
  texto: PaginaTexto,
  zonasTexto: readonly ZonaPagina[],
): { x: number; y: number } | null {
  let numeroProducto: string | null = null;
  texto.bloques.forEach((b, i) => {
    const z = zonasTexto[i];
    const m = PATRON_NUMERADO.exec(b.texto.trim());
    if (numeroProducto === null && m !== null && z !== undefined && dentro(z, zona)) numeroProducto = m[1];
  });
  if (numeroProducto === null) return null;
  let mejor: { x: number; y: number } | null = null;
  let menor = Infinity;
  texto.bloques.forEach((b, i) => {
    const z = zonasTexto[i];
    if (z === undefined || b.texto.trim() !== numeroProducto || z.ancho > 3 || zonasProductos.some((p) => dentro(z, p))) return;
    const centro = { x: z.x + z.ancho / 2, y: z.y + z.alto / 2 };
    const d = Math.hypot(centro.x - (zona.x + zona.ancho / 2), centro.y - (zona.y + zona.alto / 2));
    if (d < menor) {
      menor = d;
      mejor = centro;
    }
  });
  return mejor;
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
