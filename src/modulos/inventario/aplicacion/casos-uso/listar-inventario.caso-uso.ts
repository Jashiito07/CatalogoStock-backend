import {
  desplazamiento,
  type Pagina,
  type Paginacion,
} from '../../../../compartido/dominio/paginacion.js';
import {
  estadoInventario,
  type EstadoInventario,
} from '../../dominio/existencia.js';
import type {
  CatalogoProductos,
  DirectorioMarcasInventario,
} from '../puertos/directorios.puerto.js';
import type { ExistenciaRepositorio } from '../puertos/existencia.repositorio.js';
import {
  marcaDe,
  marcasDe,
  type VistaExistencia,
} from '../vista-existencia.js';

export interface DatosListarInventario {
  idVendedor: string;
  marcaId?: string;
  /** Clave ya normalizada con `validarBusqueda`. */
  clave?: string;
  estado?: EstadoInventario;
  paginacion: Paginacion;
}

/** Cuántos productos hay en cada estado (insignias del panel). */
export interface ResumenInventario {
  sinRegistrar: number;
  disponibles: number;
  agotados: number;
  pendientes: number;
}

export interface ResultadoListarInventario {
  pagina: Pagina<VistaExistencia>;
  resumen: ResumenInventario;
}

/**
 * Lista el inventario del Vendedor (RF-INV-01, RF-INV-03; `GET /inventario`).
 * Cruza en memoria los productos del Vendedor (servicio de `productos`) con
 * sus existencias: son a lo sumo unos cientos. El resumen cuenta los
 * productos de la búsqueda y la marca, antes de filtrar por estado. Orden:
 * marca y luego nombre.
 */
export class ListarInventarioCasoUso {
  constructor(
    private readonly existencias: ExistenciaRepositorio,
    private readonly productos: CatalogoProductos,
    private readonly marcas: DirectorioMarcasInventario,
  ) {}

  async ejecutar(
    datos: DatosListarInventario,
  ): Promise<ResultadoListarInventario> {
    const productos = await this.productos.listarDelVendedor(datos.idVendedor, {
      marcaId: datos.marcaId?.toLowerCase(),
      clave: datos.clave,
    });
    const existencias = new Map(
      (
        await this.existencias.buscarPorProductos(
          productos.map((producto) => producto.id),
        )
      ).map((existencia) => [existencia.idProducto, existencia]),
    );
    const marcas = await marcasDe(productos, this.marcas);

    const resumen: ResumenInventario = {
      sinRegistrar: 0,
      disponibles: 0,
      agotados: 0,
      pendientes: 0,
    };
    const vistas: VistaExistencia[] = [];
    for (const producto of productos) {
      const existencia = existencias.get(producto.id) ?? null;
      const estado = estadoInventario(existencia);
      contar(resumen, estado);
      if (datos.estado === undefined || datos.estado === estado) {
        vistas.push({
          producto,
          marca: marcaDe(producto, marcas),
          existencia,
        });
      }
    }
    // `productos` ya viene por nombre: un orden estable por marca lo conserva.
    const ordenadas = vistas.toSorted((a, b) =>
      a.marca.nombre.localeCompare(b.marca.nombre, 'es'),
    );

    const inicio = desplazamiento(datos.paginacion);
    return {
      pagina: {
        elementos: ordenadas.slice(inicio, inicio + datos.paginacion.tamanio),
        pagina: datos.paginacion.pagina,
        tamanio: datos.paginacion.tamanio,
        total: ordenadas.length,
      },
      resumen,
    };
  }
}

function contar(resumen: ResumenInventario, estado: EstadoInventario): void {
  switch (estado) {
    case 'SIN_REGISTRAR':
      resumen.sinRegistrar += 1;
      break;
    case 'DISPONIBLE':
      resumen.disponibles += 1;
      break;
    case 'AGOTADO':
      resumen.agotados += 1;
      break;
    case 'PENDIENTE_REPOSICION':
      resumen.pendientes += 1;
      break;
  }
}
