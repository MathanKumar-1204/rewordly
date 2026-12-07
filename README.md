# Rewordly — AI Text Humanizer

Rewordly rewrites AI-generated text into natural, fluent writing while keeping the original meaning, facts, names, numbers and formatting intact. There's no account, no database and no daily limit, just up to 2,000 words per request.

It runs with either of two AI engines, chosen in configuration:

| Engine | Where it runs | Cost | Best for |
|---|---|---|---|
| **Hosted API** (default: [Groq](https://console.groq.com)) | The provider's servers | Free tier, no credit card | **Vercel** and other free hosting |
| **Ollama** (default model `qwen2.5:3b`) | Your own computer | Free | Fully private, offline use |

> Rewordly is a writing-quality tool. It aims for clearer, more natural prose. It does **not** promise to bypass AI detectors or achieve any particular detection score.

### Why not Ollama on Vercel?
Vercel runs Python apps as short-lived serverless functions. A function can't keep a model server running in the background, and the `qwen2.5:3b` model alone is a 1.9 GB file that needs several GB of RAM. On Vercel, Rewordly instead sends the text to a hosted model through an OpenAI-compatible API. Groq's free tier is fast and doesn't need a card.

---

## Features

- **Five writing styles**: Natural, Casual, Professional, Academic and Simple.
- **2,000-word limit per request**, enforced in the browser *and* on the server, with live word and character counts, a progress meter, and warnings near the limit. Text is never truncated silently.
- **Editable result** with Copy, Download as `.txt` and Regenerate (a fresh take on the same text).
- **Paste / Copy / Clear** for the original text, with a clipboard fallback for older browsers.
- **AI engine status** indicator (connected / not configured / key rejected / model unavailable / offline). Click it to re-check.
- **Faithful long rewrites**: long texts are rewritten a group of paragraphs at a time, so the model doesn't summarise or skip sentences.
- **Private by design**: nothing is stored, and logs record only word counts and timings, never your text.
- Responsive on desktop, tablet and mobile. Press **Ctrl + Enter** in the editor to humanize.

## Tech stack

| Layer    | Technology |
|----------|------------|
| Backend  | Python 3.12, Flask, Requests, python-dotenv |
| Frontend | HTML5, CSS3, vanilla JavaScript |
| AI       | Any OpenAI-compatible chat API (Groq by default) or Ollama |
| Hosting  | Vercel (Python runtime), or any machine with Python |

## Project structure

```
rewordly/
├── app.py               # Flask app: routes, validation, AI clients, prompts
├── requirements.txt
├── vercel.json          # Vercel function settings (60 s limit, excluded files)
├── .vercelignore        # keeps venv/, tests/ and .env out of CLI deploys
├── .env.example         # documented settings template
├── .env                 # your local settings (never committed or deployed)
├── .gitignore
├── README.md
├── templates/
│   └── index.html       # the single-page UI
├── public/              # static files (served by Vercel's CDN)
│   ├── css/style.css
│   ├── js/script.js
│   └── images/favicon.svg
└── tests/
    └── test_app.py      # backend tests (all AI calls mocked)
```

---

## Deploy to Vercel (free)

### Step 1: Get a free Groq API key
1. Sign up at <https://console.groq.com>. It's free and no card is needed.
2. Open **API Keys**: <https://console.groq.com/keys>, then **Create API Key** and copy it. Treat it like a password.

### Step 2: Put the project on GitHub
Create a new repository containing the contents of the `rewordly` folder. `.gitignore` already keeps `.env` and `venv/` out.

### Step 3: Import it into Vercel
1. Go to <https://vercel.com/new>, choose your repository and click **Import**.
2. Vercel detects Flask from `app.py` automatically. No build settings are needed.
3. Open **Environment Variables** and add:

   | Name | Value |
   |---|---|
   | `AI_PROVIDER` | `openai` |
   | `AI_API_KEY` | *your Groq key* |
   | `AI_MODEL` | `openai/gpt-oss-120b` *(optional; this is the default)* |

4. Click **Deploy**. Once it finishes, open the URL. The status pill should read **AI engine connected**.

> If you change environment variables later, redeploy (**Deployments → ⋯ → Redeploy**) so they take effect.

**Alternative: Vercel CLI.** Run `npm i -g vercel`, then `vercel` in the project folder, add the variables with `vercel env add AI_API_KEY`, and finish with `vercel --prod`.

### Free-tier notes
- **Groq** limits how many requests and tokens each model can handle per minute and per day. Your exact numbers are at <https://console.groq.com/settings/limits>. A full 2,000-word rewrite uses roughly 6,000 tokens. If a limit is reached, Rewordly waits and retries short pauses automatically. Otherwise it asks the user to try again in a minute.
- Groq retires and adds models over time. If the default stops working, run the health check (the status pill tells you) and pick another chat model from <https://console.groq.com/docs/models>, e.g. `openai/gpt-oss-20b`.
- **Vercel Hobby** functions can run up to 300 s. Rewordly is set to 60 s in `vercel.json`, which is plenty for Groq.

### Other providers
Any OpenAI-compatible endpoint works by changing three variables, for example:

| Provider | `AI_BASE_URL` | Example `AI_MODEL` |
|---|---|---|
| Groq (default) | `https://api.groq.com/openai/v1` | `openai/gpt-oss-120b` |
| OpenRouter | `https://openrouter.ai/api/v1` | a model marked `:free` |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.5-flash` |

Check each provider's own free-tier limits and data-use terms before choosing one.

### Visitors can use their own key
The **Your API key** button in the top bar lets each visitor paste their own free Groq key. Their rewrites then use their key and their quota instead of yours, which keeps the shared key from running out.

- The key is verified against Groq before it's saved.
- It's kept only in the visitor's browser: for the current tab by default, or across visits if they tick **Remember on this device**.
- It travels in a request header (`X-User-Api-Key`) only to your Rewordly server, which passes it to Groq for that one request. It is never stored or logged.
- Your own `AI_API_KEY` is optional. Without it, visitors are asked to add their own key before rewriting.
- To turn the feature off, set `ALLOW_USER_KEYS=False`.

---

## Run locally on Windows

### Step 1: Install Python
Download Python 3.10 or newer from <https://www.python.org/downloads/> and tick **"Add python.exe to PATH"** during setup.

### Step 2: Choose an engine
- **Hosted (simplest):** put your Groq key in `.env` as `AI_API_KEY=...` and keep `AI_PROVIDER=openai`.
- **Ollama (fully local):** install Ollama from <https://ollama.com/download>, run `ollama pull qwen2.5:3b` (about 1.9 GB), and set `AI_PROVIDER=ollama` in `.env`.

### Step 3: Create a virtual environment
```powershell
python -m venv venv
```

### Step 4: Activate it
```powershell
venv\Scripts\activate
```
> If PowerShell blocks scripts, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or use Command Prompt.

### Step 5: Install dependencies
```powershell
pip install -r requirements.txt
```

### Step 6: Run the application
```powershell
python app.py
```

### Step 7: Open
<http://127.0.0.1:5000>

---

## Configuration

Locally, settings go in `.env` (copy `.env.example`); restart `python app.py` after a change. On Vercel, use **Project Settings → Environment Variables**.

| Variable | Default | Purpose |
|---|---|---|
| `AI_PROVIDER` | `openai` if `AI_API_KEY` is set, else `ollama` | Which engine to use. |
| `AI_API_KEY` | — | API key for the hosted provider. |
| `AI_BASE_URL` | `https://api.groq.com/openai/v1` | OpenAI-compatible API base URL. |
| `AI_MODEL` | `openai/gpt-oss-120b` | Hosted model name. |
| `AI_REASONING_EFFORT` | `low` for gpt-oss models, else unset | How long reasoning models think before answering (`low`, `medium`, `high`). |
| `AI_TIMEOUT` | `50` | Seconds to wait for the hosted provider (keep under 60 on Vercel). |
| `ALLOW_USER_KEYS` | `True` | Show the "Your API key" button so visitors can use their own key. |
| `AI_PROVIDER_NAME` | `Groq` for Groq URLs | Provider name shown in the key dialog. |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Where Ollama listens. |
| `OLLAMA_MODEL` | `qwen2.5:3b` | Ollama model name. |
| `OLLAMA_TIMEOUT` | `300` | Seconds to wait for one Ollama generation. |
| `OLLAMA_NUM_CTX` | `8192` | Context window passed to Ollama. |
| `CHUNK_WORDS` | `1000` hosted / `350` Ollama | Words sent per model call. |
| `FLASK_DEBUG` | `False` | Local debug mode (ignored on Vercel). |
| `FLASK_HOST` / `FLASK_PORT` | `127.0.0.1` / `5000` | Local address. |

**Changing the model:** set `AI_MODEL` (hosted) or `OLLAMA_MODEL` plus `ollama pull <name>` (local). No code changes are needed.

---

## API

### `POST /humanize`
```json
{ "text": "Your text…", "style": "natural", "regenerate": false }
```
`style` is one of `natural`, `casual`, `professional`, `academic`, `simple`.

Success (`200`):
```json
{ "success": true, "humanized_text": "Rewritten content goes here", "word_count": 120, "style": "natural" }
```
Errors return `{ "success": false, "error": "…", "code": "…" }`:

| Status | When |
|---|---|
| 400 | Empty text, invalid JSON, unknown style, over 2,000 words or 30,000 characters |
| 413 | Request body larger than 256 KB |
| 415 | Body is not JSON |
| 429 | The provider's free-tier rate limit was reached |
| 502 | The AI engine returned an error, an empty response or malformed JSON |
| 503 | Engine unreachable, not configured, API key rejected, or model unavailable |
| 504 | The AI engine timed out |

### `GET /health`
```json
{
  "success": true, "status": "ok", "app": "ok",
  "ai_engine": { "provider": "hosted", "configured": true, "reachable": true,
                 "model": "openai/gpt-oss-120b", "model_available": true },
  "message": "AI engine connected."
}
```
Returns `200` when ready and `503` (`"status": "degraded"`) otherwise. Hosted results are cached for 5 minutes so the status check doesn't use up your free quota. API keys and provider URLs are never included.

---

## Troubleshooting

**Status says "Not configured"**: `AI_API_KEY` is missing. On Vercel, add it under Environment Variables and redeploy.

**"The AI provider rejected the API key."**: the key is wrong, revoked or has extra spaces. Create a new one at <https://console.groq.com/keys>.

**"The AI model '…' isn't available from your AI provider."**: `AI_MODEL` has a typo, or the provider retired that model. Check the provider's current model list (for Groq: <https://console.groq.com/docs/models>).

**"The AI provider's free usage limit was reached."**: wait a minute, or switch to a model with higher limits (e.g. `openai/gpt-oss-20b`).

**"The AI engine took too long to respond."**: try again or shorten the text. On Vercel, keep `AI_TIMEOUT` below the 60 s in `vercel.json`.

**Ollama: "Unable to connect to the AI engine."**: start the Ollama app or run `ollama serve`, and check <http://localhost:11434>. On Windows, `OLLAMA_BASE_URL=http://127.0.0.1:11434` fails faster than `localhost` when Ollama is off.

**Ollama: "The AI model 'qwen2.5:3b' is not installed."**: run `ollama pull qwen2.5:3b`. `ollama list` shows the exact names.

**Ollama: HTTP 500**: usually out of memory. Use a smaller model or lower `OLLAMA_NUM_CTX`. The log is at `%LOCALAPPDATA%\Ollama\server.log`.

**Port 5000 is in use**: set `FLASK_PORT=5050` in `.env`.

---

## Privacy

- Rewordly has no database and stores nothing. Text lives in memory only while a request is processed, and logs never contain it.
- **Hosted engine (Vercel):** your text goes to the AI provider you configured, which processes it and returns the rewrite. Review that provider's data policy (for Groq, see <https://console.groq.com/docs/your-data>).
- **Ollama run locally:** your text never leaves your computer.

## Running the tests
All AI calls are mocked, so no API key or Ollama is needed:
```powershell
python -m unittest discover -s tests -v
```
