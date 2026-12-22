import type { Dinero } from '../../../../compartido/dominio/dinero.js';
import { aRespuestaPedido, numeroLegible, type Pedido, type RespuestaPedido } from '../../../pedidos/index.js';
import type { CuentaBancaria, TipoCuenta } from '../../dominio/cuenta-bancaria.js';
import type { Devolucion, EstadoPago, MetodoPago, Pago, TipoComprobante } from '../../dominio/pago.js';

export interface RespuestaCuenta {
  id: string;
  banco: string;
  tipo: TipoCuenta;
  numero: string;
  titular: string;
  identificacion: string;
}

export interface RespuestaPago {
  id: string;
  pedidoId: string;
  metodo: MetodoPago;
  estado: EstadoPago;
  monto: string;
  totalPedido: string;
  montoCoincide: boolean;
  fecha: string;
  referencia: string;
  comprobante: { tipo: TipoComprobante; tamanioBytes: number };
  motivoRechazo: string | null;
  creadoEn: string;
  revisadoEn: string | null;
  /** D-189: `null` si el pedido no se canceló con este pago. */
  devolucion: Devolucion | null;
  devolucionEn: string | null;
}

/** D-189: un pedido cancelado con dinero por resolver. */
export interface RespuestaDevolucion {
  pagoId: string;
  pedidoId: string;
  numero: string;
  monto: string;
}

export function aRespuestaCuenta(cuenta: CuentaBancaria): RespuestaCuenta {
  return {
    id: cuenta.id,
    banco: cuenta.banco,
    tipo: cuenta.tipo,
    numero: cuenta.numero,
    titular: cuenta.titular,
    identificacion: cuenta.identificacion,
  };
}

export function aRespuestaCuentas(cuentas: readonly CuentaBancaria[]): { elementos: RespuestaCuenta[] } {
  return { elementos: cuentas.map(aRespuestaCuenta) };
}

export function aRespuestaPago(pago: Pago): RespuestaPago {
  return {
    id: pago.id,
    pedidoId: pago.idPedido,
    metodo: pago.metodo,
    estado: pago.estado,
    monto: pago.monto.aTexto(),
    totalPedido: pago.totalPedido.aTexto(),
    montoCoincide: pago.montoCoincide,
    fecha: pago.fecha,
    referencia: pago.referencia,
    comprobante: { tipo: pago.comprobante.tipo, tamanioBytes: pago.comprobante.tamanioBytes },
    motivoRechazo: pago.motivoRechazo,
    creadoEn: pago.creadoEn.toISOString(),
    revisadoEn: pago.revisadoEn?.toISOString() ?? null,
    devolucion: pago.devolucion,
    devolucionEn: pago.devolucionEn?.toISOString() ?? null,
  };
}

export function aRespuestaDevolucion(pedido: Pedido, pago: Pago): RespuestaDevolucion {
  return { pagoId: pago.id, pedidoId: pedido.id, numero: numeroLegible(pedido.numero), monto: pago.monto.aTexto() };
}

export function aRespuestaPedidoConCuentas(
  pedido: Pedido,
  cuentas: readonly CuentaBancaria[],
): { pedido: RespuestaPedido; cuentas: RespuestaCuenta[] } {
  return { pedido: aRespuestaPedido(pedido), cuentas: cuentas.map(aRespuestaCuenta) };
}

export function aRespuestaPedidoConPago(pedido: Pedido, pago: Pago): { pedido: RespuestaPedido; pago: RespuestaPago } {
  return { pedido: aRespuestaPedido(pedido), pago: aRespuestaPago(pago) };
}

export function aRespuestaTransferencia(
  total: Dinero,
  cuentas: readonly CuentaBancaria[],
): { total: string; cuentas: RespuestaCuenta[] } {
  return { total: total.aTexto(), cuentas: cuentas.map(aRespuestaCuenta) };
}
