// API pública del módulo catalogos (RF-CAT-01, D-65). Por ahora ningún otro
// módulo lo usa: solo AppModule importa el módulo.
export { CatalogosModule } from './catalogos.module.js';
export type { CatalogoPublico, EstadoCatalogo } from './dominio/catalogo.js';
