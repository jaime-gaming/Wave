# Wave: tu música, en tu espacio

[**Abrir Wave**](https://wave.jaime-gaming.com) · [Descargas](https://github.com/jaime-gaming/Wave/releases) · [English](../README.md) · [Documentación](README.md) · [Guía de uso](USER_GUIDE.es.md) · [Cambios](../CHANGELOG.md)

![Inicio de Wave en la web con una colección de música](media/home-desktop.png)

Wave es un reproductor privado y local para los archivos que ya tienes. Añade tu música, crea
listas, sigue las letras sincronizadas y redescubre lo que escuchas con Daily Mixes y Remix.
También puedes usar las aplicaciones nativas para Windows, Android e iOS (la de iOS aún no se ha verificado por
completo: no se dispone de un Mac ni de un dispositivo Apple). Sin cuenta ni suscripción de
Wave, sin catálogo de streaming, sin anuncios ni telemetría: la reproducción local y tu historial
se quedan en tu dispositivo.

**Candidata a publicación:** Wave **0.3.0** describe este código y está prevista para el 28 de diciembre de 2026. Aún no está publicada — la release v0.3.0 de GitHub es un borrador y no existe la etiqueta; comprueba la
[página de versiones](https://github.com/jaime-gaming/Wave/releases) para ver los archivos adjuntos
cuando se publique; la versión 0.2.2 es la última publicada. La web pública puede ir por delante o por detrás. **Documentación revisada
el 28 de diciembre de 2026** — indica claramente qué no está verificado, incluida la app de iOS
(no se dispone de un Mac ni de un dispositivo Apple para el desarrollo).

## Empezar

1. Abre [wave.jaime-gaming.com](https://wave.jaime-gaming.com) en un navegador moderno.
2. Pulsa **Añadir música** y elige tus archivos (o una carpeta).
3. Dale a reproducir. También puedes instalar la aplicación web si tu navegador lo permite.

Tus archivos no se suben para reproducirlos. Conserva los originales: borrar los datos del
navegador o desinstalar la aplicación elimina las copias que guarda Wave. La compatibilidad de
formatos y de códecs depende del navegador.

Cada aplicación nativa tiene su **biblioteca independiente** (instalar otra no mueve tu música):

| Plataforma  | Cómo empezar                                                                                           | A tener en cuenta                                                                                                                                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Android** | Descarga el APK desde [Releases](https://github.com/jaime-gaming/Wave/releases).                       | Las actualizaciones sobre una instalación existente requieren la misma clave de firma.                                                                                                                                                                                 |
| **Windows** | Descarga `Wave.exe` desde [Releases](https://github.com/jaime-gaming/Wave/releases). Un único archivo. | Si Windows avisa de una aplicación desconocida, no desactives la protección: verifica la suma SHA-256.                                                                                                                                                                 |
| **iOS**     | Compila el [proyecto SwiftUI](../platforms/ios/README.md) con Xcode 26.                                | Sin IPA firmado todavía: solo código fuente y simulador. Un dispositivo físico necesita tu propia firma. **No verificada por completo: no se dispone de un Mac ni de un dispositivo Apple para el desarrollo de Wave, así que nada se ha ejecutado en hardware real.** |

Detalles y límites por plataforma: [comparativa de plataformas](PLATFORMS.md).

## Qué puedes hacer

- **Organizar tu colección** — canciones, álbumes (reordenables con "Orden de álbum"), artistas, favoritos y listas con portada; importa MP3, WAV, M4A, OGG, FLAC, Opus y WebM.
- **Buscar en todo** — títulos, artistas, álbumes, géneros, años y tus letras guardadas, en local, sin enviar consultas a ningún servicio.
- **Escuchar a tu manera** — cola, transiciones Mix, Daily Mixes locales y Resúmenes Remix. La calidad depende de las grabaciones y del dispositivo.
- **Seguir las letras** — importa LRC o texto plano; la búsqueda en línea opcional envía los datos de la canción al proveedor que elijas (desactivada por defecto).
- **Traer listas de otros servicios (web)** — pega un enlace público de Spotify, YouTube o Deezer, una lista de texto o un archivo M3U/CSV; revisa las coincidencias antes de crearla. No se descarga audio.
- **Crear un clip (web)** — 20 s de una canción local más un final de 5 s con el logo, exportado como MP4; descárgalo o compártelo donde sea compatible.
- **Enlazar tus dispositivos** — enlazado v2 opcional en Ajustes → Dispositivos, en cada aplicación: **Emparejar** (código y verificación de seis dígitos), **transferir** (pedir canciones o enviar una copia cifrada de la biblioteca) y **sincronizar** bibliotecas — la sincronización es solo web hoy; las apps nativas implementan el emparejamiento y las transferencias.

## Dónde funciona

«Sí» indica que la función existe en el código actual, no que sea idéntica en todas las
plataformas. Consulta las notas de la versión para saber qué llega en cada descarga.

| Función                                     | Web                                       | Windows | Android                    | iOS                        |
| ------------------------------------------- | ----------------------------------------- | ------- | -------------------------- | -------------------------- |
| Biblioteca local, listas y búsqueda         | Sí                                        | Sí      | Sí                         | Sí                         |
| Mix, letras y Daily Mix                     | Sí                                        | Sí      | Sí                         | Sí, Daily Mix más sencillo |
| Resúmenes de escucha Remix                  | Sí                                        | Sí      | Sí                         | Sí                         |
| Letras en línea opcionales                  | Sí                                        | Sí      | Sí                         | Sí, LRCLIB                 |
| Datos de canciones en línea opcionales      | Smart Fill y editor                       | Aún no  | Aún no                     | Búsqueda explícita         |
| YouTube                                     | Búsqueda, enlaces y reproductor integrado | Aún no  | Vista previa independiente | Vista previa independiente |
| Enlazar dispositivos y transferir canciones | Sí, en Ajustes → Dispositivos             | Sí      | Sí                         | Sí                         |
| Copia cifrada y restauración                | Sí                                        | Sí      | Sí                         | Sí                         |

Las bibliotecas de las cuatro aplicaciones son independientes y no se sincronizan solas, por diseño.

## Capturas

Capturas del código actual con bibliotecas de demostración; no son pruebas en dispositivos físicos
ni de calidad de audio. [Cómo se generan las capturas](SCREENSHOTS.md) (en inglés).

### Web

| Reproductor                                                            | Remix                                                           |
| ---------------------------------------------------------------------- | --------------------------------------------------------------- |
| ![Reproductor web con portada y letras](media/now-playing-desktop.png) | ![Remix web con el resumen de escucha](media/remix-desktop.png) |

<p align="center">
  <img src="media/home-mobile.png" alt="Inicio de Wave web en un teléfono" width="230" />
  <img src="media/remix-mobile.png" alt="Remix de Wave web en un teléfono" width="230" />
</p>

### Windows

| Inicio                                                                                   | Búsqueda                                                         |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| ![Inicio de Wave para Windows con la colección y Daily Mix](media/windows-home-dark.png) | ![Búsqueda local en Wave para Windows](media/windows-search.png) |

[Aplicación de Windows](../platforms/windows/README.md)

### Android

<p align="center">
  <img src="media/android-home.png" alt="Inicio de Wave para Android" width="230" />
  <img src="media/android-library.png" alt="Biblioteca de Wave para Android" width="230" />
  <img src="media/android-remix.png" alt="Remix de Wave para Android" width="230" />
</p>

[Aplicación de Android](../platforms/android/README.md)

### iOS y iPadOS

<p align="center">
  <img src="media/ios-home.png" alt="Inicio de Wave para iOS" width="230" />
  <img src="media/ios-library.png" alt="Biblioteca de Wave para iOS" width="230" />
  <img src="media/ios-now-playing.png" alt="Reproductor de Wave para iOS con letras" width="230" />
</p>

[Aplicación de iOS](../platforms/ios/README.md)

## ¿Por qué Wave?

Wave está pensado para la música que ya tienes: puedes escucharla y organizarla sin una cuenta ni
una suscripción de Wave, y tus archivos originales no se tocan. No sustituye a un catálogo de
streaming ni a una copia en la nube; algunas funciones hacen solicitudes opcionales a Internet.
[Por qué Wave](WHY_WAVE.md) explica las ventajas y los límites.

## Más información

- [Documentación](README.md) · [Guía de uso](USER_GUIDE.es.md) · [Comparativa de plataformas](PLATFORMS.md)
- [Privacidad](../PRIVACY.md) · [Seguridad](../SECURITY.md) · [Formato de copia (inglés)](BACKUP_FORMAT.md) · [Formato de copia (español)](BACKUP_FORMAT.es.md) · [Enlazado de dispositivos (español)](PAIRING.es.md)
- [Contribuir](../.github/CONTRIBUTING.md) · [Desarrollo](DEVELOPMENT.md) · [Arquitectura](ARCHITECTURE.md) · [Validación](VALIDATION.md)
- [Por qué Wave](WHY_WAVE.md) · [Cambios](../CHANGELOG.md)

Wave se distribuye con la [licencia MIT](../LICENSE); las dependencias conservan sus propios
[avisos](../THIRD_PARTY_NOTICES.md). Tu música, letras y portadas conservan sus propios derechos.
Wave no está afiliado a Spotify, Apple, Google ni YouTube.
