# Setting up sync (once, about 5 minutes)

Samen stores everything in a folder called **Samen** in Ali's Google Drive. A small script, running as Ali, lets both computers
read and write that folder. Nobody signs into Google inside the app.

## 1. Create the script (on Ali's computer)
1. Open <https://script.google.com> signed in as Ali and click **New project**.
2. Name it "Samen relay". Delete everything in `Code.gs` and paste the whole of [`relay/Code.gs`](../relay/Code.gs). Save.
3. In the toolbar, choose the function **setup** and click **Run**. Google asks for permission: choose Ali's account,
   then *Advanced* > *Go to Samen relay* > *Allow*. (The warning appears because the script is yours and not published.)
4. Open **Execution log**. Copy the line `SYNC CODE: …`. Keep it private.

## 2. Deploy it
1. **Deploy** > **New deployment** > gear icon > **Web app**.
2. *Execute as*: **Me**. *Who has access*: **Anyone**. Click **Deploy**.
3. Copy the **Web app URL** (it ends in `/exec`).

"Anyone" means anyone with the URL can reach the script, but every request without the sync code is refused,
and the script only touches the Samen folder.

## 3. Pair each computer
In Samen: **Settings** > **Sync** > paste the Web app URL and the sync code > **Pair this computer**. Do this on both
computers. The status changes to *Synced*. On a computer with no learner yet, the first screen has the same form under
*Already learning on another computer, or restoring?*, so existing learners come back before you add anyone.

Samen syncs when it opens, when you come back to its tab, every five minutes, and when you press **Sync now**.

## If something goes wrong
| What you see | What to do |
| --- | --- |
| "The relay returned a web page instead of data" | The deployment's access is not *Anyone*. Edit the deployment and fix it. |
| "The sync code was rejected" | The code was mistyped or rotated. Run `setup` again to see the current code. |
| *Offline* | Nothing is lost. Samen keeps working and syncs when the relay is reachable. |
| *Needs attention* with a damaged file | Open Samen on the other computer; it repairs its own files on the next sync. |
| *Update needed* | The other computer runs a newer Samen. Update this one; until then it is read-only. |

## What is in the Samen folder
- `profiles/<learner>/events/<computer>/…jsonl`: each computer's own progress log, written only by that computer.
- `profiles/<learner>/snapshots/…`: compact copies that make a fresh computer catch up faster.
- `backups/…`: weekly backups.
- `coop/<code>/…`: two-laptop co-op games. Removed automatically a day after the game.

Don't edit these files by hand. If one is damaged, the computer that wrote it rewrites it on its next sync.

## Changing the code
Run `rotateCode` in the script editor, then pair both computers again with the new code.

## Updating the script later
Paste the new `Code.gs`, then **Deploy** > **Manage deployments** > edit > *Version: New version*. The URL stays the same.
