import type { Pagina } from '../../../../compartido/dominio/paginacion.js';
import type { ConflictoConPedido } from '../../aplicacion/puertos/pedidos.puertos.js';
import type { PedidoConCliente } from '../../aplicacion/casos-uso/consultar-pedidos.caso-uso.js';
import type { TipoEntrega } from '../../dominio/entrega.js';
import type { EstadoPedido } from '../../dominio/estado-pedido.js';
import {
  type Destinatario,
  descuentoPromocionDe,
  type LineaPedido,
  numeroLegible,
  type Pedido,
  type SenalLinea,
  type TipoLinea,
  totalDeLinea,
} from '../../dominio/pedido.js';

export interface RespuestaLinea {
  id: string;
  tipo: TipoLinea;
  productoId: string | null;
  catalogoId: string | null;
  codigos: string[];
  nombre: string;
  /** D-182: lo que trae gratis (uno por unidad), o `null`. */
  regalo: string | null;
  precioUnitario: string | null;
  cantidad: number;
  total: string;
  cantidadReservada: number | null;
  senal: SenalLinea | null;
  precioAnterior: string | null;
  /** D-137: porcentaje de la promoción de esta línea (en una de cada par de unidades). */
  porcentajePromocion: number;
  /** D-137: lo que descuenta la promoción en esta línea («0.00» con menos de 2 unidades). */
  descuentoPromocion: string;
}

export interface RespuestaEntrega {
  tipo: TipoEntrega;
  direccion: string | null;
  ubicacionPorWhatsapp: boolean;
  destino: string | null;
  transporte: string | null;
  /** D-197: se paga aparte; no está en `total`. */
  costoEncomienda: string | null;
}

export interface RespuestaPedido {
  id: string;
  numero: string;
  estado: EstadoPedido;
  enRevision: boolean;
  nota: string | null;
  /** D-184: quién recibe si es para otra persona, o `null`. */
  destinatario: Destinatario | null;
  /** D-195: cómo lo recibe, o `null` en los pedidos anteriores. */
  entrega: RespuestaEntrega | null;
  notaRevision: string | null;
  subtotalInmediata: string;
  subtotalEncargo: string;
  /** Suma de las líneas, antes de la promoción y del descuento de fidelidad. */
  subtotal: string;
  /** D-137: suma de las promociones por productos iguales («0.00» si no hay). */
  descuentoPromociones: string;
  /** FID (D-99): el pedido usa un premio de fidelidad. */
  premioFidelidad: boolean;
  /** FID (D-100): descuento del premio («0.00» si no usa ninguno). */
  descuentoFidelidad: string;
  /** D-195: lo que suma el delivery («0.00» si no hay). */
  costoEnvio: string;
  /** Lo que paga el Cliente: `subtotal - descuentoPromociones - descuentoFidelidad + costoEnvio`. */
  total: string;
  creadoEnDispositivo: string;
  creadoEn: string;
  actualizadoEn: string;
  cancelacion: { por: string; motivo: string | null; en: string } | null;
  lineas: RespuestaLinea[];
  /** Solo para el Vendedor. */
  /** Solo para el Vendedor; `telefono` (E.164) solo en el detalle (F9, D-144). */
  cliente?: { id: string; nombre: string | null; telefono?: string | null };
}

export interface RespuestaListaPedidos {
  elementos: RespuestaPedido[];
  pagina: number;
  tamanio: number;
  total: number;
}

export function aLinea(linea: LineaPedido): RespuestaLinea {
  return {
    id: linea.id,
    tipo: linea.tipo,
    productoId: linea.productoId,
    catalogoId: linea.catalogoId,
    codigos: [...linea.codigos],
    nombre: linea.nombre,
    regalo: linea.regalo ?? null,
    precioUnitario: linea.precioUnitario?.aTexto() ?? null,
    cantidad: linea.cantidad,
    total: totalDeLinea(linea).aTexto(),
    cantidadReservada: linea.tipo === 'INMEDIATA' ? linea.cantidadReservada : null,
    senal: linea.senal,
    precioAnterior: linea.precioAnterior?.aTexto() ?? null,
    porcentajePromocion: linea.porcentajePromocion,
    descuentoPromocion: descuentoPromocionDe(linea).aTexto(),
  };
}

function aEntrega(entrega: Pedido['entrega']): RespuestaEntrega | null {
  return entrega === null
    ? null
    : {
        tipo: entrega.tipo,
        direccion: entrega.direccion,
        ubicacionPorWhatsapp: entrega.ubicacionPorWhatsapp,
        destino: entrega.destino,
        transporte: entrega.transporte,
        costoEncomienda: entrega.costoEncomienda?.aTexto() ?? null,
      };
}

export function aRespuestaPedido(
  pedido: Pedido,
  cliente?: { id: string; nombre: string | null; telefono?: string | null },
): RespuestaPedido {
  return {
    id: pedido.id,
    numero: numeroLegible(pedido.numero),
    estado: pedido.estado,
    enRevision: pedido.enRevision,
    nota: pedido.nota,
    destinatario: pedido.destinatario,
    entrega: aEntrega(pedido.entrega),
    notaRevision: pedido.notaRevision,
    subtotalInmediata: pedido.subtotalInmediata.aTexto(),
    subtotalEncargo: pedido.subtotalEncargo.aTexto(),
    subtotal: pedido.subtotal.aTexto(),
    descuentoPromociones: pedido.descuentoPromociones.aTexto(),
    premioFidelidad: pedido.idPremioFidelidad !== null,
    descuentoFidelidad: pedido.descuentoFidelidad.aTexto(),
    costoEnvio: pedido.costoEnvio.aTexto(),
    total: pedido.total.aTexto(),
    creadoEnDispositivo: pedido.creadoEnDispositivo.toISOString(),
    creadoEn: pedido.creadoEn.toISOString(),
    actualizadoEn: pedido.actualizadoEn.toISOString(),
    cancelacion:
      pedido.cancelacion === null
        ? null
        : {
            por: pedido.cancelacion.por,
            motivo: pedido.cancelacion.motivo,
            en: pedido.cancelacion.en.toISOString(),
          },
    lineas: pedido.lineas.map(aLinea),
    ...(cliente === undefined ? {} : { cliente }),
  };
}

/** El Vendedor ve también al Cliente; el Cliente, no. */
export function aRespuestaConCliente(dato: PedidoConCliente, paraVendedor: boolean): RespuestaPedido {
  return aRespuestaPedido(
    dato.pedido,
    paraVendedor
      ? {
          id: dato.pedido.idCliente,
          nombre: dato.nombreCliente,
          ...(dato.telefonoCliente === undefined ? {} : { telefono: dato.telefonoCliente }),
        }
      : undefined,
  );
}

export function aRespuestaLista(pagina: Pagina<PedidoConCliente>, paraVendedor: boolean): RespuestaListaPedidos {
  return {
    elementos: pagina.elementos.map((d) => aRespuestaConCliente(d, paraVendedor)),
    pagina: pagina.pagina,
    tamanio: pagina.tamanio,
    total: pagina.total,
  };
}

export interface RespuestaConflicto {
  id: string;
  pedidoId: string;
  numero: string;
  tipo: string;
  detalle: Record<string, unknown>;
  creadoEn: string;
  resueltoEn: string | null;
}

export function aRespuestaConflictos(pagina: Pagina<ConflictoConPedido>): {
  elementos: RespuestaConflicto[];
  pagina: number;
  tamanio: number;
  total: number;
} {
  return {
    elementos: pagina.elementos.map((c) => ({
      id: c.id,
      pedidoId: c.idPedido,
      numero: numeroLegible(c.numero),
      tipo: c.tipo,
      detalle: c.detalle,
      creadoEn: c.creadoEn.toISOString(),
      resueltoEn: c.resueltoEn?.toISOString() ?? null,
    })),
    pagina: pagina.pagina,
    tamanio: pagina.tamanio,
    total: pagina.total,
  };
}
