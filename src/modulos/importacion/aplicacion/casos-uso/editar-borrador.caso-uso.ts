import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import { validarMarcaId } from '../../../productos/validaciones.js';
import type { BorradorPublico, CambiosBorrador } from '../../dominio/borrador.js';
import {
  BorradorNoEncontradoError,
  MarcaInactivaError,
  MarcaNoEncontradaError,
} from '../../dominio/errores-importacion.js';
import { emparejarBorradores } from '../productos-de-borradores.js';
import type { AlmacenFotosImportacion } from '../puertos/almacen-fotos.puerto.js';
import type { BorradorRepositorio } from '../puertos/borrador.repositorio.js';
import type { DirectorioMarcas } from '../puertos/directorio-marcas.puerto.js';
import type { ProductosExistentes } from '../puertos/productos-existentes.puerto.js';

export interface DatosEditarBorrador {
  /** Vendedor del token: solo edita borradores de sus importaciones (D-60). */
  idVendedor: string;
  idBorrador: string;
  cambios: CambiosBorrador;
}

/**
 * `PATCH /productos/importaciones/borradores/{id}` (RF-PRO-01, RN-11): cambia
 * nombre, descripción, precio, marca o disponibilidad con las mismas
 * validaciones que `POST /productos` (400), recalcula las advertencias y solo
 * actúa sobre un borrador `PENDIENTE` (422 `BORRADOR_NO_EDITABLE`). Una marca
 * nueva debe existir (404) y estar activa (422 `MARCA_INACTIVA`). El borrador
 * se bloquea durante la transacción.
 *
 * D-64: `quitarFoto: true` quita la foto propuesta; su archivo se borra del
 * disco después de confirmar la transacción.
 */
export class EditarBorradorCasoUso {
  constructor(
    private readonly borradores: BorradorRepositorio,
    private readonly marcas: DirectorioMarcas,
    private readonly productos: ProductosExistentes,
    private readonly reloj: Reloj,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly almacenFotos: AlmacenFotosImportacion,
  ) {}

  async ejecutar(datos: DatosEditarBorrador): Promise<BorradorPublico> {
    const { publico, fotoQuitada } = await this.unidadTrabajo.ejecutar(async () => {
      const actual = await this.borradores.bloquearPorId(
        datos.idBorrador,
        datos.idVendedor,
      );
      if (actual === null) {
        throw new BorradorNoEncontradoError();
      }
      const { borrador, campos } = actual.editar(
        datos.cambios,
        this.reloj.ahora(),
      );
      if (campos.includes('marcaId')) {
        const marca = await this.marcas.buscarPorId(
          validarMarcaId(datos.cambios.marcaId),
        );
        if (marca === null) {
          throw new MarcaNoEncontradaError();
        }
        if (!marca.activa) {
          throw new MarcaInactivaError();
        }
      }
      if (campos.length > 0) {
        await this.borradores.guardar(borrador);
      }
      // D-57: al cambiar la marca puede cambiar el producto que se actualizará.
      const emparejados = await emparejarBorradores(
        datos.idVendedor,
        [borrador],
        this.productos,
      );
      const emparejamiento = emparejados.get(borrador.id);
      return {
        publico: borrador.aPublico(
          emparejamiento?.existente ?? null,
          emparejamiento?.ambiguo ?? false,
        ),
        fotoQuitada: campos.includes('foto') ? actual.foto : null,
      };
    });
    if (fotoQuitada !== null) {
      await this.almacenFotos.eliminar(fotoQuitada.nombreArchivo);
    }
    return publico;
  }
}
