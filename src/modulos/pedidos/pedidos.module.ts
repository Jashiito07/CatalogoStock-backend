import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GENERADOR_ID, type GeneradorId } from '../../compartido/aplicacion/generador-id.puerto.js';
import { RELOJ, type Reloj } from '../../compartido/aplicacion/reloj.puerto.js';
import { UNIDAD_DE_TRABAJO, type UnidadDeTrabajo } from '../../compartido/aplicacion/unidad-trabajo.puerto.js';
import { GeneradorIdUuid } from '../../compartido/infraestructura/generador-id-uuid.js';
import { RelojSistema } from '../../compartido/infraestructura/reloj-sistema.js';
import { UnidadDeTrabajoTypeorm } from '../../compartido/infraestructura/unidad-trabajo.typeorm.js';
import { AuditoriaModule, SERVICIO_AUDITORIA, type ServicioAuditoria } from '../auditoria/index.js';
import { CatalogosModule, CatalogosServicio } from '../catalogos/index.js';
import { FidelidadModule, FidelidadServicio } from '../fidelidad/index.js';
import { InventarioModule, InventarioServicio } from '../inventario/index.js';
import { MarcasModule, MarcasServicio } from '../marcas/index.js';
import { ProductosModule, ProductosServicio } from '../productos/index.js';
import {
  ConsultarResumenesUsuariosCasoUso,
  LimpiadoresCuenta,
  ObtenerPerfilVendedorCasoUso,
  UsuariosModule,
} from '../usuarios/index.js';
import { CambiarPedidoCasoUso } from './aplicacion/casos-uso/cambiar-pedido.caso-uso.js';
import {
  ConsultarPedidosCasoUso,
  ListarConflictosCasoUso,
} from './aplicacion/casos-uso/consultar-pedidos.caso-uso.js';
import { CrearPedidoCasoUso } from './aplicacion/casos-uso/crear-pedido.caso-uso.js';
import { ResolverLineaSinPrecioCasoUso } from './aplicacion/casos-uso/resolver-linea-sin-precio.caso-uso.js';
import { OyentesCancelacion } from './aplicacion/oyentes-cancelacion.js';
import { PedidosServicio } from './aplicacion/pedidos.servicio.js';
import {
  CAMBIOS_PROCESADOS,
  type CambiosProcesados,
  CATALOGOS_PARA_PEDIDOS,
  type CatalogosParaPedidos,
  CONFLICTOS_REPOSITORIO,
  type ConflictosRepositorio,
  FIDELIDAD_PARA_PEDIDOS,
  type FidelidadParaPedidos,
  INVENTARIO_PARA_PEDIDOS,
  type InventarioParaPedidos,
  MARCAS_PARA_PEDIDOS,
  type MarcasParaPedidos,
  PEDIDO_REPOSITORIO,
  type PedidoRepositorio,
  PRODUCTOS_PARA_PEDIDOS,
  type ProductosParaPedidos,
  TIENDA_PARA_PEDIDOS,
  type TiendaParaPedidos,
  USUARIOS_PARA_PEDIDOS,
  type UsuariosParaPedidos,
} from './aplicacion/puertos/pedidos.puertos.js';
import {
  CatalogosModuloCatalogos,
  InventarioModuloInventario,
  MarcasModuloMarcas,
  ProductosModuloProductos,
  TiendaModuloUsuarios,
  UsuariosModuloUsuarios,
} from './infraestructura/modulos/adaptadores-modulos.js';
import {
  CambioProcesadoOrmEntity,
  ConflictoOrmEntity,
  LineaPedidoOrmEntity,
  PedidoOrmEntity,
} from './infraestructura/persistencia/pedidos.orm-entity.js';
import {
  CambiosProcesadosTypeorm,
  ConflictosRepositorioTypeorm,
  PedidoRepositorioTypeorm,
} from './infraestructura/persistencia/pedidos.repositorios.typeorm.js';
import { PedidosController } from './presentacion/http/pedidos.controller.js';

/**
 * Módulo de pedidos (F6; contrato pedidos.md; D-113 a D-118). Es dueño de `pedidos`,
 * `lineas_pedido`, `conflictos_sincronizacion` y `cambios_procesados`. Usa los servicios públicos
 * de productos, marcas, catálogos, inventario, usuarios y auditoría; nunca sus tablas.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([PedidoOrmEntity, LineaPedidoOrmEntity, ConflictoOrmEntity, CambioProcesadoOrmEntity]),
    AuditoriaModule,
    CatalogosModule,
    FidelidadModule,
    InventarioModule,
    MarcasModule,
    ProductosModule,
    UsuariosModule,
  ],
  controllers: [PedidosController],
  // F7: el módulo `pagos` cambia el estado del pedido con este servicio (contrato pagos.md).
  exports: [PedidosServicio, OyentesCancelacion],
  providers: [
    OyentesCancelacion,
    { provide: PEDIDO_REPOSITORIO, useClass: PedidoRepositorioTypeorm },
    { provide: CAMBIOS_PROCESADOS, useClass: CambiosProcesadosTypeorm },
    { provide: CONFLICTOS_REPOSITORIO, useClass: ConflictosRepositorioTypeorm },
    { provide: GENERADOR_ID, useClass: GeneradorIdUuid },
    { provide: RELOJ, useClass: RelojSistema },
    { provide: UNIDAD_DE_TRABAJO, useClass: UnidadDeTrabajoTypeorm },
    // FID: premios y fichas del módulo fidelidad.
    { provide: FIDELIDAD_PARA_PEDIDOS, useExisting: FidelidadServicio },
    {
      provide: PRODUCTOS_PARA_PEDIDOS,
      inject: [ProductosServicio],
      useFactory: (productos: ProductosServicio) => new ProductosModuloProductos(productos),
    },
    {
      provide: MARCAS_PARA_PEDIDOS,
      inject: [MarcasServicio],
      useFactory: (marcas: MarcasServicio) => new MarcasModuloMarcas(marcas),
    },
    {
      provide: CATALOGOS_PARA_PEDIDOS,
      inject: [CatalogosServicio],
      useFactory: (catalogos: CatalogosServicio) => new CatalogosModuloCatalogos(catalogos),
    },
    {
      provide: INVENTARIO_PARA_PEDIDOS,
      inject: [InventarioServicio],
      useFactory: (inventario: InventarioServicio) => new InventarioModuloInventario(inventario),
    },
    {
      provide: USUARIOS_PARA_PEDIDOS,
      inject: [ConsultarResumenesUsuariosCasoUso],
      useFactory: (resumenes: ConsultarResumenesUsuariosCasoUso) => new UsuariosModuloUsuarios(resumenes),
    },
    {
      provide: TIENDA_PARA_PEDIDOS,
      inject: [ObtenerPerfilVendedorCasoUso],
      useFactory: (perfil: ObtenerPerfilVendedorCasoUso) => new TiendaModuloUsuarios(perfil),
    },
    {
      provide: CrearPedidoCasoUso,
      inject: [
        PEDIDO_REPOSITORIO,
        CAMBIOS_PROCESADOS,
        CONFLICTOS_REPOSITORIO,
        PRODUCTOS_PARA_PEDIDOS,
        MARCAS_PARA_PEDIDOS,
        CATALOGOS_PARA_PEDIDOS,
        INVENTARIO_PARA_PEDIDOS,
        GENERADOR_ID,
        RELOJ,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
        TIENDA_PARA_PEDIDOS,
        FIDELIDAD_PARA_PEDIDOS,
      ],
      useFactory: (
        pedidos: PedidoRepositorio,
        cambios: CambiosProcesados,
        conflictos: ConflictosRepositorio,
        productos: ProductosParaPedidos,
        marcas: MarcasParaPedidos,
        catalogos: CatalogosParaPedidos,
        inventario: InventarioParaPedidos,
        generadorId: GeneradorId,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
        tienda: TiendaParaPedidos,
        fidelidad: FidelidadParaPedidos,
      ) =>
        new CrearPedidoCasoUso(
          pedidos,
          cambios,
          conflictos,
          productos,
          marcas,
          catalogos,
          inventario,
          generadorId,
          reloj,
          unidadTrabajo,
          auditoria,
          tienda,
          fidelidad,
        ),
    },
    {
      provide: CambiarPedidoCasoUso,
      inject: [
        PEDIDO_REPOSITORIO,
        CAMBIOS_PROCESADOS,
        CONFLICTOS_REPOSITORIO,
        INVENTARIO_PARA_PEDIDOS,
        GENERADOR_ID,
        RELOJ,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
        FIDELIDAD_PARA_PEDIDOS,
        OyentesCancelacion,
      ],
      useFactory: (
        pedidos: PedidoRepositorio,
        cambios: CambiosProcesados,
        conflictos: ConflictosRepositorio,
        inventario: InventarioParaPedidos,
        generadorId: GeneradorId,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
        fidelidad: FidelidadParaPedidos,
        oyentes: OyentesCancelacion,
      ) =>
        new CambiarPedidoCasoUso(
          pedidos,
          cambios,
          conflictos,
          inventario,
          generadorId,
          reloj,
          unidadTrabajo,
          auditoria,
          fidelidad,
          oyentes,
        ),
    },
    {
      provide: ResolverLineaSinPrecioCasoUso,
      inject: [PEDIDO_REPOSITORIO, CATALOGOS_PARA_PEDIDOS, RELOJ, UNIDAD_DE_TRABAJO, SERVICIO_AUDITORIA],
      useFactory: (
        pedidos: PedidoRepositorio,
        catalogos: CatalogosParaPedidos,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
      ) => new ResolverLineaSinPrecioCasoUso(pedidos, catalogos, reloj, unidadTrabajo, auditoria),
    },
    {
      provide: PedidosServicio,
      inject: [PEDIDO_REPOSITORIO, RELOJ, SERVICIO_AUDITORIA, CambiarPedidoCasoUso],
      useFactory: (
        pedidos: PedidoRepositorio,
        reloj: Reloj,
        auditoria: ServicioAuditoria,
        cambios: CambiarPedidoCasoUso,
      ) => new PedidosServicio(pedidos, reloj, auditoria, cambios),
    },
    {
      provide: ConsultarPedidosCasoUso,
      inject: [PEDIDO_REPOSITORIO, USUARIOS_PARA_PEDIDOS],
      useFactory: (pedidos: PedidoRepositorio, usuarios: UsuariosParaPedidos) =>
        new ConsultarPedidosCasoUso(pedidos, usuarios),
    },
    {
      provide: ListarConflictosCasoUso,
      inject: [CONFLICTOS_REPOSITORIO],
      useFactory: (conflictos: ConflictosRepositorio) => new ListarConflictosCasoUso(conflictos),
    },
  ],
})
export class PedidosModule implements OnModuleInit {
  constructor(
    @Inject(LimpiadoresCuenta) private readonly limpiadores: LimpiadoresCuenta,
    @Inject(PedidosServicio) private readonly pedidos: PedidosServicio,
  ) {}

  /** RF-USU-06: al eliminar una cuenta, sus pedidos quedan sin datos personales. */
  onModuleInit(): void {
    this.limpiadores.registrar(this.pedidos);
  }
}
