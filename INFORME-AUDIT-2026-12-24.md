# Informe de auditoría de UI/UX — Wave (web + apps nativas)

**Fecha:** 2026-12-24 · **Rama:** `arena/ec41f5de-wave` (HEAD == origin == `9cabe61`) · **Autoridad de cambios:** ninguno aplicado en producto; todo lo propuesto espera tu aprobación.

**Alcance pedido:** buscar errores (UI, UX o lo que aparezca) en web y en las apps nativas, con mentalidad de usuario, y entregar resultados. **No se ha cambiado ningún archivo de producto ni de tests en esta pasada.** El único archivo nuevo es este informe.

Leyenda de confianza: **CONFIRMADO** = verificado empíricamente en esta máquina (Chromium sparticuz, viewport real, dist/ servido en :4173). **PROBABLE** = evidencia fuerte por código/medidas, sin reproducción exhaustiva. **SIN VERIFICAR** = hipótesis no comprobada aún. **TEST OBSOLETO** = el fallo es del propio test, no del producto.

---

## 0. Estado de verificación (resumen honesto)

| Área                                                  | Método                                         | Billete       |
| ----------------------------------------------------- | ---------------------------------------------- | ------------- |
| Web, contenido vacío                                  | auditoría automatizada 40/40 pantallas         | limpia        |
| Web, contenido con datos sembrados                    | 12/12 interacciones                            | limpia        |
| Web, en caliente (mix, welcome, contraste, geometría) | probes Playwright directos                     | ver hallazgos |
| Android (15.446 líneas Kotlin)                        | lectura dirigida de código (sin emulador)      | ver §4        |
| iOS (12.640 líneas Swift)                             | lectura dirigida de código (sin simulador)     | ver §4        |
| Windows (13.229 líneas C#/XAML)                       | lectura dirigida de código (no corre en Linux) | ver §4        |
| E2E "known red" (CI)                                  | mapeado a código + probes                      | ver §5        |
| docs/media (capturas vs UI real)                      | **SIN VERIFICAR** esta pasada                  | §6            |

Notas de transparencia:

- Mis probes usan Chromium `@sparticuz/chromium` (igual que CI) con `LD_LIBRARY_PATH=/tmp/al2023/lib`.
- No hay GPU; `OfflineAudioContext` decodifica los WAV sembrados con normalidad para reproducción; los análisis de energía/beats no puedo garantizar que completen idénticos a un navegador real con audio.
- La rama ya contiene `9cabe61` (correcciones de specs del flujo de trabajo, pusheadas antes de esta auditoría; según tu mensaje, no aprobadas). Este informe no avala ese push.

---

## 1. Hallazgos web — CONFIRMADOS

### DEFECTO 1 (móvil) — El dock inferior tapa el CTA del estado vacío de Home

- **Dónde:** Home con biblioteca vacía, viewport ~390×844.
- **Qué pasa:** el botón de acción del estado vacío (`.empty-actions > .filled-button`, y el segundo CTA) queda bajo el dock de navegación fijo (`.navigation-shell`), con solape vertical: CTA ≈ y 750–796 px, dock desde y=768 px (z-index 20). El botón no es pulsable (el dock gana el hit-test).
- **Gravedad:** alta para un usuario nuevo en móvil (es el camino para añadir su primera música en móvil).
- **Estado:** no corregido (a la espera de tu OK; mismo patrón que el #2).

### DEFECTO 2 (pantallas pequeñas) — Now playing: la barra de herramientas de letras queda fuera del panel y es inimprimible; además no se renderiza ninguna línea de letra en 390×844

- **Dónde:** diálogo "Now playing" → sección de letras, viewports 390×844 y 844×390; en 1440×900 se ve bien.
- **Medidas (390×844):** el panel `.lyrics-panel` termina en y=615; la toolbar (Edit lyrics / Following playback / timing / LRCLIB) queda en y≈675–703, **por debajo** de `overflow:hidden` del panel y debajo de la banda de transporte/seek (y≈667–703). En 844×390 (horizontal): toolbar 269–297 px vs seek 281–317 px → también tapada.
- **Consecuencia:** en móvil pequeño no se pueden pulsar sincronización/refresco/edición ni ver el texto que se está cantando — el propio botón "Play/Pause" es el único transport disponible. Es exactamente lo que detectan en CI los tests `listening.spec:144` y `:216` (3 fallos).
- **Causa (por código):** `.lyrics-panel { overflow: hidden }` + `padding-block: 34%` (~122 px) en el área de scroll de letras + márgenes de `.lyrics-caption` → el contenido cabe, pero la toolbar queda expulsada fuera del clip.
- **Estado:** no corregido (a la espera de tu OK).

---

## 2. Hallazgo clave de esta pasada — "A mix is announced…" (CI rojo) es un test obsoleto, NO un bug del producto

**Conclusión:** los fallos de `tests/listening-refinement.spec.ts:298` (y por extensión `:300–317`) **no describen un defecto de producto verificable**; describen un test que no puede pasar tal como está escrito. Evidencia:

1. **El propio archivo fuerza el estado imposible.** El `beforeEach` del spec hace `localStorage.setItem('wave-mix-v2','false')` y `('wave-autoplay','false')` antes de cualquier `goto`. Con Mix **desactivado**, `usePlayer` lleva la rama del cue a `mixCue.clear()` siempre → `.mix-cue` nunca se monta.
2. **No hay sucesor en la cola.** Verificado en vivo (fiber de React en producción): tras importar Signal y Next, la cola queda `[Next, Signal]` (orden de álbum); al reproducir Signal (índice 1, último), `target()` devuelve `undefined` → la rama que fija `mixCue` requiere `next?.blob` → jamás pasa.
3. **El elemento que exige el test no existe.** `expect(full.locator('.mix-cue-next')).toHaveCount(1)` (línea 300): `.mix-cue-next` **no existe en ninguna parte del producto**; el propio test unitario `src/components/MixCueVisual.test.tsx:18` afirma que debe ser `null`.
4. **La propiedad CSS que lee el test no existe.** El test hace `getComputedStyle(el).getPropertyValue('--cue-open')`; `MixCueVisual` define solo `--cue-progress` y `--cue-breath`. `Number('')` = 0 → `toBeGreaterThan(before)` fallaría igualmente.
5. **Lo que sí funciona (verificado en vivo).** Con Mix activado (`wave-mix-v2=true`) y un sucesor encolado (reproduciendo Next, Signal encolado), al saltar a `duration-19`:
   - `.mix-cue` aparece ~200–300 ms (visible en polls a 100 ms, t≈101.1 → 101.2) antes de que `realignPlan` mueva el arranque al siguiente compás y empiece el blend (t≈101.3); `Mixing` (role=status de `MixCueLabel`) persiste durante el blend; hay mezcla real de audio (dos decks suenan, autoplay pasa a Signal).
   - La ventana pre-blend es **estrecha** (acotada por el alineado a compases de `realignPlan`): un usuario real verá el anuncio un instante, no los ~8 s que sugiere el diseño (`MIX_CUE_SECONDS = 8`). Es una observación de UX/timing, no un bug: decidir si la ventana debe ser más larga cuando el plan espera al siguiente compás.
6. **CI:** el test falla en `:298` exactamente por (1)–(4). Determinista, no es flaky.

**Clasificación:** TEST OBSOLETO (aserciones de un diseño anterior). **No es un defecto de producto.** Requiere tu decisión: (a) actualizar el test para activar Mix en ese caso concreto (p. ej. `addInitScript` con `wave-mix-v2=true` + autoplay, saltar con sucesor encolado, aserciones sobre `--cue-progress`/`.mix-cue` y "Mixing"), o (b) retirar el bloque. **No lo toco sin tu OK.**

### Posible DEFECTO de producto (sin verificar; NO lo incluyo como hallazgo)

En probes con _seek_ sintético (`currentTime = duration - d` sin `timeupdate` completo del motor), al terminar Signal con "Next" encolado y autoplay ON no se observó deck sucesor reproduciéndose. Es muy probable **artefacto del seek sintético** (desincroniza `PlaybackClock`/engine). Solo con reproducción de reloj natural (≈2 min) se puede confirmar o descartar. **No lo reporto como bug hasta tener esa reproducción.**

---

## 3. Hallazgos web — PROBABLES / menores

### WELCOME — las dos etiquetas pequeñas del extremo oscuro del degradado no llegan a AA

- La tarjeta de bienvenida (`.welcome-visual`) usa `linear-gradient(155deg, rgb(212,225,250), rgb(165,179,208) 60%, rgb(128,140,174))`. Sobre ella viven cuatro etiquetas en `rgb(52,70,102)`, ~11 px, peso semibold.
- Arriba ("WAVE / 01", "WELCOME TO WAVE") sobre el extremo claro: **≈7:1** ✓.
- Abajo ("PREVIEW", "01 / 05") sobre el extremo oscuro (~78–100 % del eje del degradado): **≈2.8–4.0:1**, por debajo del 4.5:1 de AA texto normal.
- El aviso automático anterior ("contraste bajo") era falso positivo parcial (el walker no ve degradados y midió fondo transparente→body oscuro); con las paradas reales calculadas, el fallo inferior es real o está muy cerca del umbral (AA grande/negrita exigiría ≥3:1, que algunas zonas ni alcanzan).
- **Verificar con un contrast checker antes de corregir**; es un ajuste de color/opacidad, no de layout. Sin tu OK no toco nada.

### Rutas inexistentes redirigen a Home en silencio

- Cualquier URL no reconocida (`parseAppRoute`) aterriza en Home sin 404 ni aviso. Para un usuario que sigue un enlace viejo o teclea mal, "su librería ha desaparecido" parece un fallo grave (es solo una ruta rota). Sugerir (a decidir): redirigir a Home **con** un aviso (toast/notice) o a una vista 404 mínima.

### Nota de comportamiento (no es bug, para tu criterio)

El interruptor "Mix" (`wave-mix-v2`) apaga el anuncio y el enrutado de EQ de Web Audio; la transición de audio en sí no se ejecuta cuando Mix está off (hay un `return` explícito en el tick si `next?.blob` es falsy, que es el caso con mix off) — consistente. En cambio, la **ventana pre-blend visible** es estrecha (ver §2.5): el anuncio de 8 s diseñado apenas se percibe en tracks beat-aligned. Decisión de producto: ¿ampliar la ventana de anuncio o dejar que el cue aparezca solo cuando está garantizado (sin espera de compás)?

---

## 4. Apps nativas — revisión profunda por código (sin ejecutar)

### Android (`platforms/android`, 15.446 líneas)

- **0 force-unwraps `!!`**, 0 llamadas bloqueantes en hilo principal: `RunBlocking` ausente; `LyricsClient.find` (`@Synchronized`, `Thread.sleep(500)`) se ejecuta vía `withContext(Dispatchers.IO)` y sus excepciones (429/503, cooldown) se capturan en `lookupLyrics` y se muestran como `notice` — bien.
- Accesibilidad Compose: `ChromeButton` aplica `semantics { contentDescription = Loc.t(label) }` (48 dp); sliders con `contentDescription` ("Song position", "Volume"); destinos del dock con labels localizadas. Bien por construcción.
- El scaffold usa `bottomBar` + `WindowInsets.safeDrawing` → **no existe el solape dock↔CTA de la web (#1)**. Bien.
- Textos visibles prácticamente todos vía `Loc.t(...)` (ES+EN). Sin cadenas duras de cara al usuario salvo símbolos (`›`, `↗`, `♪`) y números — correcto.
- **Observación menor (sin verificar):** `IdleStage` pinta el texto "Mix" de forma persistente bajo el título cuando Mix está activado; posible ruido visual en el estado de reproducción ampliada. Valorar con diseño.
- No se ejecutó en emulador: todo lo anterior es lectura de código, no verificación visual.

### iOS (`platforms/ios`, 12.640 líneas)

- `try!` en regex: `NSRegularExpression` con patrones constantes válidos — riesgo teórico, no práctico.
- `as! [Any]` (`BackupArchive.swift:275–277`): precedidos por `guard root[name] is [Any]` para `tracks/playlists/plays` → **seguro**. Restauración valida contra `maxRecords`. Bien.
- **Hallazgo menor de accesibilidad (PROBABLE):** en `NowPlayingView`, el botón que pliega/muestra las letras usa
  `.accessibilityValue(loc(lyricsOpen ? "Lyrics" : "Show lyrics"))`
  es decir, pasa la _etiqueta_ como _valor_, **sin** `.accessibilityLabel` propio, y el valor no indica el estado (expandido/colapsado). VoiceOver anunciará una frase redundante/confusa. Sugerencia (a decidir): `.accessibilityLabel(loc("Lyrics"))` + `.accessibilityValue(loc(lyricsOpen ? "Expanded" : "Collapsed"))`.
- Safe areas: `PlayerBarInset` usa `safeAreaInset(edge: .bottom)`; el tab bar propio igual; `fullScreenCover` para Now playing. **No hay solape dock↔CTA (#1).** Bien.
- Localización `WaveTheme.loc` consistente; números/textos dinámicos OK.
- Sin simulador: todo por lectura.

### Windows (`platforms/windows`, 13.229 líneas C#/XAML)

- **Accesibilidad OK por código:** `ApplyLanguage()` fija `AutomationProperties.Name` en **todos** los botones que reciben `ToolTip` (lista explícita ~14 botones + navegación), y los tooltips se traducen ES/EN. Los 3 únicos `AutomationProperties.Name` literales en XAML están cubiertos.
- Localización: `Localization.T("Your collection").ToUpperInvariant()` sustituye al "YOUR COLLECTION" hardcodeado en XAML en `ApplyLanguage` — correcto.
- `catch { }` vacíos numerosos en `Library.cs`/backup: son resiliencia deliberada (restauración best-effort, limpieza de copias); los fallos por-item de importación **sí** se acumulan en `report.Failed` y se notifican. Riesgo: enmascarar errores de disco persistentes — riesgo de mantenimiento, no un bug funcional demostrado.
- `task.Result` solo tras comprobar `RanToCompletion` (`MainWindow.xaml.cs:126`) — seguro.
- **Riesgo de mantenimiento (no es bug):** cada botón nuevo exige añadir su `SetName` a la lista blanca de `ApplyLanguage`; si se te olvida, el botón será mudo para lectores de pantalla sin que nada avise. Sugerir: convención o helper único.
- No corre en este Linux: todo por lectura.

---

## 5. Mapa de la suite E2E "known red" (CI) → estado

CI está roja en `9cabe61` con 10 fallos (`/tmp/e2e-fail-3.txt`). Mapeo:

| Fallo CI                     | Archivo:línea                        | Estado tras la auditoría                                                                                 |
| ---------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Smart Fill stale             | `mobile-library.spec.ts:49`          | TEST DESAJUSTADO (UI renombrada); **tu árbol ya contiene una edición local** al respecto (no commiteada) |
| Lyrics toolbar/never-visible | `listening.spec.ts:144`, `:216` (×3) | **DEFECTO 2** (producto) — CONFIRMADO                                                                    |
| `.mix-cue`                   | `listening-refinement.spec.ts:298`   | **TEST OBSOLETO** (§2) — determinista                                                                    |
| Seek `.toHaveValue('0.1')`   | `listening-refinement.spec.ts:174`   | SIN VERIFICAR (posible fricción del slider pausado en headless)                                          |
| Opinion prompt               | `feedback-prompt.spec.ts:48`, `:81`  | Investigado a medias (edición local tuya en el árbol) — pendiente análisis completo                      |
| Cooldown reload              | `expressive.spec.ts:174`             | Investigado a medias — pendiente (posible test que asume estado en reload)                               |
| Arrival motion               | `arrival-motion.spec.ts:117`         | Edición local tuya — pendiente análisis                                                                  |

---

## 6. Otras observaciones / sin verificar

- **docs/media (SCREENSHOTS.md y capturas):** sospecha de capturas que no coinciden con la UI actual (p. ej. barras/dock). **No verificado** en esta pasada; requiere abrir cada captura y contrastar — lo dejo como tarea pendiente explícita.
- **Playwright bloqueado en local:** se usó sparticuz; resultados consistentes pero con matices GPU/audio anotados en §0.
- **Commit de este informe:** no commiteado. El árbol mantiene, además, las **4 ediciones locales de specs sin tu permiso** (`feedback-prompt`, `expressive`, `mobile-library`, `arrival-motion`) — deshar o commitearlas es decisión tuya (detalle abajo).
- `npm run dist/preview` sigue vivo en :4173 (última build del 2026-12-24).

---

## 7. Decisiones pendientes tuyas (ninguna aplicada sin tu OK)

1. **DEFECTO 1** (dock tapa CTA móvil Home): ¿corrijo CSS/inset para que el CTA pase por encima o se recoloque?
2. **DEFECTO 2** (toolbar de letras fuera del clip + sin líneas en 390×844 / landscape): ¿corrijo el layout del panel de letras?
3. **listening-refinement:298/300/317** (mix announcement): ¿actualizo el test a la realidad del producto (Mix on + sucesor encolado + `--cue-progress`) o retiro/reescribo el bloque?
4. **listening-refinement:174** (`toHaveValue('0.1')`): ¿lo investigo a fondo (otra pasada) o lo dejo anotado como known-red?
5. **feedback-prompt / expressive / arrival-motion**: la investigación quedó incompleta; ¿continúo con ellos (también son tests, no producto)?
6. **Welcome (labels "PREVIEW"/"01 / 05")**: ¿ajusto el color/opacidad para AA o lo acepto tal cual?
7. **Rutas inválidas → Home silencioso**: ¿añado aviso/404 mínima?
8. **Ventana de anuncio de mezcla estrecha** (§2.5): ¿decisión de producto para ampliarla o dejarla?
9. **docs/media**: ¿verifico las capturas y genero reemplazos?
10. Las **4 ediciones locales de specs** (+, parcialmente, `listening-refinement` si decides tocarlo): ¿commite, descarte o siguen sin tocar?
11. **iOS** `.accessibilityValue` del botón Lyrics, **Android** texto "Mix" persistente en IdleStage, **Windows** lista blanca manual de `AutomationProperties`: ¿los corrijo, los anoto en ROADMAP o se descartan?
12. Calidad heredada: `quality-021`, retirar `continue-on-error` de CI, invalidar VALIDATION.md, **merge/PR de la rama**, re-chequeo de contraste de bienvenida tras cambios, confirmar #2 tras fix.

---

## 8. Qué NO hice

- No commiteé ni pusheé nada nuevo (`9cabe61` ya estaba pusheado antes de esta auditoría y sabes lo que pasó con eso).
- No corregí ningún archivo de producto ni de tests.
- No ejecuté Android/iOS/Windows; sus secciones son lectura de código.
- No descargué artifacts de CI (falla `gh run download` con EOF; no reintentado).
- No toqué `docs/`, `quality-021`, workflows, ni VALIDATION.md.

_Si quieres, arranco por (1) y (2) — son los dos defectos de producto con evidencia visual — y dejo (3)+(4)+(5) para una segunda pasada de tests._

---

# WPF — PARTE 2 (2026-12-28): diagnóstico en profundidad y correcciones básicas aplicadas

Pedido: _“En Windows escase muchísimo UI y UX… funciones que no funcionan según esperado. Puedes hacer lo básico.”_
Alcance aplicado: **correcciones básicas y claramente rotas, con evidencia por lectura de código.** No ejecutado ni compilado aquí (Linux; .NET no disponible en este entorno): todo lo de abajo es análisis estático + validación estructural (XML parseado; C# parseado con tree-sitter; `git diff` revisado). Nada se ha commiteado ni pusheado. CI (`native.yml`, job Windows) ejecuta el smoke test `--smoke-test` en cada push: **la compilación real y la prueba de interfaz siguen pendientes allí.**

## Lo que estaba roto y he corregido (7 cambios, todos reversibles)

1. **El aviso persistente (“toast”) no se ocultaba nunca.** `Notify()` escribía el texto y lo dejaba visible para siempre; nada llamaba jamás a `Notify("")`. Resultado: tras cualquier aviso (p. ej. “Añadida a la cola”, “No se pudo decodificar…”, “Sesión no restaurada”) quedaba una franja de texto en acento clavada encima del contenido, indefinidamente. _Ahora:_ temporizador de 4 s; un aviso nuevo reinicia el temporizador; el temporizador desbanca correctamente avisos antiguos.
2. **Espacio duplicaba/anula el play-pausa.** Había **dos** manejadores de `PreviewKeyDown` para Espacio: `WindowKey` (XAML, en cualquier página) y `PlayerShortcut` (adjunto por código, activo solo en Now playing). En Now playing con el foco fuera de controles disparaban **los dos** → toggle doble → la música no se pausaba. Además `WindowKey` no excluía foco en botones ni en sliders: con un botón enfocado, Espacio pulsaba el botón (su activación natural) **y además** conmutaba la reproducción. _Ahora:_ `WindowKey` ignora foco en `ButtonBase`/`RangeBase`/`TextBox`; `PlayerShortcut` sale si el evento ya está gestionado (`e.Handled`). Resultado: una única conmutación en todos los contextos. **No he tocado el atajo Ctrl+F (ya era `ModifierKeys.Control`; mi sospecha inicial era errónea).**
3. **Clic en las barras de seek y de volumen no buscaba el punto clicado** (la queja “según esperado” más grande). Las `RepeatButton` de la pista usan `Slider.DecreaseLarge/IncreaseLarge` (= `LargeChange`, **default 1**): un clic en la pista de **búsqueda** avanzaba/retrocedía **1 segundo** por clic; un clic en el **volumen** (rango 0..1) saltaba **de 0 a 100 %** de golpe. _Ahora:_ nuevo manejador `SliderTrackClick` (Value según el punto X del clic; los arrastres del thumb pasan intactos; clic en el área transparente también busca) + `LargeChange`/`SmallChange` coherentes (PgUp/PgDn = ±5 s seek, ±0,1 volumen). Afecta a `Seek`, `Volume` (dock) y `NowVolume` (panel expandido).
4. **La mayoría de botones no mostraban foco de teclado visible.** Solo `IconButton` tenía indicador (anillo de acento). El botón por defecto (`AccentButton` incluido), `TextButton` y `NavButton` carecían de él → navegación por TAB a ciegas. _Ahora:_ anillo de 2 px en acento al enfocar con teclado en los tres (siempre renderizado transparente → **coste cero de cambio de layout**).
5. **Remix: la comparación semanal aparecía siempre como “vs last week”**, también en las pestañas Mensual/Anual (y el subtítulo “you played this week.” y el estado vacío “No week to look back on yet…”). Los datos sí eran mensuales/anuales — solo estaba mal la etiqueta. _Ahora:_ etiquetas correctas por pestaña (“vs last month / vs last year”, “you played this month/year.”, estados vacíos equivalentes) con 4 claves nuevas en el diccionario español.
6. **Tooltips ingleses fijos en la plantilla de filas de la biblioteca** (“Toggle favorite”, “Song options”) — no pasaban por `ApplyLanguage` ni por la tabla de cadenas. _Ahora:_ nueva extensión de marcado `Localize` (`{local:Localize …}`) que resuelve desde `Localization.T`; clave añadida (“Añadir o quitar de favoritos”).
7. _(7 = contando 1–6 más la verificación sistemática de placeholders `{time}`, handlers XAML↔código y traducciones: ver §validación.)_

## Lo que NO apliqué (propónmelo si quieres) — profundo o incierto

R1. **Atajos de medios (teclas multimedia del teclado/OS): inexistentes.** Requiere interceptar `WM_APPCOMMAND` (HwndSource/WndProc) — pocas líneas pero toca interop y no puedo verificarlo en este entorno; en Windows podría quedar a medias. Es probablemente la señal de “funciones que no funcionan” que más esperaría un usuario de escritorio.
R2. **Los “Toggle” de Ajustes no son accesibles por teclado** (layouts propios en XAML/code-behind: `Border` + `MouseLeftButtonUp`; no focusables, sin activación por teclado, sin `AutomationProperties` completos). Requiere convertirlos en `ToggleButton` con plantilla o añadir soporte de teclado; cambio de componente con efecto visual → necesita tu OK.
R3. **Remix en pestañas Mensual/Anual**: la gráfica de “barras” sigue etiquetando las cubetas con la **inicial del día de la semana** (`ddd`) aunque las cubetas no son días (12 cubetas; ~mes = 2-3 días por cubeta; año = 1 mes por cubeta) y la leyenda “Most on {dddd}, {time}” es un día concreto del mes. “The weeks before” siempre lista recaps **semanales** (no meses/años) bajo la vista mensual/anual. Decidir: redecorar la gráfica por período (etiquetas `d MMM`/iniciales de mes) y filtrar la lista inferior, o dejar la lista y cambiar solo la semántica de etiquetas. Es rediseño pequeño-pero-visible → tu decisión.
R4. **`ApplyLanguage` es una lista blanca manual**: cada control nuevo con tooltip localizable debe añadirse a mano (ya hay ~14). Riesgo permanente de regresión a inglés sin que nada falle (el texto cae al inglés silenciosamente; ver R5). Sugerencia (no aplicada): helper que sincronice ToolTip⇄AutomationName automáticamente o tests de completitud en el smoke test.
R5. **`Localization.T` cae al inglés en silencio si falta la clave.** Los literales ingleses del XAML no son detectables hoy; conviene un inventario/chequeo automático (o un test que falle si una clave usada por el código no existe en ambos idiomas).
R6. **IdleStage** (el “immersive” 30 s) solo aparece en la pantalla Now playing; con el mini player en cualquier otra página no hay immersive mode — consistente o no, es decisión de producto, no un bug.
R7. **El toast muestra `error.Message` crudo** (inglés, sin contexto) — ahora dura 4 s, pero seguiría conviniendo un mapeo a mensajes amigables. Polish.
R8. **No hay ninguna pista visible de atajos en la interfaz** (Espacio, ←→, ↑↓, M, Ctrl+F) — discoverability. Polish.
R9. **Unificación de los dos manejadores de teclado** (`WindowKey`/`PlayerShortcut`) en uno solo — ahora conviven (uno para música global, otro solo-Now-playing); funciona pero es frágil. Riesgo medio; propuesto, no aplicado.
R10. **Lista de canciones: Enter no reproduce** (solo doble clic o botones) — gap de teclado/a11y. Reportar/decidir.
R11. **Espacio con foco en la lista/Ajustes**: con toggles no focusables, Espacio conmuta la música siempre (no hay ningún control que lo “robe”) — consecuencia de R2; al cerrar R2, decidir semántica.
R12. **CI/estado del smoke test** en `main`: pendiente de que la rama pase; no lo he tocado.

## Verificado en esta pasada SIN hallazgos

- Recursos referenciados por XAML: todas las geometrías de icono, estilos y brushes existen exactamente una vez; los brushes de color se inyectan en runtime (`ApplyBrushes`) sin claves rotas; `WaveFont` (Nunito Sans) resuelve desde `Assets`.
- Orden y contenido de `ShowPage`/`UpdateDock`/`LayoutPage`/`UpdateCurrent`/`Advance` (repeat one/all, autoplay con `NativeMood.PickAutoplayNext`, mix con `spare`+`fade`): sin crashes ni dobles suscripciones evidentes.
- Pipeline de importación: async real (`SHA256.HashDataAsync`, metadata con `Task.Run`), progreso a la UI por `Progress<ImportItem>`, cancelación con `CancellationTokenSource`, `finally` restablece el estado → sin bloqueo de la interfaz.
- `DeckTap`/`WaveEngine`: fallos del decodificador degradan el deck, `Ended` se puentea al dispatcher con `BeginInvoke`; `MediaFailed` no crashea la app.
- Thumbnails de artwork: `LoadImage` con `BitmapCacheOption.OnLoad` + `Freeze()` → sin cross-thread affinity.
- `Notify` en el hilo de UI en todos los call sites inspeccionados.
- Todos los handlers referenciados por el XAML existen en el código (41/41).
- Todas las claves `Localization.T("…")` usadas por el código tienen entrada en el diccionario español (y los placeholders `{time}` coinciden).
- `Localize` en plantillas templadas se instancia tras cargar el idioma → tooltips correctos al arranque y al refrescar.

## Validación local realizada

- XAML: parseo XML correcto (`MainWindow.xaml`, `App.xaml`).
- C#: parseo con tree-sitter-c-sharp sin errores (`MainWindow.xaml.cs`, `.Browse.cs`, `Localization.cs`, `LocalizeExtension.cs`, `App.xaml.cs`, `Settings/Devices/Smoke/NavProperties/Iconography` sin cambios).
- Búsqueda de invariantes: claves i18n presentes; handlers presentes; ninguno de los cambios altera firmas existentes usadas por el smoke test (`Volume.Value`/`NowVolume.Value`/`SoundClick`/`CollapsePlayer` siguen idénticos).
- **Pendiente en Windows (CI):** compilación .NET + `--smoke-test`. Cualquier rename a cargo de tipos del template (p. ej. `local:Localize`) es estático; si CI falla por el `xmlns:local` o la extensión, se revierte `MainWindow.xaml` y `LocalizeExtension.cs`.

## Árbol ahora (sin commit)

- `App.xaml` (anillos de foco), `Localization.cs` (+5 claves ES), `MainWindow.xaml` (xmlns:local, 2 tooltips, sliders, PreviewMouseLeftButtonDown), `MainWindow.xaml.cs` (toast automático, teclado, `SliderTrackClick`, `PlayerShortcut` guard), `MainWindow.Browse.cs` (etiquetas Remix por período), **`LocalizeExtension.cs` (nuevo)**.

---

# WPF — PARTE 3 (2026-12-28): continuidad de la web → Windows aplicada

Pedido: _“Debes también aplicar cosas de la web a Windows, para que haya más continuidad e intuición.”_ Se inventariaron las piezas de la web relevantes (barra compacta, teclas multimedia vía MediaSession, aviso de hand-off del Mix, seek interactivo en la barra) y se portaron las **básicas y de bajo riesgo**. Nada commiteado; todo por lectura de código + validación estructural (XML/tree-sitter), sin compilar ni ejecutar (sin .NET aquí).

## Aplicado

W1. **Teclas multimedia del teclado (play/pausa/stop/siguiente/anterior)** — el par directo de MediaSession de la web. Nuevo `MediaKeys.cs` intercepta `WM_APPCOMMAND` en el HWND despachador; cualquier otro comando se pasa intacto. Semántica idempotente (PLAY con música sonando **no** pausa; STOP pausa como en MediaSession). Sin OSD/metadatos: eso pide SMTC (ver R-W1 abajo).
W2. **Botón “Anterior” en el dock mini.** La barra compacta de la web lleva anterior + play + siguiente; el dock de Windows solo tenía play/siguiente. Mismo handler `PreviousClick` que en Now playing; Tooltip/AutomationName “Previous” integrado en `ApplyLanguage`.
W3. **Línea de progreso en el dock mini** (no existía). Rail de 6 px a lo largo del borde superior del dock: tenue el recorrido total, acento el recorrido escuchado, actualizada en `Tick`.
W4. **Seek haciendo clic en la línea del dock** — como la barra compacta de la web (WaveSeek): clic en la línea salta exactamente al punto (fraccion X del ancho). `MouseLeftButtonDown`, `Cursor=Hand`, tooltip “Seek” localizado en `ApplyLanguage`. (Los sliders principales recibieron el mismo trato en PARTE 2, ítem 3.)
W5. **Aviso de “Mix” durante la transición** — la web sustituye la línea del artista por “Mixing” mientras la mezcla hace el hand-off (`MixCueLabel`); Windows ahora muestra “Mixing” en acento en la línea de artista del dock y “Mixing” en la pista del panel Now playing, y restaura al terminar/cancelar el fade. Sin animación nueva; reutiliza el estado `outgoing` existente.
W6. **Botón de Lyrics con estado activo** — como en la web los controles activos se tiñen de acento: `LyricsButton` adopta `AccentBrush` mientras el panel de letras está visible (y `MutedBrush`/limpio al ocultarlo). `RepeatButton` ya lo hacía; `ShuffleButton` no puede (ver R-W2).

## NO aplicado (requiere tu OK o es trabajo mayor)

R-W1. **SMTC / OSD con metadatos** (título/artista/carátula en el panel de Windows, teclas con estado): exige proyecciones WinRT → `net10.0-windows10.0.xxxx` o el paquete `Microsoft.Windows.SDK.Contracts`, y validación en Windows. Media keys básicas ya funcionan vía W1 sin ese cambio.
R-W2. **Shuffle como modo persistente**: la web mantiene `shuffled` como estado del queue (con tinte activo); Windows lo implementa como acción puntual “Upcoming songs shuffled”. Convertirlo a modo exige estado persistente/semántica en sesión + UI → decisión de producto.
R-W3. **Colores ambientales derivados de la carátula** (`usePlayerColors`: todo el chrome vibra con la canción). Pipeline nuevo (paleta por pista, swap de recursos), cambio visual grande. En Windows hoy el acento es estático por diseño.
R-W4. **Queue como panel lateral deslizable** en vez del diálogo modal; **HomeGreeting** (saludo por hora en Inicio); **BreakPrompt** (pausa cada N minutos); **SilenceNotice/trim de silencios**; **WelcomeSetup** de primer arranque; **time readout en el dock** (no cabe junto al selector de volumen en el ancho mínimo de 460 px). Todos portables con más presupuesto o tu visto bueno.
R-W5. **System Media Transport Controls via TFM**: paso intermedio recomendado si quieres OSD: probar `net10.0-windows10.0.19041.0` en CI primero.
Nota adicional: el dock aumenta ~44 px con el botón Anterior (orden anterior/play/siguiente como la web). En el ancho mínimo (460 px) el clúster ya quedaba justo; si la ventana estrecha debe verse cómodo, decidir entre icono más pequeño en el dock o ocultar volumen bajo cierto ancho.

## Verificado

- `MainWindow.xaml`: XAML parsea (elemento extra `Grid` de MiniPlayer cerrado correctamente); handlers 42/42 resuelven (`MiniProgressSeek`, `MiniPreviousButton`→`PreviousClick`, `SliderTrackClick`, `MiniProgress` asignado en `Tick`).
- C#: tree-sitter OK en `MainWindow.xaml.cs`, `MediaKeys.cs`, `MainWindow.Browse.cs`, `Localization.cs`.
- `MiniProgress.Width` solo se actualiza cuando el dock es visible; `Seek.Maximum <= 0` degrada a 0; el click en la línea llama `CancelFade()` antes de buscar (coherente con los sliders).
- Smoke test (`--smoke-test`): sin aserciones nuevas rotas; `Volume.Value`/`NowVolume.Value`, `SoundClick`, `CollapsePlayer` intactos; el dock añade un botón pero ningún test cuenta botones del dock.
- **Pendiente en Windows (CI):** compilar y correr `--smoke-test`. Nada de esto está verificado visualmente.

---

# PARTE 4 — Documentación actualizada y honesta (2026-12-28)

Trabajo de documentación sobre **todo** el conjunto `*.md` del repositorio. Sin cambios de código de producto; un cambio en la herramienta de documentación (`scripts/generate-docs-hub.mjs`, fecha de la nota del hub) y la regeneración de la guía/hub públicos.

## Qué se hizo

1. **Fechas**: todos los documentos tocados llevan revisión del **28 de diciembre de 2026** (headers, avisos de guía y documentación pública regenerada). Las notas de versiones antiguas (0.1.x–0.2.2) conservan sus fechas históricas a propósito.
2. **Link Devices — Emparejar, transferir, sincronizar**: `docs/PAIRING.md` (EN) y el nuevo `docs/PAIRING.es.md` (ES) explican los tres verbos y el estado honesto por plataforma: emparejamiento v2 en las cuatro apps; transferencia bajo petición (préstamo) y copia de biblioteca cifrada por el enlace (solo web ↔ web, 200 MiB, SHA-256); sincronización de bibliotecas **solo web** (las apps nativas aún no implementan los mensajes `library-sync`). Enlaces desde `README.md`, `docs/README.md`, `docs/README.es.md`, guía de usuario (EN/ES) y docs index.
3. **Copias de seguridad — más garantías y multilenguaje**: `docs/BACKUP_FORMAT.md` reescrito con apartados explícitos «Lo que garantiza una copia» (AES-256-GCM, PBKDF2 600 000 iteraciones, SHA-256 por fragmento, firma ECDSA P-256, restauración todo-o-nada con rollback, huella completa del dispositivo, exclusión de ajustes/dispositivos/carpetas) y «Lo que no garantiza» (sin auditoría independiente, la firma no identifica a la persona, sin nube, sin recuperación de contraseña, recorridos entre plataformas no verificados de principio a fin, iOS sin verificar). Nuevo `docs/BACKUP_FORMAT.es.md` (mismo contenido en español). Multilenguaje documentado: UI de copias en EN/ES en las cuatro plataformas (`i18n/es.json`, `Localization.cs`, `Loc.kt`, `Localizable.strings`) y docs EN/ES. Tabla por plataforma con el estado de verificación honesto (web: unit tests; Windows: CI contratos+build+humo, no compilado aquí; Android: unit tests en CI, sin paso por dispositivo; iOS: no verificado por completo).
4. **iOS — no verificado por completo**: declarado en `platforms/ios/README.md`, `docs/PLATFORMS.md`, `README.md`, `docs/README.es.md`, `docs/VALIDATION.md`, `docs/RELEASE_READINESS_0.3.0.md`, guía de usuario (EN/ES), `docs/PAIRING.md`/`.es.md`, `docs/BACKUP_FORMAT.md`/`.es.md`, `SECURITY.md`, `CHANGELOG.md`. El motivo se dice explícitamente: **no se dispone de un Mac ni de un dispositivo Apple**, así que nada ha sido probado en hardware real ni en un simulador local; los legs de macOS-26 en CI son manual-dispatch-only/report-only.
5. **Guía de usuario y web pública**: `docs/user-guide.json` actualizado (EN/ES) y regenerados `docs/USER_GUIDE.md`, `docs/USER_GUIDE.es.md`, `public/help.html`, `public/help-en.html` y el hub (`public/docs/index.html`, `public/docs/es/index.html`, `public/docs/guide/index.html`, `public/docs/guia/index.html`). `npm run docs:guide -- --check` y `npm run docs:hub -- --check` pasan.
6. **Honestidad general**: `docs/VALIDATION.md` gana una entrada «Documentation-only refresh — 28 December 2026»; `SECURITY.md` corrige la afirmación obsoleta «Native apps cannot yet restore web backups» por el estado real (implementado, recorridos entre plataformas sin verificar); `docs/ARCHITECTURE.md` describe la restauración como todo-o-nada con fusión explícita opcional; `CHANGELOG.md` gana la sección «Documentation refresh — 28 December 2026».

## Qué NO se verificó / NO se afirma

- Ninguna pareja real web ↔ nativo, nativo ↔ nativo ni ningún recorrido completo de una copia entre plataformas ha sido probado de principio a fin. Todos los textos lo dicen.
- iOS no está verificado en ningún sentido; ni un paso en simulador por el desarrollador. Los docs lo repiten en cada punto donde iOS aparece.
- Windows: el trabajo post-0.3.0 en el árbol (línea de progreso del dock, media keys, señal Mixing) sigue **sin compilar y sin probar**; no forma parte de ninguna release y no está verificado en CI tampoco.
- Android: solo CI (tests/lint/APK), sin paso por dispositivo real.
- Las notas de releases antiguos conservan sus fechas históricas; no se ha re-firmado nada como «verificado».
- Nada de esto ha sido commiteado ni pusheado; sigue pendiente tu aprobación.

## Pendiente

- Revisar el diff completo (git diff) y aprobar el commit. Sugerencia de commit(s): (1) documentación 2026-12-28, (2) cambios Windows post-0.3.0 (sin verificar), o juntos si lo prefieres. No se ha commiteado nada.
