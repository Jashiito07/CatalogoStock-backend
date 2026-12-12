import type { Catalogo } from '../../dominio/catalogo.js';

/**
 * Puerto de persistencia de la ficha de los catálogos (tabla `catalogos`,
 * D-65). El PDF no pasa por aquí: vive en `AlmacenCatalogos`.
 */
export interface CatalogoRepositorio {
  /** El catálogo o `null`. */
  buscarPorId(id: string): Promise<Catalogo | null>;

  /**
   * Serializa las publicaciones del mismo Vendedor y marca hasta el fin de la
   * transacción en curso: dos subidas simultáneas no pueden dejar dos VIGENTE
   * (el índice único parcial de la base es la última defensa).
   */
  bloquearPublicacion(idVendedor: string, marcaId: string): Promise<void>;

  /** El catálogo VIGENTE del Vendedor en esa marca, o `null`. */
  buscarVigente(idVendedor: string, marcaId: string): Promise<Catalogo | null>;

  /** Todos los catálogos del Vendedor (VIGENTE y ARCHIVADO). */
  listarPorVendedor(idVendedor: string): Promise<Catalogo[]>;

  /** Todos los catálogos VIGENTE (la lista del Cliente, antes de filtrar marcas). */
  listarVigentes(): Promise<Catalogo[]>;

  insertar(catalogo: Catalogo): Promise<void>;

  /** Guarda el estado y `archivadoEn` (lo único que cambia de un catálogo). */
  actualizarEstado(catalogo: Catalogo): Promise<void>;

  /** Guarda el estado de la lectura del PDF (D-91). */
  actualizarLectura(catalogo: Catalogo): Promise<void>;

  /** Los catálogos cuya lectura quedó `PENDIENTE` o `PROCESANDO` (p. ej., tras reiniciar). */
  listarConLecturaPendiente(): Promise<Catalogo[]>;
  /** D-119: guarda solo el estado y el total de las páginas. */
  actualizarPaginas(catalogo: Catalogo): Promise<void>;
  /** D-119: catálogos VIGENTE con las páginas pendientes o a medias. */
  listarConPaginasPendientes(): Promise<Catalogo[]>;

  /** Borra la fila; `false` si ya no existía. */
  eliminar(id: string): Promise<boolean>;
}

export const CATALOGO_REPOSITORIO = Symbol('CATALOGO_REPOSITORIO');
