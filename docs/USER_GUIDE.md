<!-- Generated from docs/user-guide.json; run npm run docs:guide after editing the source. -->

# Wave guide

Your music, your way. Start here and find answers to common questions.

> This guide describes Wave 0.3.0, released on 23 December 2026. Check the notes for each release before installing.

## Get started

Wave does not include a catalogue of songs. Add music you already have, or listen to YouTube videos where available.

Open Wave, choose Add music and select your songs. You can also select a folder if your browser or app offers that choice. Large folders can take time; keep Wave open until it finishes.

The welcome setup has its own address, /start. Opening it starts the welcome setup again; leaving with Back before you finish does not mark setup as complete. Finish the setup to return to Home.

While music is being added you can select Cancel import. Wave keeps the songs it already saved, stops reading new files and opens an import report.

The import report lists the songs added, the files that were already in your library, the files that could not be imported and why, and the audio bytes the new songs take. If any file failed, select Try the failed files again to retry only those files; songs already saved are recognised, so retrying never duplicates your library.

Open Settings and choose Storage to see how much space Wave is using on this device. The same total appears in the import report.

## Where you can use Wave

You can use Wave in a browser without installing it. Some features depend on the browser and your connection.

Available Android and Windows apps are listed in public releases. The iPhone and iPad app is not yet available to download; it is in development.

Apps have separate libraries and do not yet include all web features. Installing Wave on another device does not automatically copy your music.

To start in an app, keep your original files, copy them to the device and add them from the app. Web playlists, favourites, history and settings do not move automatically; keep your old library and its backup.

The 0.3.0 release provides a standalone Wave.exe. If Windows warns about an unknown app, do not turn off your computer's protection; verify the SHA-256 checksum published in the release notes, and the signature itself if the release is signed.

You can cancel an import and read a report of what was added and what failed. On the web and in the Windows 11 app this works as of 0.3.0; the Android and iPhone or iPad apps do not offer it yet.

## Listen and organize

Select a song to play it. You can search your library, save favourites, create playlists and arrange the songs coming up.

On the web, open a playlist and select the pencil to edit its name or description in place. Select its cover to choose an image, or drop an image onto it; then frame the image in the adjuster: drag it to reposition it, use the wheel or pinch to zoom, and use the arrow keys, plus, minus and 0 to adjust it from the keyboard. Save to keep the changes. Without a custom image, personal playlists show their songs’ covers when available. When creating a playlist, use Add songs to search by title, artist or album and tick songs; the ticked songs are added as the playlist is created. If you create the playlist from a song, that song starts ticked. When adding songs to an existing playlist, search and tick the rows you want.

In the same browser profile, starting music in another Wave tab pauses the first tab. Press play in the tab where you want to listen.

Daily Mix brings together songs from your collection; Remix shows a summary of your listening. Mix tries to smooth the change between songs, but results depend on your music and device.

On the web you can add public YouTube videos. They need a connection and play through YouTube; Wave does not download their audio. On Android and iPhone or iPad, YouTube is separate from the library and queue; Windows does not yet include it.

In an album view, choose Album order and clear the search to drag songs directly and change their order. Wave saves that order for next time.

For an album with different song artists, edit each song and give them the same album name and album artists. The Album artist field lets you add several artists as chips: suggestions come from the artists credited on other songs from that album; type a name and press Enter or a comma or semicolon to add it, or choose a suggestion. Use the Up and Down arrows to move through suggestions, Backspace to remove the last chip, or the X on a chip to remove it. Songs without a matching album artist remain separate to avoid joining unrelated albums.

On the web, a local song can be turned into a video from its options: 20 seconds of music and a 5-second Wave ending with music. The song must be at least 25 seconds long. Wave downloads it on a computer; on a phone you can also try sharing it. Some devices may take longer. Only share music you have the right to share. The background follows the cover colors and the music fades at the end. The bar shows creation progress.

Before creating a clip, choose a look and let Wave pick the moment or choose and listen to it yourself. The finished clip opens in a preview; if it does not start automatically, press play.

## Keep and restore your music

Always keep your original files. Clearing browser data or uninstalling an app can remove the copies Wave stores.

On the web, open Settings and then Storage to save a copy of songs, playlists and listening history. Settings, linked devices and chosen folders are not included.

Keep the password and security code separately. In Settings → Storage, choose Open a copy, enter the password, compare the code and review the contents before restoring. The code alone does not prove who made the copy. Wave cannot recover your password.

You can add a copy to an existing web library without replacing its music. If the same songs are already there, both copies may remain. Existing artist details and album order take priority. Close other Wave tabs and leave enough free space.

The apps cannot yet open a web copy. Do not erase your old library until you have checked you can recover what you need.

With two linked devices, send the copy straight from Settings → Devices: choose Send a copy of your library and pick the backup file. The other device asks before saving it to its downloads, where you can open it the usual way. Copies over the link are limited to 200 MB; move larger copies as files.

## Bring music to another device

Open Settings and then Devices in the Wave app on each device. Choose Start linking on each. On one device, show the code; on the other, enter its six digits — or scan it, on the web. Keep both apps open. The same flow works on the web, in the Windows app, in the Android app and in the iOS app.

If a separate six-digit security check appears, compare both screens and confirm only if they match and you trust the other device. The connection code expires soon. If the service is unavailable, Wave offers a link exchange.

Choose the songs you want to bring over, or choose Sync libraries now to merge both libraries on the web: titles, edits, favourites and playlists move in both directions and nothing is deleted. Songs missing on one device still need their audio, which you can request from the other device. Both devices need to be available at the same time and the connection can fail depending on the network. Syncing on the web is new in 0.3.0. The Windows, Android and iOS apps implement linking too.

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
