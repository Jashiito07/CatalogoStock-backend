import type { GeneradorId } from '../../../../compartido/aplicacion/generador-id.puerto.js';
import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import { errorDeCampo } from '../../../../compartido/dominio/error-campo.js';
import { restriccionUnicaVioladaEn } from '../../../../compartido/infraestructura/errores-base-datos.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import type { ActorAutenticado } from '../../../usuarios/index.js';
import { CambioDuplicadoError, PedidoNoEncontradoError } from '../../dominio/errores-pedidos.js';
import {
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
  InventarioParaPedidos,
  PedidoRepositorio,
  TipoCambio,
} from '../puertos/pedidos.puertos.js';
import { puedeVer } from './consultar-pedidos.caso-uso.js';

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
        if (sinStock && linea.senal !== 'SIN_STOCK') {
          conflictos.push({
            id: this.generadorId.generar(),
            idPedido: pedido.id,
            tipo: 'STOCK',
            detalle: { productoId: linea.productoId, solicitada: cantidad, reservada },
            creadoEn: ahora,
            resueltoEn: null,
          });
        }
        nuevas.push({
          ...linea,
          cantidad,
          cantidadReservada: reservada,
          senal: linea.senal === 'CODIGO_NO_VIGENTE' ? linea.senal : sinStock ? 'SIN_STOCK' : null,
        });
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
      await this.auditoria.registrar({
        accion: 'PEDIDO_ESTADO_CAMBIADO',
        idUsuario: actor.id,
        entidad: 'PEDIDO',
        idEntidad: pedido.id,
        detalle: { estadoAnterior: pedido.estado, estadoNuevo: cancelado.estado, por: cancelado.cancelacion?.por ?? null },
      });
      return cancelado.conLineas(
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
      const resuelto = pedido.resolverRevision(nota, ahora);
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
