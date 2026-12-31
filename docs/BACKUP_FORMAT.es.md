# Formato de copia de seguridad y seguridad

**Read in English: [BACKUP_FORMAT.md](BACKUP_FORMAT.md).**

**Estado (revisado el 30 de diciembre de 2026):** WAVEBK2 está implementado en la web, Windows, Android e iOS. Cualquier navegador moderno (incluidos los de teléfonos y tabletas) puede crear y restaurar un WAVEBK2 en la aplicación web. Dos dispositivos web enlazados pueden mover una copia directamente a través del enlace cifrado (Ajustes → Dispositivos → Enviar una copia de tu biblioteca; limitado a 200 MiB; el dispositivo receptor confirma antes y guarda el `.wavebackup` en sus descargas, listo para la revisión de restauración). Windows, Android e iOS llevan sus propias implementaciones completas de exportación y restauración, con vuelta atrás (rollback) si algo falla. WAVEBK1 sigue siendo legible como archivo heredado, sin cifrar y sin firmar. Ninguno de los dos formatos es un servicio en la nube. Conserva los archivos originales y prueba la recuperación antes de confiar en una exportación.

Estado de verificación (30 de diciembre de 2026): la web tiene pruebas unitarias; Windows pasa el ejecutor de contratos en CI (solo el vector sintético), la compilación Release y el humo WPF; Android lleva pruebas unitarias en CI; iOS lleva XCTest y compilación de simulador en CI, pero no está verificado en hardware real (sin Mac/dispositivo Apple). Ningún recorrido completo entre plataformas está verificado de principio a fin - trata una restauración en un dispositivo nuevo como no probada hasta probarla con tus propios archivos.

## Lo que garantiza una copia de Wave

Estas propiedades se cumplen cuando la restauración termina bien; si la verificación o la restauración falla a medias, no queda ninguna biblioteca parcial.

- **Confidencialidad en reposo.** AES-256-GCM con una clave derivada de tu contraseña mediante PBKDF2-HMAC-SHA-256 (600 000 iteraciones, sal aleatoria de 16 bytes, nonce aleatorio de 8 bytes por exportación). La cabecera solo revela la clave pública del firmante, el tamaño del archivo y el número de fragmentos; las canciones y los metadatos van cifrados.
- **Integridad, comprobada antes de escribir nada.** La cabecera firmada fija el hash SHA-256 de cada fragmento cifrado y las etiquetas GCM autentican cada fragmento. La verificación rechaza cabeceras con formato incorrecto, claves públicas o firmas no válidas, cambios en el hash de los datos cifrados, etiquetas incorrectas, truncamientos y bytes sobrantes antes de escribir un solo registro.
- **Autenticidad del dispositivo que exportó.** La firma ECDSA P-256/SHA-256 demuestra que quien posee la clave privada firmó exactamente estos fragmentos cifrados. **No** establece la identidad de la persona: compara la huella SHA-256 completa de la clave pública con una obtenida por separado del dispositivo original.
- **Todo o nada al restaurar.** En la web, la restauración se confirma en una sola transacción de IndexedDB o no se hace nada; una contraseña errónea o datos alterados nunca escriben en la biblioteca. En Windows, Android e iOS, la restauración prepara archivos temporales, valida el archivo WAVEBK1 completo (forma de los registros, claves duplicadas, límites contiguos de audio) antes de tocar la biblioteca, copia mediante archivos preparados, reemplaza atómicamente los JSON de la biblioteca, y elimina los temporales en cualquier camino de fallo.
- **Sin borrados silenciosos.** Restaurar en una biblioteca web no vacía es una opción explícita (fusionar); los perfiles de artistas y órdenes de álbum existentes tienen prioridad. Nada en el flujo de copias borra tus archivos de audio originales.
- **Nada se mueve sin consentimiento.** Las transferencias entre dispositivos enlazados funcionan como oferta → aceptación; el receptor confirma antes de que se guarde nada, y el contenido permanece cifrado con la contraseña de la copia de principio a fin. El enlace nunca lleva la contraseña ni el texto en claro.
- **Comprobación de huella por consentimiento.** Antes de restaurar, Wave muestra la huella de firma y espera que la compares por un canal separado en el que confíes. La comprobación la haces tú; Wave no puede compararla por ti.
- **Excluido por diseño.** Los ajustes, los dispositivos vinculados, las carpetas elegidas y la clave de firma de las copias nunca forman parte del archivo.
- **Multilingüe.** Las pantallas y mensajes de las copias están disponibles en inglés y español en todas las plataformas (web `i18n`, Windows `Localization.cs`, Android `ui/Loc.kt`, iOS `es.lproj/Localizable.strings` generado desde el mismo `i18n/es.json`). Esta guía existe en inglés y en español (`BACKUP_FORMAT.md`), y la guía de uso cubre la seguridad de las copias en los dos idiomas.

## Lo que una copia de Wave NO garantiza

- **No hay auditoría de seguridad independiente.** Ni la criptografía ni las implementaciones han sido revisadas por terceros.
- **No hay identidad.** Una firma válida prueba que una clave firmó los bytes, nada más. La comprobación de la huella es manual.
- **No hay nube.** Nada se sube ni se guarda en ningún sitio automáticamente. Si pierdes el archivo y la contraseña, la copia se ha perdido.
- **No hay recuperación.** Wave no puede recuperar una contraseña olvidada. Borrar los datos de la app cambia la identidad del dispositivo; las copias firmadas antiguas siguen pudiendo descifrarse, pero deben compararse con la huella registrada previamente.
- **No hay margen de memoria para bibliotecas enormes.** El cifrado va por fragmentos, pero la exportación y la restauración crean representaciones completas en memoria (Blob) y la detección de duplicados calcula el hash de una canción completa cada vez (hasta el límite de 200 MiB por importación). Las colecciones grandes necesitan mucho espacio y memoria, y pueden fallar de forma segura; no es un archivo en streaming ilimitado.
- **No hay reparación selectiva.** Los fragmentos que falten o estén dañados anulan toda la restauración; no hay salvamento parcial ni atajo de interoperabilidad nativa. Las comprobaciones estructurales de WAVEBK1 no pueden probar la integridad ni la procedencia.
- **Los recorridos entre plataformas no están verificados de principio a fin** (web ↔ nativa), ni nada de iOS más allá de CI (sin Mac/dispositivo Apple). Pruébalo con tus propios archivos antes de fiarte de una restauración.
- **Sin TURN y sin garantía de conectividad** para el envío por enlace; algunas redes no pueden conectar.

## Estructura de WAVEBK2

- Bytes 0–7: ASCII `WAVEBK2\n`; bytes 8–11: longitud de la cabecera JSON en little-endian sin signo. La cabecera tiene como máximo 2 MiB.
- La cabecera JSON en UTF-8 tiene `signed` y `signature`. `signed` tiene las propiedades ordenadas `version` (2), `publicKey` (punto P-256 sin comprimir de 65 bytes en hex), `salt` (16 bytes hex), `nonce` (8 bytes hex), `size` (número de bytes en claro) y `hashes` (digests SHA-256 en hex, ordenados, de los fragmentos cifrados). `signature` es la firma ECDSA P-256/SHA-256 sin procesar de 64 bytes en formato IEEE P1363 `r || s`, en hex, sobre los bytes UTF-8 de `JSON.stringify(signed)`. El orden exacto de las propiedades y la serialización JSON compacta forman parte del contrato de firma de esta versión. Los datos no reconocidos o con formato incorrecto deben fallar en cerrado.
- La carga útil son fragmentos consecutivos de texto cifrado AES-256-GCM (1 MiB de texto en claro cada uno excepto el último, cada uno seguido de su etiqueta de 16 bytes). El IV de 96 bits es el nonce aleatorio de 8 bytes seguido del índice del fragmento como uint32 big-endian, empezando en cero. La clave es PBKDF2-HMAC-SHA-256 de la contraseña en UTF-8, sal aleatoria de 16 bytes, 600 000 iteraciones. No hay datos autenticados adicionales; la firma vincula el nonce, la sal, el tamaño, el orden y el hash SHA-256 de cada fragmento cifrado/etiqueta. El texto en claro total está limitado a 16 384 MiB. La contraseña está limitada a 1 024 bytes UTF-8.
- El texto en claro es exactamente un archivo WAVEBK1. Ese archivo empieza con `WAVEBK1\n`, una longitud de manifiesto uint32 little-endian (máximo 32 MiB), un manifiesto JSON en UTF-8 versión 1, seguido de los bytes de audio originales descritos por desplazamientos y longitudes. Los ajustes, los dispositivos vinculados, las carpetas elegidas y la clave de firma de las copias están excluidos.

Una contraseña sintética conocida públicamente y un vector de prueba viven en `src/data/backup/fixtures/v2.json`. Su sal y nonce fijos son datos de prueba, nada más. Los contratos de Windows incluyen un verificador/descifrador experimental de WAVEBK2 para este vector, **no** una función de copia o restauración integrada. Escribe texto en claro que no es de confianza a un flujo preparado: quien lo llama debe descartar ese flujo en cualquier fallo y validar el archivo WAVEBK1 completo antes de tocar una biblioteca. El verificador actualmente acepta solo el esquema de cabecera firmada V2 canónico de la web.

La cabecera revela la clave pública del firmante, el tamaño del archivo y el número de fragmentos; la música y los metadatos van cifrados. Cada exportación usa una sal y un nonce nuevos. La fortaleza de la contraseña importa: elige una contraseña larga y única y guárdala por separado. Una firma verifica que quien posee la clave privada firmó exactamente estos fragmentos cifrados; **no** establece la identidad de la persona ni confía por sí sola en un dispositivo. Un navegador/origen o dispositivo comprometido puede usar su clave almacenada no extraíble.

## Revisión y restauración

La verificación rechaza cabeceras con formato incorrecto, claves públicas/firmas no válidas, cambios en el hash de los datos cifrados, etiquetas GCM incorrectas, truncamientos y bytes sobrantes. Una contraseña errónea o datos alterados nunca escriben en IndexedDB. El archivo se comprueba por la forma de los registros, claves de registro duplicadas y límites contiguos de audio válidos. En la revisión, el audio local byte a byte y las referencias repetidas de YouTube se cuentan con los bytes/IDs reales, no confiando en los metadatos. Puedes omitirlos opcionalmente: Wave conserva los metadatos de la primera canción y reasigna las referencias de listas, orden de álbum e historial. Sin esa opción, conserva todos los registros. Títulos parecidos o codificaciones distintas no son duplicados exactos.

La restauración es todo o nada en una sola transacción de IndexedDB. La interfaz web añade una copia a una biblioteca existente sin reemplazar los registros existentes. Los IDs de canciones, listas y reproducciones que colisionan se reasignan; las referencias de listas e historial siguen a las canciones restauradas. Los perfiles de artistas y órdenes de álbum existentes tienen prioridad sobre entradas con la misma clave en la copia. La revisión de duplicados compara las canciones dentro de la copia, no con las canciones existentes, así que una fusión puede mantener audio duplicado. El valor por defecto de bajo nivel sigue exigiendo una biblioteca vacía; la fusión es una opción explícita. Cierra las demás pestañas de Wave; los fallos de almacenamiento/cuota anulan la transacción. No hay reparación selectiva, interoperabilidad nativa ni recuperación de fragmentos ausentes/dañados. Las comprobaciones estructurales de WAVEBK1 no pueden probar su integridad ni su procedencia.

Los flujos de restauración nativos reflejan esto: descifrar a un archivo preparado, validar el archivo completo, preparar cada archivo de audio y carátula, y luego intercambiar atómicamente la biblioteca/listas/historial; ante cualquier fallo se eliminan las copias preparadas y los archivos de biblioteca anteriores permanecen (el JSON anterior se restaura desde copias en memoria donde la plataforma las guarda). Los temporales se borran tanto en éxito como en fallo. No lo trates como una garantía verificada en cualquier camino de error en cualquier dispositivo hasta que exista la suite de recorridos entre plataformas.

## Estado de implementación por plataforma

| Plataforma       | Exportar/restaurar | Implementación                                                                                                                                                      | Verificación                                                                                                                                               |
| ---------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web (referencia) | Sí                 | IndexedDB, restauración en una transacción, revisión de duplicados                                                                                                  | Pruebas unitarias (`backup-v2`, `linkBackup`); la suite completa de navegador no es una puerta; recorridos a nativas no verificados                        |
| Windows          | Sí                 | `BackupArchive.cs` con preparación + JSON atómico y cuarentena `.bak`/`.corrupt`; `WaveBackup.cs` descifrado por streaming; el rollback borra las copias preparadas | Contratos CI (verificador experimental solo del vector), compilación Release, humo WPF; no compilado ni ejercitado en este entorno                         |
| Android          | Sí                 | `BackupArchive.kt` con preparación en caché, JSON atómico (`library.json`, `playlists.json`, `history.json`), parseo `optString` resistente                         | Pruebas unitarias (`BackupFormatTest`, `BackupRoundTripTest`) en CI; sin paso por dispositivo real; reintentos intermitentes de runners CI por Robolectric |
| iOS              | Sí                 | `WaveBackup.swift` / `BackupArchive.swift` con preparación + JSON atómico; `WaveBackupTests.swift`                                                                  | Solo simulador en CI; no verificado en hardware real (sin Mac/dispositivo Apple)                                                                           |

## Mover una copia entre dispositivos

- **Dispositivos web enlazados:** Ajustes → Dispositivos → Enviar una copia de tu biblioteca. El dispositivo emisor ofrece el archivo exacto que elijas; el receptor confirma antes, y la copia se transmite con verificación SHA-256 y acaba en sus descargas. La copia permanece cifrada con la contraseña que elegiste al crearla - el enlace nunca lleva la contraseña ni el texto en claro. El receptor la restaura desde Ajustes → Almacenamiento como cualquier otra copia. Ambos dispositivos deben ejecutar la web en 0.3.0 o posterior. Las apps nativas aún no implementan los mensajes de copia por el enlace (los mensajes siguen siendo solo web).
- **Cualquier otra combinación (apps nativas, otros navegadores, máquinas sin conexión):** copia el archivo `.wavebackup`. En el destino, abre la aplicación web, ve a Ajustes → Almacenamiento, elige Abrir una copia y sigue la revisión - o usa el flujo de restauración de la app de destino (Ajustes → Backup en Windows; Ajustes → Copia de la biblioteca en Android e iOS). Trata la restauración en destino como no verificada hasta comprobarla con datos no críticos.
- **Bibliotecas demasiado grandes para el enlace (más de 200 MiB):** mueve el archivo. El camino es el mismo flujo de revisión.

## Soporte multilingüe

La función de copias se publica en inglés y español en todas las plataformas:

- Web: `i18n/es.json` y el diccionario en línea (`src/i18n/dictionary.ts`); las secciones de copia de la guía de uso están escritas en los dos idiomas.
- Windows: `platforms/windows/Wave.Windows/Localization.cs` (todas las cadenas de copias y enlazado llevan traducción al español).
- Android: `platforms/android/app/src/main/java/io/github/jaimegaming/wave/ui/Loc.kt` (mapa de español; la app sigue el idioma del sistema o el elegido).
- iOS: `platforms/ios/Wave/es.lproj/Localizable.strings`, generado por `npm run build:i18n` desde el mismo `i18n/es.json`.

## Lo que falta para poder afirmar soporte nativo completo

La exportación/importación de producción y el rollback seguro ya están **implementados** en Windows, Android e iOS. Lo que falta es verificación y endurecimiento, no construcción:

- Recorridos completos en ambos sentidos en cada pareja de plataformas, con archivos reales, contraseñas erróneas, manipulación, truncamiento, agotamiento de cuota e interrupciones de la restauración.
- Pasos por dispositivo real en Android y Windows; en iOS, cualquier paso - **bloqueado hoy: no se dispone de un Mac ni de un dispositivo Apple para el desarrollo.**
- Una revisión criptográfica/de seguridad independiente de WAVEBK2 y de sus cuatro implementaciones.
- Una decisión sobre los mensajes de copia por el enlace en las apps nativas (hoy solo web) y sobre los mensajes de sincronización (solo web).
- Una UX de confirmación de huella en nativas tan clara como la pantalla de revisión de la web.

Un envoltorio compartido o un fixture sintético no equivale a interoperabilidad completa de bibliotecas.
