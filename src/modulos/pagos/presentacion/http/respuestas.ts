import type { Dinero } from '../../../../compartido/dominio/dinero.js';
import { aRespuestaPedido, numeroLegible, type Pedido, type RespuestaPedido } from '../../../pedidos/index.js';
import type { CuentaBancaria, TipoCuenta } from '../../dominio/cuenta-bancaria.js';
import type { LecturaComprobante } from '../../dominio/lectura-comprobante.js';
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
  /** Lo transferido, o todo el efectivo en `EFECTIVO`. */
  monto: string;
  /** D-196: el resto en efectivo de un pago mixto; `null` en los demás. */
  montoEfectivo: string | null;
  /** D-189 / D-196: lo que hay que devolver si se cancela. */
  montoRecibido: string;
  totalPedido: string;
  montoCoincide: boolean;
  fecha: string;
  /** D-193: `null` si el Cliente no la escribió, o en efectivo. */
  referencia: string | null;
  /** `null` en efectivo (D-191). */
  comprobante: { tipo: TipoComprobante; tamanioBytes: number } | null;
  /** D-194: solo un aviso; `null` si aún no se lee, en efectivo o en pagos anteriores. */
  lectura: LecturaComprobante | null;
  /** D-194: «P-000012» si la misma imagen ya se usó en otro pedido. Solo lo ve el Vendedor. */
  repetidoEn: string | null;
  /** D-191: el Vendedor aceptó el efectivo y aún no lo recibe. */
  porCobrar: boolean;
  cobradoEn: string | null;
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

export function aRespuestaPago(pago: Pago, paraVendedor: boolean): RespuestaPago {
  const repetidoEn = pago.comprobante?.repetidoEn ?? null;
  return {
    id: pago.id,
    pedidoId: pago.idPedido,
    metodo: pago.metodo,
    estado: pago.estado,
    monto: pago.monto.aTexto(),
    montoEfectivo: pago.montoEfectivo?.aTexto() ?? null,
    montoRecibido: pago.montoRecibido.aTexto(),
    totalPedido: pago.totalPedido.aTexto(),
    montoCoincide: pago.montoCoincide,
    fecha: pago.fecha,
    referencia: pago.referencia,
    comprobante:
      pago.comprobante === null
        ? null
        : { tipo: pago.comprobante.tipo, tamanioBytes: pago.comprobante.tamanioBytes },
    lectura: pago.comprobante?.lectura ?? null,
    repetidoEn: paraVendedor && repetidoEn !== null ? numeroLegible(repetidoEn) : null,
    porCobrar: pago.porCobrar,
    cobradoEn: pago.cobradoEn?.toISOString() ?? null,
    motivoRechazo: pago.motivoRechazo,
    creadoEn: pago.creadoEn.toISOString(),
    revisadoEn: pago.revisadoEn?.toISOString() ?? null,
    devolucion: pago.devolucion,
    devolucionEn: pago.devolucionEn?.toISOString() ?? null,
  };
}

export function aRespuestaDevolucion(pedido: Pedido, pago: Pago): RespuestaDevolucion {
  return { pagoId: pago.id, pedidoId: pedido.id, numero: numeroLegible(pedido.numero), monto: pago.montoRecibido.aTexto() };
}

export function aRespuestaPedidoConCuentas(
  pedido: Pedido,
  cuentas: readonly CuentaBancaria[],
): { pedido: RespuestaPedido; cuentas: RespuestaCuenta[] } {
  return { pedido: aRespuestaPedido(pedido), cuentas: cuentas.map(aRespuestaCuenta) };
}

export function aRespuestaPedidoConPago(
  pedido: Pedido,
  pago: Pago,
  paraVendedor: boolean,
): { pedido: RespuestaPedido; pago: RespuestaPago } {
  return { pedido: aRespuestaPedido(pedido), pago: aRespuestaPago(pago, paraVendedor) };
}

export function aRespuestaTransferencia(
  total: Dinero,
  cuentas: readonly CuentaBancaria[],
): { total: string; cuentas: RespuestaCuenta[] } {
  return { total: total.aTexto(), cuentas: cuentas.map(aRespuestaCuenta) };
}
