// API pública del módulo pedidos (F6, contrato pedidos.md). F7: el módulo `pagos` cambia el estado
// del pedido con `PedidosServicio` y arma sus respuestas con `aRespuestaPedido`.
export { PedidosModule } from './pedidos.module.js';
export { type OyenteCancelacion, OyentesCancelacion } from './aplicacion/oyentes-cancelacion.js';
export { PedidosServicio, type DetalleCambioEstado } from './aplicacion/pedidos.servicio.js';
export { puedeVer } from './aplicacion/casos-uso/consultar-pedidos.caso-uso.js';
export type { EstadoPedido } from './dominio/estado-pedido.js';
export { descuentoPromocionDe, type LineaPedido, numeroLegible, Pedido, totalDeLinea } from './dominio/pedido.js';
export { PedidoNoEncontradoError, TransicionNoPermitidaError } from './dominio/errores-pedidos.js';
export { aRespuestaPedido, type RespuestaPedido } from './presentacion/http/respuestas.js';
