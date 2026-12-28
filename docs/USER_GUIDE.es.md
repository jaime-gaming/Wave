<!-- Generated from docs/user-guide.json; run npm run docs:guide after editing the source. -->

# Guía de Wave

Tu música, a tu manera. Una guía para empezar y resolver las dudas más habituales.

> Esta guía describe Wave 0.3.0, la candidata a publicación prevista para el 28 de diciembre de 2026, aún no publicada; esta documentación se revisó el 28 de diciembre de 2026. Consulta las notas de cada versión antes de instalarla.

## Empezar

Wave no incluye un catálogo de canciones. Añade música que ya tengas o escucha vídeos de YouTube cuando esa opción esté disponible.

Abre Wave, elige Añadir música y selecciona tus canciones. También puedes elegir una carpeta si tu navegador o aplicación ofrece esa opción. Las carpetas grandes pueden tardar; mantén Wave abierto mientras termina. Wave importa archivos MP3, WAV, M4A, OGG, FLAC, Opus y WebM de hasta 200 MB cada uno.

La dirección /start es un alias directo de Inicio: abrirla muestra Inicio sin iniciar ningún recorrido ni cambiar ningún ajuste.

Mientras se añade música puedes pulsar Cancelar importación. Wave conserva las canciones que ya guardó, deja de leer archivos nuevos y abre el resultado de la importación.

El resultado de la importación lista las canciones añadidas, los archivos que ya estaban en tu biblioteca, los archivos que no se pudieron importar y el motivo, y los bytes de audio que ocupan las canciones nuevas. Si algún archivo falló, pulsa Reintentar los archivos con error para repetir solo esos; las canciones ya guardadas se reconocen, así que reintentarlo nunca duplica tu biblioteca.

Abre Ajustes y elige Almacenamiento para ver cuánto espacio usa Wave en este dispositivo. El mismo total aparece en el resultado de la importación.

## Dónde puedes usar Wave

En el navegador puedes usar Wave sin instalarlo. La disponibilidad de algunas funciones depende del navegador y de la conexión.

Las aplicaciones de Android y Windows disponibles se encuentran en las versiones publicadas. La aplicación para iPhone y iPad no se ofrece para descargar y no se ha verificado por completo: no se dispone de un Mac ni de un dispositivo Apple para comprobarla, así que las compilaciones y las pruebas se ejecutan solo en CI (simulador) y nunca en un dispositivo real. Tómala como un trabajo en curso.

Las aplicaciones tienen bibliotecas separadas y no incluyen todavía todas las funciones de la web. Instalar Wave en otro dispositivo no copia tu música automáticamente.

Para empezar en una aplicación, conserva tus archivos originales, cópialos al dispositivo y añádelos desde la aplicación. Las listas, favoritos, historial y ajustes de la web no se trasladan automáticamente; conserva la biblioteca anterior y su copia.

La versión 0.3.0 ofrece un Wave.exe independiente. Si Windows avisa de una aplicación desconocida, no desactives la protección de tu equipo; verifica la suma SHA-256 publicada en las notas de la versión y la firma misma si la versión está firmada.

Puedes cancelar una importación y leer qué se añadió y qué falló. En la web y en la aplicación de Windows funciona desde 0.3.0; la aplicación de Android todavía no la ofrece y la de iPhone o iPad tampoco, y además no se ha verificado por completo.

## Escuchar y organizar

Selecciona una canción para reproducirla. Puedes buscar en tu biblioteca, guardar favoritos, crear listas y ordenar las próximas canciones.

En la web, abre una playlist y pulsa el lápiz para cambiar su nombre o descripción directamente. Pulsa su portada para elegir una imagen, o arrastra una imagen sobre ella; después enmarca la imagen en el editor: arrástrala para reencuadrarla, usa la rueda o pellizca para acercarla y las teclas de flecha, +, - y 0 para controlar el encuadre desde el teclado. Guarda para conservar los cambios. Sin imagen propia, las playlists personales muestran las portadas de sus canciones cuando están disponibles. Al crear una playlist, usa Añadir canciones para buscar por título, artista o álbum y marcar canciones; las canciones marcadas se añaden al crearla. Si creas la playlist desde una canción, esa canción empieza seleccionada. Al añadir canciones a una playlist existente, busca y marca las filas que quieras y confírmalo.

En el mismo perfil del navegador, al reproducir música en otra pestaña de Wave se pausa la primera. Pulsa reproducir en la pestaña donde quieras escuchar.

Daily Mix reúne canciones de tu colección; Remix muestra un resumen de lo que has escuchado. Mix intenta suavizar el paso entre canciones, pero el resultado depende de las canciones y del dispositivo.

En la web puedes añadir vídeos públicos de YouTube. Necesitan conexión y se reproducen mediante YouTube; Wave no descarga su audio. En Android y iPhone o iPad la experiencia de YouTube es independiente de la biblioteca y la cola; Windows aún no la incluye.

En una vista de álbum, elige Orden del álbum y borra la búsqueda para arrastrar las canciones directamente y cambiar su orden. Wave guarda ese orden para las próximas veces.

Para reunir canciones de distintos artistas en un álbum, edita cada canción y usa el mismo nombre de álbum y los mismos artistas del álbum. En el campo Artista del álbum puedes añadir varios artistas como etiquetas: las sugerencias proceden de los artistas acreditados en otras canciones de ese álbum; escribe un nombre y pulsa Intro o una coma o punto y coma para añadirlo, o elige una sugerencia. Usa las flechas arriba y abajo para recorrer las sugerencias, Retroceso para quitar la última etiqueta o la X de cada etiqueta para quitarla. Las canciones sin un artista del álbum coincidente permanecen separadas para no juntar álbumes distintos.

En la web puedes crear un vídeo de una canción local desde sus opciones: 20 segundos de canción y un cierre Wave de 5 segundos con música. La canción debe durar al menos 25 segundos. En un ordenador Wave lo descarga como un archivo MP4; en un teléfono también puedes intentar compartirlo. Puede tardar más en algunos dispositivos. Comparte solo música que tengas derecho a compartir. El fondo sigue los colores de la portada y la música termina con un fundido. La barra muestra el avance de la creación.

Antes de crear el clip puedes elegir el estilo y dejar que Wave elija el momento o escogerlo y escucharlo tú. Al terminar se abre una vista previa; si no empieza sola, pulsa reproducir.

## Guardar y recuperar tu música

Conserva siempre tus archivos originales. Si borras los datos del navegador o desinstalas una aplicación, puedes perder las copias que Wave guarda.

En la web, abre Ajustes y después Almacenamiento para guardar una copia de canciones, listas e historial. Windows, Android e iOS también crean y restauran el mismo formato cifrado — en Windows en Ajustes → Backup; en Android e iOS en Ajustes → Copia de la biblioteca. Los ajustes, los dispositivos vinculados y las carpetas elegidas no se incluyen en ninguna plataforma.

Guarda la contraseña y el código de seguridad por separado. En Ajustes → Almacenamiento en la web (en Windows en Ajustes → Backup; en Android e iOS en Ajustes → Copia de la biblioteca), elige Abrir una copia, escribe la contraseña, compara el código y revisa el contenido antes de recuperarlo. Las copias se cifran con AES-256-GCM y se firman con la identidad del dispositivo que las creó; Wave rechaza datos con formato incorrecto, alterados o truncados, y una contraseña errónea nunca escribe nada en tu biblioteca. La restauración es todo o nada: si algo falla, no se conservan cambios parciales y los archivos temporales se eliminan. El código por sí solo no demuestra quién creó la copia; compara la huella completa (SHA-256 de la clave pública) por un canal en el que confíes. Wave no puede recuperar tu contraseña.

Puedes añadir una copia a tu biblioteca sin reemplazarla: las canciones restauradas se añaden a lo que ya tenías. Si ya están las mismas canciones, pueden quedar dos copias. Se conservan los datos de artistas y el orden de álbumes que ya tenías. Cierra las demás pestañas de Wave y deja suficiente espacio libre.

Windows, Android e iOS incluyen su propia exportación y restauración, pero un recorrido completo de una copia web restaurada en una app nativa (o al revés) no se ha verificado de principio a fin; pruébalo con datos que no sean críticos antes de confiar en él. La aplicación de iOS, además, no se ha verificado por completo: no se dispone de un Mac ni de un dispositivo Apple. Las copias no son un servicio en la nube y nada se sube por sí solo. No borres tu biblioteca anterior hasta comprobar que puedes recuperar lo que necesitas en el destino.

Con dos dispositivos enlazados, envía la copia directamente desde Ajustes → Dispositivos: elige Enviar una copia de tu biblioteca y selecciona el archivo de la copia. El otro dispositivo pregunta antes de guardarla en sus descargas, desde donde puedes abrirla como siempre. Las copias por el enlace están limitadas a 200 MB y se verifican con SHA-256 antes de guardarse; para las más grandes, usa un archivo. Este envío entre dispositivos funciona hoy solo entre dos webs; las apps nativas aún no implementan los mensajes de envío de copias por el enlace.

Las copias de seguridad y sus pantallas están disponibles en inglés y español en todas las plataformas: la web, Windows (Localization), Android e iOS.

## Pasar música a otro dispositivo

Emparejar: abre Ajustes y después Dispositivos en la app de Wave de cada dispositivo. Elige Empezar a vincular en cada uno. En uno, muestra el código; en el otro, escribe sus seis cifras — o escanéalo, en la web. Mantén abiertas ambas apps. El mismo proceso funciona en la web, en la app de Windows, en la de Android y en la de iOS. Cada conexión usa claves nuevas derivadas solo para esa sesión; no se vincula nada hasta que ambos dispositivos comparan el mismo código de seguridad de seis dígitos.

Si aparecen otras seis cifras de seguridad, compáralas en ambas pantallas y confirma solo si coinciden y confías en el otro dispositivo. El código de conexión caduca dos minutos después de crearse. Si el servicio no está disponible, Wave ofrece un intercambio manual por enlace. Las parejas web↔nativo y nativo↔nativo todavía no se han ejercitado de principio a fin en dispositivos reales, y la fiabilidad depende de la red (no hay servidor de retransmisión). El protocolo no ha recibido una auditoría de seguridad independiente.

Transferir: elige las canciones que quieras llevar al otro dispositivo y pídelas; el audio viaja directamente entre los dos dispositivos mientras la conexión está activa, nunca pasa por un servidor de Wave, y las canciones recibidas solo llegan a tu biblioteca después de que las confirmes. Un dispositivo enlazado puede pedir las canciones que anuncia el otro. También puedes enviar una copia de tu biblioteca (ver Guardar y recuperar tu música).

Sincronizar: en la web puedes pulsar Sincronizar bibliotecas para combinar ambas: los títulos, las ediciones, los favoritos y las listas se mueven en los dos sentidos y no se borra nada. Las canciones que falten en un dispositivo aún necesitan su audio, que puedes pedir con la transferencia. La sincronización es nueva en 0.3.0, ambos dispositivos deben estar conectados a la vez y puede fallar según la red. Solo la web implementa la sincronización; las apps de Windows, Android e iOS implementan el enlazado y las transferencias bajo petición, pero todavía no la sincronización de bibliotecas.

## Usar Wave con teclado o lector de pantalla

En la web, usa Tabulador para avanzar y Mayús + Tabulador para volver. Pulsa Intro o Espacio para activar un control y Esc para cerrar una ventana cuando esté disponible. El enlace Saltar a la biblioteca aparece al empezar a navegar con el teclado.

En la cola de la web y en las listas de playlists y álbumes que muestran filas de reordenación directa, selecciona una canción y usa Alt + flecha arriba o abajo para cambiar su posición. También puedes arrastrar la propia canción.

En Ajustes puedes cambiar el tamaño del texto y reducir las animaciones. Wave también sigue la preferencia de movimiento reducido del dispositivo. Algunas funciones aún necesitan revisión con lectores de pantalla y dispositivos reales.

## Si algo no funciona

Si una canción no se reproduce, comprueba que el archivo se abre en otro reproductor y que el formato es compatible con tu dispositivo. Prueba otra canción sin borrar la biblioteca.

Si no ves tu música, comprueba que usas el mismo navegador y dispositivo. Las bibliotecas no se trasladan solas. Revisa también el espacio disponible y los permisos de las carpetas.

Si una búsqueda o un vídeo no carga, comprueba la conexión e inténtalo más tarde. Los servicios externos pueden no estar disponibles. No compartas archivos privados, contraseñas ni datos personales al pedir ayuda.

## Opciones de privacidad

En Ajustes → Privacidad de la web puedes desactivar el motor de ánimo. El ánimo dejará de influir en saludos, sugerencias, lo que suena después y mezclas diarias. El historial permanece en este dispositivo para tus resúmenes.

También puedes desactivar las preguntas de opinión. Las respuestas anteriores permanecen en este dispositivo y no se envían a Wave. Puedes desactivar las funciones por internet de Wave: se detienen las búsquedas, YouTube, los vídeos y las conexiones entre dispositivos. Los demás ajustes se conservan y vuelven como estaban cuando las activas de nuevo. Tu música local sigue disponible. Los enlaces que abras y otras aplicaciones pueden seguir usando internet.

[Privacidad y derechos](../PRIVACY.md) · [Ver el proyecto y las versiones disponibles](https://github.com/jaime-gaming/Wave/releases)
