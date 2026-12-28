<!-- Generated from docs/user-guide.json; run npm run docs:guide after editing the source. -->

# Wave guide

Your music, your way. Start here and find answers to common questions.

> This guide describes Wave 0.3.0, the release candidate planned for 28 December 2026, not released yet; this documentation was reviewed on 28 December 2026. Check the notes for each release before installing.

## Get started

Wave does not include a catalogue of songs. Add music you already have, or listen to YouTube videos where available.

Open Wave, choose Add music and select your songs. You can also select a folder if your browser or app offers that choice. Large folders can take time; keep Wave open until it finishes. Wave imports MP3, WAV, M4A, OGG, FLAC, Opus and WebM files, up to 200 MB each.

The /start address is a direct alias for Home: opening it shows Home without starting any setup flow or changing any setting.

While music is being added you can select Cancel import. Wave keeps the songs it already saved, stops reading new files and opens an import report.

The import report lists the songs added, the files that were already in your library, the files that could not be imported and why, and the audio bytes the new songs take. If any file failed, select Try the failed files again to retry only those files; songs already saved are recognised, so retrying never duplicates your library.

Open Settings and choose Storage to see how much space Wave is using on this device. The same total appears in the import report.

## Where you can use Wave

You can use Wave in a browser without installing it. Some features depend on the browser and your connection.

Available Android and Windows apps are listed in public releases. The iPhone and iPad app is not available to download and has not been fully verified: there is no Mac or Apple device available to check it, so builds and tests run only in CI (simulator) and never on real hardware. Treat it as work in progress.

Apps have separate libraries and do not yet include all web features. Installing Wave on another device does not automatically copy your music.

To start in an app, keep your original files, copy them to the device and add them from the app. Web playlists, favourites, history and settings do not move automatically; keep your old library and its backup.

The 0.3.0 release provides a standalone Wave.exe. If Windows warns about an unknown app, do not turn off your computer's protection; verify the SHA-256 checksum published in the release notes, and the signature itself if the release is signed.

You can cancel an import and read a report of what was added and what failed. On the web and in the Windows app this works as of 0.3.0; the Android app does not offer it yet, and neither does the iPhone or iPad app, which has also not been fully verified.

## Listen and organize

Select a song to play it. You can search your library, save favourites, create playlists and arrange the songs coming up.

On the web, open a playlist and select the pencil to edit its name or description in place. Select its cover to choose an image, or drop an image onto it; then frame the image in the adjuster: drag it to reposition it, use the wheel or pinch to zoom, and use the arrow keys, plus, minus and 0 to adjust it from the keyboard. Save to keep the changes. Without a custom image, personal playlists show their songs’ covers when available. When creating a playlist, use Add songs to search by title, artist or album and tick songs; the ticked songs are added as the playlist is created. If you create the playlist from a song, that song starts ticked. When adding songs to an existing playlist, search and tick the rows you want.

In the same browser profile, starting music in another Wave tab pauses the first tab. Press play in the tab where you want to listen.

Daily Mix brings together songs from your collection; Remix shows a summary of your listening. Mix tries to smooth the change between songs, but results depend on your music and device.

On the web you can add public YouTube videos. They need a connection and play through YouTube; Wave does not download their audio. On Android and iPhone or iPad, YouTube is separate from the library and queue; Windows does not yet include it.

In an album view, choose Album order and clear the search to drag songs directly and change their order. Wave saves that order for next time.

For an album with different song artists, edit each song and give them the same album name and album artists. The Album artist field lets you add several artists as chips: suggestions come from the artists credited on other songs from that album; type a name and press Enter or a comma or semicolon to add it, or choose a suggestion. Use the Up and Down arrows to move through suggestions, Backspace to remove the last chip, or the X on a chip to remove it. Songs without a matching album artist remain separate to avoid joining unrelated albums.

On the web, a local song can be turned into a video from its options: 20 seconds of music and a 5-second Wave ending with music. The song must be at least 25 seconds long. Wave downloads it as an MP4 on a computer; on a phone you can also try sharing it. Some devices may take longer. Only share music you have the right to share. The background follows the cover colors and the music fades at the end. The bar shows creation progress.

Before creating a clip, choose a look and let Wave pick the moment or choose and listen to it yourself. The finished clip opens in a preview; if it does not start automatically, press play.

## Keep and restore your music

Always keep your original files. Clearing browser data or uninstalling an app can remove the copies Wave stores.

On the web, open Settings and then Storage to save a copy of songs, playlists and listening history. Windows, Android and iOS also export and restore the same encrypted format — Settings → Backup on Windows, Settings → Library backup on Android and iOS. Settings, linked devices and chosen folders are not included on any platform.

Keep the password and security code separately. In Settings → Storage on the web (Settings → Backup on Windows; Settings → Library backup on Android and iOS), choose Open a copy, enter the password, compare the code and review the contents before restoring. Copies are encrypted with AES-256-GCM and signed with the device identity that exported them; Wave rejects malformed, altered or truncated data, and a wrong password never writes anything to your library. Restoring is all or nothing: on failure, no partial changes are kept and temporary staging files are deleted. The code alone does not prove who made the copy — compare the full fingerprint (SHA-256 of the public key) through a channel you trust. Wave cannot recover your password.

You can add a copy to your existing library without replacing it: restored songs are added to what you already have. If the same songs are already there, both copies may remain. Existing artist details and album order take priority. Close other Wave tabs and leave enough free space.

Windows, Android and iOS carry their own export and restore, but a full round trip of a web copy restored on a native app (or the other way round) has not been verified end to end; try it with non-critical data before relying on it. The iPhone or iPad app has also not been fully verified: no Mac or Apple device is available to check it. Backups are not a cloud service and nothing uploads them on its own. Do not erase your old library until you have checked you can restore what you need on the destination.

With two linked devices, send the copy straight from Settings → Devices: choose Send a copy of your library and pick the backup file. The other device asks before saving it to its downloads, where you can open it the usual way. Copies over the link are limited to 200 MB and are SHA-256 verified before they land; move larger copies as files. This device-to-device send works between two web clients today; the native apps do not implement the backup frames over the link yet.

Backups and their screens are available in English and Spanish on every platform: the web, Windows, Android and iOS.

## Bring music to another device

Pair: open Settings and then Devices in the Wave app on each device. Choose Start linking on each. On one device, show the code; on the other, enter its six digits — or scan it, on the web. Keep both apps open. The same flow works on the web, in the Windows app, in the Android app and in the iOS app. Every connection derives its own keys for that one session; nothing is linked until both devices compare the same six-digit safety code.

If a separate six-digit security check appears, compare both screens and confirm only if they match and you trust the other device. The connection code expires two minutes after it is created. If the service is unavailable, Wave offers a manual link exchange. Web-to-native and native-to-native pairs have not yet been exercised end to end on real devices, and reliability depends on the network (there is no relay server). The protocol has not had an independent security audit.

Transfer: choose the songs you want on the other device and request them; the audio moves directly between the two devices while the connection is up, it never goes through a Wave server, and songs you receive land in your library only after you confirm them. A linked peer can ask for the songs the other device advertises. You can also send a copy of your library (see Keep and restore your music).

Sync: on the web you can choose Sync libraries now to merge both: titles, edits, favourites and playlists move in both directions and nothing is deleted. Songs missing on one device still need their audio, which you can request through the transfer flow. Syncing is new in 0.3.0, both devices must stay connected at the same time, and it can fail depending on the network. Only the web implements library sync; the Windows, Android and iOS apps implement linking and on-request transfers, but not library sync yet.

## Use Wave with a keyboard or screen reader

On the web, use Tab to move forward and Shift + Tab to go back. Press Enter or Space to activate a control and Escape to close a window where available. The Skip to library link appears when you start using the keyboard.

In the web queue, and in playlist and album lists that show direct-reorder rows, focus a song and use Alt + Up or Down to change its position. You can also drag the song itself.

In Settings you can enlarge text and reduce animations. Wave also follows your device's reduced-motion preference. Some features still need review with screen readers and real devices.

## If something does not work

If a song will not play, check that the file opens in another player and that your device supports its format. Try another song without deleting your library.

If your music is missing, check that you are using the same browser and device. Libraries do not move on their own. Also check available space and folder permissions.

If a search or video does not load, check your connection and try later. External services can be unavailable. Do not share private files, passwords or personal information when asking for help.

## Privacy choices

In web Settings → Privacy, you can turn off Mood Engine. Mood will no longer shape greetings, recommendations, what plays next or daily mixes. Listening history remains on this device for your recaps.

You can also turn off feedback questions. Answers already saved remain on this device; they are not sent to Wave. You can turn off Wave’s online features: searches, YouTube, videos and device connections stop. Your other choices are kept and return when you turn online features back on. Your local music stays available. Links you open and other apps can still use the internet.

[Privacy & rights](../PRIVACY.md) · [Project and available releases](https://github.com/jaime-gaming/Wave/releases)
