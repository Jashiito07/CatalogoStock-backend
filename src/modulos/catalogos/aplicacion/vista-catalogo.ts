import type { MarcaPublica } from '../../marcas/index.js';
import type { Catalogo, CatalogoPublico } from '../dominio/catalogo.js';
import type { ConteoCodigos } from './puertos/codigo-catalogo.repositorio.js';
import type { DirectorioMarcasCatalogos } from './puertos/directorio-marcas.puerto.js';

/** Un catálogo con su marca, para armar la respuesta del contrato. */
export interface VistaCatalogo {
  catalogo: CatalogoPublico;
  marca: MarcaPublica;
  /** Códigos del índice (D-91); `null` si todavía no hay índice. */
  conteo?: ConteoCodigos | null;
}

/**
 * Orden del contrato: por marca (`orden` y nombre) y después por `creadoEn`
 * descendente (el id desempata).
 */
function compararVistas(a: VistaCatalogo, b: VistaCatalogo): number {
  return (
    a.marca.orden - b.marca.orden ||
    a.marca.nombre.localeCompare(b.marca.nombre, 'es') ||
    a.marca.id.localeCompare(b.marca.id) ||
    b.catalogo.creadoEn.getTime() - a.catalogo.creadoEn.getTime() ||
    a.catalogo.id.localeCompare(b.catalogo.id)
  );
}

/**
 * Une cada catálogo con su marca y los ordena. `filtrar` decide, con la marca
 * ya resuelta, qué catálogos se incluyen (el Cliente solo ve marcas activas).
 */
export async function componerVistas(
  catalogos: readonly Catalogo[],
  marcas: DirectorioMarcasCatalogos,
  filtrar: (catalogo: Catalogo, marca: MarcaPublica) => boolean = () => true,
): Promise<VistaCatalogo[]> {
  if (catalogos.length === 0) {
    return [];
  }
  const ids = [...new Set(catalogos.map((c) => c.marcaId))];
  const porId = new Map(
    (await marcas.buscarPorIds(ids)).map((marca) => [marca.id, marca]),
  );
  const vistas: VistaCatalogo[] = [];
  for (const catalogo of catalogos) {
    const marca = porId.get(catalogo.marcaId);
    if (marca !== undefined && filtrar(catalogo, marca)) {
      vistas.push({ catalogo: catalogo.aPublico(), marca });
    }
  }
  return vistas.toSorted(compararVistas);
}
