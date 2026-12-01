import {
  ContenidoDemasiadoGrandeError,
  ContenidoNoAdmitidoError,
  ErrorDominio,
} from '../../../compartido/dominio/errores.js';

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
