import { Module } from '@nestjs/common';
import { RELOJ, type Reloj } from '../../compartido/aplicacion/reloj.puerto.js';
import { RelojSistema } from '../../compartido/infraestructura/reloj-sistema.js';
import { MarcasModule, MarcasServicio } from '../marcas/index.js';
import { PagosModule, PagosServicio } from '../pagos/index.js';
import { PedidosModule, PedidosServicio } from '../pedidos/index.js';
import { InformeVentasCasoUso } from './aplicacion/casos-uso/informe-ventas.caso-uso.js';
import { InformesController } from './presentacion/http/informes.controller.js';

/** Informe mensual de ventas (D-200). No tiene tablas: lee con los servicios públicos de otros módulos. */
@Module({
  imports: [MarcasModule, PagosModule, PedidosModule],
  controllers: [InformesController],
  providers: [
    { provide: RELOJ, useClass: RelojSistema },
    {
      provide: InformeVentasCasoUso,
      inject: [PedidosServicio, PagosServicio, MarcasServicio, RELOJ],
      useFactory: (pedidos: PedidosServicio, pagos: PagosServicio, marcas: MarcasServicio, reloj: Reloj) =>
        new InformeVentasCasoUso(pedidos, pagos, marcas, reloj),
    },
  ],
})
export class InformesModule {}
