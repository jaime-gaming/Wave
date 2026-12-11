# Guía de verificación manual de Wave

Esta guía está preparada para que puedas revisar Wave a tu ritmo y contar qué funciona y qué no. Las casillas están sin marcar: las pruebas automáticas no sustituyen tu revisión. No hace falta probarlo todo de una vez.

## Antes de empezar

- [x] Anota la fecha, qué versión de Wave estás probando y si es la web pública o una vista previa. Apunta también el dispositivo, sistema y navegador.
      29/11/2026. v0.3.0
- [x] Guarda tus canciones originales fuera de Wave. Para las pruebas de copia, utiliza una biblioteca de prueba, no tu única copia de música importante.
- [x] Prepara unas canciones cortas y largas, una colaboración con «A, B», una canción con tres artistas y, si tienes, un artista cuyo nombre lleve una coma. Añade una canción con carátula, una sin ella y una con letra.
- [x] Prueba primero con una biblioteca pequeña y, cuando te resulte cómodo, con una grande. No compartas contraseñas, copias privadas, canciones personales ni capturas con datos sensibles.

## 1. Artistas y comas en la web

- [ ] En la biblioteca, localiza una canción de «A, B». Debe leerse como una frase: «A, B», sin flechas ni botones separados por grandes huecos.
      Hay un hueco grande entre los artistas
- [x] Pulsa A: debe abrirse la página de A con la canción. Vuelve y pulsa B: debe abrirse la página de B con la misma canción. Al pulsar un nombre no debe empezar otra canción.
- [x] Pulsa directamente la coma y el espacio entre los nombres: no deben abrir un artista, reproducir la canción ni hacer otra acción.
- [ ] Repite con tres artistas y comprueba los tres destinos. Prueba también un nombre conocido que lleva coma, como «Tyler, the Creator»: sus partes deben llevar al mismo artista, no crear artistas falsos.
      Esto es un error, lo marca como dos artistas distintos
- [x] Revisa las canciones en Inicio, búsqueda, biblioteca, favoritos, listas y Daily Mix; revisa también las tarjetas de álbumes y la página de un artista. Abre los dos artistas allí donde se muestren sus nombres.
- [x] Reproduce la canción y repite la prueba en el reproductor pequeño y en el reproductor abierto. Abre la cola y comprueba que los nombres se pueden abrir sin cambiar la canción ni mover la cola. Prueba también la vista de escucha a pantalla completa.
- [ ] Escucha la canción lo suficiente para que aparezca en Remix. Comprueba la tarjeta de canción, sus detalles y la lista de canciones; cada nombre debe abrir su artista y la coma no debe reaccionar.
      A veces, cuando se ajusta a la pantalla la pagina de Remix hay unos cuantos errores. Arreglalo para que se ajuste a cualquier pantalla
- [x] Usa solo Tabulador y Mayús + Tabulador para recorrer los nombres. El foco debe verse en cada nombre, nunca en la coma; Intro o Espacio deben abrir el artista correcto. Con un lector de pantalla, comprueba que se anuncia qué artista se va a abrir.
- [ ] Repite en una pantalla estrecha, con texto grande y con nombres largos. Comprueba que los nombres no se pisan, que las acciones siguen alcanzables y que la canción, el álbum y la cola siguen funcionando.
      El nombre, normalmente si es largo lo tapa el reproductor pequeño
- [ ] Si algún nombre se separa mal, anota exactamente cómo está escrito en el archivo. Wave intenta respetar algunos nombres con coma, pero no puede adivinar todos los nombres de grupos y colaboraciones.

## 2. Documentación y publicación

- [x] Desde Ajustes, abre Documentación. Debe reunir la guía, privacidad, versiones y documentación del proyecto; vuelve a Wave usando el enlace superior.
- [x] Abre la guía en español e inglés y revisa que los enlaces llevan al lugar correcto. La página de privacidad está actualmente en inglés; comprueba que se indica antes de abrirla.
- [x] Abre directamente la dirección terminada en `/docs/`, recarga y prueba los enlaces. Después de abrir Wave con conexión, corta la conexión y comprueba que puedes abrir la documentación, las guías y privacidad ya guardadas. Los enlaces externos necesitan conexión.
      Esto esta bien, pero no quiero que lleven a (por ejemplo) wave.jaime-gaming.com/docs/privacy **.html** (el archivo quitalo, no hace falta
- [x] Prueba en móvil y escritorio, con zoom al 200 %, texto grande, tema claro y oscuro. No debería faltar contenido ni aparecer desplazamiento horizontal innecesario.
- [x] Recorre la documentación con teclado: el primer enlace debe permitir saltar al contenido, el foco debe verse y los enlaces deben poder abrirse con Intro. Repite con un lector de pantalla.
- [ ] Compara la guía con la versión que realmente vayas a ofrecer. Comprueba en Releases los archivos publicados y sus avisos: la 0.2.2 pública no incluye Windows; el ZIP anterior no está firmado. No desactives las protecciones de Windows.
- [ ] Después de autorizar y hacer el despliegue, abre la web pública en una sesión nueva y vuelve a comprobar `/docs/`. Subir cambios al proyecto no actualiza automáticamente la web ni crea una descarga.

## 3. Accesibilidad de Wave

- [ ] Recorre la primera configuración, navegación, búsqueda, biblioteca, reproductor, cola, listas, ajustes y ventanas usando solo Tabulador, Mayús + Tabulador, Intro, Espacio y Escape.
- [ ] En cada ventana, comprueba que el foco se ve, no se queda atrapado y vuelve a un lugar lógico al cerrarla. Comprueba también el enlace para saltar a la biblioteca.
- [ ] Con un lector de pantalla, revisa títulos, nombres de controles, estados seleccionados, errores, cambios de pantalla y progreso. Prueba NVDA con Firefox o Chrome en Windows, VoiceOver con Safari en iPhone y TalkBack con Chrome en Android.
- [ ] Si vas a distribuir aplicaciones instaladas, prueba también sus controles con el lector de pantalla y el teclado disponibles en cada dispositivo.
- [ ] Comprueba contraste alto, movimiento reducido, texto grande, zoom al 200 %, pantalla pequeña y orientación horizontal. Revisa que no falten controles y que el sonido siga funcionando.
- [ ] Anota los problemas y resuélvelos antes de afirmar compatibilidad completa. Esta lista no es una certificación de accesibilidad.

## 4. Música y reproducción

- [ ] Añade archivos y carpetas pequeñas y grandes. Comprueba títulos, artistas, álbumes, carátulas, duración y búsqueda; prueba también archivos dañados o que hayan dejado de estar disponibles.
- [ ] Durante una importación grande, pulsa «Cancelar importación». Comprueba que Wave conserva las canciones ya añadidas y que se abre el resultado de la importación.
- [ ] En el resultado de la importación revisa: canciones añadidas, archivos que ya estaban en tu biblioteca, archivos no importados con el motivo y bytes de audio añadidos. Comprueba también el total de espacio usado (Ajustes → Almacenamiento).
- [ ] Si hay archivos fallidos, pulsa «Reintentar los archivos con error»: solo deben volver a intentarse esos archivos y las canciones ya guardadas no deben duplicarse.
- [ ] Importa la misma carpeta dos veces y confirma que la segunda vez no duplica nada y avisa de que todo ya estaba en tu biblioteca.
- [ ] En Ajustes → Almacenamiento, apaga «Resultado de la importación». Importa unos archivos: el resumen no debe abrirse y las canciones deben guardarse igual. Durante una importación, «Cancelar importación» debe seguir funcionando. Vuelve a encenderlo y comprueba que el resumen vuelve a abrirse al terminar.
- [ ] En la primera configuración, cuando Wave importe tu música, pulsa «Cancelar importación» a mitad de la operación. Wave debe conservar las canciones ya añadidas y puedes terminar la configuración con ellas.
- [ ] Si la aplicación de Windows de esta versión se compila y se publica, repite estas pruebas allí: cancelar, resultado, reintento y totales de almacenamiento. Señala si no funciona.
- [ ] Reproduce, pausa, avanza y retrocede. Prueba la cola, repetir, aleatorio, favoritos y listas. Cambia el orden de la cola y de una lista, recarga y comprueba qué se conserva.
- [ ] Escucha Mix con auriculares y altavoces reales: canciones cortas y largas, principios y finales suaves, canciones en directo y formatos distintos. Comprueba también qué sucede si la siguiente canción falla.
- [ ] Prueba llamadas, interrupciones, bloqueo de pantalla, Bluetooth, cambio de salida de audio y reproducción en segundo plano en los dispositivos que vayas a ofrecer.
- [ ] Revisa Daily Mix y Remix después de escuchar varias canciones; compara sus datos con lo que has escuchado. Comprueba la calidad y el volumen con música diferente.

## 5. Copias, dispositivos y servicios

- [ ] Guarda una copia web de prueba desde Ajustes y conserva la contraseña y el código de seguridad por separado. Ábrela en una biblioteca web vacía y compara el código guardado antes de confirmar.
- [ ] Comprueba canciones, listas e historial después de recuperarla. Prueba una contraseña incorrecta, una copia dañada y falta de espacio sin poner en peligro tu música original.
- [ ] Conecta dos navegadores desde Ajustes → Dispositivos, compara los seis números y transfiere una canción de prueba. Prueba también a cancelar y a cortar la red.
- [ ] (Experimental, solo en desarrollo; aún no verificado entre dispositivos reales) En dos teléfonos con Android o iOS, abre Ajustes → Vincular dispositivos. En uno elige «Mostrar un código para vincular» y en el otro «Introducir un código»; escribe el código de seis cifras o escanéalo. El código sirve una vez y caduca a los dos minutos.
- [ ] (Experimental) Cuando ambos dispositivos muestren el código de seguridad, compáralo. Si no coincide, pulsa «No coinciden: cancelar»: no debe vincularse nada. Si coinciden, confirma con «Los números coinciden».
- [ ] (Experimental) Con los dispositivos vinculados, pide una canción del otro dispositivo y comprueba que llega, que se verifica y que aparece en tu biblioteca sin duplicarse. Corta la red durante la transferencia y comprueba que falla sin dañar nada.
- [ ] (Experimental) Vuelve a vincular un dispositivo recordado: no debe pedir otra comparación de código. Desvincula el dispositivo y comprueba que ya no puede pedir canciones. Anota qué combinación usaste (web ↔ Android, web ↔ iOS, Android ↔ iOS): ninguna está verificada todavía. Windows no implementa esta función.
- [ ] Recuerda que las aplicaciones instaladas no abren las copias de la web y que la vinculación experimental aún no está verificada; la conexión no sube tu música a ningún servicio. No elimines una biblioteca antes de verificar tus archivos y copias.
- [ ] Prueba búsquedas, vídeos y letras con los servicios reales. Comprueba qué información se comparte y qué permisos se piden; prueba también sin conexión.
- [ ] En teléfonos reales, crea un clip y compártelo de verdad en WhatsApp si se va a ofrecer esa opción. Comprueba imagen, luces, sonido, duración y aceptación del archivo.

## 6. Aplicaciones y revisión final

- [ ] En Android y Windows, instala y actualiza con los archivos que realmente se vayan a publicar. Comprueba que las advertencias coinciden con la descarga y que no se pierden los datos.
- [ ] En iPhone y iPad, prueba en un dispositivo físico solo cuando haya una versión firmada disponible. Comprueba audio, interrupciones, Bluetooth, controles del sistema y batería.
- [ ] Revisa los resultados recientes de las pruebas y solicita una revisión de privacidad, derechos y seguridad antes de distribuir. Una compilación correcta no garantiza firma, accesibilidad ni funcionamiento en todos los dispositivos.

## Cómo contarme un problema

Para cada problema, indica: **dispositivo y navegador**, versión o dirección probada, pasos que seguiste, qué esperabas y qué ocurrió. Si puedes, añade una captura o vídeo sin información personal. Indica también si ocurre siempre o solo a veces. Puedes enviarme los resultados por partes; dime qué casillas has podido comprobar y cuáles no.
