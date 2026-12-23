import type { AvisoPrivacidad } from '../../dominio/aviso-privacidad.js';

/**
 * Aviso de privacidad de CatálogoStock (RNF-16, D-11).
 *
 * BORRADOR PROVISIONAL (D-15): el autor o el facilitador deben revisarlo
 * antes de publicar la app. Al cambiar el texto hay que cambiar `version`:
 * los registros nuevos deben aceptar la versión vigente.
 */
export const AVISO_PRIVACIDAD_VIGENTE: AvisoPrivacidad = Object.freeze({
  version: '2026-12-5',
  titulo: 'Aviso de privacidad de CatálogoStock',
  vigenteDesde: new Date('2026-12-22T00:00:00-05:00'),
  contenido: `PROVISIONAL – revisar antes de publicar

# Aviso de privacidad de CatálogoStock

Este aviso explica qué datos personales recogemos cuando usas CatálogoStock, para qué los usamos y qué derechos tienes, de acuerdo con la Ley Orgánica de Protección de Datos Personales del Ecuador.

## 1. Responsable del tratamiento

El responsable de tus datos es la persona vendedora que administra esta tienda en CatálogoStock. Sus datos de contacto se completarán antes de publicar la app.

## 2. Datos que recogemos

- **Datos de tu cuenta:** nombre, correo electrónico, número de celular, fecha de nacimiento y clave. La fecha de nacimiento solo se usa para comprobar que eres mayor de 18 años. La clave se guarda cifrada con un método que no permite recuperarla; nadie puede verla.
- **Ingreso con Google, solo si lo eliges:** tu nombre, tu correo y el identificador de tu cuenta de Google. No recibimos tu contraseña de Google.
- **Tus pedidos:** productos, cantidades, precios, estados, fechas y la nota que escribas.
- **Datos de quien recibe:** si tu pedido es para otra persona, su nombre, celular y ciudad. Pide su permiso antes de escribirlos.
- **Cómo recibes tu pedido:** si lo retiras, si va por delivery (tu dirección, si la escribes) o por encomienda (la ciudad de destino y el transporte que prefieras). Si prefieres enviar tu ubicación, lo haces tú por WhatsApp: CatálogoStock no la guarda.
- **Tus pagos:** si pagas por transferencia, en efectivo o una parte de cada forma, y los comprobantes que subas. El servidor lee el texto de la imagen de forma automática solo para avisar si no parece un comprobante o si ya se usó; no guarda ese texto y la decisión es de la persona vendedora. Nunca guardamos números de tarjeta, códigos de seguridad ni claves bancarias.
- **Registro de actividad:** guardamos las acciones importantes de la cuenta (registro, inicio y cierre de sesión). Si alguien intenta iniciar sesión sin éxito o pide un código de seguridad, guardamos el correo que escribió, aunque no exista una cuenta con ese correo, para detectar intentos de acceso indebidos. Nunca guardamos la clave intentada.

## 3. Para qué usamos tus datos

- Crear y proteger tu cuenta.
- Mostrarte el catálogo y gestionar tus pedidos, pagos y entregas.
- Comunicarnos contigo sobre tus pedidos, por ejemplo por WhatsApp.
- Prevenir accesos indebidos y fraudes.

No usamos tus datos para publicidad ni los vendemos.

## 4. Con quién compartimos tus datos

La persona vendedora ve tus datos de contacto, tus pedidos y los datos de quien recibe, para atenderlos. Además usamos estos servicios, solo para que la app funcione:

- **Google:** comprueba tu identidad si eliges entrar con Google y envía los correos con los códigos de seguridad.
- **Railway:** aloja el servidor y la base de datos.
- **Cloudflare R2:** guarda los archivos, como los comprobantes.

Los servidores de estos servicios pueden estar fuera del Ecuador.

## 5. Cuánto tiempo conservamos tus datos

Tus datos se conservan mientras tu cuenta esté activa. Tienes 30 días desde el registro para verificar tu correo; si no lo verificas, la cuenta se elimina automáticamente. Si eliminas tu cuenta, tus datos personales se anonimizan de forma irreversible, también tu correo en el registro de actividad. De tus pedidos se borran la nota, los datos de quien recibe y la dirección o el destino de entrega; los productos, los montos y las fechas se conservan para la contabilidad de la tienda.

Además, cada día borramos automáticamente:

- las sesiones cerradas o vencidas, 30 días después;
- los códigos de seguridad, 24 horas después de vencer o de usarse;
- los registros de actividad que guardan un correo intentado, a los 90 días.

Los comprobantes de pago se conservan como respaldo contable, también después de eliminar la cuenta, y pueden mostrar el nombre del titular de la cuenta bancaria. Solo los ve la persona vendedora.

## 6. Tus derechos

Puedes pedir en cualquier momento el acceso, la rectificación, la actualización o la eliminación de tus datos, oponerte a su tratamiento o pedir su portabilidad, como reconoce la Ley Orgánica de Protección de Datos Personales del Ecuador. Para hacerlo, escribe a la persona vendedora por los medios de contacto de la tienda.

## 7. Aceptación

Al crear tu cuenta declaras que leíste este aviso y que aceptas el tratamiento de tus datos descrito aquí. Si el aviso cambia, publicaremos la nueva versión con su fecha.
`,
});
