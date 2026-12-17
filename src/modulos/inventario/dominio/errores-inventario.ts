import {
  ConflictoError,
  NoEncontradoError,
} from '../../../compartido/dominio/errores.js';

/** El producto no existe, fue eliminado o es de otro Vendedor (404, D-60). */
export class ProductoNoEncontradoError extends NoEncontradoError {
  constructor() {
    super('El producto no existe.');
  }
}

/** La reposición se programa solo con stock registrado (409 `STOCK_SIN_REGISTRAR`, D-74). */
export class StockSinRegistrarError extends ConflictoError {
  constructor() {
    super('STOCK_SIN_REGISTRAR', 'Registra primero el stock de este producto.');
  }
}
