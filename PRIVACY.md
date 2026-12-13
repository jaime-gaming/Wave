# Privacy and local storage

Updated: 19 November 2026. Applies to the Wave 0.3 development source. Deployment operators must provide their own legal identity and privacy contact before a public release; this file is not a completed GDPR operator notice.

## On your device

Wave does not implement accounts, advertising, analytics, telemetry or cloud library storage. Audio is not uploaded to Wave; explicit sharing or device transfer can send selected audio to the recipient you choose. Web stores imported audio, metadata, favorites, playlists, images, lyrics and the 366-day listening history in IndexedDB for the current origin/profile, with preferences and the current playback session in localStorage. Windows can save extracted MP3 cover images in its local artwork folder and reads nearby folder covers; Android reads embedded or MediaStore artwork locally. Windows 11 links your local music files and folders in-place by default (never duplicating audio unless you opt in under Settings → Storage) and keeps its index, playlists, preferences and 366-day `history.json` in `%LOCALAPPDATA%/Wave` using atomic JSON files with rolling `.bak` backups; removing a song from Wave never deletes your original audio file. Android reads `MediaStore` tracks in-place without copying and stores explicitly picked files in app-private storage alongside atomic `library.json`, `playlists.json` and 366-day `history.json`. Where implemented, automatic mood detection, Camelot harmonic key estimation, BS.1770 LUFS Fix Volume and Daily Mix curation run **100% locally on your device** — no listening signals, skip behavior, audio features or mood profiles ever leave your device. Listening history is not sent to an online service, can be included in an explicit local backup, and can be cleared from the Remix page. Removing the Home shelf does not erase it. Choosing a folder stores the browser's own directory handle in the same local database, so the folder can be read again; the permission itself stays with the browser and is asked for explicitly, never silently. An exported playlist brought over from another app is read as text on the device; when you choose to import it, song titles and artists are sent to search YouTube for matches. There is no automatic cloud sync; the web client can explicitly pair devices and transfer selected music directly, as described below. Stored music remains original; edits change local database fields, not the original file tags.

Keep your originals: clearing website data, browser eviction, uninstalling Android, or removing Windows app data may erase Wave's copies. Removing a web song removes its saved copy/references, not the original on your disk. Android offers explicit removal after confirmation: it deletes Wave-owned copies only when they are inside its audio directory and are not referenced by another song. MediaStore originals and files outside that directory are not deleted. Windows data can also be cleared through the operating system after exiting. Disabling automatic lyrics does not erase saved text. Web song editing can remove saved lyrics.

The optional name entered during web setup is stored in local browser preferences and used to personalize the interface. It can be changed or removed in Settings. It is not an account and is not sent as part of lyric lookups. Clearing site data can remove it.

Web library search runs on the device, including searches through saved lyrics. Recent library
searches are stored locally and can be cleared on the Search page. This is separate from the online
lookups described below.

## Optional song-detail lookups

On the web, Find details can look up incomplete song details. It is **off by default** in Settings →
Library. When enabled, the primary catalogue is Apple's iTunes Search API; the title, artist and
browser-language storefront are sent to Apple. If Apple has no suitable match, the search can be
forwarded by Wave's service to Deezer. Artist names may also be sent through Wave's service to
Deezer to find artist photos. Wave’s service also retrieves matching Deezer artist images for the browser; the images can then be saved locally. Other artwork returned by a provider may be downloaded and saved locally.
No audio, existing artwork, account or listening history is sent. Providers and Wave's service
receive connection information as described below.

Find details normally skips complete tracks and respects manual edits. The separate **Verify artist
and title across the library** switch, also off by default, permits checking complete tracks against
Apple and, when necessary, Deezer for swapped fields. The separate **Compare more catalogues**
switch, off by default, additionally sends names from new Find details searches to MusicBrainz and
Deezer; it compares matched results and avoids automatically filling conflicting album, year or
genre data. These switches only work with Find details enabled. Turning either off stops new requests
for its purpose; a request already sent cannot be recalled.

When you explicitly choose **Find song details** in the web song editor, the entered search terms
are sent directly to Apple and MusicBrainz and to Wave's same-origin service for forwarding to
Deezer. MusicBrainz sees the browser's connection information; Deezer sees the service's connection
information, and the service receives the browser's request. Results are suggestions, not verified
identity; choosing one applies its fields. Results appear as providers respond and the remaining
requests can be canceled, although a provider may already have received a query. The searches do
not send audio, existing artwork, accounts or listening history.

The catalogue's servers necessarily see connection information such as an IP address; HTTPS does
not hide that from the recipient. Requests are spaced out, bounded, and skipped entirely while the
device reports no connection. Lookup history is a timestamp on the song record, kept on the device.

Silent edges measured at the start and end of a file are a local measurement. Removing them stores a
pair of playback bounds on the song record; the original audio is never rewritten and the editor can
give the whole file back.

**Web Fix volume**, enabled globally in Settings → Playback, also runs entirely on the device. While enabled, it measures eligible local songs sequentially, including future imports; switching it off stops analysis and bypasses stored gains without deleting measurements. It decodes a bounded local recording, measures playback levels in a disposable worker and stores a reversible gain alongside the song. Neither the audio nor the measurements are sent anywhere; the original file is unchanged. It is not a noise-removal service.

## Optional online lyrics

Automatic lookup is **off initially**; the web also requires its consent preference. Enable it in Settings to request lyrics for eligible selected tracks. A manual **Search online** requests only that song even while automatic lookup is off. Turning the switch off prevents new automatic requests; an already in-flight network request may already have reached the provider.

LRCLIB receives title, artist, optional album/duration and the client identifier. Its servers necessarily receive connection information such as an IP address; HTTPS does not hide this from the recipient. Audio files and artwork are not sent. Saved text and lookup state are local; no account credentials are sent. A failed lookup can try structured/free-text searches, never upload music. Native implementations have a smaller search/cache feature set than web.

### Extra word-level sources (opt-in)

Word-by-word timing needs providers that publish it. The optional web **Word-level lyric sources** switch (Settings → Lyrics, off by default) also asks NetEase and Kugou for the same song. Only the title and artist are sent; both services see connection information such as an IP address, and both are community endpoints without a published API contract. Responses are parsed on the device and saved locally as ordinary lyrics. Turning the switch off stops new requests; saved lyrics stay. If either service answers with word timing that does not fit the file's duration, it is discarded and LRCLIB is used instead.

### Sharing a local audio clip

In the web app, explicitly choosing Share a clip processes an eligible local song on your device to create a 25-second video containing its audio, artwork, title, artist and the Wave website. Nothing is sent during creation. If you download it or choose a recipient in the system share sheet, that file leaves Wave under your control; the recipient or destination service receives the audio and image. Only share music you have the right to share. The feature does not extract YouTube audio. Native Android and iOS currently share a still listening card, not this video.

### Video clips and YouTube songs

In web YouTube search, a slow or unavailable Wave endpoint may cause the typed query and your connection information to be sent directly to public Piped or Invidious instances. On Android and iOS, an explicitly requested YouTube search sends the search phrase to Wave's Worker and YouTube. Playing a selected video or opening a YouTube video link connects the embedded player directly to YouTube. These native previews do not add the video to the local library or queue.

Clip discovery sends the song title and artist to public Piped or Invidious instances and keeps the chosen video id locally; no audio or image leaves the device. Adding a song from YouTube sends the video id and nothing else. Wave asks YouTube's oEmbed endpoint first, then noembed, then a public Piped instance, then a public Invidious instance, and stops at the first title. Those requests carry the video id and the usual connection information such as an IP address; nothing about your library is included. A YouTube song and any muted backdrop clip stream directly from YouTube: that traffic, and the fact that you watched a video, belongs to YouTube's own policy, not to Wave. Wave never downloads, proxies or extracts that audio.

Provider: https://lrclib.net/docs. Its terms/privacy endpoints were not available during this review; retention, operator identity, transfer location and a blanket lyrics license were **not verified**. A third-party API's availability is not a copyright clearance. Deployment maintainers must verify these before promoting the integration publicly. For maximal local privacy, leave automatic lyrics off and paste lawful local text/LRC instead.

## Local metadata checks (web)

Imported files are inspected on your device for title, artist, album, duration, source format, track/disc numbers, year/genre and supported embedded covers. A same-origin worker parses tags where supported. Original audio is saved unchanged; local checks do not identify recordings against an external catalogue.

Local import checks do not use MusicBrainz or Cover Art Archive. Explicit editor searches may query MusicBrainz and Deezer; automatic searches can also use them under the separately described controls. Find details and cover downloads are off by default. Previously saved details/covers remain local and are not automatically erased or reverted. Prior requests already received by a provider cannot be recalled. Use local editing/restoration or browser site-data controls to manage saved data. The separate optional LRCLIB lyric policy above is unchanged.

## Offline copy of the interface

The web edition registers a service worker that stores the interface — HTML, scripts, styles, fonts and icons — in the browser cache so the app opens without a connection. Audio, artwork, lyrics and video references are never added to that cache; they remain in the library storage described above and are removed by clearing site data. Unregistering the service worker or clearing site data removes the offline copy and the next visit needs a connection.

## Website host

The production website, https://wave.jaime-gaming.com, is served by Cloudflare Workers and static assets. Cloudflare processes connection/request information (including IP address) under https://www.cloudflare.com/privacypolicy/. Worker observability is enabled for operational requests/errors; application code does not log playlist URLs, answers, music or library contents. Android and Windows check the GitHub latest-release API for a newer stable version at most once per day after a successful check. GitHub receives the device’s IP address and ordinary connection information; no library, listening history or audio is sent. A small local record prevents repeated notices for the same release. Installation is never automatic. GitHub hosts the source and native release downloads, not the production player. Download links resolve the latest public release through the Wave Worker and redirect your browser to GitHub; GitHub receives the download request and connection information. Fonts are bundled locally; no font CDN is used.

## Mix never touches your files

Mix runs on the device. Wave analyses a downmixed copy of the two songs while they play and plans
the handover in memory; nothing is uploaded and no catalogue is consulted. During the overlap only
playback changes: the decks are faded against each other, the low end swaps, the outgoing song's
top is rolled off with a Web Audio low-pass. Both songs stay at their normal speed. The playback adjustments end with the overlap. The stored file, its sample rate,
its bit depth and its bitrate are never modified, and no processed copy is kept.

## Video clips and YouTube songs

Clip discovery sends the song title and artist to public Piped or Invidious instances and stores
the chosen video id locally; no audio or existing artwork leaves the device. In the web app, the
separately enabled library-wide clip search can also search other songs when Find details is on. A song added from YouTube stores the video id only: its title and length come from
YouTube's oEmbed endpoint, falling back to noembed, Piped or Invidious when the browser blocks that
request. A YouTube song and any muted backdrop clip stream from YouTube inside the browser, so that
traffic and the viewing record belong to YouTube's policy. Wave does not download, proxy, extract
or re-encode that audio; a song also imported as a file always plays from the local copy.

## Explicit device linking

Any two Wave apps can connect with a short code or QR — the web player, and the Windows, Android and iOS apps — using the same pairing protocol (`docs/PAIRING.md`). The optional connection service is hosted
by Cloudflare: it temporarily stores the WebRTC offer and answer, which can include network
addresses and connection details. It deletes them when the answer is collected, the host cancels,
or the room expires after two minutes. A per-IP rate-limit counter expires after one minute;
Cloudflare also processes IP addresses and ordinary request information under its own policy, and
operational logs may have their own retention. Music, library lists, artwork, lyrics and playback
history are not sent through this service. If unavailable, Wave offers a manual link exchange.

The short connection code is not an identity check. For a new peer, compare the separate six-digit
confirmation on both screens and proceed only if it matches and you trust the other person. After
confirmation, selected tracks transfer directly over an encrypted WebRTC data channel; there is
no account or automatic library upload. Google and Cloudflare STUN services may see the requesting
IP address and port. Some networks block direct connections; there is no TURN relay. The camera is
used only after the scan button is pressed and closes when scanning ends; frames are examined
locally and not sent. Every app implements the same flow in its Settings → Devices page. The web implementation is the reference and is covered by unit and conformance tests; the Windows app additionally runs the contract runner, the Release build and the WPF smoke in CI. Neither the web↔native nor native↔native pairs have been tested between real devices, the code has not had an independent security audit, and the iOS build is source-only and unsigned. Treat all of them as unproven until they are exercised on real hardware; nothing here may be described as audited or peer-proven.

## Contact and rights

Project maintenance: https://github.com/jaime-gaming/Wave. Public issues are visible to others; do not attach music, private metadata, logs with personal information or credentials. Before deployment, specify an appropriate private privacy contact and controller identity, legal bases, purposes, recipients, retention and applicable rights/complaint channels. GDPR access, erasure, objection, restriction, portability and consent withdrawal depend on the actual processing and legal basis; a device-only library is not a remotely accessible controller database.

No nonessential tracking cookies are implemented. Local-player storage is used to provide requested features; this does not mean every form of future device storage would be exempt from consent requirements. Any future analytics/accounts/cloud feature needs a separate review and notice before activation.

## Web listening and appearance details

Queue/order IDs, the current selection, repeat/shuffle and per-track playback positions are saved locally to restore a paused session. If Resume playback on reload is enabled, Wave may also try to resume playback, subject to browser permission. They are not sent to an account or remote listening-history service. The selected track IDs reference the local library; clearing site data removes both saved library data and the session. These data are scoped to the browser profile and website origin, not shared across deployments/devices.

Artwork colors are sampled on-device. Automatically composed playlist SVG icons and their mixed palettes are computed in memory from local artwork; no external image or color-analysis service is contacted. The selected theme and last hue/saturation can be remembered locally (`wave-theme`, `wave-palette`) so the standalone privacy page matches the application. No audio or artwork is copied into these appearance preferences. Existing online-lyrics consent, license and provider limitations are unchanged.

## Public playlist links and local feedback

Reading a Spotify/YouTube URL is an explicit action. Wave sends that URL to its same-origin Cloudflare Worker, which requests only the provider's public page metadata (with no account, cookies or access tokens). It returns a bounded public song list for matching on your device; nothing is saved until you confirm. The visible page can be incomplete, blocked, private or unavailable; export-file import remains available. No audio, local library, feedback or listening history is uploaded. Providers see the Worker connection; Cloudflare sees the request from your browser. The Worker does not implement storage or caching for these lists. It does not bypass logins or fetch audio. Service-worker caches exclude `/api/`.

After at least three days and six relevant feature uses, Wave may occasionally ask about an action (a 15% chance once per session, with a 21-day cooldown after the prompt). At most ten structured answers and the cooldown/opt-out are kept in `wave-local-feature-feedback-v1` in this browser's localStorage. They are never transmitted to Wave or used for analytics. Dismiss the prompt or choose “Do not ask again”; clearing site data removes these answers too.

## iOS storage and cross-platform boundaries

The iOS app copies selected local audio into its app container and stores its local library, playlists, history, artwork, preferences and imported or fetched lyrics there. Submitted recent searches are kept on the device and can be cleared on the Search page. Its Daily Mix and enhanced LRC highlighting run locally. Removing app data or uninstalling can remove these copies; keep the originals. iOS explicit iTunes metadata and LRCLIB lyric lookups send the selected song metadata and ordinary connection information to those providers. The separate iOS automatic-lyrics switch is off by default; when enabled it searches LRCLIB for the currently selected song if lyrics are missing. Turning it off cancels active automatic work where possible; requests already received cannot be recalled.

Device linking ships on the web and in all three native apps, but as unproven implementations rather than tested interoperability. Web backups remain a web feature, not interoperable with native-app transfer or restore. New WAVEBK2 exports encrypt music and metadata using the password you choose and sign the ciphertext with a device key stored locally. The public key and file size remain visible and the public key can link backups from the same device; compare its fingerprint with one recorded independently. Old WAVEBK1 copies are unencrypted and unsigned. Keep passwords and backups securely; Wave cannot recover the password. No native library or playback history is silently transferred to another platform. See [platform status](docs/PLATFORMS.md).
