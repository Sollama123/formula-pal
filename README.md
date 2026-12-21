# Formula Pal

Math help in your browser: **hints, step-by-step explanations and answer
checking**, using your own OpenRouter API key. For Chrome, Edge, Brave and other
Chromium browsers (116+). There is no server.

> Formula Pal is independent and **not affiliated with any school**. It can also
> enter answers and press Grade; doing that on graded work may break your
> school's academic-integrity policy.

**[Download formula-pal.zip](https://sollama123.github.io/formula-pal/formula-pal.zip)** ·
[Install guide](https://sollama123.github.io/formula-pal/) ·
[FAQ](docs/FAQ.md) · [Privacy](https://sollama123.github.io/formula-pal/privacy.html)

## Install

1. Unzip the download.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**
   and choose the folder containing `manifest.json` (from source: `extension/`).
3. On the setup page that opens, paste an
   [OpenRouter API key](https://openrouter.ai/keys) (it needs some credit) and
   try the sample problem.

## Use

- **On the homework portal:** the panel in the corner reads the problem on
  screen. Press **Hint**, **Explain steps** or **Check my answer** (it checks
  what is in the answer box, or asks you for it).
- **Anywhere else:** click the toolbar icon and type or paste the problem.
- **Enter answers** (collapsed in the panel) types the model's answer into the
  page and presses Grade, for one item or every item.
  `Ctrl/⌘+Shift+E` and `Ctrl/⌘+Shift+Y` do the same from the keyboard.

Models make mistakes. Check the steps.

## Development

```bash
npm run check     # syntax check
npm test          # unit tests, no dependencies
npm run package   # dist/formula-pal-<version>.zip, also copied to docs/
```

Layout and internals: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## License

MIT — see [LICENSE](LICENSE).
