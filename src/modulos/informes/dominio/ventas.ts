import { Dinero } from '../../../compartido/dominio/dinero.js';

/** Un producto de un pedido entregado, con su promoción ya descontada (D-173). */
export interface LineaVendida {
  /** Dos líneas con la misma clave son el mismo producto. */
  readonly clave: string;
  readonly nombre: string;
  readonly codigos: readonly string[];
  readonly marcaId: string | null;
  readonly unidades: number;
  readonly importe: Dinero;
}

export interface PedidoVendido {
  readonly lineas: readonly LineaVendida[];
  /** Premio de fidelidad aplicado; no pertenece a un producto concreto. */
  readonly premio: Dinero;
  readonly delivery: Dinero;
  /** `null` en pedidos anteriores a D-195. */
  readonly entrega: string | null;
}

export interface ProductoVendido {
  readonly nombre: string;
  readonly codigos: readonly string[];
  readonly marcaId: string | null;
  readonly unidades: number;
  readonly importe: Dinero;
}

export interface MarcaVendida {
  readonly marcaId: string | null;
  readonly unidades: number;
  readonly importe: Dinero;
}

export interface EntregaUsada {
  readonly tipo: string | null;
  readonly pedidos: number;
}

export interface ResumenVentas {
  readonly pedidos: number;
  readonly unidades: number;
  /** Suma de los productos, con su promoción descontada. */
  readonly productos: Dinero;
  readonly premios: Dinero;
  /** Lo vendido: productos menos premios, sin el delivery. */
  readonly ventas: Dinero;
  readonly delivery: Dinero;
}

export interface VentasDelMes extends ResumenVentas {
  readonly detalle: readonly ProductoVendido[];
  readonly marcas: readonly MarcaVendida[];
  readonly entregas: readonly EntregaUsada[];
}

type Acumulado = { unidades: number; importe: Dinero };

/** De mayor a menor dinero; si empatan, más unidades primero. */
const porImporte = (a: Acumulado, b: Acumulado): number =>
  b.importe.comparar(a.importe) || b.unidades - a.unidades;

/**
 * D-200: las ventas de un mes a partir de sus pedidos entregados (del más viejo al más nuevo, para que un
 * producto que cambió de nombre salga con el último).
 */
export function calcularVentas(pedidos: readonly PedidoVendido[]): VentasDelMes {
  const productos = new Map<string, ProductoVendido>();
  const marcas = new Map<string | null, MarcaVendida>();
  const entregas = new Map<string | null, number>();
  let total = Dinero.CERO;
  let premios = Dinero.CERO;
  let delivery = Dinero.CERO;
  let unidades = 0;

  for (const pedido of pedidos) {
    premios = premios.sumar(pedido.premio);
    delivery = delivery.sumar(pedido.delivery);
    entregas.set(pedido.entrega, (entregas.get(pedido.entrega) ?? 0) + 1);
    for (const linea of pedido.lineas) {
      total = total.sumar(linea.importe);
      unidades += linea.unidades;
      const producto = productos.get(linea.clave);
      productos.set(linea.clave, {
        nombre: linea.nombre,
        codigos: linea.codigos,
        marcaId: linea.marcaId,
        unidades: linea.unidades + (producto?.unidades ?? 0),
        importe: linea.importe.sumar(producto?.importe ?? Dinero.CERO),
      });
      const marca = marcas.get(linea.marcaId);
      marcas.set(linea.marcaId, {
        marcaId: linea.marcaId,
        unidades: linea.unidades + (marca?.unidades ?? 0),
        importe: linea.importe.sumar(marca?.importe ?? Dinero.CERO),
      });
    }
  }

  return {
    pedidos: pedidos.length,
    unidades,
    productos: total,
    premios,
    ventas: total.restarHastaCero(premios),
    delivery,
    detalle: [...productos.values()].toSorted((a, b) => porImporte(a, b) || a.nombre.localeCompare(b.nombre, 'es')),
    marcas: [...marcas.values()].toSorted(porImporte),
    entregas: [...entregas].map(([tipo, cantidad]) => ({ tipo, pedidos: cantidad })).toSorted((a, b) => b.pedidos - a.pedidos),
  };
}
