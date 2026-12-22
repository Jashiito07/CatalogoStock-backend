/**
 * Lo que otro módulo hace cuando se cancela un pedido (D-189) o antes de entregarlo (D-191). `pagos` depende de `pedidos`, así que
 * `pedidos` no puede llamarlo: se registra aquí al iniciar y se ejecuta **dentro de la transacción** de la
 * cancelación. Si falla, el pedido no queda cancelado a medias.
 */
export interface OyenteCancelacion {
  alCancelarPedido(idPedido: string): Promise<void>;
  /** D-191: falla si el pedido no se puede entregar todavía (efectivo sin cobrar). */
  antesDeEntregar?(idPedido: string): Promise<void>;
}

export class OyentesCancelacion {
  private readonly oyentes: OyenteCancelacion[] = [];

  registrar(oyente: OyenteCancelacion): void {
    this.oyentes.push(oyente);
  }

  async avisar(idPedido: string): Promise<void> {
    for (const oyente of this.oyentes) {
      await oyente.alCancelarPedido(idPedido);
    }
  }

  async exigirEntregable(idPedido: string): Promise<void> {
    for (const oyente of this.oyentes) {
      await oyente.antesDeEntregar?.(idPedido);
    }
  }
}
