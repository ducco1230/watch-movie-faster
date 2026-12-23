# Watch Movie Faster

**English** | [Tiếng Việt](README.vi.md)

[![Ko-fi](https://img.shields.io/badge/Ko--fi-Buy%20me%20a%20coffee-ff5e5b?logo=ko-fi&logoColor=white)](https://ko-fi.com/hoangminhduc)

A Tampermonkey userscript that changes video speed automatically: slower during dialogue, faster when nobody is talking. Controlled from the numpad.

## Demo
![Demo](docs/demo.gif)

Illustration edited to show how the script behaves (not a screen recording). [Watch with sound (MP4)](docs/demo.mp4)

Footage: excerpt from *Tears of Steel*, (CC) Blender Foundation | [mango.blender.org](https://mango.blender.org), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Speed changed, labels and captions added.

## Features
- Detects dialogue from subtitle tracks or with AI (Silero VAD), with a volume-based fallback.
- Language learning mode: English subtitles with translations of the harder words into your language, and it remembers the words you know.
- Picks subtitles automatically (your language, otherwise English), turns on the browser's native subtitles and runs subtitle sync.
- Shows how much time you have saved.

Automatic subtitle menu clicking only works on sites whose menu matches the one the script was written for. The rest works on any page with a `<video>` element, unless the site blocks audio access.

## Install
1. Install the Tampermonkey extension.
2. Open the [install link](https://raw.githubusercontent.com/ducco1230/watch-movie-faster/main/video-speed-buttons.user.js) and click Install.
3. Reload the movie page.

## Language
The interface is Vietnamese for Vietnamese browsers and English for everyone else. Subtitles and translations follow your browser language. To override it, set `MY_LANGUAGE` at the top of the script (for example `'es'` or `'fr'`), or press `Shift` + `*` and reload. Learning mode needs a language other than English.

## Shortcuts (numpad)
| Key | Action |
|---|---|
| `5` | Show the shortcut list |
| `+` / `-` | Speed during dialogue |
| `Shift` + `+` / `-` | Speed without dialogue |
| `*` | Dialogue detection on/off |
| `0` | Detection method (all subtitle tracks / one track / AI) |
| `7` / `8` | Slow down later / earlier before a line |
| `.` | Whole script on/off |
| `2` | Learning mode on/off |
| `3` | Word difficulty filter |
| `6` | Mark known words |
| `1` / `4` | Overlay subtitles / change overlay language |
| `9` | Show the subtitle the script is reading |
| `Enter` / `Shift` + `Enter` | Show / reset time saved |
| `/` | Debug |
| `Shift` + `*` | Switch interface language |

Other options are in the settings section at the top of the script (comments are in Vietnamese).

## Network use
- AI libraries are loaded from cdn.jsdelivr.net.
- The word frequency list comes from [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords).
- Words are translated with Chrome's built-in translator. If it is unavailable, each hard word is sent to Google Translate.

## Support ☕
The script is free. If you find it useful and feel like buying me a coffee, it's up to you: https://ko-fi.com/hoangminhduc
