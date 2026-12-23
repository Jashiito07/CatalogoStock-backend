import type { CatalogosServicio, CodigosParaPedido } from '../../../catalogos/index.js';
import type { InventarioServicio } from '../../../inventario/index.js';
import type { MarcasServicio } from '../../../marcas/index.js';
import type { ProductosServicio } from '../../../productos/index.js';
import type { ConsultarResumenesUsuariosCasoUso, ObtenerPerfilVendedorCasoUso } from '../../../usuarios/index.js';
import { Dinero } from '../../../../compartido/dominio/dinero.js';
import type {
  CatalogosParaPedidos,
  CodigoParaPedido,
  InventarioParaPedidos,
  MarcasParaPedidos,
  MovimientoReserva,
  ProductoParaPedido,
  ProductosParaPedidos,
  TiendaParaPedidos,
  UsuariosParaPedidos,
} from '../../aplicacion/puertos/pedidos.puertos.js';

/** Adaptadores de los servicios públicos de otros módulos: pedidos nunca lee sus tablas. */

export class ProductosModuloProductos implements ProductosParaPedidos {
  constructor(private readonly productos: ProductosServicio) {}

  async buscarPorIds(ids: readonly string[]): Promise<ProductoParaPedido[]> {
    if (ids.length === 0) {
      return [];
    }
    return (await this.productos.buscarPorIds(ids)).map((p) => ({
      id: p.id,
      idVendedor: p.idVendedor,
      nombre: p.nombre,
      marcaId: p.marcaId,
      precio: p.precio,
    }));
  }
}

export class MarcasModuloMarcas implements MarcasParaPedidos {
  constructor(private readonly marcas: MarcasServicio) {}

  async activas(ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) {
      return new Set();
    }
    return new Set((await this.marcas.buscarPorIds(ids)).filter((m) => m.activa).map((m) => m.id));
  }
}

/** El tono que el lector deja al inicio de la descripción (D-165): «Tono: Rojo Carmesí. Cont. 8 ml.». */
const TONO_EN_DESCRIPCION = /^(?:Tono|Color):\s*([^.]+?)\s*\./;

/** D-171: el pedido siempre dice el tono («Esmalte de Uñas – Rojo Carmesí»), como en la app. */
export function nombreConTono(nombre: string, descripcion: string | null): string {
  const tono = TONO_EN_DESCRIPCION.exec(descripcion?.trim() ?? '')?.[1];
  return tono === undefined || nombre.toLowerCase().includes(tono.toLowerCase()) ? nombre : `${nombre} – ${tono}`;
}

const REGALO_EN_DESCRIPCION = /¡GRATIS!\s+(.+?)\.(?:\s+Cont\.\s*([\d.,]+\s*(?:ml|g))\b)?/u;

/** D-182: «¡GRATIS! Loción Perfumada. Cont. 200 ml.» → «Loción Perfumada, 200 ml»; `null` si no trae nada. */
export function regaloDe(descripcion: string | null): string | null {
  const [, nombre, contenido] = REGALO_EN_DESCRIPCION.exec(descripcion ?? '') ?? [];
  if (nombre === undefined) return null;
  return (contenido === undefined ? nombre : `${nombre}, ${contenido}`).slice(0, 200);
}

export class CatalogosModuloCatalogos implements CatalogosParaPedidos {
  constructor(private readonly catalogos: CatalogosServicio) {}

  async codigosParaPedido(
    catalogoId: string,
    codigos: readonly string[],
  ): Promise<{ idVendedor: string; marcaId: string; codigos: CodigoParaPedido[] } | null> {
    const encontrado = await this.catalogos.codigosParaPedido(catalogoId, codigos);
    return encontrado === null
      ? null
      : {
          idVendedor: encontrado.idVendedor,
          marcaId: encontrado.marcaId,
          codigos: this.aCodigos(encontrado.codigos),
        };
  }

  async codigosVigentes(
    catalogoId: string,
    codigos: readonly string[],
  ): Promise<{ catalogoId: string; idVendedor: string; marcaId: string; codigos: CodigoParaPedido[] } | null> {
    const encontrado = await this.catalogos.codigosVigentes(catalogoId, codigos);
    return encontrado === null
      ? null
      : {
          catalogoId: encontrado.catalogoId,
          idVendedor: encontrado.idVendedor,
          marcaId: encontrado.marcaId,
          codigos: this.aCodigos(encontrado.codigos),
        };
  }

  private aCodigos(codigos: CodigosParaPedido['codigos']): CodigoParaPedido[] {
    return codigos.flatMap((c) =>
        c.precio === null
          ? []
          : [
              {
                codigo: c.codigo,
                nombre: nombreConTono(c.nombre, c.descripcion),
                precio: Dinero.desdeTexto(c.precio),
                regalo: regaloDe(c.descripcion),
                combinacion: c.combinacion,
                dosPorUno: c.advertencias.includes('OFERTA_DOS_POR_UNO'),
                pagina: c.pagina,
              },
            ],
    );
  }
}

export class InventarioModuloInventario implements InventarioParaPedidos {
  constructor(private readonly inventario: InventarioServicio) {}

  reservar(datos: MovimientoReserva): Promise<number> {
    return this.inventario.reservar(datos);
  }

  liberar(datos: MovimientoReserva): Promise<void> {
    return this.inventario.liberar(datos);
  }
}

/** D-195: costo del delivery y ciudad de «Mi negocio». */
export class TiendaModuloUsuarios implements TiendaParaPedidos {
  constructor(private readonly perfil: Pick<ObtenerPerfilVendedorCasoUso, 'ejecutar'>) {}

  async delivery(idVendedor: string): Promise<{ costo: Dinero; ciudad: string | null }> {
    const { costoDelivery, ciudad } = await this.perfil.ejecutar(idVendedor);
    return { costo: Dinero.desdeTexto(costoDelivery), ciudad };
  }
}

export class UsuariosModuloUsuarios implements UsuariosParaPedidos {
  constructor(private readonly resumenes: ConsultarResumenesUsuariosCasoUso) {}

  async nombres(ids: readonly string[]): Promise<Map<string, string>> {
    return new Map((await this.resumenes.ejecutar(ids)).map((u) => [u.id, u.nombre]));
  }

  telefono(id: string): Promise<string | null> {
    return this.resumenes.telefono(id);
  }
}
