# Roblox Rewind

A Wrapped-style story about any Roblox player. Type a username, then tap through full-screen slides:

**Hey, name!** (avatar) → **days on Roblox** and join date → **first badge** → **games played** and badges → **top game right now** → **top games** → **eras** (each year's game) → **biggest month** → **personality** (based on game genres) → **night owl or early bird** → **longest streak** → **rarest badge** → **completionist** → **this year** → **friends and groups** → **outfit worth (R$)** → **your woodcutting game stats** → **summary card** with a Share button.

How to use it:
- Tap the right side of the screen to go forward, tap the left side to go back, and hold to pause. On a computer, the arrow keys work too.
- Share links look like `yoursite/?u=Username`.
- Slides with no data are skipped. For example, a player with no streak gets no streak slide.

**Where the facts come from:** almost everything is worked out from the player's **badges**: when each one was earned and which game it came from. Games where a player earned no badges can't be seen, because Roblox doesn't publish play history. For speed, the site reads each player's 1,000 most recent badges. You can raise this with `MAX_BADGES=3000`.

**Outfit worth** adds up the current price of each item the avatar is wearing. Limited items use their lowest resale price, and free or off-sale items count as R$ 0.

## Part A: Run the site (5 minutes)
1. Install **Node.js LTS** from nodejs.org, if you haven't already.
2. Unzip this folder and open a terminal inside it.
   - Windows: open the folder, click the address bar, type `cmd`, and press Enter.
   - Mac: right-click the folder and choose **New Terminal at Folder**.
3. Type:
   ```
   npm start
   ```
   This project needs no `npm install`.
4. Open **http://localhost:3000** and type any Roblox username. Their Rewind story should start.

## Part B: Track playtime in your game
Your game doesn't save playtime yet. This adds it.
1. Open your game in Roblox Studio.
2. In **ServerScriptService**, click **+**, then **Script**, and name it `PlayTimeTracker`.
3. Paste in everything from `PlayTimeTracker.lua` (in the `roblox` folder, or at the top level on GitHub).
4. Choose **File → Publish to Roblox**.

Playtime only starts counting from now. Players who played before this get their "first played" date from their next visit.

## Part C: Let the site read your game's saves
Roblox only lets the site read your game's saves with an **API key**. Think of it as a password, and never share it.
1. Go to **create.roblox.com/dashboard/credentials**, then **API Keys** → **Create API Key**.
2. Name it `Player lookup`.
3. Under **Access Permissions**, pick **universe-datastores.objects** (or "DataStores"), choose your game, and tick **Read entry** only. Read-only means the site can never change anyone's save.
4. Under **Security → Accepted IP Addresses**, add `0.0.0.0/0`. This allows any computer. You can tighten it later.
5. Click **Save & Generate Key** and copy it.
6. Start the site with the key:
   - **Windows (cmd):** `set ROBLOX_API_KEY=paste-key-here && npm start`
   - **Mac:** `ROBLOX_API_KEY=paste-key-here npm start`

   The terminal should say **Game stats: ON**.
7. Look up someone who has played your **published** game. Their story gets an extra **In Woodcutting Simulator** slide.

The site finds your game automatically from its place ID (`80098968953859`). If you use a different place, also set `PLACE_ID=yourPlaceId`.

The site also works out how your game names each save (for example `Player_12345`) and prints it in the terminal. If it can't find any saves, check the `GetAsync`/`UpdateAsync` line in your **PlayerData** script and set the key format yourself, like `PLAYERDATA_KEY=Player_{id}`.

## Part D (optional): Put it online with your own link
1. Upload these files to a new **GitHub** repository.
2. On **Render.com**, choose **New → Web Service** and pick the repository.
   - Start command: `npm start`. Leave the build command empty, or use `npm install`.
   - Under **Environment**, add `ROBLOX_API_KEY` with your key.
3. Share the link Render gives you. Players can also share direct links like `yoursite.onrender.com/?u=TheirName`.

The key stays on the server. Visitors to the website never see it.

---

## Troubleshooting
- **"The API key was refused"**: the key needs DataStore **Read** permission for *this* game, and your IP must be allowed (step C4).
- **"hasn't played our game yet"**: the player has no save in the published game. Saves made while testing in Studio only count if Studio's API access was on.
- **"Couldn't reach Roblox"**: Roblox's servers are busy. Wait a minute and try again.
- Lookups are limited to 30 per minute per visitor, and results are cached for 1 minute, so no one can spam Roblox through your site.
