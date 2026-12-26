# Setting up Samen

**Accounts with a username and password, on laptops and phones: see [ACCOUNTS.md](ACCOUNTS.md).** The steps below are for hosting, and for the older
way of connecting computers with a sync code.

Three steps: put the app somewhere both computers can open it, set up sync once, then add each learner.
About 20 minutes in total.

## 1. Put the app online

Samen is a static website: the built files in `dist/` are all there is. Your progress never lives on the website; it
stays in each browser and in your Supabase project. Someone else opening the website sees an empty
app and cannot reach your data (they don't have the sync code).

### Option A (recommended): Cloudflare, free
1. Sign in at <https://dash.cloudflare.com> (free account). **Workers & Pages** > **Create** > import the private
   `Samen` repository from Git. Keep the project name `samen`; it must match `wrangler.jsonc`.
2. Build command `npm run build`. Leave the deploy command as Cloudflare fills it in (`npx wrangler deploy`).
   Optional: under *Build variables* add `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` (the Project URL and the
   publishable key, never the secret key). Then the first computer needs only the sync code, and others can type a short
   code instead of opening the link.
3. Deploy. You get an address ending in `workers.dev`. Every push to `main` redeploys.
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
Follow [SUPABASE-SETUP.md](SUPABASE-SETUP.md). You end up with a Project URL, a publishable key and a sync code.

## 3. Each computer

**The first computer**
1. Open the app address in Chrome or Edge. Optional: install it (address bar > *Install Samen*) so it opens like an app
   and works offline.
2. *Who are you?* > type your name > **Add**.
3. **Settings** > **Connection**: fill in the values from Supabase > **Pair this computer**.
4. **Tonight** > **Take the test** (placement, 15 to 20 minutes), or skip it and start at unit 1.

**The second computer**
1. On the first computer: **Settings** > **Connection** > **Copy the address** (your private address). Open it on the other
   computer and bookmark it on both. To send access by email or chat, use **Make a connect link** instead: it works once, and
   the other computer presses **Connect**.
2. Samen connects and asks *Who are you?* Nobody signs in.
3. Pick your name, or add yourself as a new learner. Then the placement test and tonight's session.

## An evening with Samen
1. **Tonight** shows the house you are working on, tonight's plan and your week together. Pick 20, 30, 45 or 60 minutes and press
   **Start tonight's session**: reviews first, then new words, then your weak points.
2. At the end it offers the next lesson. Lessons mix the unit's conversation, grammar, reading, exercises, writing and
   roleplay. Each unit ends with a unit test (70% passes; it gives XP and a bonus).
3. **Play together** for a co-op game, on one laptop (take turns) or two (one starts a game and reads out the code).
4. **Words** lists every word you have reached and how well you know it. **Our street** is the course: pick any house to see its lessons. **Progress** has the radar, known words and B1 readiness. With a Claude key, *Write my monthly review* gives a
   longer written review.

## Backups
**Settings** > **Backups** > **Download backup** saves both learners' progress in one file (keys are never included).
Sync also writes weekly backups into Supabase. To restore, use *Restore from a backup file* and choose
*Merge* (safe, adds what is missing) or *Replace* (this computer only).

## Updating
Option A updates itself on each push. Option B: `git pull && npm install && npm run build`, then restart the preview.
If one computer runs a newer version that changed the data format, the older one shows *Update needed* and becomes
read-only until updated, so nothing is written in a format it doesn't understand.
