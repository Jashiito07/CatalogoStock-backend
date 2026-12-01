import type { ActorAutenticado } from '../../../usuarios/index.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import type { DirectorioMarcasCatalogos } from '../puertos/directorio-marcas.puerto.js';
import { componerVistas, type VistaCatalogo } from '../vista-catalogo.js';

/**
 * Lista los catálogos (RF-CAT-01, D-65; contrato de catálogos, `GET
 * /catalogos`), sin paginación porque son pocos.
 *
 * - Cliente: solo los VIGENTE de marcas activas.
 * - Vendedor: todos los suyos, VIGENTE y ARCHIVADO (D-60: nunca los de otro).
 *
 * Orden: por marca (`orden` y nombre) y después por `creadoEn` descendente.
 */
export class ListarCatalogosCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly marcas: DirectorioMarcasCatalogos,
  ) {}

  async ejecutar(actor: ActorAutenticado): Promise<VistaCatalogo[]> {
    if (actor.rol === 'VENDEDOR') {
      return componerVistas(
        await this.catalogos.listarPorVendedor(actor.id),
        this.marcas,
      );
    }
    return componerVistas(
      await this.catalogos.listarVigentes(),
      this.marcas,
      (catalogo, marca) => catalogo.visibleParaCliente(marca.activa),
    );
  }
}
