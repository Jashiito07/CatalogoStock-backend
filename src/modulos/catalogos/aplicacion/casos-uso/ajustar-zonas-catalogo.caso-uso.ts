import { errorDeCampo } from '../../../../compartido/dominio/error-campo.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import { type CodigoCatalogo, zonaEnTexto } from '../../dominio/codigo-catalogo.js';
import {
  CatalogoNoEncontradoError,
  CodigoNoEncontradoError,
} from '../../dominio/errores-catalogo.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import { type ReplicaCatalogos, SIN_REPLICA } from '../puertos/replica-catalogos.puerto.js';
import type { CodigoCatalogoRepositorio } from '../puertos/codigo-catalogo.repositorio.js';

/** Un botón agrupa los tonos de un producto: se ajustan juntos, hasta este máximo. */
export const MAXIMO_CAMBIOS_ZONA = 50;

export const MENSAJE_CAMBIOS_ZONA_INVALIDOS = `Envía de 1 a ${MAXIMO_CAMBIOS_ZONA} cambios { idCodigo, pagina?, zona?, color?, recorte? } (al menos uno), sin repetir códigos.`;

/** D-169, D-181: la página del cambio no es una donde aparece el código, ni la de enfrente. */
export const MENSAJE_PAGINA_SIN_CODIGO = 'El código no aparece en esa página de la revista ni en la de enfrente.';

const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CambioZona {
  idCodigo: string;
  /** `{ x, y, ancho, alto }` en % de la página, o `null` para quitar el botón; sin la clave, no cambia. */
  zona?: unknown;
  /** REV2 (D-131, D-134): `#rrggbb` o `null`; sin la clave, no cambia. */
  color?: unknown;
  /** REV2 (D-130): recuadro de la foto en %, o `null`; sin la clave, no cambia. */
  recorte?: unknown;
  /**
   * D-169: página donde está el botón que se mueve. Sin la clave (o la principal del código), el
   * cambio es en su página principal; si es otra donde aparece, solo en esa.
   */
  pagina?: number;
}

const CLAVES_CAMBIO = ['zona', 'color', 'recorte'] as const;

/** Forma de la lista (la zona la valida el dominio en `conZona`). */
export function validarCambiosZona(entrada: unknown): CambioZona[] {
  if (!Array.isArray(entrada) || entrada.length === 0 || entrada.length > MAXIMO_CAMBIOS_ZONA) {
    throw errorDeCampo('cambios', MENSAJE_CAMBIOS_ZONA_INVALIDOS);
  }
  const vistos = new Set<string>();
  return entrada.map((cambio: unknown) => {
    const c = (typeof cambio === 'object' && cambio !== null ? cambio : {}) as Record<string, unknown>;
    const id = c['idCodigo'];
    const pagina = c['pagina'];
    if (
      (pagina !== undefined && (typeof pagina !== 'number' || !Number.isSafeInteger(pagina) || pagina < 1)) ||
      typeof id !== 'string' ||
      !PATRON_UUID.test(id) ||
      vistos.has(id.toLowerCase()) ||
      !CLAVES_CAMBIO.some((clave) => clave in c)
    ) {
      throw errorDeCampo('cambios', MENSAJE_CAMBIOS_ZONA_INVALIDOS);
    }
    vistos.add(id.toLowerCase());
    const cambioValido: CambioZona = { idCodigo: id };
    if (typeof pagina === 'number') cambioValido.pagina = pagina;
    for (const clave of CLAVES_CAMBIO) {
      if (clave in c) cambioValido[clave] = c[clave];
    }
    return cambioValido;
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
    private readonly replica: ReplicaCatalogos = SIN_REPLICA,
  ) {}

  async ejecutar(datos: DatosAjustarZonas): Promise<CodigoCatalogo[]> {
    const cambios = validarCambiosZona(datos.cambios);
    const catalogo = await this.catalogos.buscarPorId(datos.idCatalogo);
    if (catalogo === null || !catalogo.perteneceA(datos.idVendedor)) {
      throw new CatalogoNoEncontradoError();
    }
    const ajustados = await this.unidadTrabajo.ejecutar(async () => {
      const antes: CodigoCatalogo[] = [];
      const despues: CodigoCatalogo[] = [];
      for (const cambio of cambios) {
        const actual = await this.codigos.buscarPorId(catalogo.id, cambio.idCodigo);
        if (actual === null) {
          throw new CodigoNoEncontradoError();
        }
        antes.push(actual);
        if (cambio.pagina !== undefined && cambio.pagina !== actual.pagina) {
          // D-169: el botón de otra página donde aparece el código se mueve solo allí y queda fijo.
          // D-181: también en la página de enfrente, si existe en la revista.
          if (!actual.admiteBotonEn(cambio.pagina) || (catalogo.totalPaginas !== null && cambio.pagina > catalogo.totalPaginas)) {
            throw errorDeCampo('cambios', MENSAJE_PAGINA_SIN_CODIGO);
          }
          const enLaPagina = actual.conAjusteEn(cambio.pagina, { zona: cambio.zona, recorte: cambio.recorte });
          despues.push(enLaPagina.conAspecto({ color: cambio.color }));
          continue;
        }
        const conZona = 'zona' in cambio ? actual.conZona(cambio.zona) : actual;
        const ajustado = conZona.conAspecto({ color: cambio.color, recorte: cambio.recorte });
        // D-167: si el Vendedor movió o quitó el botón, queda fijo donde lo dejó.
        despues.push('zona' in cambio || cambio.recorte !== undefined ? ajustado.conBotonFijo() : ajustado);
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
          // D-169: en qué página se movió cada botón.
          paginas: cambios.map((c, i) => String(c.pagina ?? antes[i].pagina)),
          zonasAnteriores: antes.map((c) => zonaEnTexto(c.zona)),
          zonasNuevas: despues.map((c) => zonaEnTexto(c.zona)),
          // REV2: color del tono y recorte de la foto (D-130, D-131).
          colores: despues.map((c) => c.color ?? 'sin color'),
          recortes: despues.map((c) => zonaEnTexto(c.recorte)),
        },
      });
      return despues;
    });
    // D-174: ya guardado, se lleva a producción en segundo plano.
    this.replica.programar(catalogo.id, ajustados.map((c) => c.id));
    return ajustados;
  }
}
