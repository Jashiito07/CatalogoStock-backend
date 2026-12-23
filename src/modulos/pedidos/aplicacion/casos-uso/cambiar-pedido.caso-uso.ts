import type { GeneradorId } from '../../../../compartido/aplicacion/generador-id.puerto.js';
import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import { errorDeCampo } from '../../../../compartido/dominio/error-campo.js';
import { restriccionUnicaVioladaEn } from '../../../../compartido/infraestructura/errores-base-datos.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import type { ActorAutenticado } from '../../../usuarios/index.js';
import { validarCostoEncomienda } from '../../dominio/entrega.js';
import type { EstadoPedido } from '../../dominio/estado-pedido.js';
import {
  CambioDuplicadoError,
  FaltaStockError,
  PedidoEnRevisionError,
  PedidoNoEncontradoError,
} from '../../dominio/errores-pedidos.js';
import {
  esProblemaNuevo,
  type LineaPedido,
  MENSAJE_CAMBIOS,
  numeroLegible,
  type Pedido,
  validarCambiosLineas,
  validarIdCambio,
  validarNota,
  validarNotaRevision,
} from '../../dominio/pedido.js';
import type {
  CambiosProcesados,
  Conflicto,
  ConflictosRepositorio,
  FidelidadParaPedidos,
  InventarioParaPedidos,
  PedidoRepositorio,
  TipoCambio,
} from '../puertos/pedidos.puertos.js';
import { OyentesCancelacion } from '../oyentes-cancelacion.js';
import { SIN_FIDELIDAD } from '../puertos/pedidos.puertos.js';
import { puedeVer } from './consultar-pedidos.caso-uso.js';

/** RF-PED-06: los estados a los que el Vendedor avanza el pedido, en orden (CA-21). */
export const ESTADOS_AVANCE = ['CONFIRMADO', 'PREPARADO', 'ENTREGADO'] as const satisfies readonly EstadoPedido[];
export type EstadoAvance = (typeof ESTADOS_AVANCE)[number];
export const MENSAJE_ESTADO_AVANCE = 'El estado debe ser CONFIRMADO, PREPARADO o ENTREGADO.';

function validarEstadoAvance(valor: unknown): EstadoAvance {
  if (typeof valor !== 'string' || !(ESTADOS_AVANCE as readonly string[]).includes(valor)) {
    throw errorDeCampo('estado', MENSAJE_ESTADO_AVANCE);
  }
  return valor as EstadoAvance;
}

/**
 * Cambios del pedido ya recibido (contrato pedidos.md): modificar (RF-PED-03, D-116), cancelar
 * (RF-PED-07, D-115, CA-22) y resolver la revisión (RF-PED-08). Cada uno en una sola transacción
 * con la fila del pedido bloqueada; modificar y cancelar son idempotentes por `idCambio` (RNF-07).
 */
export class CambiarPedidoCasoUso {
  constructor(
    private readonly pedidos: PedidoRepositorio,
    private readonly cambios: CambiosProcesados,
    private readonly conflictos: ConflictosRepositorio,
    private readonly inventario: InventarioParaPedidos,
    private readonly generadorId: GeneradorId,
    private readonly reloj: Reloj,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
    private readonly fidelidad: FidelidadParaPedidos = SIN_FIDELIDAD,
    private readonly oyentes: OyentesCancelacion = new OyentesCancelacion(),
  ) {}

  /** D-116: cambia cantidades o quita líneas; recalcula total y reservas. Solo el Cliente dueño. */
  modificar(actor: ActorAutenticado, idPedido: string, idCambioEntrada: unknown, lineasEntrada: unknown): Promise<Pedido> {
    const idCambio = validarIdCambio(idCambioEntrada);
    const cambios = validarCambiosLineas(lineasEntrada);
    return this.conCambio(actor, idPedido, idCambio, 'MODIFICAR_PEDIDO', async (pedido) => {
      if (!pedido.esDe(actor.id)) {
        throw new PedidoNoEncontradoError();
      }
      pedido.exigirModificable();
      const porId = new Map(cambios.map((c) => [c.id, c.cantidad]));
      if (cambios.some((c) => !pedido.lineas.some((l) => l.id === c.id))) {
        throw errorDeCampo('lineas', MENSAJE_CAMBIOS);
      }
      const ahora = this.reloj.ahora();
      const nota = `Pedido ${numeroLegible(pedido.numero)}`;
      const nuevas: LineaPedido[] = [];
      const conflictos: Conflicto[] = [];
      for (const linea of pedido.lineas) {
        const cantidad = porId.get(linea.id) ?? linea.cantidad;
        const reservada = await this.ajustarReserva(pedido, linea, cantidad, actor.id, nota);
        if (cantidad === 0) {
          continue;
        }
        const sinStock = linea.tipo === 'INMEDIATA' && reservada < cantidad;
        const nueva: LineaPedido = {
          ...linea,
          cantidad,
          cantidadReservada: reservada,
          senal: linea.senal === 'CODIGO_NO_VIGENTE' ? linea.senal : sinStock ? 'SIN_STOCK' : null,
        };
        // RN-12: cada vez que el pedido vuelve a revisión queda su conflicto.
        if (sinStock && esProblemaNuevo(linea, nueva)) {
          conflictos.push({
            id: this.generadorId.generar(),
            idPedido: pedido.id,
            tipo: 'STOCK',
            detalle: { productoId: linea.productoId, solicitada: cantidad, reservada },
            creadoEn: ahora,
            resueltoEn: null,
          });
        }
        nuevas.push(nueva);
      }
      if (nuevas.length === 0) {
        throw errorDeCampo('lineas', MENSAJE_CAMBIOS);
      }
      const modificado = pedido.conLineas(
        nuevas.map((l, posicion) => ({ ...l, posicion })),
        ahora,
      );
      if (conflictos.length > 0) {
        await this.conflictos.registrar(conflictos);
      }
      return modificado;
    });
  }

  /** D-115 / CA-22: cancela y devuelve las reservas. El Cliente dueño o su Vendedor. */
  cancelar(actor: ActorAutenticado, idPedido: string, idCambioEntrada: unknown, motivoEntrada: unknown): Promise<Pedido> {
    const idCambio = validarIdCambio(idCambioEntrada);
    const motivo = validarNota(motivoEntrada, 'motivo');
    return this.conCambio(actor, idPedido, idCambio, 'CANCELAR_PEDIDO', async (pedido) => {
      if (!puedeVer(actor, pedido)) {
        throw new PedidoNoEncontradoError();
      }
      const ahora = this.reloj.ahora();
      const cancelado = pedido.cancelar(actor.rol === 'VENDEDOR' ? 'VENDEDOR' : 'CLIENTE', motivo, ahora);
      const nota = `Pedido ${numeroLegible(pedido.numero)} cancelado`;
      for (const linea of pedido.lineas) {
        await this.ajustarReserva(pedido, linea, 0, actor.id, nota);
      }
      // FID (D-100): si el pedido había reservado el premio, vuelve al Cliente.
      await this.fidelidad.devolverPremio(pedido.id, ahora);
      // BE-07: sus conflictos ya no esperan respuesta.
      await this.conflictos.resolverDelPedido(pedido.id, ahora);
      // D-189: si ya había un pago, queda por resolver qué pasó con el dinero.
      await this.oyentes.avisar(pedido.id);
      await this.auditoria.registrar({
        accion: 'PEDIDO_ESTADO_CAMBIADO',
        idUsuario: actor.id,
        entidad: 'PEDIDO',
        idEntidad: pedido.id,
        detalle: { estadoAnterior: pedido.estado, estadoNuevo: cancelado.estado, por: cancelado.cancelacion?.por ?? null },
      });
      return cancelado
        .sinPremio(ahora)
        .conReservas(
          cancelado.lineas.map((l) => ({ ...l, cantidadReservada: 0 })),
          ahora,
        );
    });
  }

  /** RF-PED-08: el Vendedor propone una alternativa o una fecha y quita la marca de revisión. */
  async resolverRevision(actor: ActorAutenticado, idPedido: string, notaEntrada: unknown): Promise<Pedido> {
    const nota = validarNotaRevision(notaEntrada);
    return this.unidadTrabajo.ejecutar(async () => {
      const pedido = await this.pedidos.bloquearPorId(idPedido);
      if (pedido === null || actor.rol !== 'VENDEDOR' || pedido.idVendedor !== actor.id) {
        throw new PedidoNoEncontradoError();
      }
      const ahora = this.reloj.ahora();
      // D-147: antes de responder se vuelve a apartar lo que falta; si alcanza, el aviso se quita.
      const { lineas } = await this.completarReservas(pedido, actor.id);
      const resuelto = pedido.conReservas(lineas, ahora).resolverRevision(nota, ahora);
      await this.pedidos.guardar(resuelto);
      await this.conflictos.resolverDelPedido(pedido.id, ahora);
      await this.auditoria.registrar({
        accion: 'PEDIDO_ESTADO_CAMBIADO',
        idUsuario: actor.id,
        entidad: 'PEDIDO',
        idEntidad: pedido.id,
        detalle: { estadoAnterior: pedido.estado, estadoNuevo: pedido.estado, revisionResuelta: true },
      });
      return resuelto;
    });
  }

  /** D-197: el Vendedor anota (o borra) lo que cuesta la encomienda. Es informativo: no cambia el total. */
  async anotarCostoEncomienda(actor: ActorAutenticado, idPedido: string, costoEntrada: unknown): Promise<Pedido> {
    const costo = validarCostoEncomienda(costoEntrada);
    return this.unidadTrabajo.ejecutar(async () => {
      const pedido = await this.pedidos.bloquearPorId(idPedido);
      if (pedido === null || actor.rol !== 'VENDEDOR' || pedido.idVendedor !== actor.id) {
        throw new PedidoNoEncontradoError();
      }
      const anotado = pedido.conCostoEncomienda(costo, this.reloj.ahora());
      await this.pedidos.guardar(anotado);
      await this.auditoria.registrar({
        accion: 'PEDIDO_ESTADO_CAMBIADO',
        idUsuario: actor.id,
        entidad: 'PEDIDO',
        idEntidad: pedido.id,
        detalle: { estadoAnterior: pedido.estado, estadoNuevo: pedido.estado, costoEncomienda: costo?.aTexto() ?? null },
      });
      return anotado;
    });
  }

  /**
   * RF-PED-06 / CA-21: el Vendedor avanza al siguiente estado (Pago confirmado → Confirmado →
   * Preparado → Entregado), sin saltar ninguno. Confirmado exige el pago validado (la máquina de
   * estados) y la disponibilidad confirmada: sin revisión pendiente (RN-17, D-94).
   */
  async avanzar(actor: ActorAutenticado, idPedido: string, estadoEntrada: unknown): Promise<Pedido> {
    return this.avanzarA(actor, idPedido, validarEstadoAvance(estadoEntrada), false);
  }

  /**
   * D-191 (cambia RN-17): el Vendedor acepta cobrar en efectivo al entregar: Pago en revisión → Confirmado,
   * con las mismas exigencias de disponibilidad. Solo lo llama `pagos`, que comprueba el método del pago.
   */
  aceptarEfectivo(actor: ActorAutenticado, idPedido: string): Promise<Pedido> {
    return this.avanzarA(actor, idPedido, 'CONFIRMADO', true);
  }

  private avanzarA(actor: ActorAutenticado, idPedido: string, hacia: EstadoAvance, efectivo: boolean): Promise<Pedido> {
    return this.unidadTrabajo.ejecutar(async () => {
      const pedido = await this.pedidos.bloquearPorId(idPedido);
      if (pedido === null || actor.rol !== 'VENDEDOR' || pedido.idVendedor !== actor.id) {
        throw new PedidoNoEncontradoError();
      }
      if (hacia === 'CONFIRMADO' && pedido.enRevision) {
        throw new PedidoEnRevisionError('Primero resuelve la revisión del pedido.');
      }
      const ahora = this.reloj.ahora();
      // Primero la máquina de estados; luego D-147 / RN-17: no se avanza con unidades de entrega
      // inmediata sin apartar.
      const avanzado = pedido.transicionar(hacia, 'VENDEDOR', ahora, efectivo);
      if (hacia === 'ENTREGADO') {
        // D-191: el efectivo se registra antes de entregar.
        await this.oyentes.exigirEntregable(pedido.id);
      }
      const { lineas, faltantes } = await this.completarReservas(pedido, actor.id);
      if (faltantes.length > 0) {
        throw new FaltaStockError(faltantes);
      }
      const nuevo = avanzado.conReservas(lineas, ahora);
      await this.pedidos.guardar(nuevo);
      if (hacia === 'ENTREGADO') {
        // FID (D-98): una ficha por pedido entregado; el premio que usó queda usado (D-99).
        await this.fidelidad.alEntregar(pedido.idCliente, pedido.idVendedor, pedido.id, ahora);
      }
      await this.auditoria.registrar({
        accion: 'PEDIDO_ESTADO_CAMBIADO',
        idUsuario: actor.id,
        entidad: 'PEDIDO',
        idEntidad: pedido.id,
        detalle: { estadoAnterior: pedido.estado, estadoNuevo: hacia, ...(efectivo ? { efectivo: true } : {}) },
      });
      return nuevo;
    });
  }

  /**
   * D-147: intenta apartar las unidades que faltan en cada línea de entrega inmediata (por
   * ejemplo, porque el Vendedor ya repuso el stock). Una línea completa pierde `SIN_STOCK`.
   */
  private async completarReservas(
    pedido: Pedido,
    idUsuario: string,
  ): Promise<{ lineas: LineaPedido[]; faltantes: { nombre: string; faltan: number }[] }> {
    const nota = `Pedido ${numeroLegible(pedido.numero)}`;
    const lineas: LineaPedido[] = [];
    const faltantes: { nombre: string; faltan: number }[] = [];
    for (const linea of pedido.lineas) {
      if (linea.tipo !== 'INMEDIATA' || linea.cantidadReservada >= linea.cantidad) {
        lineas.push(linea);
        continue;
      }
      const reservada = await this.ajustarReserva(pedido, linea, linea.cantidad, idUsuario, nota);
      const completa = reservada >= linea.cantidad;
      lineas.push({
        ...linea,
        cantidadReservada: reservada,
        senal: completa && linea.senal === 'SIN_STOCK' ? null : linea.senal,
      });
      if (!completa) {
        faltantes.push({ nombre: linea.nombre, faltan: linea.cantidad - reservada });
      }
    }
    return { lineas, faltantes };
  }

  /**
   * Deja reservadas `min(cantidad, lo que se pueda)` unidades de una línea inmediata y devuelve
   * cuántas quedaron. Bajar devuelve stock; subir intenta reservar más.
   */
  private async ajustarReserva(
    pedido: Pedido,
    linea: LineaPedido,
    cantidad: number,
    idUsuario: string,
    nota: string,
  ): Promise<number> {
    if (linea.tipo !== 'INMEDIATA' || linea.productoId === null) {
      return 0;
    }
    const objetivo = Math.min(cantidad, linea.cantidadReservada);
    const sobra = linea.cantidadReservada - objetivo;
    const datos = { idProducto: linea.productoId, idVendedor: pedido.idVendedor, idUsuario, nota };
    if (sobra > 0) {
      await this.inventario.liberar({ ...datos, cantidad: sobra });
    }
    const falta = cantidad - objetivo;
    if (falta > 0 && linea.precioUnitario !== null) {
      return objetivo + (await this.inventario.reservar({ ...datos, cantidad: falta }));
    }
    return objetivo;
  }

  /** Bloquea el pedido, aplica el cambio una sola vez por `idCambio` y lo guarda. */
  private async conCambio(
    actor: ActorAutenticado,
    idPedido: string,
    idCambio: string,
    tipo: TipoCambio,
    aplicar: (pedido: Pedido) => Promise<Pedido>,
  ): Promise<Pedido> {
    const repetido = await this.yaProcesado(actor, idPedido, idCambio, tipo);
    if (repetido !== null) {
      return repetido;
    }
    try {
      return await this.unidadTrabajo.ejecutar(async () => {
        const pedido = await this.pedidos.bloquearPorId(idPedido);
        if (pedido === null || !puedeVer(actor, pedido)) {
          throw new PedidoNoEncontradoError();
        }
        const nuevo = await aplicar(pedido);
        await this.pedidos.guardar(nuevo);
        await this.cambios.registrar({ id: idCambio, idUsuario: actor.id, tipo, idPedido, creadoEn: this.reloj.ahora() });
        return nuevo;
      });
    } catch (error) {
      if (restriccionUnicaVioladaEn(error) === 'pk_cambios_procesados') {
        const pedido = await this.yaProcesado(actor, idPedido, idCambio, tipo);
        if (pedido !== null) {
          return pedido;
        }
      }
      throw error;
    }
  }

  private async yaProcesado(
    actor: ActorAutenticado,
    idPedido: string,
    idCambio: string,
    tipo: TipoCambio,
  ): Promise<Pedido | null> {
    const cambio = await this.cambios.buscar(idCambio);
    if (cambio === null) {
      return null;
    }
    if (cambio.idUsuario !== actor.id || cambio.tipo !== tipo || cambio.idPedido !== idPedido) {
      throw new CambioDuplicadoError();
    }
    return this.pedidos.buscarPorId(idPedido);
  }
}
