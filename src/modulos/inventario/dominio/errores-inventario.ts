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

/**
 * PAN-01: el stock cambió (por ejemplo, lo reservó un pedido) mientras el Vendedor lo ajustaba
 * (409 `STOCK_CAMBIADO`). `cantidadActual` es la oficial; `null` si no está registrado.
 */
export class StockCambiadoError extends ConflictoError {
  constructor(cantidadActual: number | null) {
    super('STOCK_CAMBIADO', 'El stock de este producto cambió mientras lo ajustabas. Revisa la cantidad.', {
      cantidadActual,
    });
  }
}

/** La reposición se programa solo con stock registrado (409 `STOCK_SIN_REGISTRAR`, D-74). */
export class StockSinRegistrarError extends ConflictoError {
  constructor() {
    super('STOCK_SIN_REGISTRAR', 'Registra primero el stock de este producto.');
  }
}
