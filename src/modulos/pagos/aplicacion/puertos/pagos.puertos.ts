import type { Readable } from 'node:stream';
import type { DetalleCambioEstado, EstadoPedido, Pedido } from '../../../pedidos/index.js';
import type { CuentaBancaria } from '../../dominio/cuenta-bancaria.js';
import type { Pago } from '../../dominio/pago.js';

/** Cuentas bancarias del Vendedor (D-120), en el orden guardado. */
export interface CuentasBancariasRepositorio {
  listar(idVendedor: string): Promise<CuentaBancaria[]>;
  /** Reemplaza la lista completa del Vendedor. */
  reemplazar(idVendedor: string, cuentas: readonly CuentaBancaria[]): Promise<void>;
}
export const CUENTAS_BANCARIAS_REPOSITORIO = Symbol('CUENTAS_BANCARIAS_REPOSITORIO');

export interface PagoRepositorio {
  guardar(pago: Pago): Promise<void>;
  buscarPorId(id: string): Promise<Pago | null>;
  /** Con la fila bloqueada hasta el fin de la transacción en curso. */
  bloquearPorId(id: string): Promise<Pago | null>;
  buscarPorIdCambio(idCambio: string): Promise<Pago | null>;
  /** Del más nuevo al más viejo (PA-05: se conserva el historial). */
  listarDelPedido(idPedido: string): Promise<Pago[]>;
  /** D-189: las que el Vendedor aún no resuelve, de la más vieja a la más nueva. */
  devolucionesPendientes(idVendedor: string, maximo: number): Promise<Pago[]>;
}
export const PAGO_REPOSITORIO = Symbol('PAGO_REPOSITORIO');

export interface ArchivoComprobante {
  contenido: Readable;
  tamanioBytes: number;
}

/** Carpeta privada del servidor (PA-13, RNF-04): nunca se sirve como archivo público. */
export interface AlmacenComprobantes {
  guardar(nombreArchivo: string, contenido: Uint8Array): Promise<void>;
  abrir(nombreArchivo: string): Promise<ArchivoComprobante | null>;
  eliminar(nombreArchivo: string): Promise<void>;
}
export const ALMACEN_COMPROBANTES = Symbol('ALMACEN_COMPROBANTES');

/** Lo que `pagos` usa del servicio público de `pedidos` (llamar dentro de una unidad de trabajo). */
export interface PedidosParaPagos {
  buscar(idPedido: string): Promise<Pedido | null>;
  bloquear(idPedido: string): Promise<Pedido | null>;
  cambiarEstado(
    pedido: Pedido,
    hacia: EstadoPedido,
    responsable: 'CLIENTE' | 'VENDEDOR',
    idUsuario: string,
    detalle?: DetalleCambioEstado,
  ): Promise<Pedido>;
}
export const PEDIDOS_PARA_PAGOS = Symbol('PEDIDOS_PARA_PAGOS');
