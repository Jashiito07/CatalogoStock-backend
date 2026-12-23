import type { Dinero } from '../../../../compartido/dominio/dinero.js';
import type { Pagina, Paginacion } from '../../../../compartido/dominio/paginacion.js';
import type { EstadoPedido } from '../../dominio/estado-pedido.js';
import type { Pedido } from '../../dominio/pedido.js';

export interface FiltroPedidos {
  idCliente?: string;
  idVendedor?: string;
  estado?: EstadoPedido;
  enRevision?: boolean;
}

/** Tablas `pedidos` y `lineas_pedido` (dueño: este módulo). */
export interface PedidoRepositorio {
  /** Siguiente número de la secuencia `pedidos_numero_seq`. */
  siguienteNumero(): Promise<number>;
  /** Crea o reemplaza el pedido con todas sus líneas. */
  guardar(pedido: Pedido): Promise<void>;
  buscarPorId(id: string): Promise<Pedido | null>;
  /** Con la fila bloqueada hasta el fin de la transacción en curso. */
  bloquearPorId(id: string): Promise<Pedido | null>;
  /**
   * RF-USU-06: borra de los pedidos del Cliente lo que él escribió o identifica a alguien: la nota, quién
   * recibe (D-184), dónde (D-195) y el motivo si canceló él. Productos, montos, estados y fechas se conservan.
   */
  borrarDatosPersonales(idCliente: string): Promise<void>;
  /** D-200: los que pasaron a Entregado desde `desde` y antes de `hasta`, con sus líneas. */
  entregadosEntre(idVendedor: string, desde: Date, hasta: Date): Promise<Pedido[]>;
  /** D-200: la primera entrega del Vendedor; `null` si aún no entrega ninguno. */
  primeraEntrega(idVendedor: string): Promise<Date | null>;
  /** Del más nuevo al más viejo. */
  listar(filtro: FiltroPedidos, paginacion: Paginacion): Promise<Pagina<Pedido>>;
}
export const PEDIDO_REPOSITORIO = Symbol('PEDIDO_REPOSITORIO');

export type TipoCambio = 'CREAR_PEDIDO' | 'MODIFICAR_PEDIDO' | 'CANCELAR_PEDIDO';

export interface CambioProcesado {
  id: string;
  idUsuario: string;
  tipo: TipoCambio;
  idPedido: string;
  creadoEn: Date;
}

/** Tabla `cambios_procesados` (RNF-07). */
export interface CambiosProcesados {
  buscar(id: string): Promise<CambioProcesado | null>;
  /** Falla con la violación de la llave primaria si ya existe (envío simultáneo). */
  registrar(cambio: CambioProcesado): Promise<void>;
}
export const CAMBIOS_PROCESADOS = Symbol('CAMBIOS_PROCESADOS');

export type TipoConflicto = 'STOCK' | 'PRECIO' | 'CODIGO';

export interface Conflicto {
  id: string;
  idPedido: string;
  tipo: TipoConflicto;
  detalle: Record<string, unknown>;
  creadoEn: Date;
  resueltoEn: Date | null;
}

export interface ConflictoConPedido extends Conflicto {
  numero: number;
}

/** Tabla `conflictos_sincronizacion` (RN-12, RF-SIN-06). */
export interface ConflictosRepositorio {
  registrar(conflictos: readonly Conflicto[]): Promise<void>;
  resolverDelPedido(idPedido: string, ahora: Date): Promise<void>;
  listarDelVendedor(
    idVendedor: string,
    filtro: { resueltos: boolean },
    paginacion: Paginacion,
  ): Promise<Pagina<ConflictoConPedido>>;
}
export const CONFLICTOS_REPOSITORIO = Symbol('CONFLICTOS_REPOSITORIO');

/** Producto visto desde pedidos (servicio público de `productos`). */
export interface ProductoParaPedido {
  id: string;
  idVendedor: string;
  nombre: string;
  marcaId: string;
  precio: Dinero;
}

export interface ProductosParaPedidos {
  buscarPorIds(ids: readonly string[]): Promise<ProductoParaPedido[]>;
}
export const PRODUCTOS_PARA_PEDIDOS = Symbol('PRODUCTOS_PARA_PEDIDOS');

export interface MarcasParaPedidos {
  /** Los ids de las marcas activas entre las indicadas. */
  activas(ids: readonly string[]): Promise<Set<string>>;
}
export const MARCAS_PARA_PEDIDOS = Symbol('MARCAS_PARA_PEDIDOS');

/** Un código del índice (servicio público de `catalogos`). */
export interface CodigoParaPedido {
  codigo: string;
  nombre: string;
  precio: Dinero;
  /** D-182: lo que trae gratis según la revista; ausente o `null` si nada. */
  regalo?: string | null;
  combinacion: { grupo: string; parte: 1 | 2 } | null;
  /** Oferta 2x1 de la revista: se paga uno y se llevan dos (D-171; D-173: su promoción es del 2 %). */
  dosPorUno: boolean;
  /** D-171: página de la oferta; solo se combinan productos de la misma. */
  pagina: number;
}

export interface CatalogosParaPedidos {
  codigosParaPedido(
    catalogoId: string,
    codigos: readonly string[],
  ): Promise<{ idVendedor: string; marcaId?: string; codigos: CodigoParaPedido[] } | null>;
  /**
   * D-185: los códigos en el catálogo **vigente hoy** de la misma marca y vendedor que `catalogoId`, aunque
   * ese ya esté archivado; `null` si no hay uno disponible.
   */
  codigosVigentes(
    catalogoId: string,
    codigos: readonly string[],
  ): Promise<{ catalogoId: string; idVendedor: string; marcaId?: string; codigos: CodigoParaPedido[] } | null>;
}
export const CATALOGOS_PARA_PEDIDOS = Symbol('CATALOGOS_PARA_PEDIDOS');

export interface MovimientoReserva {
  idProducto: string;
  idVendedor: string;
  cantidad: number;
  idUsuario: string;
  nota: string;
}

/** Servicio público de `inventario` (dentro de la unidad de trabajo). */
export interface InventarioParaPedidos {
  reservar(datos: MovimientoReserva): Promise<number>;
  liberar(datos: MovimientoReserva): Promise<void>;
}
export const INVENTARIO_PARA_PEDIDOS = Symbol('INVENTARIO_PARA_PEDIDOS');

export interface UsuariosParaPedidos {
  /** Nombre de cada usuario (los que no existen se omiten). */
  nombres(ids: readonly string[]): Promise<Map<string, string>>;
  /** F9 (D-144): teléfono E.164 del Cliente, o `null` si no existe. */
  telefono(id: string): Promise<string | null>;
}
export const USUARIOS_PARA_PEDIDOS = Symbol('USUARIOS_PARA_PEDIDOS');

/** D-195: lo que el Vendedor configuró en «Mi negocio» para el delivery. */
export interface TiendaParaPedidos {
  /** `ciudad` es `null` si todavía no completó su perfil. */
  delivery(idVendedor: string): Promise<{ costo: Dinero; ciudad: string | null }>;
}
export const TIENDA_PARA_PEDIDOS = Symbol('TIENDA_PARA_PEDIDOS');

/**
 * FID (contrato fidelidad.md): premios y fichas del módulo `fidelidad`. Se llama dentro de la unidad de
 * trabajo del pedido.
 */
export interface FidelidadParaPedidos {
  /** Reserva el premio disponible del Cliente para el pedido; `null` si no hay o está apagado (D-128). */
  reservarPremio(idCliente: string, idVendedor: string, idPedido: string, ahora: Date): Promise<string | null>;
  /** El pedido se canceló: el premio vuelve al Cliente (D-100). */
  devolverPremio(idPedido: string, ahora: Date): Promise<void>;
  /** El pedido se entregó: ficha, premio usado y, si toca, premio nuevo (D-98, D-99, D-127). */
  alEntregar(idCliente: string, idVendedor: string, idPedido: string, ahora: Date): Promise<void>;
}

export const FIDELIDAD_PARA_PEDIDOS = Symbol('FIDELIDAD_PARA_PEDIDOS');

/** Sin programa de fidelidad (pruebas de pedidos que no lo usan). */
export const SIN_FIDELIDAD: FidelidadParaPedidos = {
  reservarPremio: () => Promise.resolve(null),
  devolverPremio: () => Promise.resolve(),
  alEntregar: () => Promise.resolve(),
};
