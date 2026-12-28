# Dentallab.com animation studies

A gallery of 18 animations: three subjects in four styles, three stories and three other ideas.
It is a plain static site, so there is nothing to install or build.

## Run it

1. Open a terminal and go to the project folder:

   ```sh
   cd ~/Desktop/Projects/dentallab-animations
   ```

2. Start a local server:

   ```sh
   python3 -m http.server 8000 --bind 127.0.0.1
   ```

3. Open <http://127.0.0.1:8000/> in your browser.
4. After editing a file, refresh the page.
5. To stop the server, press `Ctrl+C` in the terminal.

**Quick look without a server:** double-click `index.html`.

## If something looks wrong

| You see | What to do |
| --- | --- |
| `Address already in use` | Use another port, such as `8001`, in both the command and the browser address |
| "Still being made" on a tile | Wait a few seconds; tiles load as you scroll near them |
| 404 for `favicon.ico` in the console | Ignore it; the project has no favicon |

## Export images or video

Needs Google Chrome in `/Applications`, Node 22 or newer, and `ffmpeg` (`brew install ffmpeg`).
The server does not need to be running.

| To get | Run from the project folder |
| --- | --- |
| Screenshots at 0 s and 1.5 s | `node tools/capture.mjs animations/idea-logo.html --shots 0,1.5 --out shots` |
| The whole loop as a video | `node tools/capture.mjs animations/idea-logo.html --mp4 logo.mp4` |

Add `--size 1280x720` to change the size (default 1920x1080), or `--fps 60` to change the video frame rate (default 30).

## Folders

| Path | What is in it |
| --- | --- |
| `index.html` | The gallery page |
| `animations/` | One HTML file per animation, plus one script per style |
| `shared/` | Brand styles, fonts, logo and shared drawing code |
| `tools/` | The image and video export script |
