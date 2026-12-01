import { PREFIJO_API } from '../../../../configuracion/aplicacion-http.js';
import type { VistaCatalogo } from '../../aplicacion/vista-catalogo.js';
import type { EstadoCatalogo } from '../../dominio/catalogo.js';

/** Ruta de los catálogos (sin el servidor ni rutas de disco). */
export const RUTA_CATALOGOS = `/${PREFIJO_API}/catalogos`;

/** Catalogo del contrato de catálogos («Modelo → Catalogo», D-65). */
export interface RespuestaCatalogo {
  id: string;
  nombre: string;
  marca: {
    id: string;
    nombre: string;
    color: string;
    textoSobreColor: string;
  };
  tamanioBytes: number;
  estado: EstadoCatalogo;
  /** `/api/v1/catalogos/<id>/archivo` (requiere sesión). */
  urlArchivo: string;
  creadoEn: string;
  archivadoEn: string | null;
}

export interface RespuestaListaCatalogos {
  elementos: RespuestaCatalogo[];
}

export function aRespuestaCatalogo(vista: VistaCatalogo): RespuestaCatalogo {
  const { catalogo, marca } = vista;
  return {
    id: catalogo.id,
    nombre: catalogo.nombre,
    marca: {
      id: marca.id,
      nombre: marca.nombre,
      color: marca.color,
      textoSobreColor: marca.textoSobreColor,
    },
    tamanioBytes: catalogo.tamanioBytes,
    estado: catalogo.estado,
    urlArchivo: `${RUTA_CATALOGOS}/${catalogo.id}/archivo`,
    creadoEn: catalogo.creadoEn.toISOString(),
    archivadoEn: catalogo.archivadoEn?.toISOString() ?? null,
  };
}
