# YouTube Refined

YouTube Refined is a Chrome extension that lets you choose what you see on YouTube. If you like reading the comments on a video but rarely watch Shorts, you can keep the comments and hide Shorts. You can also change how many thumbnails fit in a row and pick the speed and quality you prefer for playback.

## Getting started

You'll need Chrome 111 or newer.

1. Download the extension ZIP from the [Releases page](../../releases) and unzip it into a folder you plan to keep.
2. Open `chrome://extensions` in Chrome and turn on **Developer mode** in the top right.
3. Click **Load unpacked** and select the folder that contains `manifest.json`. If you downloaded or cloned the source code, select the `ext` folder.
4. Click the puzzle-piece icon in Chrome's toolbar and pin **YouTube Refined** so it's easy to reach while you're watching.

Open YouTube and click the YouTube Refined icon in your toolbar. The popup has five tabs. Try opening **Layout** and moving the column slider while your home feed is visible. Changes apply across your open YouTube tabs without a refresh. Chrome saves your choices for the next time you visit.

To see YouTube as it normally looks, use the switch at the top of the popup or press **Alt+Shift+Y**. Your settings stay as they were, and the toolbar icon shows **OFF** until you switch the extension back on. You can change the shortcut at `chrome://extensions/shortcuts`.

![YouTube Refined settings in dark mode](visual/dark.webp)

## What you can change

### Feed

Shorts are blocked by default. This removes them from every page. A Shorts link takes you to the home page, or you can have it open in the normal player instead. Turn off **Block Shorts** to bring them back.

You can hide videos you've already watched, and decide how much of a video counts as watched. Live streams, upcoming videos, members-only videos, Mixes and playlists each have their own switch. These filters work on your feeds and on the suggestions beside a video. Your history, your playlists and channel pages stay complete.

You can also hide posts, Playables, topic suggestions, membership offers, or the row of filter buttons above the feed. If you only come to YouTube to search, hide the home feed altogether. If moving the pointer over a thumbnail starts a preview, you can switch those previews off here.

### Watch

Choose a playback speed from 0.75× to 2× and a preferred video quality. Leave quality on **Auto** to let YouTube decide, or choose **Highest** for the best quality available on each video. Videos can open in theater mode, and you can stop the next one from playing by itself.

You can hide comments, suggested videos, live chat, or the cards that appear at the end. With suggestions hidden, the video fills the space, and playlists and transcripts still open beside it. There are also switches for the glow behind the player and overlays such as info cards and channel watermarks.

### Block

List words you don't want to see in video titles, or channels you'd rather not be shown. Matching videos disappear from your feeds, search results and suggestions. Only whole words count, so blocking "cat" won't hide "education".

### Navbar

Hide buttons you seldom use, such as Create, voice search, or the notification bell. If you often open YouTube's settings, add a gear button beside your profile picture.

### Layout

The home feed starts at four columns. Choose from one to ten, depending on your screen width. Fewer columns give each thumbnail more room. You can also hide the narrow sidebar and still open the full menu when you need it.

![YouTube Refined settings in light mode](visual/light.webp)

## Updating

The popup tells you when a new version is out, and the toolbar icon shows **NEW**. Click **Update**, then choose the folder you loaded the extension from. YouTube Refined downloads the new files from this repository, replaces the old ones and restarts. Your settings are kept, and it remembers the folder for next time. Chrome may ask you to allow access to the folder again.

You can also look for a new version yourself with **Check now** on the **Layout** tab. If you've edited any of the extension's files, the updater warns you before replacing them.

If your popup has no **Look for updates** switch, your copy is from before the updater. Download the newest ZIP once and replace the files in your folder.

## Moving your settings

Click **Export** at the bottom of the popup to save your settings to a file. On another computer, click **Import** and choose that file. **Reset** puts everything back to how it was when you installed the extension.

## Good to know

- After installing or updating, reload any YouTube tabs that were already open. The popup reminds you.
- Topic and membership sections are only recognized when YouTube is set to English.
- YouTube changes its pages often. If something stops being hidden, please [open an issue](../../issues).

## Development

The extension has no dependencies and no build step. Load the `ext` folder as described above, and run the tests with Node 20 or newer:

```bash
node --test tests/*.test.mjs
```

Some tests run in headless Chrome. If Chrome isn't in its usual place, set `CHROME_PATH`.

YouTube Refined doesn't track what you watch or collect personal data. The only thing it contacts is GitHub, about once a day, to see if there's a new version. Like any website, GitHub can see your IP address when that happens. You can switch this off under **Look for updates** on the **Layout** tab. It's released under the [MIT License](LICENSE).
