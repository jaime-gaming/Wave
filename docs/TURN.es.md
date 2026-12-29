# Retransmisor TURN opcional para el enlazado de dispositivos

**Read in English: [TURN.md](TURN.md).**

**Revisado el 30 de diciembre de 2026.** El enlazado de dispositivos de Wave conecta dos dispositivos con WebRTC. En redes amigables los servidores STUN públicos bastan; en redes restrictivas (NATs simétricos, algunos operadores móviles, algunos cortafuegos corporativos) solo un retransmisor TURN puede llevar el tráfico. Este documento es el runbook de despliegue para habilitar ese retransmisor. Es opcional: sin él, todo funciona salvo las parejas que STUN no puede atravesar.

## Qué incluye Wave

- `POST /api/pair/turn` en el Worker de rendezvous de Wave (`src/worker/pairingRelay.ts`). Mismo origen, solo POST, servido antes de las comprobaciones de sala/límite, con un límite por IP por minuto en la acuñación (`TURN_RATE_PER_MIN`, por defecto 60/minuto por aislamiento). Acuña credenciales **efímeras** con uno de dos backends:
  1. **coturn** (autoalojado) cuando están `TURN_SECRET` + `TURN_HOST` — el esquema REST de coturn:
  - `username` = `<expiración-unix-segundos>:wave`
  - `credential` = base64 de HMAC-SHA1 sobre el usuario con `TURN_SECRET`
  - `ttl` = vida útil solicitada, 1800 s por defecto, acotada a [60, 86400]
  - respuesta = `{configured: true, urls: [...], username, credential, ttl}` donde `urls` son
    `turn:<host>:<TURN_PORT>?transport=udp`, `turn:<host>:<TURN_PORT>?transport=tcp` y
    `turns:<host>:<TURN_TLS_PORT>?transport=tcp`
  2. **Cloudflare Realtime TURN** (gestionado) cuando coturn **no** está configurado pero sí
     `TURN_KEY_ID` + `TURN_API_TOKEN` — el Worker llama a
     `https://rtc.live.cloudflare.com/v1/turn/keys/<key-id>/credentials/generate-ice-servers`
     (auth bearer, 4 s de tiempo límite) y reenvía las urls `turn:`/`turns:` (las entradas `stun:`
     se descartan: las aplicaciones siempre añaden su propio STUN) bajo el mismo contrato de respuesta.
     `TURN_TTL` acota la vida útil pedida a [60, 86400] (por defecto 1800).
     Los fallos de upstream responden HTTP 502 `{error: "upstream"}`; los clientes vuelven a STUN-only.
- Sin ninguno de los dos backends (o con valores inválidos), el endpoint responde `{configured: false}` y
  todas las aplicaciones vuelven a STUN-only como antes.
- Los cuatro transportes piden la subvención **antes** de abrir la conexión y la añaden junto a las entradas STUN públicas (`src/sync/iceServers.ts` en la web; `WaveRelayClient.turnGrant()` en las apps de Android, iOS y Windows). Cualquier fallo — relay inalcanzable, subvención malformada, configuración ausente — deja los valores STUN por defecto; el enlazado nunca se rompe porque falle la consulta TURN.
- La subvención se valida de forma estricta en el cliente (forma de URL y rango de puerto, forma del `username` y de la `credential` — coturn usa `<expiración>:wave`, Cloudflare emite tokens ASCII imprimibles opacos — y rango de `ttl`). Cualquier cosa inesperada se descarta y se usan los valores STUN por defecto.
- ICE puede saltar entre pares de candidatos recolectados durante el emparejamiento (host ↔ srflx ↔ relay) si la red cambia a mitad de sesión, pero un reinicio ICE nunca puede señalizarse tras el emparejamiento — un enlace con fallo permanente se cierra y debe emparejarse de nuevo. No hay descubrimiento tipo Bluetooth.
- Nunca existe una contraseña TURN de larga duración ni se deriva credencial alguna en el cliente; el secreto no sale del Worker.

## Lo que esto **no** hace

- **No está desplegado por defecto.** Hasta que haya un servidor coturn en marcha y las variables siguientes estén configuradas en el Worker `wave`, el enlazado entre redes distintas no está garantizado y `POST /api/pair/turn` responde `{configured: false}`. Nada de un merge o un despliegue de este repositorio cambia eso.
- **No se ejercita de extremo a extremo en CI:** el endpoint que acuña está cubierto por tests unitarios (coturn: comprobación HMAC, acotación de TTL, validación de host, comprobación de origen; Cloudflare: normalización del contrato upstream, descarte de entradas STUN, mapeo de errores a 502, límite de acuñación) y la validación/respaldo del cliente está cubierta en web, pero ninguna prueba automática enlaza dos dispositivos reales en dos redes distintas. Verifica en dispositivos reales antes de anunciar el enlazado entre redes.
- **No sustituye la verificación humana:** el SAS de seis dígitos es la autenticación. El retransmisor TURN es solo transporte y nunca ve datos de aplicación en claro (el canal va cifrado AES-256-GCM de extremo a extremo).

## Activar Cloudflare Realtime TURN (backend gestionado)

Sin servidor que ejecutar; la flota TURN global de Cloudflare lleva el tráfico del relay. Necesitas
una cuenta de Cloudflare con **Workers** (el Worker `wave` ya corre ahí) y el producto **Calls**.

1. Dashboard → **Calls** (Realtime; los nombres del dashboard cambian de vez en cuando — busca
   "TURN" en el buscador del dashboard). Crea una app/servicio TURN y anota su **Key ID** y genera
   un **API token** con permiso para crear credenciales TURN.
2. Dashboard → **Workers & Pages** → el Worker `wave` → **Settings** → **Variables and Secrets** →
   añade dos secretos:
   - `TURN_KEY_ID` — el Key ID del paso 1
   - `TURN_API_TOKEN` — el API token (se guarda cifrado; nunca se registra ni se devuelve)
     Opcional: `TURN_TTL` (segundos, por defecto 1800, acotado a [60, 86400]) y
     `TURN_RATE_PER_MIN` (acuñaciones permitidas por IP y minuto, por defecto 60, máximo 600).
3. Verifica: `curl -s -X POST https://<tu-host-wave>/api/pair/turn -H 'content-type: application/json' -d '{}'`
   espera `{"configured":true,"urls":["turn:...",...],"username":"...","credential":"...","ttl":1800}`.
   Si sale `{configured:false}`, falta uno de los dos secretos. Si sale HTTP 502
   `{error:"upstream"}`, el Key ID/token son incorrectos, la app TURN está desactivada, o la API de
   Realtime es inalcanzable desde el Worker — revisa el dashboard de Calls.
4. Región/facturación: Realtime tiene una franja gratuita y después un precio por uso; consulta el
   precio actual en el dashboard antes de activarlo en un despliegue público. Los minutos de relay
   TURN siguen el mismo modelo venga del cliente que venga.

Los nombres de host de Cloudflare aparecen en las urls concedidas; la regex de URL de los clientes
solo acepta `turn:`/`turns:` con puerto válido, así que una respuesta inesperada de la API se
descarta en el cliente y se usa STUN-only. Cualquiera de los dos backends se puede eliminar en
cualquier momento borrando sus secretos — con ambos borrados la respuesta es `{configured: false}`
y los clientes vuelven en silencio a STUN-only. Con ambos configurados se usa coturn (orden documentado).

## Desplegar coturn

Necesitas un servidor con IPv4 pública (una VM pequeña basta; TURN retransmite tráfico, así que dimensiona el ancho de banda). Ejemplo de `/etc/turnserver.conf` (coturn ≥ 4.5):

```conf
# Escucha
listening-port=3478
tls-listening-port=5349
external-ip=<IP_PUBLICA>/<IP_PRIVADA>   # solo con NAT 1:1

# Auth: secreto compartido con el Worker (credenciales REST efímeras)
use-auth-secret
static-auth-secret=<TURN_SECRET, idéntico al secreto de wrangler>
realm=wave.jaime-gaming.com

# Higiene
fingerprint
no-multicast-peers
no-cli
no-tlsv1
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
# Opcional pero recomendable: cuota
# total-quota=100
```

Consigue o crea un certificado para `turns:` (p. ej. Let's Encrypt) y referéncialo con
`cert=`/`pkey=`, o termina TLS con un balanceador delante de coturn.

Abre `3478/udp`, `3478/tcp` y `5349/tcp` en el firewall/grupo de seguridad.

## Configurar el Worker de Wave

```sh
# El secreto compartido (mismo valor que static-auth-secret en turnserver.conf):
npx wrangler secret put TURN_SECRET

# Ajustes no secretos; TURN_PORT/TURN_TLS_PORT por defecto 3478/5349, TTL 1800:
npx wrangler secret put TURN_HOST   # o una entrada [vars]; el host debe ser un nombre DNS simple, sin esquema
```

`TURN_HOST` se valida como nombre DNS simple (letras, dígitos, puntos y guiones; sin esquema, puerto, ruta, usuario ni comodines). `TURN_PORT` y `TURN_TLS_PORT` deben ser 1–65535; `TURN_TTL`, entre 60 y 86400 segundos. Para quitar TURN, borra `TURN_SECRET`; el endpoint devuelve `{configured: false}` y los clientes vuelven en silencio a STUN-only.

Redespliega el Worker para que `/api/pair/turn` esté vivo y verifica:

```sh
curl -s -X POST https://<tu-host-wave>/api/pair/turn \
  -H 'content-type: application/json' -d '{}'
# Esperado: {"configured":true,"urls":["turn:<host>:3478?transport=udp",...],"username":"<exp>:wave","credential":"...","ttl":1800}
```

Comprobaciones: `username` caduca dentro de `ttl` segundos; `credential` debe coincidir con
`base64(HMAC-SHA1(TURN_SECRET, username))`; `urls` debe coincidir con los hosts configurados.
El test de conformidad en `src/worker/pairingRelay.test.ts` hace exactamente esa comparación.

## Resolución de problemas

- `{configured:false}` tras poner el secreto: el Worker no se redesplegó, o `TURN_HOST` no supera la validación de nombre (sin prefijo `turn:` ni ruta; el punto final es válido).
- `lt-cred-mech` vs `use-auth-secret`: Wave usa solo el esquema REST de secreto compartido; los usuarios estáticos no están soportados.
- 403/timeout al alcanzar el relay durante el emparejamiento: revisa el firewall y los rangos `denied-peer-ip`; los NATs simétricos suelen necesitar `turns:5349` (TCP) específicamente.
- HTTP 502 `{error:"upstream"}` con Cloudflare Realtime: el Key ID no es una clave TURN, el token no tiene permisos TURN, o la API de Realtime rechazó la petición; revisa el token y el dashboard de Calls. El gateway responde 502 en lugar de cachear una concesión mala, y los clientes vuelven a STUN.
- TURN retransmite el tráfico de datos (metadatos de biblioteca y, bajo demanda, trozos de audio); ajusta tu política de STUN en consecuencia.

## Privacidad

El servidor coturn ve direcciones IP y volumen de tráfico, no el contenido: el canal de datos WebRTC va cifrado AES-256-GCM de extremo a extremo con claves derivadas en cada dispositivo. Las salas, los límites de uso y el endpoint TURN no almacenan nada sobre tu música. Aun así, configura los registros del relay según tu política de retención.
