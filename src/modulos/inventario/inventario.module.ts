import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  GENERADOR_ID,
  type GeneradorId,
} from '../../compartido/aplicacion/generador-id.puerto.js';
import { RELOJ, type Reloj } from '../../compartido/aplicacion/reloj.puerto.js';
import {
  UNIDAD_DE_TRABAJO,
  type UnidadDeTrabajo,
} from '../../compartido/aplicacion/unidad-trabajo.puerto.js';
import { GeneradorIdUuid } from '../../compartido/infraestructura/generador-id-uuid.js';
import { RelojSistema } from '../../compartido/infraestructura/reloj-sistema.js';
import { UnidadDeTrabajoTypeorm } from '../../compartido/infraestructura/unidad-trabajo.typeorm.js';
import {
  AuditoriaModule,
  SERVICIO_AUDITORIA,
  type ServicioAuditoria,
} from '../auditoria/index.js';
import { MarcasModule, MarcasServicio } from '../marcas/index.js';
import { ProductosModule, ProductosServicio } from '../productos/index.js';
import {
  ConsultarResumenesUsuariosCasoUso,
  UsuariosModule,
} from '../usuarios/index.js';
import { AjustarStockCasoUso } from './aplicacion/casos-uso/ajustar-stock.caso-uso.js';
import { InventarioServicio } from './aplicacion/inventario.servicio.js';
import { ListarInventarioCasoUso } from './aplicacion/casos-uso/listar-inventario.caso-uso.js';
import { ConsultarDisponibilidadCasoUso } from './aplicacion/casos-uso/consultar-disponibilidad.caso-uso.js';
import { ListarMovimientosCasoUso } from './aplicacion/casos-uso/listar-movimientos.caso-uso.js';
import { ProgramarReposicionCasoUso } from './aplicacion/casos-uso/programar-reposicion.caso-uso.js';
import {
  CATALOGO_PRODUCTOS,
  type CatalogoProductos,
  DIRECTORIO_MARCAS_INVENTARIO,
  DIRECTORIO_USUARIOS_INVENTARIO,
  type DirectorioMarcasInventario,
  type DirectorioUsuariosInventario,
} from './aplicacion/puertos/directorios.puerto.js';
import {
  EXISTENCIA_REPOSITORIO,
  type ExistenciaRepositorio,
} from './aplicacion/puertos/existencia.repositorio.js';
import {
  CatalogoProductosModuloProductos,
  DirectorioMarcasModuloMarcas,
  DirectorioUsuariosModuloUsuarios,
} from './infraestructura/modulos/adaptadores-modulos.js';
import { ExistenciaOrmEntity } from './infraestructura/persistencia/existencia.orm-entity.js';
import { ExistenciaRepositorioTypeorm } from './infraestructura/persistencia/existencia.repositorio.typeorm.js';
import { MovimientoInventarioOrmEntity } from './infraestructura/persistencia/movimiento-inventario.orm-entity.js';
import { InventarioController } from './presentacion/http/inventario.controller.js';

/**
 * Módulo de inventario (F3: RF-INV-01 a RF-INV-05, D-74 a D-77; contrato de
 * inventario). Es dueño de `existencias` y `movimientos_inventario`. Usa los
 * servicios públicos de `productos`, `marcas` y `usuarios`; nunca sus tablas.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ExistenciaOrmEntity,
      MovimientoInventarioOrmEntity,
    ]),
    AuditoriaModule,
    MarcasModule,
    ProductosModule,
    UsuariosModule,
  ],
  controllers: [InventarioController],
  // F6: los pedidos reservan y devuelven stock con este servicio, nunca con las tablas.
  exports: [InventarioServicio],
  providers: [
    {
      provide: InventarioServicio,
      inject: [EXISTENCIA_REPOSITORIO, CATALOGO_PRODUCTOS, GENERADOR_ID, RELOJ],
      useFactory: (
        existencias: ExistenciaRepositorio,
        productos: CatalogoProductos,
        generadorId: GeneradorId,
        reloj: Reloj,
      ) => new InventarioServicio(existencias, productos, generadorId, reloj),
    },
    { provide: EXISTENCIA_REPOSITORIO, useClass: ExistenciaRepositorioTypeorm },
    { provide: GENERADOR_ID, useClass: GeneradorIdUuid },
    { provide: RELOJ, useClass: RelojSistema },
    { provide: UNIDAD_DE_TRABAJO, useClass: UnidadDeTrabajoTypeorm },
    {
      provide: CATALOGO_PRODUCTOS,
      inject: [ProductosServicio],
      useFactory: (productos: ProductosServicio) =>
        new CatalogoProductosModuloProductos(productos),
    },
    {
      provide: DIRECTORIO_MARCAS_INVENTARIO,
      inject: [MarcasServicio],
      useFactory: (marcas: MarcasServicio) =>
        new DirectorioMarcasModuloMarcas(marcas),
    },
    {
      provide: DIRECTORIO_USUARIOS_INVENTARIO,
      inject: [ConsultarResumenesUsuariosCasoUso],
      useFactory: (resumenes: ConsultarResumenesUsuariosCasoUso) =>
        new DirectorioUsuariosModuloUsuarios(resumenes),
    },
    {
      provide: AjustarStockCasoUso,
      inject: [
        EXISTENCIA_REPOSITORIO,
        CATALOGO_PRODUCTOS,
        DIRECTORIO_MARCAS_INVENTARIO,
        GENERADOR_ID,
        RELOJ,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
      ],
      useFactory: (
        existencias: ExistenciaRepositorio,
        productos: CatalogoProductos,
        marcas: DirectorioMarcasInventario,
        generadorId: GeneradorId,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
      ) =>
        new AjustarStockCasoUso(
          existencias,
          productos,
          marcas,
          generadorId,
          reloj,
          unidadTrabajo,
          auditoria,
        ),
    },
    {
      provide: ProgramarReposicionCasoUso,
      inject: [
        EXISTENCIA_REPOSITORIO,
        CATALOGO_PRODUCTOS,
        DIRECTORIO_MARCAS_INVENTARIO,
        RELOJ,
        UNIDAD_DE_TRABAJO,
        SERVICIO_AUDITORIA,
      ],
      useFactory: (
        existencias: ExistenciaRepositorio,
        productos: CatalogoProductos,
        marcas: DirectorioMarcasInventario,
        reloj: Reloj,
        unidadTrabajo: UnidadDeTrabajo,
        auditoria: ServicioAuditoria,
      ) =>
        new ProgramarReposicionCasoUso(
          existencias,
          productos,
          marcas,
          reloj,
          unidadTrabajo,
          auditoria,
        ),
    },
    {
      provide: ListarInventarioCasoUso,
      inject: [
        EXISTENCIA_REPOSITORIO,
        CATALOGO_PRODUCTOS,
        DIRECTORIO_MARCAS_INVENTARIO,
      ],
      useFactory: (
        existencias: ExistenciaRepositorio,
        productos: CatalogoProductos,
        marcas: DirectorioMarcasInventario,
      ) => new ListarInventarioCasoUso(existencias, productos, marcas),
    },
    {
      provide: ListarMovimientosCasoUso,
      inject: [
        EXISTENCIA_REPOSITORIO,
        CATALOGO_PRODUCTOS,
        DIRECTORIO_USUARIOS_INVENTARIO,
      ],
      useFactory: (
        existencias: ExistenciaRepositorio,
        productos: CatalogoProductos,
        usuarios: DirectorioUsuariosInventario,
      ) => new ListarMovimientosCasoUso(existencias, productos, usuarios),
    },
    {
      provide: ConsultarDisponibilidadCasoUso,
      inject: [
        CATALOGO_PRODUCTOS,
        DIRECTORIO_MARCAS_INVENTARIO,
        EXISTENCIA_REPOSITORIO,
      ],
      useFactory: (
        productos: CatalogoProductos,
        marcas: DirectorioMarcasInventario,
        existencias: ExistenciaRepositorio,
      ) => new ConsultarDisponibilidadCasoUso(productos, marcas, existencias),
    },
  ],
})
export class InventarioModule {}
