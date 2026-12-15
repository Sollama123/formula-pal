# FAQ

**Do I need to make an account or run a server?**
No. Everything runs inside your own browser. There is nothing to host, deploy, or
sign up for besides an OpenRouter key.

**How much does it cost?**
With the default model (`deepseek/deepseek-v4.1-flash`) a full 22-problem
homework costs about **1 cent**. A whole school year of nightly homework is
typically a few dollars. You only pay OpenRouter for what you use.

**Where is my API key stored?**
Only in your browser's local extension storage (`chrome.storage.local`). It is
sent to OpenRouter and nowhere else. You can see it any time in Settings, and
"Show"/"Hide" toggles the field.

**The panel isn't showing up on the portal page.**
Reload the portal tab once after installing or updating the extension — declared
content scripts only attach to pages loaded afterwards. If it still doesn't
appear, open the popup → **Diagnostics → Check page**; it will tell you whether
it can reach the tab.

**It says "No portal tab".**
Open your homework in the student portal in a normal tab and try again.
The extension only acts on that site.

**An item says "skipped — paper-only".**
Some portal items can't be answered online ("The answer for this problem cannot be
entered online…"). The extension reports these instead of guessing. Do those by
hand.

**It entered a wrong or unreadable answer.**
Turn on **Retry a wrong answer once** in Settings — it will re-solve failures
with a stronger fallback model. If a specific item keeps failing, hit popup →
**Diagnostics → Check page** right on that item and send me the JSON.

**Can I change the model?**
Yes — Settings → Model. Any OpenRouter model works. Cheaper flash/mini models are
fine for almost everything; the fallback chain catches the occasional miss.

**What about the vision option?**
Some problems are drawn as images the page can't express as text. With
**Use a vision model** on, the extension screenshots the tab and asks a vision
model to read it. It's off by default because it's slower and pricier.

**Is this allowed?**
Formula Pal is an independent tool, not affiliated with any school. Automating graded homework may violate your school's
academic-integrity policy. That's your call — use it responsibly.

**How do I uninstall / start over?**
`chrome://extensions` → remove the extension. To keep it but clear your key or
settings, open Settings and clear the fields.
