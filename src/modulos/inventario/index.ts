// API pública del módulo inventario (F3, RF-INV-01 a RF-INV-05). Los pedidos
// (F6) reservan y devuelven stock con su servicio público.
export { InventarioModule } from './inventario.module.js';
export { InventarioServicio } from './aplicacion/inventario.servicio.js';
export type { DatosReserva } from './aplicacion/inventario.servicio.js';
