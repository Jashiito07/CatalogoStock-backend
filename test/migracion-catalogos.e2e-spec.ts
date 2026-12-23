import { ACCIONES_AUDITORIA } from '../src/modulos/auditoria/index.js';
import { type AppPruebas, crearAppPruebas } from './preparacion/app-pruebas.js';
import { revertirHasta } from './preparacion/migraciones.js';

const MIGRACION = 'RetirarImportacionYCrearCatalogos1795400000001';
const VENDEDOR = '00000000-0000-4000-8000-0000000000aa';
const MARCA = '00000000-0000-4000-8000-0000000000a1';

/**
 * e2e de la migración RetirarImportacionYCrearCatalogos (D-65) contra
 * `catalogostock_e2e_pruebas` (D-23): dryrun sin diferencias, tabla `catalogos`
 * con su índice único parcial, retiro de las tablas de importación, valores
 * nuevos de la bitácora (conservando los de la importación), reversión y
 * reaplicación. Las suites corren una a la vez.
 */
describe('Migración de los catálogos en PDF (e2e): retiro de la importación, tabla catalogos, reversión y reaplicación', () => {
  let contexto: AppPruebas;

  async function diferenciasDeEsquema(): Promise<string[]> {
    const sql = await contexto.fuente.driver.createSchemaBuilder().log();
    return sql.upQueries.map((consulta) => consulta.query);
  }

  async function tablas(): Promise<string[]> {
    const filas = await contexto.fuente.query<{ tablename: string }[]>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    return filas.map((fila) => fila.tablename);
  }

  async function tipos(): Promise<string[]> {
    const filas = await contexto.fuente.query<{ typname: string }[]>(
      `SELECT typname FROM pg_type WHERE typtype = 'e'`,
    );
    return filas.map((fila) => fila.typname);
  }

  async function valores(tipo: string): Promise<string[]> {
    const filas = await contexto.fuente.query<{ valor: string }[]>(
      `SELECT unnest(enum_range(NULL::${tipo}))::text AS valor`,
    );
    return filas.map((fila) => fila.valor);
  }

  async function columnas(tabla: string): Promise<string[]> {
    const filas = await contexto.fuente.query<{ column_name: string }[]>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
      [tabla],
    );
    return filas.map((fila) => fila.column_name);
  }

  const insertarVendedorYMarca = async () => {
    await contexto.fuente.query(
      `INSERT INTO usuarios (id, nombre, correo, telefono, hash_clave, rol)
       VALUES ($1, 'Vendedor de Prueba', 'vendedor.migracion@ejemplo.test', '+593987654321', 'hash', 'VENDEDOR')`,
      [VENDEDOR],
    );
    await contexto.fuente.query(
      `INSERT INTO marcas (id, nombre, nombre_busqueda, color) VALUES ($1, 'Yanbal', 'yanbal', '#2563EB')`,
      [MARCA],
    );
  };

  const insertarCatalogo = (
    id: string,
    estado: 'VIGENTE' | 'ARCHIVADO',
    ruta = `catalogos/${id}.pdf`,
  ) =>
    contexto.fuente.query(
      `INSERT INTO catalogos (id, id_vendedor, marca_id, nombre, ruta_archivo, tamanio_bytes, estado, archivado_en)
       VALUES ($1, $2, $3, 'Campaña', $4, 10, $5, $6)`,
      [
        id,
        VENDEDOR,
        MARCA,
        ruta,
        estado,
        estado === 'ARCHIVADO' ? new Date() : null,
      ],
    );

  beforeAll(async () => {
    contexto = await crearAppPruebas();
  });

  afterAll(async () => {
    await contexto?.cerrar();
  });

  it('dryrun: sin diferencias; existe catalogos y ya no existen las tablas ni los tipos de la importación; la bitácora conserva lo histórico', async () => {
    expect(await diferenciasDeEsquema()).toEqual([]);
    expect(await tablas()).toContain('catalogos');
    expect(await tablas()).not.toContain('importaciones_producto');
    expect(await tablas()).not.toContain('borradores_producto');
    for (const tipo of [
      'estado_borrador',
      'disponibilidad_borrador',
      'estado_importacion',
    ]) {
      expect(await tipos()).not.toContain(tipo);
    }
    expect(await valores('estado_catalogo')).toEqual(['VIGENTE', 'ARCHIVADO']);
    const acciones = await valores('accion_auditoria');
    expect(acciones).toEqual(
      expect.arrayContaining([
        'CATALOGO_PUBLICADO',
        'CATALOGO_ELIMINADO',
        'IMPORTACION_CREADA',
        'BORRADORES_APROBADOS',
        'BORRADORES_DESCARTADOS',
        'IMPORTACION_ELIMINADA',
      ]),
    );
    // El orden de los tipos coincide con el catálogo del código (las
    // migraciones posteriores insertan sus acciones en su lugar).
    expect(acciones).toEqual([...ACCIONES_AUDITORIA]);
    expect(await valores('entidad_auditoria')).toEqual(
      expect.arrayContaining(['IMPORTACION', 'CATALOGO']),
    );
  });

  it('un solo VIGENTE por Vendedor y marca; archivado_en solo en los ARCHIVADO; ruta catalogos/<uuid>.pdf; tamaño mayor que 0', async () => {
    await contexto.limpiar();
    await insertarVendedorYMarca();
    await insertarCatalogo('00000000-0000-4000-8000-000000000001', 'VIGENTE');
    await insertarCatalogo('00000000-0000-4000-8000-000000000002', 'ARCHIVADO');
    await insertarCatalogo('00000000-0000-4000-8000-000000000003', 'ARCHIVADO');
    await expect(
      insertarCatalogo('00000000-0000-4000-8000-000000000004', 'VIGENTE'),
    ).rejects.toMatchObject({ driverError: { code: '23505' } });
    await expect(
      insertarCatalogo(
        '00000000-0000-4000-8000-000000000005',
        'ARCHIVADO',
        '../../etc/passwd',
      ),
    ).rejects.toMatchObject({ driverError: { code: '23514' } });
    await expect(
      contexto.fuente.query(
        `INSERT INTO catalogos (id, id_vendedor, marca_id, nombre, ruta_archivo, tamanio_bytes, estado)
         VALUES ('00000000-0000-4000-8000-000000000006', $1, $2, 'X', 'catalogos/00000000-0000-4000-8000-000000000006.pdf', 0, 'ARCHIVADO')`,
        [VENDEDOR, MARCA],
      ),
    ).rejects.toMatchObject({ driverError: { code: '23514' } });
    await contexto.limpiar();
  });

  it('revertir recrea vacías las tablas de importación con su estructura final y quita catalogos y los valores nuevos; volver a aplicar deja el esquema sin diferencias', async () => {
    await contexto.limpiar();
    await revertirHasta(contexto.fuente, MIGRACION);

    expect(await tablas()).not.toContain('catalogos');
    expect(await tipos()).not.toContain('estado_catalogo');
    expect(await valores('accion_auditoria')).not.toContain(
      'CATALOGO_PUBLICADO',
    );
    expect(await valores('entidad_auditoria')).not.toContain('CATALOGO');
    expect(await valores('entidad_auditoria')).toContain('IMPORTACION');
    expect(await columnas('importaciones_producto')).toEqual([
      'id',
      'nombre_archivo',
      'huella',
      'id_marca',
      'paginas',
      'fecha_creacion',
      'estado',
      'archivada_en',
      'id_vendedor',
      'estado_fotos',
      'fotos_propuestas',
    ]);
    expect(await columnas('borradores_producto')).toEqual(
      expect.arrayContaining(['ruta_foto', 'foto_heredada', 'precio_normal']),
    );

    await contexto.fuente.runMigrations({ transaction: 'each' });
    expect(await tablas()).toContain('catalogos');
    expect(await diferenciasDeEsquema()).toEqual([]);
  });

  it('con importaciones todavía en la base, la migración falla con un mensaje claro y no borra nada', async () => {
    await contexto.limpiar();
    await revertirHasta(contexto.fuente, MIGRACION);
    await insertarVendedorYMarca();
    await contexto.fuente.query(
      `INSERT INTO importaciones_producto (id, nombre_archivo, huella, id_marca, paginas, id_vendedor)
       VALUES ('00000000-0000-4000-8000-0000000002a1', 'c.pdf', $1, $2, 1, $3)`,
      ['a'.repeat(64), MARCA, VENDEDOR],
    );

    await expect(
      contexto.fuente.runMigrations({ transaction: 'each' }),
    ).rejects.toThrow(/No se puede retirar la importación/);
    expect(await tablas()).toContain('importaciones_producto');
    expect(await tablas()).not.toContain('catalogos');

    await contexto.limpiar();
    await contexto.fuente.runMigrations({ transaction: 'each' });
    expect(await diferenciasDeEsquema()).toEqual([]);
  });

  it('no se puede revertir si la bitácora ya tiene CATALOGO_PUBLICADO (nunca la borra) y nada cambia', async () => {
    await contexto.limpiar();
    await contexto.fuente.query(
      `INSERT INTO auditoria (accion, entidad, detalle) VALUES ('CATALOGO_PUBLICADO', 'CATALOGO', '{}')`,
    );
    await expect(revertirHasta(contexto.fuente, MIGRACION)).rejects.toThrow();
    expect(await tablas()).toContain('catalogos');
    expect(await valores('accion_auditoria')).toContain('CATALOGO_PUBLICADO');
    await contexto.limpiar();
    // revertirHasta ya deshizo las migraciones posteriores antes de fallar en
    // esta: se vuelven a aplicar para dejar el esquema completo.
    await contexto.fuente.runMigrations({ transaction: 'each' });
    expect(await diferenciasDeEsquema()).toEqual([]);
  });
});
