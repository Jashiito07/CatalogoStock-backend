import { ProductosServicio } from '../productos.servicio.js';
import { ActualizarProductoCasoUso } from './actualizar-producto.caso-uso.js';
import { CrearProductoCasoUso } from './crear-producto.caso-uso.js';
import {
  AuditoriaFalsa,
  DirectorioMarcasEnMemoria,
  generadorIdSecuencial,
  ID_MARCA_ACTIVA,
  ID_VENDEDOR,
  ProductoRepositorioEnMemoria,
  RelojFalso,
  UnidadDeTrabajoFalsa,
} from './dobles.prueba-spec.js';

describe('D-57: código del producto (único por Vendedor y marca entre los no eliminados)', () => {
  let repositorio: ProductoRepositorioEnMemoria;
  let auditoria: AuditoriaFalsa;
  let servicio: ProductosServicio;

  beforeEach(() => {
    repositorio = new ProductoRepositorioEnMemoria();
    const marcas = new DirectorioMarcasEnMemoria();
    const unidad = new UnidadDeTrabajoFalsa();
    auditoria = new AuditoriaFalsa(unidad);
    const reloj = new RelojFalso();
    servicio = new ProductosServicio(
      repositorio,
      new CrearProductoCasoUso(
        repositorio,
        marcas,
        generadorIdSecuencial(),
        reloj,
        unidad,
        auditoria,
      ),
    );
  });

  const crear = (extra: Record<string, unknown> = {}) =>
    servicio.crear({
      idVendedor: ID_VENDEDOR,
      nombre: 'Crema',
      marcaId: ID_MARCA_ACTIVA,
      precio: '30.00',
      ...extra,
    });

  it('crear con código lo guarda y lo devuelve; sin código queda en null', async () => {
    expect((await crear({ codigo: '43873' })).codigo).toBe('43873');
    expect((await crear({ nombre: 'Otro' })).codigo).toBeNull();
  });

  it('el mismo código en la misma marca → CODIGO_DUPLICADO (409); no se crea el segundo', async () => {
    await crear({ codigo: '43873' });

    await expect(crear({ codigo: '43873', nombre: 'Otro' })).rejects.toMatchObject({
      codigo: 'CODIGO_DUPLICADO',
      categoria: 'CONFLICTO',
    });
    expect(repositorio.productos).toHaveLength(1);
  });

  it('un código inválido → DATOS_INVALIDOS', async () => {
    await expect(crear({ codigo: 'con espacio' })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
    });
  });

  it('un producto eliminado no bloquea su código', async () => {
    const primero = await crear({ codigo: '43873' });
    repositorio.eliminados.add(primero.id);

    await expect(crear({ codigo: '43873', nombre: 'Nuevo' })).resolves.toMatchObject({
      codigo: '43873',
    });
  });

  it('cambiar el código de un producto a uno ya usado en la marca → CODIGO_DUPLICADO', async () => {
    await crear({ codigo: '1' });
    const otro = await crear({ codigo: '2', nombre: 'Otro' });
    const actualizar = new ActualizarProductoCasoUso(
      repositorio,
      new DirectorioMarcasEnMemoria(),
      new RelojFalso(),
      new UnidadDeTrabajoFalsa(),
      auditoria,
    );

    await expect(
      actualizar.ejecutar({
        idVendedor: ID_VENDEDOR,
        idProducto: otro.id,
        cambios: { codigo: '1' },
      }),
    ).rejects.toMatchObject({ codigo: 'CODIGO_DUPLICADO' });
  });
});
