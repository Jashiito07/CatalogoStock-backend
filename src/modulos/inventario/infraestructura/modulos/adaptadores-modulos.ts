import type { MarcaPublica, MarcasServicio } from '../../../marcas/index.js';
import type {
  ProductoPublico,
  ProductosServicio,
} from '../../../productos/index.js';
import type { ConsultarResumenesUsuariosCasoUso } from '../../../usuarios/index.js';
import type {
  CatalogoProductos,
  DirectorioMarcasInventario,
  DirectorioUsuariosInventario,
  ProductoInventario,
} from '../../aplicacion/puertos/directorios.puerto.js';
import type { DisponibilidadCalculada } from '../../dominio/existencia.js';

function aInventario(producto: ProductoPublico): ProductoInventario {
  return {
    id: producto.id,
    codigo: producto.codigo,
    nombre: producto.nombre,
    marcaId: producto.marcaId,
    disponibilidad: producto.disponibilidad,
    disponibilidadAutomatica: producto.disponibilidadAutomatica,
  };
}

/** Adaptador de CatalogoProductos con el servicio público de `productos`. */
export class CatalogoProductosModuloProductos implements CatalogoProductos {
  constructor(private readonly productos: ProductosServicio) {}

  async bloquearDelVendedor(
    idProducto: string,
    idVendedor: string,
  ): Promise<ProductoInventario | null> {
    const producto = await this.productos.bloquearDelVendedor(
      idProducto,
      idVendedor,
    );
    return producto === null ? null : aInventario(producto);
  }

  async buscarDelVendedor(
    idProducto: string,
    idVendedor: string,
  ): Promise<ProductoInventario | null> {
    const producto = await this.productos.buscarPorId(idProducto);
    return producto === null || producto.idVendedor !== idVendedor
      ? null
      : aInventario(producto);
  }

  async listarDelVendedor(
    idVendedor: string,
    filtro: { marcaId?: string; clave?: string },
  ): Promise<ProductoInventario[]> {
    const productos = await this.productos.listarDelVendedor(
      idVendedor,
      filtro,
    );
    return productos.map(aInventario);
  }

  async buscarPorIds(ids: readonly string[]): Promise<ProductoInventario[]> {
    const productos = await this.productos.buscarPorIds(ids);
    return productos.map(aInventario);
  }

  async fijarDisponibilidad(
    idProducto: string,
    disponibilidad: DisponibilidadCalculada,
    ahora: Date,
  ): Promise<ProductoInventario | null> {
    const producto = await this.productos.fijarDisponibilidadAutomatica(
      idProducto,
      disponibilidad,
      ahora,
    );
    return producto === null ? null : aInventario(producto);
  }
}

/** Adaptador de DirectorioMarcasInventario con el servicio público de `marcas`. */
export class DirectorioMarcasModuloMarcas implements DirectorioMarcasInventario {
  constructor(private readonly marcas: MarcasServicio) {}

  buscarPorIds(ids: readonly string[]): Promise<MarcaPublica[]> {
    return this.marcas.buscarPorIds(ids);
  }
}

/** Adaptador de DirectorioUsuariosInventario con el servicio público de `usuarios`. */
export class DirectorioUsuariosModuloUsuarios implements DirectorioUsuariosInventario {
  constructor(private readonly resumenes: ConsultarResumenesUsuariosCasoUso) {}

  async nombres(ids: readonly string[]): Promise<Map<string, string>> {
    const encontrados = await this.resumenes.ejecutar(ids);
    return new Map(encontrados.map((usuario) => [usuario.id, usuario.nombre]));
  }
}
