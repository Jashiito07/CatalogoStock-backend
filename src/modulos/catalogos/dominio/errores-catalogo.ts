import {
  ContenidoDemasiadoGrandeError,
  ContenidoNoAdmitidoError,
  ErrorDominio,
  ReglaNegocioError,
} from '../../../compartido/dominio/errores.js';

/**
 * El PDF no se pudo leer: cifrado, dañado, sin texto, demasiadas páginas o fuera de tiempo
 * (D-91). La lectura es en segundo plano: el catálogo queda con la lectura «FALLIDA».
 */
export class PdfIlegibleError extends ReglaNegocioError {
  constructor(mensaje: string) {
    super('PDF_ILEGIBLE', mensaje);
  }
}

/**
 * El catálogo no existe, no es del Vendedor, el Cliente no puede verlo o falta
 * su archivo (404 `CATALOGO_NO_ENCONTRADO`, contrato de catálogos, D-65).
 */
export class CatalogoNoEncontradoError extends ErrorDominio {
  readonly categoria = 'NO_ENCONTRADO';

  constructor() {
    super('CATALOGO_NO_ENCONTRADO', 'El catálogo no existe.');
  }
}

/**
 * El código no está en el catálogo vigente de la marca, todavía no tiene precio o la
 * marca no tiene catálogo con códigos leídos (404 `CODIGO_NO_ENCONTRADO`, D-91).
 */
export class CodigoNoEncontradoError extends ErrorDominio {
  readonly categoria = 'NO_ENCONTRADO';

  constructor() {
    super('CODIGO_NO_ENCONTRADO', 'El código no está en el catálogo de la marca.');
  }
}

/** La marca indicada no existe (404 `MARCA_NO_ENCONTRADA`, contrato de catálogos). */
export class MarcaNoEncontradaError extends ErrorDominio {
  readonly categoria = 'NO_ENCONTRADO';

  constructor() {
    super('MARCA_NO_ENCONTRADA', 'La marca no existe.');
  }
}

/** El PDF supera los 60 MB (413 `ARCHIVO_DEMASIADO_GRANDE`, D-65). */
export class ArchivoDemasiadoGrandeError extends ContenidoDemasiadoGrandeError {
  constructor() {
    super('ARCHIVO_DEMASIADO_GRANDE', 'El PDF no puede superar los 60 MB.');
  }
}

/** El contenido real no empieza por `%PDF-` (415 `TIPO_NO_ADMITIDO`, D-65). */
export class TipoNoAdmitidoError extends ContenidoNoAdmitidoError {
  constructor() {
    super('TIPO_NO_ADMITIDO', 'El archivo debe ser un PDF.');
  }
}
