# Setting up Samen

Three steps: put the app somewhere both computers can open it, set up sync once, then add each learner.
About 20 minutes in total.

## 1. Put the app online

Samen is a static website: the built files in `dist/` are all there is. Your progress never lives on the website; it
stays in each browser and in the Samen folder in Ali's Google Drive. Someone else opening the website sees an empty
app and cannot reach your data (they don't have the sync code).

### Option A (recommended): Cloudflare Pages, free
1. Sign in at <https://dash.cloudflare.com> (free account). **Workers & Pages** > **Create** > **Pages** >
   **Connect to Git**, and pick the private `Samen` repository.
2. Build settings: framework preset **None**, build command `npm run build`, output directory `dist`.
   Under *Environment variables* add `NODE_VERSION` = `22`.
3. **Save and Deploy.** You get an address like `https://samen-xyz.pages.dev`. Every push to `main` redeploys.
4. Optional: to hide the site from everyone else, add **Cloudflare Access** (Zero Trust, free for small teams) with a
   rule that only your two email addresses may open it.

### Option B: run it on each computer
Needs Node.js 22 on both computers.
```
npm install
npm run build
npx vite preview --port 4173      # open http://localhost:4173
```
The address must be the same on both computers each time, because the browser keeps each address's data separately.

### Use HTTPS or localhost
Microphone recording, the offline app and reliable storage need a secure address (`https://…` or `localhost`).
Both options above qualify.

## 2. Set up sync (once, on Ali's computer)
Follow [SYNC-SETUP.md](SYNC-SETUP.md). You end up with a relay address and a sync code.

## 3. Each computer

**Ali's computer**
1. Open the app address in Chrome or Edge (best Dutch voices and speech recognition). Optional: install it
   (address bar > *Install Samen*) so it opens like an app and works offline.
2. *Who is learning tonight?* > type **Ali** > **Add**.
3. **Settings** > **Sync**: paste the relay address and sync code > **Pair this computer**.
4. **Today** > **Take the test** (placement, 15 to 20 minutes), or skip it and start at unit 1.

**Sara's computer**
1. Open the same app address.
2. If Sara has used Samen before (or you are restoring): on the first screen open
   *Already learning on another computer, or restoring?*, pair with the same relay address and code, and her learner
   appears. Otherwise add **Sara** as a new learner and pair under **Settings** > **Sync**.
3. Placement test, then tonight's session.

Sara never signs into Google. Her progress goes from her browser to the relay, which writes it into the Samen folder
in Ali's Drive.

## An evening with Samen
1. **Today** shows the streak, minutes, and tonight's plan. Pick 20, 30, 45 or 60 minutes and press
   **Start tonight's session**: reviews first, then new words, then your weak points.
2. At the end it offers the next lesson. Lessons mix the unit's conversation, grammar, reading, exercises, writing and
   roleplay. Each unit ends with a unit test (70% passes; it gives XP and a bonus).
3. **Play together** for a co-op game, on one laptop (take turns) or two (one starts a game and reads out the code).
4. **Where am I?** for the radar, known words and B1 readiness. With a Claude key, *Write my monthly review* gives a
   longer written review.

## Backups
**Settings** > **Backups** > **Download backup** saves both learners' progress in one file (keys are never included).
Sync also writes weekly backups into the Drive folder. To restore, use *Restore from a backup file* and choose
*Merge* (safe, adds what is missing) or *Replace* (this computer only).

## Updating
Option A updates itself on each push. Option B: `git pull && npm install && npm run build`, then restart the preview.
If one computer runs a newer version that changed the data format, the older one shows *Update needed* and becomes
read-only until updated, so nothing is written in a format it doesn't understand.
