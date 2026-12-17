import type { ActorAutenticado } from '../../../usuarios/index.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import type { CodigoCatalogoRepositorio } from '../puertos/codigo-catalogo.repositorio.js';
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
 * Cada catálogo trae el conteo de su índice de códigos (D-91).
 */
export class ListarCatalogosCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly marcas: DirectorioMarcasCatalogos,
    private readonly codigos: CodigoCatalogoRepositorio,
  ) {}

  async ejecutar(actor: ActorAutenticado): Promise<VistaCatalogo[]> {
    const vistas =
      actor.rol === 'VENDEDOR'
        ? await componerVistas(await this.catalogos.listarPorVendedor(actor.id), this.marcas)
        : await componerVistas(
            await this.catalogos.listarVigentes(),
            this.marcas,
            (catalogo, marca) => catalogo.visibleParaCliente(marca.activa),
          );
    if (vistas.length === 0) {
      return vistas;
    }
    const conteos = await this.codigos.contar(vistas.map((v) => v.catalogo.id));
    return vistas.map((v) => ({ ...v, conteo: conteos.get(v.catalogo.id) ?? null }));
  }
}
