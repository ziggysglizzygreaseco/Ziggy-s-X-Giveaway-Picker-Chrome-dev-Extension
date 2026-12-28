<!-- vibe coded by @ZiggysGlizzy on X -->
# Ziggy's Giveaway Picker

Made by @ZiggysGlizzy on X — https://x.com/ZiggysGlizzy

A Chrome extension that picks random winners for a giveaway post on X, using your own logged-in X session.

## Install

Drag the whole `ziggy-giveaway-picker-V2.0` folder out of the zip. You do not need to extract files one at a time. After that folder is out, Chrome loads the `x-giveaway-picker-extension` folder inside it.

You can install by hand. The auto-installers are optional.

### Load unpacked by hand

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `x-giveaway-picker-extension` folder inside the dragged-out `ziggy-giveaway-picker-V2.0` folder. Do not choose the zip or the outer folder.
3. Stay logged into X in the same Chrome profile.

### Optional auto-installers

`Install-GiveawayPicker-V2.0.ps1` and `Install-GiveawayPicker-V2.0.cmd` are optional auto-installers. A person who does not trust them can skip them and load `x-giveaway-picker-extension` by hand with the steps above.

If you do use an installer, run it from the dragged-out `ziggy-giveaway-picker-V2.0` folder. Each installer finds `x-giveaway-picker-extension` next to the script.

PowerShell:

```powershell
cd $env:USERPROFILE\Downloads\ziggy-giveaway-picker-V2.0
powershell -NoProfile -ExecutionPolicy Bypass -File .\Install-GiveawayPicker-V2.0.ps1
```

Command Prompt: double-click `Install-GiveawayPicker-V2.0.cmd`, or run:

```bat
cd /d %USERPROFILE%\Downloads\ziggy-giveaway-picker-V2.0
Install-GiveawayPicker-V2.0.cmd
```

## How to use
1. Paste the giveaway post link.
2. Set the rules: must-follow accounts (add as chips; winners must follow all of them), must like, must comment, and one **Repost / Quote** entry mode:
   - **Repost** — only people who reposted
   - **Quote** — only people who quote-tweeted
   - **Repost or Quote** — either action counts (the old combined rule; default)
3. Choose 1–3 sweeps (default 2). More sweeps is more thorough: each re-reads the lists and merges new names, without duplicates.
4. Click **Collect from X**, then **Pick winners**.

## What you get
- **Fresh re-check:** each picked winner is checked again on live X pages before being marked verified.
- **Needs review:** if a follow can't be confirmed, the winner isn't removed. A clickable chip lets you check it yourself.
- **Redraw** any single winner under the original rules.
- **Verify followage:** a winner with a needs-review follow gets this button. It opens their X profile and looks for the "Follows you" tag, then updates the entry: green if confirmed, red "not following" if the tag is clearly missing after a full check (the winner is never removed for you — use Redraw if you want). Otherwise it stays needs review.
- **Sweep log** showing what each sweep added.
- **Coverage estimate:** collected names compared with the post's public counts. It's a rough count of actions, not a percentage of unique people.

## V1.5
Verify followage now finds the "Follows you" tag more reliably — it matches X's current label no matter how it's capitalized, also looks for the words "Follows you" beside the handle, waits up to about 30 seconds, and will not mark "not following" unless the tag is clearly missing after that check. A "Follow back" button is only backup; if the check still isn't sure, the entry stays needs review so you can try again.

## V1.6
You can add more than one giveaway post to the same entry with the **+** button (and remove an extra line with **×**). Collect reads every listed post and merges the names: each person still counts once, even if they engaged with more than one post. A rule such as "liked" is met if they did it on any of the posts. Coverage and the sweep log show numbers per post plus a combined total (still not a percentage of unique people).

## V1.7
This version is about a more reliable Collect, plus a plain-English choice for comment, repost, and quote. Hidden and nested replies are opened more thoroughly. If X rate-limits or a list stalls, the reader waits, retries, and nudges the page instead of stopping early. Names already loaded by X are also picked up. Links from `mobile.x.com` work. Follow checks scan a longer Following list. If Chrome runs out of storage, you get a warning instead of a silent failure.

## V1.8
- **Pick hang fixed:** live re-checks during Pick no longer stall forever when X's "more pages" hints linger after the visible list is done. Verification scans finish after idle / no-growth with a few nudges, and each live list check has a 3-minute ceiling.
- **Three entry modes:** **Repost**, **Quote**, and **Repost or Quote** (default; same as the old combined rule). Comment is no longer mixed into an any-one / every-one group with them.

## V1.9
- **Reset clears the seed:** after a draw, Pick writes the seed that was used into the Seed number box. Reset now blanks that box (and the saved seed) so the next Pick generates a new seed unless you type one. Other giveaway rules stay as they were.

## V1.10
- **Winner chips link to the action:** on the winners tab, Liked, Commented, Reposted, Quoted, Reposted or Quoted, and similar chips open where that person did it. A Liked chip opens the post’s likes, scrolls to their like, and highlights it.
- **Hover screenshots:** those chips show a cropped screenshot of that post or area only while you hover. Clicking the chip still opens the link.
- **Screenshot cache:** shots are kept only for the last three giveaways whose winners were picked. Redraws stay on the same giveaway. After three later giveaways, the oldest giveaway’s shots are deleted.
- **Clean winners card:** redraw history is not shown under the chips and winners area, so that card can be screenshotted.
- **Copy / Download:** buttons on the winners tab make a polished image of the winner area, sized for posting on X.

## V1.11
- **Pick no longer stalls on quote tweets:** after winners are chosen, proof capture no longer searches the original post’s quotes list for people who did not quote, and quote/list proof searches stop after idle or a short timeout even if X’s “more pages” hints linger.
- **Chip bottoms fully visible** on the winners card.
- **Hover always answers:** a chip shows the cropped proof screenshot on hover, or a short note if capture has not finished or failed. Clicking a green chip still opens the link.
- **Red chips re-check:** click a red chip (for example “quoted” when they did not quote) to re-verify that one check and update the chip. The winner is not removed.

## V2.0
- **Hover screenshots actually capture:** Chrome blocked `captureVisibleTab` unless the extension had `<all_urls>` (X host access alone was not enough), so every chip hover said capture failed. V2.0 adds that permission so the cropped proof shot can be taken. After loading this version, approve the new permission if Chrome asks. Later versions stay on 2.x.
- Green-chip links, red-chip re-check, Pick finish, and the chip-clipping fix stay as in V1.11.
- **Hover screenshots have no glow:** the cropped hover image is taken after the proof highlight is cleared. Finding a proof and re-verifying an action still glow on the X page.
- **Optional screenshot folder:** in the ⚙ menu, Choose screenshot folder lets you point at a local folder. Chrome asks before the extension can write there. Shots are still kept in Chrome so hover works if that folder is not allowed. Only the last three giveaways are kept, and redraws stay on the same giveaway.

## Limits
- X controls what it shows. Lists can load slowly, be hidden, or be incomplete, and page layouts change.
- Comment checks can count replies anywhere in the conversation, including nested replies, not only direct replies.
- The "Follows you" tag only shows for the X account you're logged into. For multiple accounts, it cannot auto-reverify followage. Those stay needs review ("Can't auto-check") for you to check with the profile link.
- Results are best effort, not a guarantee. Review winners before announcing them.

## Privacy
Usernames are read only to run your giveaway and are stored locally in Chrome. Nothing is uploaded, sold, or shared. The extension never posts, likes, reposts, follows, or messages anyone.
