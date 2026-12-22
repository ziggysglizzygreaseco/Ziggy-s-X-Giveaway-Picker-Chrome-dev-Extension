# Ziggy's Giveaway Picker V2.0

Drag the whole `ziggy-giveaway-picker-V2.0` folder out of WinRAR or Explorer. You do not need to extract files one at a time.

After that folder is out, this is what is inside it:

- `x-giveaway-picker-extension` — the folder Chrome loads
- `Install-GiveawayPicker-V2.0.ps1` — PowerShell auto-installer
- `Install-GiveawayPicker-V2.0.cmd` — Command Prompt auto-installer
- `readme.md` — this file

## Optional auto-installers

`Install-GiveawayPicker-V2.0.ps1` and `Install-GiveawayPicker-V2.0.cmd` are optional auto-installers. A person who does not trust them can skip them and load `x-giveaway-picker-extension` by hand with the steps below.

Each installer replaces an older unpacked Ziggy's Giveaway Picker, turns Developer mode on if needed, loads V2.0, and turns on only that extension. Chrome stays open. Leave the mouse and keyboard alone while an installer runs.

If you do use an installer, run it from the dragged-out `ziggy-giveaway-picker-V2.0` folder. It finds `x-giveaway-picker-extension` next to the script. Downloads is not required.

### PowerShell auto-installer

1. Open Windows PowerShell.
2. Go to the dragged-out folder. Example:

```powershell
cd $env:USERPROFILE\Downloads\ziggy-giveaway-picker-V2.0
powershell -NoProfile -ExecutionPolicy Bypass -File .\Install-GiveawayPicker-V2.0.ps1
```

### Command Prompt auto-installer

Double-click `Install-GiveawayPicker-V2.0.cmd` in the dragged-out folder, or open Command Prompt and run:

```bat
cd /d %USERPROFILE%\Downloads\ziggy-giveaway-picker-V2.0
Install-GiveawayPicker-V2.0.cmd
```

## Load unpacked by hand

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked**.
3. Choose the `x-giveaway-picker-extension` folder inside the dragged-out `ziggy-giveaway-picker-V2.0` folder. Do not choose the zip or the outer folder.
4. Confirm Version **2.0.0**. If Chrome asks to allow the new permission, approve it.
5. Stay logged into X in the same Chrome profile.

Hover screenshots have no glow. Finding a proof and re-verifying an action still glow on the X page.
