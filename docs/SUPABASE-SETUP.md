# Setting up sync with Supabase (once, about 10 minutes)

Samen keeps each learner's progress in the browser and syncs it through a small database in your own free
Supabase project. Nobody signs in inside the app: the first computer is paired with three values, the others open one link.

## 1. Create the project (Ali, once)
1. Go to <https://supabase.com>, **Start your project**, and sign up (GitHub or email).
2. **New project**: any name (e.g. "samen"), a strong database password (save it in your password manager; Samen
   doesn't need it), and the region closest to you (e.g. *West EU (Ireland)* or *Central EU (Frankfurt)*).
   Free plan. Wait a minute while it starts.

## 2. Run the setup script
1. In the project: **SQL Editor** > **New query**.
2. Paste the whole of [`supabase/setup.sql`](../supabase/setup.sql) and press **Run**.
3. The result shows `SYNC CODE: …`. Copy it and keep it private. It is shown only this once (the database stores just
   a hash). Lost it? Run `select samen_rotate_code();` for a new one, then connect both computers again.

Running the script again later is safe: it keeps the data and the code.

## 3. Copy the project address and key
**Project Settings** > **API** (or **Data API** / **API Keys**, depending on the dashboard version):
- **Project URL**, like `https://abcd1234.supabase.co`
- **Publishable key** (`sb_publishable_…`). Older projects call it the **anon public** key; that works too.

Never use the *secret* / *service_role* key in Samen.

## 4. Connect the computers
1. **First computer:** in Samen, **Settings** > **Connection** > paste the Project URL, the publishable key and the
   sync code > **Pair this computer**.
2. **Every other computer:** open the private address, shown on the first one under **Settings** > **Connection**. It
   works on any computer at any time, so keep it between you. Or press **Make a connect link** for a link that works
   once, for 15 minutes.

Each computer gets its own access. To cut one off, press **Disconnect** next to it in **Settings** > **Connection**.
If that computer has the private address, also change the sync code, because the address would let it back in.

Samen syncs when it opens, when you come back to its tab, every five minutes, and when you press **Sync now**.

### Already set up before connect links existed?
Paste [`supabase/setup.sql`](../supabase/setup.sql) into the SQL Editor and press **Run** once more. It keeps your
progress, your sync code and both connections.

## How your data is protected
- The tables are locked: row level security is on with no policies and no grants, so the publishable key on its own
  reads nothing. All access goes through Samen's functions, and each call must carry the sync code.
- The code and each computer's own token are stored only as SHA-256 hashes. API keys for Claude, Azure or OpenAI are never sent to Supabase.
- Each computer writes only its own progress files; conflicting edits come back as a choice in the app, never a silent
  overwrite. Weekly backups are written alongside, and you can always download a JSON backup in Settings.

## What is stored
Mainly one table, `samen_files`, holding small text files (you can look at it under **Table Editor**):
- `profiles/<learner>/events/<computer>/…jsonl`: each computer's own progress log.
- `profiles/<learner>/snapshots/…`: compact copies that let a fresh computer catch up faster.
- `backups/…`: weekly backups.
- `coop/<code>/…`: two-laptop co-op games, removed a day after the game.

Don't edit rows by hand. If one is damaged, the computer that wrote it rewrites it on its next sync.

## Free plan notes
- Two learners use a few megabytes a year; the free database is 500 MB.
- Supabase pauses free projects after about a week with no activity. Using Samen keeps it awake. If it was paused
  (after a holiday), Samen shows *Offline* and keeps working locally; open the Supabase dashboard, press **Restore
  project**, and sync resumes by itself.

## If something goes wrong
| What you see | What to do |
| --- | --- |
| "The sync code was rejected" | The code was mistyped or rotated, or this computer was disconnected. Press **Disconnect this computer**, then open a new connect link. |
| "Supabase refused the key" | Copy the publishable key again (not the secret key). |
| "needs the newest setup" / "not set up yet" | Run `supabase/setup.sql` in the SQL Editor. |
| *Offline* | Nothing is lost. Check the project isn't paused; Samen syncs when Supabase is reachable. |
| *Needs attention* with a damaged file | Open Samen on the other computer; it repairs its own files on the next sync. |
| *Update needed* | The other computer runs a newer Samen. Update this one; until then it is read-only. |
