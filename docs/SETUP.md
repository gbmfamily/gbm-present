# Setting up present.gbmfamily.org

About 10 minutes, once. You need the `gbmfamily` GitHub sign-in and access to the DNS for
gbmfamily.org. No terminal needed. The console creates the repository, uploads the app, turns
on GitHub Pages and sets the address for you.

You need two files: `gbm-present-1.0.0.zip` and `gbm-present-install-1.0.0.gbmp`.

## 1. Make the setup key

1. Sign in to github.com as **gbmfamily** (or as an owner of the gbmfamily organisation).
2. Open <https://github.com/settings/personal-access-tokens/new>.
3. Name: **GBM Present Console**. Expiration: 1 year (or the longest offered).
4. Resource owner: **gbmfamily**. Repository access: **All repositories**.
5. Repository permissions, each set to **Read and write**:
   **Administration** (to create the repository), **Contents** (to upload the app) and
   **Pages** (to turn on the website and its address). Metadata: Read is added by itself.
6. **Generate token**, copy it and keep a copy in your password manager.

If GitHub says the key is waiting for approval, an owner approves it in the gbmfamily
organisation: **Settings → Personal access tokens → Pending requests**.

## 2. One click: set it all up

1. Unzip `gbm-present-1.0.0.zip`.
2. Open `gbm-present/admin/index.html` in Chrome or Edge (double-click it). This is a local copy
   of the console, used only this once, before the website exists.
3. The first screen has a box called **GitHub key** (it shows `github_pat_…` in grey). Click in
   it, paste the key (Ctrl+V), then press the red **Connect** button. The console sees that there is no repository yet and shows
   **Set up GBM Present**.
4. **Choose the install file…** → `gbm-present-install-1.0.0.gbmp` → **Set up**.
   It creates **gbmfamily/gbm-present** (public, which GitHub Pages needs to be free), uploads
   the app (about 55 MB, a few minutes), turns on GitHub Pages and sets the address
   **present.gbmfamily.org**. Keep the page open until it says **Done**.

If anything stops it (a key permission, the internet), fix that and press **Set up** again:
it carries on where it stopped.

## 3. The DNS record (the only manual step)

At the DNS provider for gbmfamily.org add one record:

| Type | Name | Value |
|---|---|---|
| CNAME | `present` | `gbmfamily.github.io` |

If DNS is on Cloudflare, set it to **DNS only** (grey cloud), not proxied.

present.gbmfamily.org opens within an hour or so. Secure **https** needs a certificate, which
GitHub makes after it sees the DNS record (minutes to a day). Open the console again
(**present.gbmfamily.org/admin/**) after that: it switches https on by itself, and shows
“secure (https) ✓”.

## 4. Afterwards: a smaller key for updates (optional)

The setup key can create and change any gbmfamily repository. Once setup is done you can
delete it and make an updates-only key: **Only select repositories → gbm-present**, with
**Contents: Read and write** (add **Pages: Read and write** if you want the console to keep
checking https). Install updates at **present.gbmfamily.org/admin/** (see UPDATES.md).

## 5. Set up the media laptop

1. Open **https://present.gbmfamily.org** in **Google Chrome** or **Microsoft Edge**.
2. The welcome box asks what to download: keep Hymns of Grace, tick the Bibles you read
   (KJV and the Yorùbá Bible are ticked already) and click **Set up now**.
3. Install it as an app: the install icon at the right of the address bar
   (or ⋮ → Cast, save and share → Install page as app). It then opens from the Start menu
   like any program, with or without internet.
4. Allow pop-ups for the site when Chrome asks (the projector is a pop-up window), and allow
   “manage windows on all your displays” the first time you click Projector.
5. Make a backup now and then: Settings → Backup.
