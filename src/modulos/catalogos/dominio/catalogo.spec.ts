import {
  Catalogo,
  esNombreArchivoCatalogo,
  TAMANIO_MAXIMO_CATALOGO_BYTES,
  tieneFirmaPdf,
  validarArchivoCatalogo,
  validarMarcaIdCatalogo,
  validarNombreCatalogo,
  esTamanioPagina,
  nombreArchivoPagina,
} from './catalogo.js';

const AHORA = new Date('2026-12-01T15:00:00.000Z');
const ID = '00000000-0000-4000-8000-0000000000c1';
const MARCA = '00000000-0000-4000-8000-0000000000B1';

const bytes = (texto: string) => new TextEncoder().encode(texto);

const con = (tamanioBytes: number) => () =>
  Catalogo.crear({
    id: ID,
    idVendedor: 'v1',
    marcaId: MARCA,
    nombre: 'Campaña',
    tamanioBytes,
    ahora: AHORA,
  });

const nuevo = () =>
  Catalogo.crear({
    id: ID,
    idVendedor: 'v1',
    marcaId: MARCA,
    nombre: '  Campaña   12 · 2026 ',
    tamanioBytes: 1234,
    ahora: AHORA,
  });

describe('Catalogo (D-65, RF-CAT-01)', () => {
  it('se crea VIGENTE, con el nombre recortado, la marca en minúsculas y la ruta catalogos/<uuid>.pdf', () => {
    const catalogo = nuevo();
    expect(catalogo.aPublico()).toEqual({
      id: ID,
      nombre: 'Campaña 12 · 2026',
      marcaId: MARCA.toLowerCase(),
      tamanioBytes: 1234,
      estado: 'VIGENTE',
      // D-91: la lectura del PDF empieza pendiente.
      estadoLectura: 'PENDIENTE',
      estadoPaginas: 'PENDIENTE',
      totalPaginas: null,
      creadoEn: AHORA,
      archivadoEn: null,
    });
    expect(catalogo.conLectura('LISTA').estadoLectura).toBe('LISTA');
    expect(catalogo.estadoLectura).toBe('PENDIENTE');
    expect(catalogo.nombreArchivo).toBe(`${ID}.pdf`);
    expect(catalogo.rutaArchivo).toBe(`catalogos/${ID}.pdf`);
    expect(catalogo.perteneceA('v1')).toBe(true);
    expect(catalogo.perteneceA('v2')).toBe(false);
  });

  it('archivar pasa a ARCHIVADO con la fecha; archivar otra vez no cambia la fecha', () => {
    const despues = new Date('2026-12-02T10:00:00.000Z');
    const archivado = nuevo().archivar(despues);
    expect(archivado.estado).toBe('ARCHIVADO');
    expect(archivado.archivadoEn).toEqual(despues);
    expect(archivado.archivar(new Date('2027-01-01')).archivadoEn).toEqual(
      despues,
    );
  });

  it('el Cliente solo ve los VIGENTE de marcas activas', () => {
    const vigente = nuevo();
    expect(vigente.visibleParaCliente(true)).toBe(true);
    expect(vigente.visibleParaCliente(false)).toBe(false);
    expect(vigente.archivar(AHORA).visibleParaCliente(true)).toBe(false);
  });

  it('valida el nombre: 2 a 80 caracteres', () => {
    expect(validarNombreCatalogo('Ab')).toBe('Ab');
    expect(validarNombreCatalogo('x'.repeat(80))).toHaveLength(80);
    for (const malo of ['A', '   ', 'x'.repeat(81), 12, undefined]) {
      expect(() => validarNombreCatalogo(malo)).toThrow(
        expect.objectContaining({ codigo: 'DATOS_INVALIDOS' }),
      );
    }
  });

  it('valida el marcaId como UUID', () => {
    expect(validarMarcaIdCatalogo(MARCA)).toBe(MARCA.toLowerCase());
    expect(() => validarMarcaIdCatalogo('abc')).toThrow(
      expect.objectContaining({ codigo: 'DATOS_INVALIDOS' }),
    );
  });

  it('la firma real %PDF- decide el tipo (415 si no); más de 60 MB → 413', () => {
    expect(tieneFirmaPdf(bytes('%PDF-1.4\n'))).toBe(true);
    expect(tieneFirmaPdf(bytes('%PDF'))).toBe(false);
    expect(tieneFirmaPdf(bytes('<html>'))).toBe(false);
    expect(tieneFirmaPdf(new Uint8Array())).toBe(false);
    expect(() => validarArchivoCatalogo(bytes('%PDF-1.7 x'))).not.toThrow();
    expect(() => validarArchivoCatalogo(bytes('GIF89a'))).toThrow(
      expect.objectContaining({ codigo: 'TIPO_NO_ADMITIDO' }),
    );
    expect(() => validarArchivoCatalogo(new Uint8Array())).toThrow(
      expect.objectContaining({ codigo: 'TIPO_NO_ADMITIDO' }),
    );
    const enorme = new Uint8Array(TAMANIO_MAXIMO_CATALOGO_BYTES + 1);
    enorme.set(bytes('%PDF-'));
    expect(() => validarArchivoCatalogo(enorme)).toThrow(
      expect.objectContaining({ codigo: 'ARCHIVO_DEMASIADO_GRANDE' }),
    );
  });

  it('crear rechaza un tamaño de 0 o mayor de 60 MB', () => {
    expect(con(0)).toThrow(expect.objectContaining({ codigo: 'TIPO_NO_ADMITIDO' }));
    expect(con(TAMANIO_MAXIMO_CATALOGO_BYTES + 1)).toThrow(
      expect.objectContaining({ codigo: 'ARCHIVO_DEMASIADO_GRANDE' }),
    );
  });

  it('solo admite nombres de archivo <uuid>.pdf (sin rutas)', () => {
    expect(esNombreArchivoCatalogo(`${ID}.pdf`)).toBe(true);
    for (const malo of [
      `../${ID}.pdf`,
      `${ID}.PDF`,
      `${ID}.pdf/x`,
      'catalogo.pdf',
      `${ID.toUpperCase()}.pdf`,
    ]) {
      expect(esNombreArchivoCatalogo(malo)).toBe(false);
    }
  });

  describe('D-119: páginas como imágenes para la revista', () => {
    it('empiezan PENDIENTE y el total solo existe cuando están LISTA', () => {
      const catalogo = nuevo();
      expect(catalogo.estadoPaginas).toBe('PENDIENTE');
      expect(catalogo.totalPaginas).toBeNull();
      expect(catalogo.conPaginas('PROCESANDO', 12).totalPaginas).toBeNull();
      const lista = catalogo.conPaginas('LISTA', 12);
      expect(lista).toMatchObject({ estadoPaginas: 'LISTA', totalPaginas: 12 });
      expect(lista.aPublico()).toMatchObject({ estadoPaginas: 'LISTA', totalPaginas: 12 });
      expect(lista.conPaginas('FALLIDA').totalPaginas).toBeNull();
    });

    it('una página existe solo si está dentro del total y las páginas están listas', () => {
      const lista = nuevo().conPaginas('LISTA', 3);
      expect(lista.tienePagina(1)).toBe(true);
      expect(lista.tienePagina(3)).toBe(true);
      expect(lista.tienePagina(0)).toBe(false);
      expect(lista.tienePagina(4)).toBe(false);
      expect(lista.tienePagina(1.5)).toBe(false);
      expect(nuevo().tienePagina(1)).toBe(false);
    });

    it('nombres de archivo y tamaños de página', () => {
      expect(nombreArchivoPagina(7, 'grande')).toBe('7.webp');
      expect(nombreArchivoPagina(7, 'miniatura')).toBe('7-m.webp');
      expect(esTamanioPagina('miniatura')).toBe(true);
      expect(esTamanioPagina('mediana')).toBe(false);
      expect(nuevo().carpetaPaginas).toBe(ID);
    });
  });
});
