# Roblox Rewind

A Wrapped-style story about any Roblox player. Type a username, then tap through full-screen slides:

**Hey, name!** (avatar) → **days on Roblox** and join date → **first badge** → **games played** and badges → **top game right now** → **top games** → **eras** (each year's game) → **biggest month** → **personality** (based on game genres) → **night owl or early bird** → **longest streak** → **rarest badge** → **completionist** → **this year** → **friends and groups** → **outfit worth (R$)** → **your woodcutting game stats** → **summary card** with a Share button.

How to use it:
- Tap the right side of the screen to go forward, tap the left side to go back, and hold to pause. On a computer, the arrow keys work too.
- Share links look like `yoursite/?u=Username`.
- Slides with no data are skipped. For example, a player with no streak gets no streak slide.

**Where the facts come from:** almost everything is worked out from the player's **badges**: when each one was earned and which game it came from. Games where a player earned no badges can't be seen, because Roblox doesn't publish play history. For speed, the site reads each player's 500 most recent badges. You can raise this with `MAX_BADGES=1000`.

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

## Part C: Add a Roblox API key (needed for the badge slides)
Roblox only shares a player's badges, and your game's saves, through its **Open Cloud API**, which needs an API key. Think of the key as a password, and never share it.

1. Go to **create.roblox.com/dashboard/credentials**, then **API Keys** → **Create API Key**. Name it `Roblox Rewind`.
2. Under **Access Permissions**, add:
   - **Inventory** (`user.inventory-item`) → **Read**. Required: this powers the badge slides (games, eras, streaks, rarest badge and so on).
   - **DataStores** (`universe-datastores.objects`) → choose your game → **Read entry**. Optional: this adds the Woodcutting Simulator slide.
3. Under **Security → Accepted IP Addresses**, add `0.0.0.0/0`. Your hosting's address can change, so this allows any address.
4. Click **Save & Generate Key** and copy the key.
5. Put the key on your server:
   - **On Render:** open your service → **Environment** → **Add Environment Variable**, enter Key `ROBLOX_API_KEY`, paste your key as the Value, and save. Render restarts the site by itself.
   - **On your computer:** `set ROBLOX_API_KEY=your-key && npm start` (Windows), or `ROBLOX_API_KEY=your-key npm start` (Mac).

**Players with private inventories:** Roblox only shows badges for players whose inventory is public. Their story shows a slide explaining how to turn that on: **Settings → Privacy → Who can see my inventory → Everyone**.

The site finds your game automatically from its place ID (`80098968953859`), and works out how your game names each save (for example `Player_12345`). If game stats don't appear, set `PLAYERDATA_KEY=Player_{id}` to match the key format in your PlayerData script.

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
