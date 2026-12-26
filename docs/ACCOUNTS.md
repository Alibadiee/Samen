# Accounts: sign in with Google

Each person signs in with Google. Their progress is private to them and is on every laptop and phone where they sign in.
Setting this up is done once, by Ali, and takes about 15 minutes. Until step 4 is done, Samen works exactly as before.

`YOUR-ADDRESS` below is the address where Samen opens, such as `https://samen.alirezabadiee.workers.dev`.

## 1. Add accounts to the database
Supabase dashboard > **SQL Editor** > **New query** > paste all of [`supabase/accounts.sql`](../supabase/accounts.sql) >
**Run**. It answers "Samen accounts are ready." It does not touch your existing progress, and running it again is safe.

## 2. Create the Google sign-in
In <https://console.cloud.google.com>, in any project (a new one named "Samen" is fine):
1. **Google Auth Platform** > **Get started**: app name *Samen*, your email, audience **External**.
2. **Branding**: home page `YOUR-ADDRESS/`, privacy policy `YOUR-ADDRESS/privacy`, **Save**. Then **Audience** > **Publish
   app**, so that people other than you can sign in. Until it is published, only the people under *Test users* can.
3. **Clients** > **Create client** > type **Web application**:
   - Authorised JavaScript origins: `YOUR-ADDRESS`
   - Authorised redirect URIs: `YOUR-ADDRESS/` (the same address **with** a slash at the end)
4. Copy the **Client ID** (ends in `.apps.googleusercontent.com`). Samen does not need the Client secret.

## 3. Switch it on in Supabase
**Authentication** > **Sign In / Providers** > **Google** > enable, paste the Client ID, leave the Client secret empty,
**Save**.

## 4. Tell Samen about it
Three values, all public by design: the Supabase **Project URL**, the **publishable key**, and the Google **Client ID**.
In Cloudflare: the `samen` project > **Settings** > **Build** > **Variables**, add

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | the Project URL |
| `VITE_SUPABASE_KEY` | the publishable key |
| `VITE_GOOGLE_CLIENT_ID` | the Client ID |

then deploy again.

## 5. Move over
On a laptop where you already learn with Samen: open it, press **Continue with Google**, and pick yourself under
*Which one is you?* Do Ali and Negar one after the other. After that, sign in on the phones.

Samen copies the learner's whole history, reads it back and compares it before it opens. The older copy, on the laptop and
in Supabase, is only read. Practice done later without an account on that laptop is brought along at the next start.

## Who can join, and who sees what
- Joining needs a friend's invite link (**Play together** > **Make an invite link**; one person, 14 days), or the older
  sync code. Anyone else who signs in gets no further than "You need an invite".
- Friends see your name, whether Samen is open, your house number and the games you played together.
- A partner (both have to say yes) also sees the street, practice days and XP. Ali and Negar start as partners, because
  they shared everything before.
- Answers, mistakes, reviews and reports are never shared. Each call to the database works out who is asking from the
  signed-in session, and the tables themselves are closed.

## Good to know
- Sign-in works only at the address registered in step 2, so not in Cloudflare's preview of a branch.
- **Settings** > **Your account**: switch account, sign out on all devices, or delete the account. Signing out removes the
  account's data from that device; practice that was not sent yet is kept for the next sign-in.
- Keys for Claude and voices stay on each device and are kept apart per account.
- **Play together** shows which friends are in Samen now. You can play with them, send a game to someone who is away, or play alone (1 XP for each right answer). Unfinished games end after 48 hours.

| What you see | What to do |
| --- | --- |
| Google: `redirect_uri_mismatch` | The redirect address in step 2 must match exactly, including the slash at the end. |
| "Provider is not enabled" or "Unacceptable audience" | Check step 3: Google switched on, with the same Client ID. |
| "needs the newest setup" | Run `supabase/accounts.sql` again. |
