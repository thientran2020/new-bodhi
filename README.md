# Bodhi — AI-Powered Buddhist Practice Companion

A calm, intelligent companion that helps people learn Buddhist teachings, build daily practice, and find grounded support.

## Features

- Agentic AI chat with Claude
- RAG scripture retrieval
- Web search integration
- Reddit community analytics
- Personalized learning paths
- Scripture library
- Prayer wall
- Animated monk character

## Tech Stack

- Next.js 14
- TypeScript
- Tailwind CSS
- Anthropic Claude API
- Tavily Search API
- Python for data analysis

---

## Running the App

### Option 1 — Docker (recommended)

No Node.js installation required. Docker handles everything.

#### 1. Install Docker

Choose your operating system:

**macOS**
1. Download [Docker Desktop for Mac](https://www.docker.com/products/docker-desktop/) (choose Apple Silicon or Intel depending on your chip)
2. Open the downloaded `.dmg` and drag Docker to Applications
3. Launch Docker from Applications and wait for the whale icon in the menu bar to stop animating
4. Verify: `docker --version`

**Windows**
1. Download [Docker Desktop for Windows](https://www.docker.com/products/docker-desktop/)
2. Run the installer (requires WSL 2 — the installer will prompt you to enable it if needed)
3. Restart your machine if prompted
4. Launch Docker Desktop from the Start menu and wait for it to finish starting
5. Verify in a terminal: `docker --version`

**Linux (Ubuntu / Debian)**
```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
  https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo usermod -aG docker $USER   # lets you run docker without sudo (re-login to take effect)
```
Verify: `docker --version && docker compose version`

---

#### 2. Set up environment variables

Create a `.env.local` file in the project root:

```env
ANTHROPIC_API_KEY=your_anthropic_key_here
TAVILY_API_KEY=your_tavily_key_here
NEXTAUTH_SECRET=any_random_string_at_least_32_chars
MONGODB_URI=mongodb://localhost:27017/bodhi
```

> **Where to get the keys**
> - Anthropic API key: [console.anthropic.com](https://console.anthropic.com) → API Keys
> - Tavily API key: [app.tavily.com](https://app.tavily.com) → API Keys (free tier available)
> - `NEXTAUTH_SECRET`: any random string works for local use, e.g. run `openssl rand -hex 32` in your terminal
> - `MONGODB_URI`: leave it as `mongodb://localhost:27017/bodhi` — Docker Compose overrides this automatically

---

#### 3. Start the app

```bash
docker compose up --build
```

Docker will:
1. Build the Next.js production image
2. Start a MongoDB container with a persistent volume
3. Start the app container connected to MongoDB

Open **http://localhost:3000**.

To sign in without Google OAuth, click the **Dev Sign In** button on the login screen.

#### Stopping the app

```bash
docker compose down
```

To also delete the stored MongoDB data:

```bash
docker compose down -v
```

#### Rebuilding after code changes

```bash
docker compose up --build --force-recreate
```

---

### Option 2 — Local development (Node.js)

Use this if you want hot reload while editing code.

**Prerequisites:** Node.js 20+ and MongoDB running locally.

1. Clone the repository:
   ```bash
   git clone <your-repo-url>
   cd bodhi
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Create `.env.local` (same fields as above, with `MONGODB_URI=mongodb://localhost:27017/bodhi`)

4. Run in development mode:
   ```bash
   npm run dev
   ```

Open **http://localhost:3000**.

---

## Data Analysis

Reddit data tooling is located in `/scripts/` (repository root).

- `scripts/reddit_scraper.py`
  - Fetches posts from:
    - `r/Buddhism`
    - `r/Meditation`
    - `r/zenbuddhism`
    - `r/theravada`
  - Saves to `data/reddit_posts.json`.
- `scripts/analyze_posts.py`
  - Uses Claude to classify topic + sentiment in batches
  - Outputs:
    - `data/topic_analysis.json`
    - `data/sentiment_analysis.json`
    - `data/summary_stats.json`

Example run (from repository root):

```bash
pip install -r requirements.txt
python scripts/reddit_scraper.py --posts-per-subreddit 500
python scripts/analyze_posts.py
```

Set `ANTHROPIC_API_KEY` in your environment before running `analyze_posts.py`.

---

## Project Structure

```text
bodhi/
  src/
    app/
      page.tsx              # Landing page
      chat/                 # Chat interface
      scriptures/           # Scripture library + reader route
      prayers/              # Prayers page
      dashboard/            # Practice dashboard
      insights/             # Analytics insights page
      api/
        chat/route.ts       # Claude orchestration endpoint
    components/             # Shared UI components
    lib/                    # Prompts, tools, retrieval, constants
    data/                   # Static analytics JSON used by UI
scripts/                    # Reddit scraping + analysis scripts
data/                       # Generated analysis outputs
```
