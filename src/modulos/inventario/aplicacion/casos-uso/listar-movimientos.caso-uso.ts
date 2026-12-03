import type {
  Pagina,
  Paginacion,
} from '../../../../compartido/dominio/paginacion.js';
import { ProductoNoEncontradoError } from '../../dominio/errores-inventario.js';
import type { Movimiento } from '../../dominio/existencia.js';
import type {
  CatalogoProductos,
  DirectorioUsuariosInventario,
} from '../puertos/directorios.puerto.js';
import type { ExistenciaRepositorio } from '../puertos/existencia.repositorio.js';

export interface DatosListarMovimientos {
  idVendedor: string;
  idProducto: string;
  paginacion: Paginacion;
}

/** Un movimiento con el nombre de quien ajustó (CA-08). */
export interface VistaMovimiento {
  movimiento: Movimiento;
  usuario: { id: string; nombre: string };
}

/** Nombre que se muestra si el usuario ya no existe. */
export const NOMBRE_USUARIO_DESCONOCIDO = 'Usuario eliminado';

/**
 * Historial de movimientos de un producto del Vendedor (RF-INV-05, CA-08;
 * `GET /inventario/{idProducto}/movimientos`), del más reciente al más
 * antiguo. Un producto inexistente, eliminado o de otro Vendedor: 404.
 */
export class ListarMovimientosCasoUso {
  constructor(
    private readonly existencias: ExistenciaRepositorio,
    private readonly productos: CatalogoProductos,
    private readonly usuarios: DirectorioUsuariosInventario,
  ) {}

  async ejecutar(
    datos: DatosListarMovimientos,
  ): Promise<Pagina<VistaMovimiento>> {
    const idProducto = datos.idProducto.toLowerCase();
    const producto = await this.productos.buscarDelVendedor(
      idProducto,
      datos.idVendedor,
    );
    if (producto === null) {
      throw new ProductoNoEncontradoError();
    }
    const pagina = await this.existencias.listarMovimientos(
      idProducto,
      datos.paginacion,
    );
    const nombres = await this.usuarios.nombres(
      pagina.elementos.map((movimiento) => movimiento.idUsuario),
    );
    return {
      ...pagina,
      elementos: pagina.elementos.map((movimiento) => ({
        movimiento,
        usuario: {
          id: movimiento.idUsuario,
          nombre:
            nombres.get(movimiento.idUsuario) ?? NOMBRE_USUARIO_DESCONOCIDO,
        },
      })),
    };
  }
}
