import { errorDeCampo } from '../../../../compartido/dominio/error-campo.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import { type CodigoCatalogo, zonaEnTexto } from '../../dominio/codigo-catalogo.js';
import {
  CatalogoNoEncontradoError,
  CodigoNoEncontradoError,
} from '../../dominio/errores-catalogo.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import type { CodigoCatalogoRepositorio } from '../puertos/codigo-catalogo.repositorio.js';

/** Un botón agrupa los tonos de un producto: se ajustan juntos, hasta este máximo. */
export const MAXIMO_CAMBIOS_ZONA = 50;

export const MENSAJE_CAMBIOS_ZONA_INVALIDOS = `Envía de 1 a ${MAXIMO_CAMBIOS_ZONA} cambios { idCodigo, zona }, sin repetir códigos.`;

const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CambioZona {
  idCodigo: string;
  /** `{ x, y, ancho, alto }` en % de la página, o `null` para quitar el botón. */
  zona: unknown;
}

/** Forma de la lista (la zona la valida el dominio en `conZona`). */
export function validarCambiosZona(entrada: unknown): CambioZona[] {
  if (!Array.isArray(entrada) || entrada.length === 0 || entrada.length > MAXIMO_CAMBIOS_ZONA) {
    throw errorDeCampo('cambios', MENSAJE_CAMBIOS_ZONA_INVALIDOS);
  }
  const vistos = new Set<string>();
  return entrada.map((cambio: unknown) => {
    const c = (typeof cambio === 'object' && cambio !== null ? cambio : {}) as Record<string, unknown>;
    const id = c['idCodigo'];
    if (typeof id !== 'string' || !PATRON_UUID.test(id) || vistos.has(id.toLowerCase()) || !('zona' in c)) {
      throw errorDeCampo('cambios', MENSAJE_CAMBIOS_ZONA_INVALIDOS);
    }
    vistos.add(id.toLowerCase());
    return { idCodigo: id, zona: c['zona'] };
  });
}

export interface DatosAjustarZonas {
  idVendedor: string;
  idCatalogo: string;
  cambios: unknown;
}

/**
 * D-119, parte F: el Vendedor mueve o quita botones «Pedir» de la revista (`PATCH
 * /catalogos/{id}/zonas`). Todo o nada, solo en sus catálogos (D-60). No marca los códigos como
 * corregidos. Registra un `CODIGO_CATALOGO_CORREGIDO` con `ajuste: 'ZONA'` (decisión de Jhon:
 * se reusa la acción, sin migración).
 */
export class AjustarZonasCatalogoCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly codigos: CodigoCatalogoRepositorio,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
  ) {}

  async ejecutar(datos: DatosAjustarZonas): Promise<CodigoCatalogo[]> {
    const cambios = validarCambiosZona(datos.cambios);
    const catalogo = await this.catalogos.buscarPorId(datos.idCatalogo);
    if (catalogo === null || !catalogo.perteneceA(datos.idVendedor)) {
      throw new CatalogoNoEncontradoError();
    }
    return this.unidadTrabajo.ejecutar(async () => {
      const antes: CodigoCatalogo[] = [];
      const despues: CodigoCatalogo[] = [];
      for (const cambio of cambios) {
        const actual = await this.codigos.buscarPorId(catalogo.id, cambio.idCodigo);
        if (actual === null) {
          throw new CodigoNoEncontradoError();
        }
        antes.push(actual);
        despues.push(actual.conZona(cambio.zona));
      }
      for (const codigo of despues) {
        await this.codigos.actualizar(codigo);
      }
      await this.auditoria.registrar({
        accion: 'CODIGO_CATALOGO_CORREGIDO',
        idUsuario: datos.idVendedor,
        entidad: 'CATALOGO',
        idEntidad: catalogo.id,
        detalle: {
          ajuste: 'ZONA',
          codigos: antes.map((c) => c.codigo),
          zonasAnteriores: antes.map((c) => zonaEnTexto(c.zona)),
          zonasNuevas: despues.map((c) => zonaEnTexto(c.zona)),
        },
      });
      return despues;
    });
  }
}
