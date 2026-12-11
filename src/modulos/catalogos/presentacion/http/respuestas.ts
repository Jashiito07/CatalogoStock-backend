import { PREFIJO_API } from '../../../../configuracion/aplicacion-http.js';
import type { CodigoEncontrado } from '../../aplicacion/casos-uso/buscar-codigo-catalogo.caso-uso.js';
import type { IndiceCatalogo } from '../../aplicacion/casos-uso/listar-codigos-catalogo.caso-uso.js';
import type { VistaCatalogo } from '../../aplicacion/vista-catalogo.js';
import type { EstadoCatalogo, EstadoLectura } from '../../dominio/catalogo.js';
import type { CodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import type { ZonaPagina } from '../../dominio/lectura/texto-pagina.js';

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
  /** Lectura del PDF para el pedido por encargo (D-91). */
  lectura: {
    estado: EstadoLectura;
    codigos: number;
    sinPrecio: number;
  };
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
    lectura: {
      estado: catalogo.estadoLectura,
      codigos: vista.conteo?.codigos ?? 0,
      sinPrecio: vista.conteo?.sinPrecio ?? 0,
    },
    urlArchivo: `${RUTA_CATALOGOS}/${catalogo.id}/archivo`,
    creadoEn: catalogo.creadoEn.toISOString(),
    archivadoEn: catalogo.archivadoEn?.toISOString() ?? null,
  };
}

/** Código del índice para el Cliente (D-91): lo justo para pedirlo por encargo. */
export interface RespuestaCodigoCliente {
  id: string;
  codigo: string;
  nombre: string;
  /** Precio que se cobra (el de oferta si hay, D-93). */
  precio: string;
  /** Precio normal, solo como referencia tachada; `null` si no hay oferta. */
  precioNormal: string | null;
  pagina: number;
  /** D-109: oferta «2 X 1» del catálogo; el precio es por unidad y se combinan sus códigos. */
  dosPorUno: boolean;
  /**
   * D-111: parte de un SET de combinación. Se pide junto con un código de la otra parte del
   * mismo `grupo`; los dos van en una sola línea al `precio` del SET.
   */
  combinacion: { grupo: string; parte: 1 | 2 } | null;
  /** D-119: dónde está impreso en la página, en % (`null` si no se obtuvo). */
  zona: ZonaPagina | null;
}

/** Código del índice para el Vendedor: además, lo que necesita para revisarlo. */
export interface RespuestaCodigoVendedor {
  id: string;
  codigo: string;
  nombre: string;
  precio: string | null;
  precioNormal: string | null;
  pagina: number;
  advertencias: string[];
  corregido: boolean;
  combinacion: { grupo: string; parte: 1 | 2 } | null;
  zona: ZonaPagina | null;
}

export interface RespuestaIndiceCodigos {
  catalogo: { id: string; marcaId: string; estadoLectura: EstadoLectura };
  elementos: (RespuestaCodigoCliente | RespuestaCodigoVendedor)[];
}

export interface RespuestaCodigoEncontrado extends RespuestaCodigoCliente {
  catalogo: { id: string; nombre: string; marcaId: string };
}

function aCodigoCliente(codigo: CodigoCatalogo): RespuestaCodigoCliente {
  return {
    id: codigo.id,
    codigo: codigo.codigo,
    nombre: codigo.nombre,
    // Solo llegan aquí códigos pedibles (con precio).
    precio: codigo.precio ?? '',
    precioNormal: codigo.precioNormal,
    pagina: codigo.pagina,
    dosPorUno: codigo.advertencias.includes('OFERTA_DOS_POR_UNO'),
    combinacion: codigo.combinacion,
    zona: codigo.zona,
  };
}

export function aCodigoVendedor(codigo: CodigoCatalogo): RespuestaCodigoVendedor {
  return {
    id: codigo.id,
    codigo: codigo.codigo,
    nombre: codigo.nombre,
    precio: codigo.precio,
    precioNormal: codigo.precioNormal,
    pagina: codigo.pagina,
    advertencias: codigo.advertencias,
    corregido: codigo.corregido,
    combinacion: codigo.combinacion,
    zona: codigo.zona,
  };
}

export function aRespuestaIndice(
  indice: IndiceCatalogo,
  paraVendedor: boolean,
): RespuestaIndiceCodigos {
  return {
    catalogo: {
      id: indice.catalogo.id,
      marcaId: indice.catalogo.marcaId,
      estadoLectura: indice.catalogo.estadoLectura,
    },
    elementos: indice.codigos.map((codigo) =>
      paraVendedor ? aCodigoVendedor(codigo) : aCodigoCliente(codigo),
    ),
  };
}

export function aRespuestaCodigoEncontrado(
  encontrado: CodigoEncontrado,
): RespuestaCodigoEncontrado {
  return {
    ...aCodigoCliente(encontrado.codigo),
    catalogo: {
      id: encontrado.catalogo.id,
      nombre: encontrado.catalogo.nombre,
      marcaId: encontrado.catalogo.marcaId,
    },
  };
}
