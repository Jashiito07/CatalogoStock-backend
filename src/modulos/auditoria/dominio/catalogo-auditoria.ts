/**
 * Catálogo cerrado de la bitácora (contrato de auditoría, RF-USU-04).
 * TypeScript puro. Las fases siguientes agregan acciones actualizando primero
 * `docs/contrato-api/auditoria.md` y después este archivo y su migración.
 */
export const ACCIONES_AUDITORIA = [
  'USUARIO_REGISTRADO',
  'VENDEDOR_CREADO',
  'SESION_INICIADA',
  'SESION_FALLIDA',
  'SESION_CERRADA',
  'SESION_REUTILIZACION_DETECTADA',
  'ACCESO_DENEGADO',
  // F1+: recuperación y cambio de clave (RF-USU-05, D-35, D-39). Migración
  // AgregarAccionesRecuperacionAuditoria.
  'CODIGO_RECUPERACION_GENERADO',
  'CLAVE_RESTABLECIDA',
  'RECUPERACION_FALLIDA',
  'CLAVE_CAMBIADA',
  // Correo (contrato de correo, D-50): verificación del correo y recuperación
  // por correo. Migración AgregarCorreoVerificadoYPropositoCodigos.
  'CORREO_VERIFICADO',
  'CODIGO_CORREO_ENVIADO',
  'SOLICITUD_RECUPERACION_IGNORADA',
  // Gestión de clientes (contrato usuarios-gestion, D-53): desactivar y
  // reactivar. Migración AgregarAccionesClienteEstadoAuditoria.
  'CLIENTE_DESACTIVADO',
  'CLIENTE_REACTIVADO',
  // F2: marcas, productos e imágenes (contrato de productos). Migración
  // AgregarAccionesCatalogoAuditoria.
  'MARCA_CREADA',
  'MARCA_ACTUALIZADA',
  'PRODUCTO_CREADO',
  'PRODUCTO_ACTUALIZADO',
  'PRODUCTO_ELIMINADO',
  'IMAGEN_AGREGADA',
  'IMAGEN_ELIMINADA',
  // F2 (2.8): importación asistida del catálogo en PDF (contrato
  // productos-importacion, D-49). Migración AgregarAccionesImportacionAuditoria.
  // D-65 retiró la importación; las acciones IMPORTACION_* y BORRADORES_* se
  // conservan por los registros históricos de la bitácora.
  'IMPORTACION_CREADA',
  'BORRADORES_APROBADOS',
  'BORRADORES_DESCARTADOS',
  // Catálogos mensuales (contrato productos-importacion, D-57): eliminación
  // manual o por retención (6 meses) de una importación. Migración
  // AgregarCodigoProductoYCicloImportacion.
  'IMPORTACION_ELIMINADA',
  // Cuenta y políticas (contrato cuenta-y-politicas, RF-USU-06, RF-USU-08):
  // eliminación de la cuenta del Cliente (`{ idUsuario, via }`, sin datos
  // personales) y cambios del perfil comercial del Vendedor (`{ campos }`).
  // Migración AgregarEliminacionCuentaYPerfilVendedor.
  'CUENTA_ELIMINADA',
  'PERFIL_VENDEDOR_ACTUALIZADO',
  // Datos personales del Cliente (contrato perfil-cliente, D-71): `{ campos }`
  // sin valores. Migración AgregarFechaNacimientoYVencimientoVerificacion.
  'USUARIO_ACTUALIZADO',
  // Catálogos en PDF (contrato catalogos, D-65, RF-CAT-01): publicar y
  // eliminar el PDF de una campaña. Migración RetirarImportacionYCrearCatalogos.
  'CATALOGO_PUBLICADO',
  'CATALOGO_ELIMINADO',
  // Pedido por encargo (D-91): el Vendedor corrige un código leído del PDF
  // (`{ codigo, nombreAnterior, nombreNuevo, precioAnterior, precioNuevo, precioNormalAnterior, precioNormalNuevo }`). Migración
  // CrearIndiceCodigosCatalogo.
  'CODIGO_CATALOGO_CORREGIDO',
  // Inventario (contrato de inventario, D-77): ajuste de stock
  // (`{ cantidadAnterior, cantidadNueva, motivo, disponibilidad }`) o
  // reposición (`{ pendienteReposicion, fechaReposicion, disponibilidad }`).
  // Migración CrearTablasInventario.
  'INVENTARIO_AJUSTADO',
  // F6/F7: su `detalle` se define en esas fases (CA-03).
  'PAGO_VERIFICADO',
  'PEDIDO_ESTADO_CAMBIADO',
  // FID (D-102): el Vendedor enciende o apaga el programa de fidelidad (`{ activo }`). Migración
  // CrearProgramaFidelidad (va al final del tipo).
  'PROGRAMA_FIDELIDAD_CAMBIADO',
] as const;

export type AccionAuditoria = (typeof ACCIONES_AUDITORIA)[number];

/** Tipos de objeto afectado. */
export const ENTIDADES_AUDITORIA = [
  'USUARIO',
  'SESION',
  'MARCA',
  'PRODUCTO',
  // Solo registros históricos (la importación se retiró con D-65).
  'IMPORTACION',
  'CATALOGO',
  'PEDIDO',
  'PAGO',
] as const;

export type EntidadAuditoria = (typeof ENTIDADES_AUDITORIA)[number];

/**
 * Entidad que corresponde a cada acción según la tabla del contrato
 * (`null`: la acción no afecta a un objeto, como `ACCESO_DENEGADO`).
 */
export const ENTIDAD_DE_LA_ACCION: Readonly<
  Record<AccionAuditoria, EntidadAuditoria | null>
> = {
  USUARIO_REGISTRADO: 'USUARIO',
  VENDEDOR_CREADO: 'USUARIO',
  SESION_INICIADA: 'SESION',
  SESION_FALLIDA: 'SESION',
  SESION_CERRADA: 'SESION',
  SESION_REUTILIZACION_DETECTADA: 'SESION',
  ACCESO_DENEGADO: null,
  CODIGO_RECUPERACION_GENERADO: 'USUARIO',
  CLAVE_RESTABLECIDA: 'USUARIO',
  RECUPERACION_FALLIDA: 'USUARIO',
  CLAVE_CAMBIADA: 'USUARIO',
  CORREO_VERIFICADO: 'USUARIO',
  CODIGO_CORREO_ENVIADO: 'USUARIO',
  SOLICITUD_RECUPERACION_IGNORADA: 'USUARIO',
  CLIENTE_DESACTIVADO: 'USUARIO',
  CLIENTE_REACTIVADO: 'USUARIO',
  MARCA_CREADA: 'MARCA',
  MARCA_ACTUALIZADA: 'MARCA',
  PRODUCTO_CREADO: 'PRODUCTO',
  PRODUCTO_ACTUALIZADO: 'PRODUCTO',
  PRODUCTO_ELIMINADO: 'PRODUCTO',
  IMAGEN_AGREGADA: 'PRODUCTO',
  IMAGEN_ELIMINADA: 'PRODUCTO',
  IMPORTACION_CREADA: 'IMPORTACION',
  BORRADORES_APROBADOS: 'IMPORTACION',
  BORRADORES_DESCARTADOS: 'IMPORTACION',
  IMPORTACION_ELIMINADA: 'IMPORTACION',
  CUENTA_ELIMINADA: 'USUARIO',
  PERFIL_VENDEDOR_ACTUALIZADO: 'USUARIO',
  USUARIO_ACTUALIZADO: 'USUARIO',
  CATALOGO_PUBLICADO: 'CATALOGO',
  CATALOGO_ELIMINADO: 'CATALOGO',
  CODIGO_CATALOGO_CORREGIDO: 'CATALOGO',
  INVENTARIO_AJUSTADO: 'PRODUCTO',
  PAGO_VERIFICADO: 'PAGO',
  PEDIDO_ESTADO_CAMBIADO: 'PEDIDO',
  PROGRAMA_FIDELIDAD_CAMBIADO: 'USUARIO',
};

export function esAccionAuditoria(valor: unknown): valor is AccionAuditoria {
  return (
    typeof valor === 'string' &&
    (ACCIONES_AUDITORIA as readonly string[]).includes(valor)
  );
}

export function esEntidadAuditoria(valor: unknown): valor is EntidadAuditoria {
  return (
    typeof valor === 'string' &&
    (ENTIDADES_AUDITORIA as readonly string[]).includes(valor)
  );
}
