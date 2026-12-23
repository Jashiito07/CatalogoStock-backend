import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import type { ActorAutenticado } from '../../../usuarios/index.js';
import {
  CodigoNoDisponibleError,
  CodigoRepetidoError,
  PedidoNoEncontradoError,
} from '../../dominio/errores-pedidos.js';
import { type LineaPedido, type Pedido, porcentajePromocionDe, validarCodigos } from '../../dominio/pedido.js';
import { resolverEncargo } from '../linea-encargo.js';
import type { CatalogosParaPedidos, PedidoRepositorio } from '../puertos/pedidos.puertos.js';

/** Los mismos códigos en otro orden son el mismo producto. */
function clave(codigos: readonly string[]): string {
  return codigos.toSorted().join('+');
}

/**
 * BE-01 / D-185: el Vendedor resuelve un producto sin precio (el código ya no está en el catálogo, D-114):
 * lo quita o lo cambia por un código del catálogo vigente de la misma marca. El nombre, el precio y el
 * regalo salen siempre del catálogo (RN-07); el Vendedor nunca escribe un precio.
 */
export class ResolverLineaSinPrecioCasoUso {
  constructor(
    private readonly pedidos: PedidoRepositorio,
    private readonly catalogos: CatalogosParaPedidos,
    private readonly reloj: Reloj,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
  ) {}

  /** Cómo quedaría la línea con esos códigos, sin guardar nada: el Vendedor lo ve antes de aceptar. */
  async consultar(actor: ActorAutenticado, idPedido: string, idLinea: string, codigos: unknown): Promise<LineaPedido> {
    const pedido = this.delVendedor(actor, await this.pedidos.buscarPorId(idPedido));
    pedido.exigirModificable();
    return this.lineaNueva(pedido, idLinea, validarCodigos(codigos));
  }

  cambiar(actor: ActorAutenticado, idPedido: string, idLinea: string, codigosEntrada: unknown): Promise<Pedido> {
    const codigos = validarCodigos(codigosEntrada);
    return this.aplicar(actor, idPedido, 'CAMBIADA', async (pedido) =>
      pedido.cambiarLineaSinPrecio(await this.lineaNueva(pedido, idLinea, codigos), this.reloj.ahora()),
    );
  }

  quitar(actor: ActorAutenticado, idPedido: string, idLinea: string): Promise<Pedido> {
    return this.aplicar(actor, idPedido, 'QUITADA', (pedido) =>
      Promise.resolve(pedido.quitarLineaSinPrecio(idLinea, this.reloj.ahora())),
    );
  }

  private aplicar(
    actor: ActorAutenticado,
    idPedido: string,
    lineaSinPrecio: 'QUITADA' | 'CAMBIADA',
    cambio: (pedido: Pedido) => Promise<Pedido>,
  ): Promise<Pedido> {
    return this.unidadTrabajo.ejecutar(async () => {
      const pedido = this.delVendedor(actor, await this.pedidos.bloquearPorId(idPedido));
      const nuevo = await cambio(pedido);
      await this.pedidos.guardar(nuevo);
      await this.auditoria.registrar({
        accion: 'PEDIDO_ESTADO_CAMBIADO',
        idUsuario: actor.id,
        entidad: 'PEDIDO',
        idEntidad: pedido.id,
        detalle: { estadoAnterior: pedido.estado, estadoNuevo: nuevo.estado, lineaSinPrecio },
      });
      return nuevo;
    });
  }

  private async lineaNueva(pedido: Pedido, idLinea: string, codigos: readonly string[]): Promise<LineaPedido> {
    const linea = pedido.lineaSinPrecio(idLinea);
    if (linea.catalogoId === null) {
      // Un producto de entrega inmediata no viene de un catálogo: solo se puede quitar.
      throw new CodigoNoDisponibleError(codigos);
    }
    const vigente = await this.catalogos.codigosVigentes(linea.catalogoId, codigos);
    const encargo = vigente === null ? null : resolverEncargo(codigos, vigente.codigos);
    if (vigente === null || encargo === null || vigente.idVendedor !== pedido.idVendedor) {
      throw new CodigoNoDisponibleError(codigos);
    }
    if (
      pedido.lineas.some(
        (l) => l.id !== linea.id && l.catalogoId === vigente.catalogoId && clave(l.codigos) === clave(codigos),
      )
    ) {
      throw new CodigoRepetidoError();
    }
    return {
      ...linea,
      catalogoId: vigente.catalogoId,
      marcaId: vigente.marcaId ?? linea.marcaId ?? null,
      codigos: [...codigos],
      nombre: encargo.nombre.slice(0, 200),
      regalo: encargo.regalo,
      precioUnitario: encargo.precio,
      senal: null,
      precioAnterior: null,
      porcentajePromocion: porcentajePromocionDe('ENCARGO', true, encargo.esOfertaRevista),
      promocionPorPares: false,
    };
  }

  private delVendedor(actor: ActorAutenticado, pedido: Pedido | null): Pedido {
    if (pedido === null || actor.rol !== 'VENDEDOR' || pedido.idVendedor !== actor.id) {
      throw new PedidoNoEncontradoError();
    }
    return pedido;
  }
}
