import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BaseDatosModule } from './configuracion/base-datos.module.js';
import { LimiteIntentosModule } from './configuracion/limite-intentos.module.js';
import { ProteccionRutasModule } from './configuracion/proteccion-rutas.module.js';
import { validarVariablesEntorno } from './configuracion/variables-entorno.js';
// La consulta HTTP de la bitácora no se exporta en `auditoria/index.ts` para
// evitar un ciclo de importaciones con `usuarios` (ver ese archivo).
import { ConsultaBitacoraModule } from './modulos/auditoria/consulta-bitacora.module.js';
import { CatalogosModule } from './modulos/catalogos/index.js';
import { InventarioModule } from './modulos/inventario/index.js';
import { InformesModule } from './modulos/informes/index.js';
import { FidelidadModule } from './modulos/fidelidad/index.js';
import { PagosModule } from './modulos/pagos/index.js';
import { PedidosModule } from './modulos/pedidos/index.js';
import { MarcasModule } from './modulos/marcas/index.js';
import { PoliticasModule } from './modulos/politicas/index.js';
import { ProductosModule } from './modulos/productos/index.js';
import { SaludModule } from './modulos/salud/index.js';
import { UsuariosModule } from './modulos/usuarios/index.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validarVariablesEntorno,
    }),
    BaseDatosModule,
    // D-17: el guard global del límite de intentos va antes que los de
    // autenticación y roles (1.4) para frenar los intentos sin verificar
    // credenciales. No cambie el orden de estos dos módulos.
    LimiteIntentosModule,
    ProteccionRutasModule,
    SaludModule,
    UsuariosModule,
    PoliticasModule,
    ConsultaBitacoraModule,
    MarcasModule,
    ProductosModule,
    // D-65: catálogos en PDF por campaña (RF-CAT-01); el PDF no se analiza.
    CatalogosModule,
    InventarioModule,
    PedidosModule,
    PagosModule,
    FidelidadModule,
    InformesModule,
  ],
})
export class AppModule {}
