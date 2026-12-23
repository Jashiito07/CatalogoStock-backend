import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GENERADOR_ID, type GeneradorId } from '../../compartido/aplicacion/generador-id.puerto.js';
import { RELOJ, type Reloj } from '../../compartido/aplicacion/reloj.puerto.js';
import { UNIDAD_DE_TRABAJO, type UnidadDeTrabajo } from '../../compartido/aplicacion/unidad-trabajo.puerto.js';
import { GeneradorIdUuid } from '../../compartido/infraestructura/generador-id-uuid.js';
import { RelojSistema } from '../../compartido/infraestructura/reloj-sistema.js';
import { UnidadDeTrabajoTypeorm } from '../../compartido/infraestructura/unidad-trabajo.typeorm.js';
import { almacenR2Desde } from '../../configuracion/almacenamiento.js';
import type { VariablesEntorno } from '../../configuracion/variables-entorno.js';
import { AuditoriaModule, SERVICIO_AUDITORIA, type ServicioAuditoria } from '../auditoria/index.js';
import { OyentesCancelacion, PedidosModule, PedidosServicio } from '../pedidos/index.js';
import { UsuariosModule } from '../usuarios/index.js';
import { CuentasBancariasCasoUso } from './aplicacion/casos-uso/cuentas-bancarias.caso-uso.js';
import { PagosCasoUso } from './aplicacion/casos-uso/pagos.caso-uso.js';
import { PagosServicio } from './aplicacion/pagos.servicio.js';
import {
  ALMACEN_COMPROBANTES,
  type AlmacenComprobantes,
  CUENTAS_BANCARIAS_REPOSITORIO,
  type CuentasBancariasRepositorio,
  LECTOR_COMPROBANTES,
  type LectorComprobantes,
  PAGO_REPOSITORIO,
  type PagoRepositorio,
  PEDIDOS_PARA_PAGOS,
  type PedidosParaPagos,
} from './aplicacion/puertos/pagos.puertos.js';
import { AlmacenComprobantesDisco } from './infraestructura/almacenamiento/almacen-comprobantes.disco.js';
import { AlmacenComprobantesR2 } from './infraestructura/almacenamiento/almacen-comprobantes.r2.js';
import { LectorComprobantesTesseract } from './infraestructura/lectura/lector-comprobantes.tesseract.js';
import { CuentaBancariaOrmEntity, PagoOrmEntity } from './infraestructura/persistencia/pagos.orm-entity.js';
import {
  CuentasBancariasRepositorioTypeorm,
  PagoRepositorioTypeorm,
} from './infraestructura/persistencia/pagos.repositorios.typeorm.js';
import { PagosController } from './presentacion/http/pagos.controller.js';

/** Pagos por transferencia y en efectivo (F7, D-191; contrato pagos.md; D-120 a D-124). */
@Module({
  imports: [
    TypeOrmModule.forFeature([CuentaBancariaOrmEntity, PagoOrmEntity]),
    AuditoriaModule,
    PedidosModule,
    UsuariosModule,
  ],
  controllers: [PagosController],
  // D-200: el informe de ventas pregunta aquí cómo se pagó cada pedido.
  exports: [PagosServicio],
  providers: [
    {
      provide: PagosServicio,
      inject: [PAGO_REPOSITORIO],
      useFactory: (pagos: PagoRepositorio) => new PagosServicio(pagos),
    },
    { provide: CUENTAS_BANCARIAS_REPOSITORIO, useClass: CuentasBancariasRepositorioTypeorm },
    { provide: PAGO_REPOSITORIO, useClass: PagoRepositorioTypeorm },
    { provide: PEDIDOS_PARA_PAGOS, useExisting: PedidosServicio },
    {
      // PA-13 / RNF-04: carpeta privada del servidor, fuera de Git (RUTA_ALMACENAMIENTO).
      provide: ALMACEN_COMPROBANTES,
      inject: [ConfigService],
      useFactory: (configuracion: ConfigService<VariablesEntorno, true>) => {
        // D-150: en producción, bucket privado de R2; si no, la carpeta del servidor.
        const r2 = almacenR2Desde(configuracion);
        return r2 === null
          ? new AlmacenComprobantesDisco(configuracion.get('RUTA_ALMACENAMIENTO', { infer: true }))
          : new AlmacenComprobantesR2(r2);
      },
    },
    { provide: LECTOR_COMPROBANTES, useFactory: () => new LectorComprobantesTesseract() },
    { provide: GENERADOR_ID, useClass: GeneradorIdUuid },
    { provide: RELOJ, useClass: RelojSistema },
    { provide: UNIDAD_DE_TRABAJO, useClass: UnidadDeTrabajoTypeorm },
    {
      provide: CuentasBancariasCasoUso,
      inject: [CUENTAS_BANCARIAS_REPOSITORIO, GENERADOR_ID, UNIDAD_DE_TRABAJO, SERVICIO_AUDITORIA],
      useFactory: (
        cuentas: CuentasBancariasRepositorio,
        generadorId: GeneradorId,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
      ) => new CuentasBancariasCasoUso(cuentas, generadorId, unidadTrabajo, auditoria),
    },
    {
      provide: PagosCasoUso,
      inject: [
        PEDIDOS_PARA_PAGOS,
        PAGO_REPOSITORIO,
        CUENTAS_BANCARIAS_REPOSITORIO,
        ALMACEN_COMPROBANTES,
        GENERADOR_ID,
        RELOJ,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
        LECTOR_COMPROBANTES,
      ],
      useFactory: (
        pedidos: PedidosParaPagos,
        pagos: PagoRepositorio,
        cuentas: CuentasBancariasRepositorio,
        almacen: AlmacenComprobantes,
        generadorId: GeneradorId,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
        lector: LectorComprobantes,
      ) => new PagosCasoUso(pedidos, pagos, cuentas, almacen, generadorId, reloj, unidadTrabajo, auditoria, lector),
    },
  ],
})
export class PagosModule implements OnModuleInit {
  constructor(
    @Inject(OyentesCancelacion) private readonly oyentes: OyentesCancelacion,
    @Inject(PagosCasoUso) private readonly pagos: PagosCasoUso,
  ) {}

  /** D-189: al cancelar, su pago queda con la devolución por resolver. D-191: sin cobrar no se entrega. */
  onModuleInit(): void {
    this.oyentes.registrar(this.pagos);
  }
}
