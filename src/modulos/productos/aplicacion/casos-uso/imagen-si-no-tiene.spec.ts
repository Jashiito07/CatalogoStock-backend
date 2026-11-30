import { Dinero } from '../../../../compartido/dominio/dinero.js';
import { Producto } from '../../dominio/producto.js';
import { ProductosServicio } from '../productos.servicio.js';
import { ActualizarProductoCasoUso } from './actualizar-producto.caso-uso.js';
import { AgregarImagenCasoUso } from './agregar-imagen.caso-uso.js';
import { CrearProductoCasoUso } from './crear-producto.caso-uso.js';
import {
  AuditoriaFalsa,
  DirectorioMarcasEnMemoria,
  generadorIdSecuencial,
  ID_MARCA_ACTIVA,
  ID_VENDEDOR,
  INICIO,
  ProductoRepositorioEnMemoria,
  RelojFalso,
  UnidadDeTrabajoFalsa,
} from './dobles.prueba-spec.js';
import {
  AlmacenImagenesEnMemoria,
  cabeceraJpg,
  ImagenRepositorioEnMemoria,
  ProcesadorImagenesFalso,
} from './dobles-imagen.prueba-spec.js';

const ID_PRODUCTO = '00000000-0000-4000-8000-0000000000c1';
const OTRO_VENDEDOR = '00000000-0000-4000-8000-0000000000ab';

function producto(id: string): Producto {
  return Producto.reconstituir({
    id,
    idVendedor: ID_VENDEDOR,
    nombre: 'Crema',
    codigo: '43873',
    marcaId: ID_MARCA_ACTIVA,
    precio: Dinero.desdeTexto('10.00'),
    descripcion: '',
    disponibilidad: 'DISPONIBLE',
    creadoEn: INICIO,
    actualizadoEn: INICIO,
  });
}

describe('D-64: la foto propuesta de la importación solo se agrega a un producto sin imágenes', () => {
  let productos: ProductoRepositorioEnMemoria;
  let imagenes: ImagenRepositorioEnMemoria;
  let almacen: AlmacenImagenesEnMemoria;
  let procesador: ProcesadorImagenesFalso;
  let auditoria: AuditoriaFalsa;
  let agregar: AgregarImagenCasoUso;
  let servicio: ProductosServicio;

  beforeEach(async () => {
    productos = new ProductoRepositorioEnMemoria();
    await productos.crear(producto(ID_PRODUCTO));
    imagenes = new ImagenRepositorioEnMemoria();
    almacen = new AlmacenImagenesEnMemoria();
    procesador = new ProcesadorImagenesFalso();
    const unidad = new UnidadDeTrabajoFalsa();
    auditoria = new AuditoriaFalsa(unidad);
    const reloj = new RelojFalso();
    const marcas = new DirectorioMarcasEnMemoria();
    agregar = new AgregarImagenCasoUso(
      productos,
      imagenes,
      almacen,
      procesador,
      generadorIdSecuencial(),
      reloj,
      unidad,
      auditoria,
    );
    servicio = new ProductosServicio(
      productos,
      new CrearProductoCasoUso(productos, marcas, generadorIdSecuencial(), reloj, unidad, auditoria),
      new ActualizarProductoCasoUso(productos, marcas, reloj, unidad, auditoria),
      agregar,
    );
  });

  it('sin imágenes: la procesa como cualquier subida (D-62) y registra IMAGEN_AGREGADA', async () => {
    expect(await servicio.agregarImagenSiNoTiene(ID_VENDEDOR, ID_PRODUCTO, cabeceraJpg())).toBe(true);

    expect(imagenes.imagenes).toHaveLength(1);
    expect(imagenes.imagenes[0]).toMatchObject({ orden: 0, conMiniatura: true });
    expect(procesador.llamadas).toBe(1);
    expect(almacen.archivos.size).toBe(2);
    expect(auditoria.acciones()).toEqual(['IMAGEN_AGREGADA']);
  });

  it('con una imagen ya: no cambia nada, no procesa ni registra, y devuelve false', async () => {
    await agregar.ejecutar({ idVendedor: ID_VENDEDOR, idProducto: ID_PRODUCTO, contenido: cabeceraJpg() });

    expect(
      await agregar.ejecutarSiNoTiene({
        idVendedor: ID_VENDEDOR,
        idProducto: ID_PRODUCTO,
        contenido: cabeceraJpg(),
      }),
    ).toBeNull();
    expect(await servicio.agregarImagenSiNoTiene(ID_VENDEDOR, ID_PRODUCTO, cabeceraJpg())).toBe(false);
    expect(imagenes.imagenes).toHaveLength(1);
    expect(procesador.llamadas).toBe(1);
    expect(auditoria.acciones()).toEqual(['IMAGEN_AGREGADA']);
  });

  it('D-60: el producto de otro Vendedor → 404; un archivo que no es imagen → 415, como en la subida normal', async () => {
    await expect(
      servicio.agregarImagenSiNoTiene(OTRO_VENDEDOR, ID_PRODUCTO, cabeceraJpg()),
    ).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
    await expect(
      servicio.agregarImagenSiNoTiene(ID_VENDEDOR, ID_PRODUCTO, new TextEncoder().encode('texto')),
    ).rejects.toMatchObject({ categoria: 'CONTENIDO_NO_ADMITIDO' });
    expect(imagenes.imagenes).toHaveLength(0);
  });
});
