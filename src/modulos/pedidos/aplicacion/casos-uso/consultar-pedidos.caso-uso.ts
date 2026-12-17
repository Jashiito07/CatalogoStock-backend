import type { Pagina, Paginacion } from '../../../../compartido/dominio/paginacion.js';
import type { ActorAutenticado } from '../../../usuarios/index.js';
import type { EstadoPedido } from '../../dominio/estado-pedido.js';
import { PedidoNoEncontradoError } from '../../dominio/errores-pedidos.js';
import type { Pedido } from '../../dominio/pedido.js';
import type {
  ConflictoConPedido,
  ConflictosRepositorio,
  PedidoRepositorio,
  UsuariosParaPedidos,
} from '../puertos/pedidos.puertos.js';

/** Un pedido con el nombre del Cliente (solo para el Vendedor). */
export interface PedidoConCliente {
  pedido: Pedido;
  nombreCliente: string | null;
  /** F9 (D-144): solo en el detalle para el Vendedor, para «Avisar por WhatsApp». */
  telefonoCliente?: string | null;
}

/** El actor puede ver el pedido: el Cliente dueño o su Vendedor (CA-19, D-60). */
export function puedeVer(actor: ActorAutenticado, pedido: Pedido): boolean {
  return actor.rol === 'VENDEDOR' ? pedido.idVendedor === actor.id : pedido.esDe(actor.id);
}

/**
 * RF-PED-02, RF-PED-04, RF-PED-05, CA-19: el Cliente ve solo los suyos; el Vendedor, los de sus
 * productos y catálogos. Un pedido ajeno responde 404 (no revela si existe).
 */
export class ConsultarPedidosCasoUso {
  constructor(
    private readonly pedidos: PedidoRepositorio,
    private readonly usuarios: UsuariosParaPedidos,
  ) {}

  async listar(
    actor: ActorAutenticado,
    filtro: { estado?: EstadoPedido; enRevision?: boolean },
    paginacion: Paginacion,
  ): Promise<Pagina<PedidoConCliente>> {
    const pagina = await this.pedidos.listar(
      actor.rol === 'VENDEDOR'
        ? { idVendedor: actor.id, estado: filtro.estado, enRevision: filtro.enRevision }
        : { idCliente: actor.id },
      paginacion,
    );
    const nombres =
      actor.rol === 'VENDEDOR'
        ? await this.usuarios.nombres([...new Set(pagina.elementos.map((p) => p.idCliente))])
        : new Map<string, string>();
    return {
      ...pagina,
      elementos: pagina.elementos.map((pedido) => ({ pedido, nombreCliente: nombres.get(pedido.idCliente) ?? null })),
    };
  }

  async obtener(actor: ActorAutenticado, id: string): Promise<PedidoConCliente> {
    const pedido = await this.pedidos.buscarPorId(id);
    if (pedido === null || !puedeVer(actor, pedido)) {
      throw new PedidoNoEncontradoError();
    }
    if (actor.rol !== 'VENDEDOR') return { pedido, nombreCliente: null };
    const [nombres, telefonoCliente] = await Promise.all([
      this.usuarios.nombres([pedido.idCliente]),
      this.usuarios.telefono(pedido.idCliente),
    ]);
    return { pedido, nombreCliente: nombres.get(pedido.idCliente) ?? null, telefonoCliente };
  }
}

/** RF-SIN-06 / RN-12: los conflictos de los pedidos del Vendedor. */
export class ListarConflictosCasoUso {
  constructor(private readonly conflictos: ConflictosRepositorio) {}

  ejecutar(idVendedor: string, resueltos: boolean, paginacion: Paginacion): Promise<Pagina<ConflictoConPedido>> {
    return this.conflictos.listarDelVendedor(idVendedor, { resueltos }, paginacion);
  }
}
