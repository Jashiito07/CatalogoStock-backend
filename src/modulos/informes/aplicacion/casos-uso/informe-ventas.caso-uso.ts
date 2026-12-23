import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { MarcasServicio } from '../../../marcas/index.js';
import type { CobroPedido, PagosServicio } from '../../../pagos/index.js';
import { descuentoPromocionDe, type LineaPedido, type Pedido, type PedidosServicio, totalDeLinea } from '../../../pedidos/index.js';
import { Mes } from '../../dominio/mes.js';
import { calcularVentas, type LineaVendida, type PedidoVendido, type VentasDelMes } from '../../dominio/ventas.js';

export interface InformeVentas {
  readonly mes: Mes;
  /** El mes todavía no termina: los números pueden cambiar. */
  readonly enCurso: boolean;
  /** Desde cuándo se puede elegir; el mes actual si aún no hay ventas. */
  readonly primerMes: Mes;
  readonly mesActual: Mes;
  readonly ventas: VentasDelMes;
  readonly mesAnterior: Mes;
  readonly anterior: VentasDelMes;
  readonly cobrado: CobroPedido;
  /** Nombre de cada marca que aparece en las ventas. */
  readonly marcas: ReadonlyMap<string, string>;
}

/** El mismo producto en stock; o, por encargo, los mismos códigos con el mismo nombre (los códigos se reusan). */
function claveDe(linea: LineaPedido): string {
  return linea.tipo === 'INMEDIATA'
    ? `P:${linea.productoId}`
    : `E:${linea.marcaId ?? ''}:${[...linea.codigos].toSorted().join('+')}:${linea.nombre.toLowerCase()}`;
}

function aVendida(linea: LineaPedido): LineaVendida {
  return {
    clave: claveDe(linea),
    nombre: linea.nombre,
    codigos: linea.codigos,
    marcaId: linea.marcaId ?? null,
    unidades: linea.cantidad,
    importe: totalDeLinea(linea).restarHastaCero(descuentoPromocionDe(linea)),
  };
}

function aVendido(pedido: Pedido): PedidoVendido {
  return {
    lineas: pedido.lineas.map(aVendida),
    premio: pedido.descuentoFidelidad,
    delivery: pedido.costoEnvio,
    entrega: pedido.entrega?.tipo ?? null,
  };
}

/** D-200: informe mensual de ventas del Vendedor. Solo lectura; una venta cuenta en el mes en que se entregó. */
export class InformeVentasCasoUso {
  constructor(
    private readonly pedidos: Pick<PedidosServicio, 'entregadosEntre' | 'primeraEntrega'>,
    private readonly pagos: Pick<PagosServicio, 'cobradoEn'>,
    private readonly marcas: Pick<MarcasServicio, 'buscarPorIds'>,
    private readonly reloj: Reloj,
  ) {}

  async ejecutar(idVendedor: string, mesEntrada: unknown): Promise<InformeVentas> {
    const ahora = this.reloj.ahora();
    const mes = Mes.validar(mesEntrada, ahora);
    const mesActual = Mes.de(ahora);
    const mesAnterior = mes.anterior();
    const [entregados, anteriores, primera] = await Promise.all([
      this.pedidos.entregadosEntre(idVendedor, mes.desde, mes.hasta),
      this.pedidos.entregadosEntre(idVendedor, mesAnterior.desde, mesAnterior.hasta),
      this.pedidos.primeraEntrega(idVendedor),
    ]);
    const ventas = calcularVentas(entregados.map(aVendido));
    const idsMarca = ventas.marcas.flatMap((m) => (m.marcaId === null ? [] : [m.marcaId]));
    const [cobrado, marcas] = await Promise.all([
      this.pagos.cobradoEn(entregados.map((p) => p.id)),
      idsMarca.length === 0 ? [] : this.marcas.buscarPorIds(idsMarca),
    ]);
    return {
      mes,
      enCurso: mes.aTexto() === mesActual.aTexto(),
      primerMes: primera === null ? mesActual : Mes.de(primera),
      mesActual,
      ventas,
      mesAnterior,
      anterior: calcularVentas(anteriores.map(aVendido)),
      cobrado,
      marcas: new Map(marcas.map((m) => [m.id, m.nombre])),
    };
  }
}
