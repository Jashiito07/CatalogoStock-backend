import type { Reloj } from '../../../compartido/aplicacion/reloj.puerto.js';
import type { ServicioAuditoria } from '../../auditoria/index.js';
import type { ActorAutenticado, LimpiadorDatosCliente } from '../../usuarios/index.js';
import type { EstadoPedido, ResponsableTransicion } from '../dominio/estado-pedido.js';
import type { Pedido } from '../dominio/pedido.js';
import type { CambiarPedidoCasoUso } from './casos-uso/cambiar-pedido.caso-uso.js';
import type { PedidoRepositorio } from './puertos/pedidos.puertos.js';

/** Datos extra (sin datos personales ni de pago) para el registro `PEDIDO_ESTADO_CAMBIADO`. */
export type DetalleCambioEstado = Readonly<Record<string, string | number | boolean | null>>;

/**
 * Servicio público de pedidos para el módulo `pagos` (F7). Debe llamarse **dentro de una unidad de
 * trabajo**: `bloquear` deja la fila del pedido bloqueada hasta el fin de la transacción. Los
 * cambios de estado pasan siempre por la máquina de estados del dominio (DERCA, sección 6).
 */
export class PedidosServicio implements LimpiadorDatosCliente {
  constructor(
    private readonly pedidos: PedidoRepositorio,
    private readonly reloj: Reloj,
    private readonly auditoria: ServicioAuditoria,
    private readonly cambios: Pick<CambiarPedidoCasoUso, 'aceptarEfectivo'>,
  ) {}

  buscar(idPedido: string): Promise<Pedido | null> {
    return this.pedidos.buscarPorId(idPedido);
  }

  bloquear(idPedido: string): Promise<Pedido | null> {
    return this.pedidos.bloquearPorId(idPedido);
  }

  /** D-200: ventas del Vendedor en un período (los pedidos que pasaron a Entregado). */
  entregadosEntre(idVendedor: string, desde: Date, hasta: Date): Promise<Pedido[]> {
    return this.pedidos.entregadosEntre(idVendedor, desde, hasta);
  }

  /** D-200: desde cuándo hay ventas; `null` si aún no hay ninguna. */
  primeraEntrega(idVendedor: string): Promise<Date | null> {
    return this.pedidos.primeraEntrega(idVendedor);
  }

  /** D-191: Pago en revisión → Confirmado, con la disponibilidad confirmada (RN-17). */
  aceptarEfectivo(actor: ActorAutenticado, idPedido: string): Promise<Pedido> {
    return this.cambios.aceptarEfectivo(actor, idPedido);
  }

  /** RF-USU-06: lo llama la eliminación de la cuenta, dentro de su transacción. */
  borrarDatosPersonales(idCliente: string): Promise<void> {
    return this.pedidos.borrarDatosPersonales(idCliente);
  }

  /** Aplica la transición (o falla con 409), guarda el pedido y lo registra en la bitácora. */
  async cambiarEstado(
    pedido: Pedido,
    hacia: EstadoPedido,
    responsable: ResponsableTransicion,
    idUsuario: string,
    detalle: DetalleCambioEstado = {},
  ): Promise<Pedido> {
    const nuevo = pedido.transicionar(hacia, responsable, this.reloj.ahora());
    await this.pedidos.guardar(nuevo);
    await this.auditoria.registrar({
      accion: 'PEDIDO_ESTADO_CAMBIADO',
      idUsuario,
      entidad: 'PEDIDO',
      idEntidad: pedido.id,
      detalle: { estadoAnterior: pedido.estado, estadoNuevo: hacia, ...detalle },
    });
    return nuevo;
  }
}
