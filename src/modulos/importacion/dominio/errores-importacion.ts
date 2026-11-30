import {
  ConflictoError,
  ContenidoDemasiadoGrandeError,
  ContenidoNoAdmitidoError,
  ErrorDominio,
  NoEncontradoError,
  ReglaNegocioError,
} from '../../../compartido/dominio/errores.js';

/** La importación no existe (404 `NO_ENCONTRADO`). */
export class ImportacionNoEncontradaError extends NoEncontradoError {
  constructor() {
    super('La importación no existe.');
  }
}

/** El borrador no existe (404 `NO_ENCONTRADO`). */
export class BorradorNoEncontradoError extends NoEncontradoError {
  constructor() {
    super('El borrador no existe.');
  }
}

/** La marca indicada no existe (404 `MARCA_NO_ENCONTRADA`, D-48). */
export class MarcaNoEncontradaError extends ErrorDominio {
  readonly categoria = 'NO_ENCONTRADO';

  constructor() {
    super('MARCA_NO_ENCONTRADA', 'La marca no existe.');
  }
}

/** La marca está desactivada (422 `MARCA_INACTIVA`, D-48). */
export class MarcaInactivaError extends ReglaNegocioError {
  constructor() {
    super('MARCA_INACTIVA', 'La marca está desactivada.');
  }
}

/** El PDF supera 40 MB o 400 páginas (413 `ARCHIVO_DEMASIADO_GRANDE`, D-46). */
export class ArchivoDemasiadoGrandeError extends ContenidoDemasiadoGrandeError {
  constructor(mensaje: string) {
    super('ARCHIVO_DEMASIADO_GRANDE', mensaje);
  }
}

/** El contenido no empieza con la firma `%PDF-` (415 `FORMATO_NO_PERMITIDO`). */
export class FormatoNoPermitidoError extends ContenidoNoAdmitidoError {
  constructor() {
    super('FORMATO_NO_PERMITIDO', 'El archivo debe ser un PDF.');
  }
}

/** El PDF está cifrado, dañado, sin texto o sin productos reconocibles (422 `PDF_ILEGIBLE`). */
export class PdfIlegibleError extends ReglaNegocioError {
  constructor(mensaje: string) {
    super('PDF_ILEGIBLE', mensaje);
  }
}

/** La misma huella ya fue importada (409 `IMPORTACION_DUPLICADA`, con el id de la existente). */
export class ImportacionDuplicadaError extends ConflictoError {
  constructor(idImportacion: string) {
    super(
      'IMPORTACION_DUPLICADA',
      'Este PDF ya fue importado.',
      { idImportacion },
    );
  }
}

/** `ausentes` solo tiene sentido en la importación vigente (422 `IMPORTACION_ARCHIVADA`, D-57). */
export class ImportacionArchivadaError extends ReglaNegocioError {
  constructor() {
    super(
      'IMPORTACION_ARCHIVADA',
      'La importación está archivada: los productos ausentes solo se consultan en la vigente.',
    );
  }
}

/** Solo un borrador `PENDIENTE` se puede editar (422 `BORRADOR_NO_EDITABLE`). */
export class BorradorNoEditableError extends ReglaNegocioError {
  constructor() {
    super(
      'BORRADOR_NO_EDITABLE',
      'Solo se puede editar un borrador pendiente.',
    );
  }
}

/** D-64: el PDF enviado para recortar fotos no tiene la huella de la importación (422 `PDF_DISTINTO`). */
export class PdfDistintoError extends ReglaNegocioError {
  constructor() {
    super('PDF_DISTINTO', 'El PDF no es el mismo de esta importación.');
  }
}

/** D-64: ya hay un recorte de fotos en curso para la importación (409 `FOTOS_EN_PROCESO`). */
export class FotosEnProcesoError extends ConflictoError {
  constructor() {
    super(
      'FOTOS_EN_PROCESO',
      'Las fotos de esta importación se están procesando. Espere a que terminen.',
    );
  }
}

/** D-64: solo se recortan fotos de los catálogos de Yanbal (422 `SIN_FOTOS_PARA_PERFIL`). */
export class SinFotosParaPerfilError extends ReglaNegocioError {
  constructor() {
    super(
      'SIN_FOTOS_PARA_PERFIL',
      'Las fotos solo se recortan de los catálogos de Yanbal.',
    );
  }
}

/** D-64: la foto propuesta no existe (404 `NO_ENCONTRADO`). */
export class FotoNoEncontradaError extends NoEncontradoError {
  constructor() {
    super('La foto no existe.');
  }
}
