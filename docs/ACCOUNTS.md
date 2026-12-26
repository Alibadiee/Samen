# Accounts: sign in with a username and password

Each person has a username and password. Their progress is private to them and is on every laptop and phone where they
sign in. A browser stays signed in until the person signs out. Setting this up is done once and takes about 5 minutes.

`YOUR-ADDRESS` below is the address where Samen opens, such as `https://samen.alirezabadiee.workers.dev`.

## 1. Tell Samen about the database
Two values, both public by design. In Cloudflare: the `samen` project > **Settings** > **Build** > **Variables**, add

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | the Supabase Project URL |
| `VITE_SUPABASE_KEY` | the publishable key |

then deploy again.

## 2. Add accounts to the database
Supabase dashboard > **SQL Editor** > **New query** > paste all of [`supabase/accounts.sql`](../supabase/accounts.sql) >
**Run**. Running it again is safe and keeps everything. As long as nobody manages Samen yet, it answers with the end of a
one-time link, `/#join=...`.

## 3. Make the first account
Open `YOUR-ADDRESS` with that ending behind it, and choose a username and password. This account manages the others, so do
not share the link.

On a laptop where you already learn with Samen, it then asks *Which one is you?* and copies that learner's whole history,
reads it back and compares it before it opens. The older copy is only read.

## Managing accounts
**Settings** > **Everyone's accounts**, visible only to the person who manages Samen:
- **Add an account**: name, username and a first password. You pass these on yourself. You are friends in Samen at once.
- **Change**: another username, or a new password for someone who forgot theirs (this signs them out everywhere).
- **Delete**: the account with its progress, friends and games. This cannot be undone.

The same people are in Supabase under **Authentication** > **Users**, as `username@samen.invalid`. That address is only a
label and never gets mail. Add and change people in Samen, not there: a user made there has no access to Samen.

If the person who manages Samen forgets the password, run this in the SQL Editor (and do not save the query):

```sql
select acct_set_login_((select user_id from samen_members where username = 'ali'), 'ali', 'a new password');
```

## Who can join, and who sees what
- An account is made by the person who manages Samen, or with a friend's invite link (**Play together** > **Make an invite
  link**; one person, 14 days). A laptop that is still connected with the older sync code can also make one.
- Friends see your name, whether Samen is open, your house number and the games you played together.
- A partner (both have to say yes) also sees the street, practice days and XP. Two people who both join with the older
  sync code start as partners, because they shared everything before.
- Answers, mistakes, reviews and reports are never shared. Each call to the database works out who is asking from the
  signed-in session, and the tables themselves are closed.

## Good to know
- **Settings** > **Your account**: change your username or password, switch account, sign out on all devices, or delete the account. Signing out removes the
  account's data from that device; practice that was not sent yet is kept for the next sign-in.
- Keys for Claude and voices stay on each device and are kept apart per account.
- **Play together** shows which friends are in Samen now. You can play with them, send a game to someone who is away, or play alone (1 XP for each right answer). Unfinished games end after 48 hours.

| What you see | What to do |
| --- | --- |
| "That username or password is not right" | The person who manages Samen can set a new password. |
| "Email logins are disabled" | Supabase > **Authentication** > **Sign In / Providers** > **Email** must be on. |
| "needs the newest setup" | Run `supabase/accounts.sql` again. |
