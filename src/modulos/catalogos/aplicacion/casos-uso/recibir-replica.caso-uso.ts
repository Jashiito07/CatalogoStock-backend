import { isDeepStrictEqual } from 'node:util';
import { errorDeCampo } from '../../../../compartido/dominio/error-campo.js';
import { ConflictoError } from '../../../../compartido/dominio/errores.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import {
  type AjusteReplica,
  type CodigoCatalogo,
  esIdFoto,
  validarCodigoCatalogo,
  validarColor,
  validarDescripcionCodigo,
  validarNombreCodigo,
  validarPrecioCodigo,
  validarZona,
} from '../../dominio/codigo-catalogo.js';
import { CatalogoNoEncontradoError } from '../../dominio/errores-catalogo.js';
import type { ZonaPagina } from '../../dominio/lectura/texto-pagina.js';
import type { CatalogoRepositorio } from '../puertos/catalogo.repositorio.js';
import type { CodigoCatalogoRepositorio } from '../puertos/codigo-catalogo.repositorio.js';

/** Códigos por envío (el cuerpo queda muy por debajo del límite de la API). */
export const MAXIMO_AJUSTES_REPLICA = 50;
export const MENSAJE_REPLICA_INVALIDA = `Envía el tamaño del PDF y de 1 a ${MAXIMO_AJUSTES_REPLICA} ajustes, sin repetir códigos.`;

export interface Replica {
  /** Identifica el mismo PDF en los dos entornos (sus ids y nombres son distintos). */
  tamanioBytes: number;
  ajustes: AjusteReplica[];
}

const objeto = (valor: unknown): Record<string, unknown> => {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    throw errorDeCampo('ajustes', MENSAJE_REPLICA_INVALIDA);
  }
  return valor as Record<string, unknown>;
};
const paginaDe = (valor: unknown): number => {
  if (typeof valor !== 'number' || !Number.isSafeInteger(valor) || valor < 1) {
    throw errorDeCampo('ajustes', MENSAJE_REPLICA_INVALIDA);
  }
  return valor;
};
const zonaDe = (valor: unknown): ZonaPagina | null => (valor === null ? null : validarZona(valor));

function ajusteDe(entrada: unknown): AjusteReplica {
  const a = objeto(entrada);
  if (!Array.isArray(a['otras']) || a['otras'].length > 100) throw errorDeCampo('ajustes', MENSAJE_REPLICA_INVALIDA);
  const ajuste: AjusteReplica = {
    codigo: validarCodigoCatalogo(a['codigo']),
    pagina: paginaDe(a['pagina']),
    color: a['color'] === null ? null : validarColor(a['color']),
    muestra: zonaDe(a['muestra']),
    otras: a['otras'].map((o: unknown) => {
      const u = objeto(o);
      return { pagina: paginaDe(u['pagina']), zona: zonaDe(u['zona']), recorte: zonaDe(u['recorte']) };
    }),
  };
  if (a['boton'] !== undefined) {
    const b = objeto(a['boton']);
    ajuste.boton = { zona: zonaDe(b['zona']), recorte: zonaDe(b['recorte']) };
  }
  if (a['datos'] !== undefined) {
    const d = objeto(a['datos']);
    ajuste.datos = {
      nombre: validarNombreCodigo(d['nombre']),
      descripcion: validarDescripcionCodigo(d['descripcion']),
      precio: d['precio'] === null ? null : validarPrecioCodigo(d['precio']),
      precioNormal: d['precioNormal'] === null ? null : validarPrecioCodigo(d['precioNormal'], 'precioNormal'),
    };
  }
  if (a['foto'] !== undefined) {
    if (!esIdFoto(a['foto'])) throw errorDeCampo('ajustes', MENSAJE_REPLICA_INVALIDA);
    ajuste.foto = a['foto'];
  }
  return ajuste;
}

/** Nada se da por bueno aunque venga de Pruebas: cada campo pasa por las mismas reglas que el panel. */
export function validarReplica(entrada: unknown): Replica {
  const cuerpo = objeto(entrada);
  const { tamanioBytes, ajustes } = cuerpo;
  if (
    typeof tamanioBytes !== 'number' ||
    !Number.isSafeInteger(tamanioBytes) ||
    tamanioBytes < 1 ||
    !Array.isArray(ajustes) ||
    ajustes.length === 0 ||
    ajustes.length > MAXIMO_AJUSTES_REPLICA
  ) {
    throw errorDeCampo('ajustes', MENSAJE_REPLICA_INVALIDA);
  }
  const validos = ajustes.map(ajusteDe);
  if (new Set(validos.map((a) => a.codigo)).size !== validos.length) {
    throw errorDeCampo('ajustes', MENSAJE_REPLICA_INVALIDA);
  }
  return { tamanioBytes, ajustes: validos };
}

export interface ResultadoReplica {
  cambiados: number;
  /** Códigos que este catálogo no tiene (se leyó con otra versión del lector). */
  noEncontrados: string[];
  /** D-187: códigos cuya foto todavía no está aquí; Pruebas las envía a `replica/foto`. */
  sinFoto: string[];
}

/**
 * D-174: producción recibe los ajustes de la revista hechos en Pruebas. El catálogo es el VIGENTE con
 * el mismo PDF. Mientras se lee o se dibujan sus páginas responde 409 para que Pruebas lo reintente:
 * si no, la lectura podría pisar el ajuste. Repetir un envío no cambia nada.
 */
export class RecibirReplicaCasoUso {
  constructor(
    private readonly catalogos: CatalogoRepositorio,
    private readonly codigos: CodigoCatalogoRepositorio,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
  ) {}

  async ejecutar(entrada: unknown): Promise<ResultadoReplica> {
    const { tamanioBytes, ajustes } = validarReplica(entrada);
    const catalogo = (await this.catalogos.listarVigentes()).find((c) => c.tamanioBytes === tamanioBytes);
    if (catalogo === undefined) throw new CatalogoNoEncontradoError();
    if (catalogo.estadoLectura !== 'LISTA' || catalogo.estadoPaginas !== 'LISTA') {
      throw new ConflictoError('CATALOGO_OCUPADO', 'El catálogo se está leyendo; inténtalo en unos minutos.');
    }
    return this.unidadTrabajo.ejecutar(async () => {
      const cambiados: CodigoCatalogo[] = [];
      const noEncontrados: string[] = [];
      const sinFoto: string[] = [];
      for (const ajuste of ajustes) {
        const actual = await this.codigos.buscarPorCodigo(catalogo.id, ajuste.codigo);
        if (actual === null) {
          noEncontrados.push(ajuste.codigo);
          continue;
        }
        if (ajuste.foto !== undefined && ajuste.foto !== actual.foto) sinFoto.push(ajuste.codigo);
        const nuevo = actual.conReplica(ajuste);
        // No importa el orden de las claves: la base (jsonb) las devuelve en otro.
        if (isDeepStrictEqual(nuevo.aPublico(), actual.aPublico())) continue;
        await this.codigos.actualizar(nuevo);
        cambiados.push(nuevo);
      }
      if (cambiados.length > 0) {
        await this.auditoria.registrar({
          accion: 'CODIGO_CATALOGO_CORREGIDO',
          idUsuario: catalogo.idVendedor,
          entidad: 'CATALOGO',
          idEntidad: catalogo.id,
          detalle: { ajuste: 'DESDE_PRUEBAS', codigos: cambiados.map((c) => c.codigo) },
        });
      }
      return { cambiados: cambiados.length, noEncontrados, sinFoto };
    });
  }
}
