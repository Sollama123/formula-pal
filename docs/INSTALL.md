# Installing Formula Pal

This takes about 3 minutes. You only do it once.

> Prefer pictures? There's a **[visual guide](https://sollama123.github.io/formula-pal/)** that shows each step. It's the same content as this page.

## 1. Download the code

Click **[Download formula-pal.zip](https://sollama123.github.io/formula-pal/formula-pal.zip)** — it downloads straight away — then unzip it (double-click the file).

Prefer the release page? Grab **`formula-pal-<version>.zip`** from the **[latest release](https://github.com/Sollama123/formula-pal/releases/latest)** instead.

If you use git instead:

```bash
git clone https://github.com/Sollama123/formula-pal.git
```

Either way you want the folder that contains a file called `manifest.json`. (In the zip that's the unzipped folder itself; from git it's the **`extension/`** folder inside the project.)

## 2. Load it into your browser

Works in **Chrome, Edge, Brave, Arc**, and other Chromium browsers. (Not Safari.)

1. Type `chrome://extensions` in the address bar and press Enter.
   *(On Edge: `edge://extensions`.)*
2. In the top-right corner, turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select the folder containing `manifest.json`.
5. The "Formula Pal" card appears. Click the puzzle-piece icon in the toolbar and **pin** it.

## 3. Add your API key

1. Get a key from <https://openrouter.ai/keys>. Sign up (free), then **Create key**, and copy it (starts with `sk-or-…`). You'll need to add a little credit — a few dollars lasts a very long time.
2. Click the **Formula Pal** icon, then the ⚙ **gear** in the popup.
3. Paste the key and click **Test key** — you should see "Works ✓".
4. Click **Save settings**.

That's it. The default model is the cheap, strong one.

## 4. Use it

1. Log in to your school's math portal and open a homework.
2. A small **Formula Pal** panel appears in the corner — no need to open the popup.
3. Click **Solve whole homework** (or **Solve this item** for just the current problem).
4. Watch it work. Hit **Stop** any time.

### Typing modes

The panel (and the popup, and Settings) has a **Typing** row: **Fast**, **Human**
or **Careful**. It only changes how fast the answer is *entered* — the value is
identical in every mode, so pick whichever you like. **Human** is the default.

## Troubleshooting

- **"No portal tab found"** — open your homework page first, then click the icon.
- **"No API key set"** — do step 3 above.
- **The panel isn't showing up** — reload the portal tab once after installing or updating (content scripts only attach to pages loaded afterwards).
- **Answers coming back wrong** — open Settings and switch the primary model (try `anthropic/claude-haiku-5.5` or `google/gemini-2.5-flash-lite`).
- **Nothing happens when it clicks Solve** — make sure you're on the homework page and logged in; refresh the page and try again.

## A note

This is an independent tool, not affiliated with any school. Please use it in line with your school's policies.
