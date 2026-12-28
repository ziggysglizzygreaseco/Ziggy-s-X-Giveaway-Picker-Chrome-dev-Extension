@echo off
setlocal EnableExtensions
rem Ziggy's Giveaway Picker V2.0 Command Prompt installer.
rem Double-click this file, or run it from Command Prompt.
rem Chrome stays open. Other extensions are left alone.
rem Chrome UI Automation is done by the built-in Windows PowerShell 5.1.
rem Pure batch cannot click chrome://extensions without extra tools.

set "ZIGGY_LAUNCHER=%~f0"
set "ZIGGY_SCRIPT_DIR=%~dp0"
if "%ZIGGY_SCRIPT_DIR:~-1%"=="\" set "ZIGGY_SCRIPT_DIR=%ZIGGY_SCRIPT_DIR:~0,-1%"
set "ZIGGY_LOG=%ZIGGY_SCRIPT_DIR%\Install-GiveawayPicker-V2.0-cmd.log.txt"
set "ZIGGY_PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not exist "%ZIGGY_PS%" set "ZIGGY_PS=%SystemRoot%\SysWOW64\WindowsPowerShell\v1.0\powershell.exe"
set "ZIGGY_EXTRACT_DIR="
set "ZIGGY_EXTRACTED="
set "ZIGGY_EXIT=1"
set "ZIGGY_PAUSE=0"
set "ZIGGY_ARG_ZIP="
set "ZIGGY_ARG_INSTALL="
set "ZIGGY_ARG_PROFILE="
set "ZIGGY_ARG_LOG="

echo %CMDCMDLINE% | find /I "/c" >nul 2>&1
if not errorlevel 1 (
  echo %CMDCMDLINE% | find /I "%~nx0" >nul 2>&1
  if not errorlevel 1 set "ZIGGY_PAUSE=1"
)

if not exist "%ZIGGY_PS%" goto :NoPowerShell

:ParseArgs
if "%~1"=="" goto :ParseDone
if /I "%~1"=="-ZipPath" goto :TakeZip
if /I "%~1"=="/ZipPath" goto :TakeZip
if /I "%~1"=="-InstallFolder" goto :TakeInstall
if /I "%~1"=="/InstallFolder" goto :TakeInstall
if /I "%~1"=="-ChromeProfile" goto :TakeProfile
if /I "%~1"=="/ChromeProfile" goto :TakeProfile
if /I "%~1"=="-LogPath" goto :TakeLog
if /I "%~1"=="/LogPath" goto :TakeLog
shift
goto :ParseArgs
:TakeZip
if not "%~2"=="" set "ZIGGY_ARG_ZIP=%~2"
shift
shift
goto :ParseArgs
:TakeInstall
if not "%~2"=="" set "ZIGGY_ARG_INSTALL=%~2"
shift
shift
goto :ParseArgs
:TakeProfile
if not "%~2"=="" set "ZIGGY_ARG_PROFILE=%~2"
shift
shift
goto :ParseArgs
:TakeLog
if not "%~2"=="" set "ZIGGY_ARG_LOG=%~2"
shift
shift
goto :ParseArgs
:ParseDone

echo Starting Ziggy's Giveaway Picker V2.0 Command Prompt installer.
echo Chrome will stay open. Leave the mouse and keyboard alone while this runs.
echo Log: %ZIGGY_LOG%
echo.

for /f "usebackq delims=" %%I in (`"%ZIGGY_PS%" -NoProfile -STA -ExecutionPolicy Bypass -Command "try { $dir = Join-Path ([System.IO.Path]::GetTempPath()) ('ZiggyGiveawayPicker-V2.0-cmd-' + [guid]::NewGuid().ToString('N')); [void][System.IO.Directory]::CreateDirectory($dir); $path = Join-Path $dir 'Install-GiveawayPicker-V2.0-cmd.ps1'; $raw = [System.IO.File]::ReadAllText($env:ZIGGY_LAUNCHER); $mark = ':::' + 'ZIGGY_CMD_POWERSHELL_PAYLOAD' + ':::'; $i = $raw.LastIndexOf($mark); if ($i -lt 0) { throw 'Payload marker was not found in the Command Prompt installer.' }; $body = $raw.Substring($i + $mark.Length).TrimStart([char]13, [char]10); $enc = New-Object System.Text.UTF8Encoding $false; $fs = New-Object System.IO.FileStream($path, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None); try { $sw = New-Object System.IO.StreamWriter($fs, $enc); try { $sw.Write($body); $sw.Flush() } finally { $sw.Dispose() } } finally { $fs.Dispose() }; Write-Output $path; exit 0 } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 2 }"`) do set "ZIGGY_EXTRACTED=%%I"
if not defined ZIGGY_EXTRACTED goto :ExtractFailed
if not exist "%ZIGGY_EXTRACTED%" goto :ExtractFailed
for %%I in ("%ZIGGY_EXTRACTED%") do set "ZIGGY_EXTRACT_DIR=%%~dpI"

set "ZIGGY_PS_ARGS=-ScriptDir "%ZIGGY_SCRIPT_DIR%" -LauncherPath "%ZIGGY_LAUNCHER%""
if defined ZIGGY_ARG_ZIP set "ZIGGY_PS_ARGS=%ZIGGY_PS_ARGS% -ZipPath "%ZIGGY_ARG_ZIP%""
if defined ZIGGY_ARG_INSTALL set "ZIGGY_PS_ARGS=%ZIGGY_PS_ARGS% -InstallFolder "%ZIGGY_ARG_INSTALL%""
if defined ZIGGY_ARG_PROFILE set "ZIGGY_PS_ARGS=%ZIGGY_PS_ARGS% -ChromeProfile "%ZIGGY_ARG_PROFILE%""
if defined ZIGGY_ARG_LOG set "ZIGGY_PS_ARGS=%ZIGGY_PS_ARGS% -LogPath "%ZIGGY_ARG_LOG%""

"%ZIGGY_PS%" -NoProfile -STA -ExecutionPolicy Bypass -File "%ZIGGY_EXTRACTED%" %ZIGGY_PS_ARGS%
set "ZIGGY_EXIT=%ERRORLEVEL%"
if defined ZIGGY_EXTRACT_DIR if exist "%ZIGGY_EXTRACT_DIR%" rd /s /q "%ZIGGY_EXTRACT_DIR%" >nul 2>&1
goto :Done

:NoPowerShell
call :WriteBatchFailure "Windows PowerShell 5.1 was not found. This installer needs the Windows PowerShell that ships with Windows."
goto :Done

:ExtractFailed
call :WriteBatchFailure "Could not read the PowerShell payload from this Command Prompt installer."
goto :Done

:WriteBatchFailure
> "%ZIGGY_LOG%" echo Ziggy Giveaway Picker V2.0 Command Prompt install log
>> "%ZIGGY_LOG%" echo FAILURE: %~1
>> "%ZIGGY_LOG%" echo Launcher: %ZIGGY_LAUNCHER%
>> "%ZIGGY_LOG%" echo Exit code: 1
echo %~1
echo Log written to %ZIGGY_LOG%
goto :eof

:Done
echo.
echo Log written to %ZIGGY_LOG%
if "%ZIGGY_PAUSE%"=="1" (
  echo.
  pause
)
exit /b %ZIGGY_EXIT%

:::ZIGGY_CMD_POWERSHELL_PAYLOAD:::
#Requires -Version 5.1
<#
.SYNOPSIS
  Command Prompt engine: replace an unpacked Ziggy's Giveaway Picker with V2.0 while Chrome stays open.

.DESCRIPTION
  This payload is launched by Install-GiveawayPicker-V2.0.cmd. Debugging build.
  Writes Install-GiveawayPicker-V2.0-cmd.log.txt next to the .cmd. A later
  working version can drop that log.

  Chrome does not keep a new unpacked extension from file copies alone.
  This script does not close Chrome. It uses the x-giveaway-picker-extension
  folder next to this script when that folder is already unpacked, or it
  extracts V2.0 from the zip. Then it opens chrome://extensions in the
  running browser, and uses Windows UI Automation to turn on Developer mode,
  remove the old Ziggy's Giveaway Picker, click Load unpacked, choose the
  V2.0 folder, and approve a permission prompt if Chrome shows one.

  Preferences and Secure Preferences are read only. The Chrome profile and
  other extensions are left alone.

.PARAMETER ZipPath
  Path to Ziggy-Giveaway-Picker-V2.0.zip. Used when the unpacked
  x-giveaway-picker-extension folder is not next to this script. Default:
  next to this script, then Downloads.

.PARAMETER InstallFolder
  Folder that will contain x-giveaway-picker-extension. Default:
  %LOCALAPPDATA%\ZiggyGiveawayPicker

.PARAMETER ChromeProfile
  Chrome profile directory name, such as Default or Profile 1.

.PARAMETER LogPath
  Log file path. Default: Install-GiveawayPicker-V2.0.log.txt next to this
  script.
#>
[CmdletBinding()]
param(
    [string]$ZipPath,
    [string]$InstallFolder,
    [string]$ChromeProfile,
    [string]$LogPath,
    [string]$ScriptDir,
    [string]$LauncherPath
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ExtensionName = "Ziggy's Giveaway Picker"
$ExtensionFolderName = 'x-giveaway-picker-extension'
$PackageFolderName = 'ziggy-giveaway-picker-V2.0'
$ExpectedVersion = '2.0.0'
$ZipFileName = 'Ziggy-Giveaway-Picker-V2.0.zip'
$script:LogPath = $null
$script:LoadedFolder = $null
$script:PackageSourceFolder = $null

function Get-DefaultLogPath {
    if ($ScriptDir) {
        return (Join-Path $ScriptDir 'Install-GiveawayPicker-V2.0-cmd.log.txt')
    }
    if ($PSScriptRoot) {
        return (Join-Path $PSScriptRoot 'Install-GiveawayPicker-V2.0-cmd.log.txt')
    }
    return (Join-Path (Get-Location) 'Install-GiveawayPicker-V2.0-cmd.log.txt')
}

function Write-Log {
    param(
        [string]$Message,
        [string]$Level = 'INFO'
    )
    $stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss.fff'
    $line = '{0} [{1}] {2}' -f $stamp, $Level, $Message
    Write-Host $line
    if ($script:LogPath) {
        try {
            Add-Content -LiteralPath $script:LogPath -Value $line -Encoding UTF8
        } catch {
            Write-Host ('Could not append to log: ' + $_.Exception.Message)
        }
    }
}

function Write-LogSection {
    param([string]$Title)
    Write-Log ('==== ' + $Title + ' ====')
}

function Get-FullPathSafe {
    param([string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path)) { return $null }
    try { return [System.IO.Path]::GetFullPath($Path) } catch { return $Path }
}

function Test-SamePath {
    param([string]$Left, [string]$Right)
    if ([string]::IsNullOrWhiteSpace($Left) -or [string]::IsNullOrWhiteSpace($Right)) { return $false }
    $a = (Get-FullPathSafe $Left).TrimEnd('\')
    $b = (Get-FullPathSafe $Right).TrimEnd('\')
    return [string]::Equals($a, $b, [System.StringComparison]::OrdinalIgnoreCase)
}

function Read-JsonFile {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    $raw = [System.IO.File]::ReadAllText($Path)
    if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
    return ($raw | ConvertFrom-Json)
}

function Get-NoteProperty {
    param($Object, [string]$Name)
    if ($null -eq $Object) { return $null }
    $prop = $Object.PSObject.Properties[$Name]
    if ($null -eq $prop) { return $null }
    return $prop.Value
}

function Find-ChromeExe {
    $candidates = @(
        (Join-Path ${env:ProgramFiles} 'Google\Chrome\Application\chrome.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
        (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
    )
    foreach ($candidate in $candidates) {
        Write-Log ("Chrome candidate: {0} exists={1}" -f $candidate, (Test-Path -LiteralPath $candidate))
        if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
    }
    foreach ($regPath in @(
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe',
        'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe'
    )) {
        if (Test-Path -LiteralPath $regPath) {
            $value = (Get-ItemProperty -LiteralPath $regPath).'(default)'
            Write-Log ("Chrome App Paths {0} = {1}" -f $regPath, $value)
            if ($value -and (Test-Path -LiteralPath $value)) { return $value }
        }
    }
    throw 'Google Chrome was not found.'
}

function Get-ChromeUserData {
    $path = Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data'
    if (-not (Test-Path -LiteralPath $path)) {
        throw "Chrome user data was not found at $path."
    }
    return $path
}

function Get-ChromeProfileDirectories {
    param([string]$UserData)
    $dirs = New-Object System.Collections.Generic.List[string]
    Get-ChildItem -LiteralPath $UserData -Directory -ErrorAction SilentlyContinue | ForEach-Object {
        $prefs = Join-Path $_.FullName 'Preferences'
        $secure = Join-Path $_.FullName 'Secure Preferences'
        if ((Test-Path -LiteralPath $prefs) -or (Test-Path -LiteralPath $secure)) {
            $dirs.Add($_.Name) | Out-Null
        }
    }
    return $dirs
}

function Get-LastUsedProfile {
    param([string]$UserData)
    try {
        $state = Read-JsonFile (Join-Path $UserData 'Local State')
        $last = Get-NoteProperty (Get-NoteProperty $state 'profile') 'last_used'
        if ($last) { return [string]$last }
    } catch {
        Write-Log ('Could not read Local State last_used: ' + $_.Exception.Message) 'WARN'
    }
    return 'Default'
}

function Resolve-ProfileDirectory {
    param([string]$UserData, [string]$Requested)
    if ([string]::IsNullOrWhiteSpace($Requested)) { return $null }
    foreach ($dir in @(Get-ChromeProfileDirectories $UserData)) {
        if ([string]::Equals($dir, $Requested, [System.StringComparison]::OrdinalIgnoreCase)) { return $dir }
    }
    try {
        $info = Get-NoteProperty (Get-NoteProperty (Read-JsonFile (Join-Path $UserData 'Local State')) 'profile') 'info_cache'
        if ($null -ne $info) {
            foreach ($prop in $info.PSObject.Properties) {
                $display = Get-NoteProperty $prop.Value 'name'
                if ($display -and [string]::Equals([string]$display, $Requested, [System.StringComparison]::OrdinalIgnoreCase)) {
                    return $prop.Name
                }
            }
        }
    } catch {
        Write-Log ('Profile name lookup failed: ' + $_.Exception.Message) 'WARN'
    }
    throw "Chrome profile '$Requested' was not found under $UserData."
}

function Get-ExtensionSettingsMap {
    param([string]$ProfileDir)
    $maps = @()
    foreach ($fileName in @('Secure Preferences', 'Preferences')) {
        $filePath = Join-Path $ProfileDir $fileName
        if (-not (Test-Path -LiteralPath $filePath)) {
            Write-Log ("Missing {0}" -f $filePath)
            continue
        }
        try {
            $json = Read-JsonFile $filePath
            $settings = Get-NoteProperty (Get-NoteProperty $json 'extensions') 'settings'
            if ($null -ne $settings) {
                $maps += $settings
                Write-Log ("Read extension settings from {0}" -f $filePath)
            } else {
                Write-Log ("No extensions.settings in {0}" -f $filePath)
            }
        } catch {
            Write-Log ("Could not read {0}: {1}" -f $filePath, $_.Exception.Message) 'WARN'
        }
    }
    return $maps
}

function Get-RecordedGiveawayInstalls {
    param([string]$UserData)
    $found = @()
    foreach ($profileName in @(Get-ChromeProfileDirectories $UserData)) {
        $profileDir = Join-Path $UserData $profileName
        Write-Log ("Scanning profile directory {0}" -f $profileName)
        foreach ($settings in @(Get-ExtensionSettingsMap $profileDir)) {
            foreach ($prop in $settings.PSObject.Properties) {
                $entry = $prop.Value
                $manifest = Get-NoteProperty $entry 'manifest'
                $name = [string](Get-NoteProperty $manifest 'name')
                $path = [string](Get-NoteProperty $entry 'path')
                $version = [string](Get-NoteProperty $manifest 'version')
                $location = Get-NoteProperty $entry 'location'
                $nameMatch = $name -eq $ExtensionName
                $pathMatch = $path -and ($path -like "*$ExtensionFolderName*")
                if (-not ($nameMatch -or $pathMatch)) { continue }
                Write-Log ("Found recorded extension profile={0} id={1} name={2} version={3} location={4} path={5}" -f $profileName, $prop.Name, $name, $version, $location, $path)
                $found += [pscustomobject]@{
                    Profile  = $profileName
                    Id       = $prop.Name
                    Name     = $name
                    Version  = $version
                    Path     = $path
                    Location = $location
                }
            }
        }
    }
    return $found
}

function Test-IsGiveawayManifest {
    param([string]$ManifestPath)
    if (-not (Test-Path -LiteralPath $ManifestPath)) { return $false }
    try {
        $manifest = Read-JsonFile $ManifestPath
        return ([string](Get-NoteProperty $manifest 'name') -eq $ExtensionName)
    } catch {
        return $false
    }
}

function Test-ProtectedUserFolder {
    param([string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path)) { return $true }
    $full = (Get-FullPathSafe $Path).TrimEnd('\')
    if ($full -match '^[A-Za-z]:$') { return $true }
    $protected = @(
        $env:USERPROFILE,
        (Join-Path $env:USERPROFILE 'Desktop'),
        (Join-Path $env:USERPROFILE 'Downloads'),
        (Join-Path $env:USERPROFILE 'Documents'),
        (Join-Path $env:USERPROFILE 'Pictures'),
        (Join-Path $env:USERPROFILE 'Videos'),
        (Join-Path $env:USERPROFILE 'Music'),
        (Join-Path $env:USERPROFILE 'OneDrive'),
        $env:LOCALAPPDATA,
        $env:APPDATA,
        ${env:ProgramFiles},
        ${env:ProgramFiles(x86)},
        $env:SystemRoot,
        (Join-Path $env:LOCALAPPDATA 'Google'),
        (Join-Path $env:LOCALAPPDATA 'Google\Chrome'),
        (Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data')
    )
    foreach ($item in $protected) {
        if ($item -and (Test-SamePath $full $item)) { return $true }
    }
    return $false
}

function Test-DedicatedGiveawayFolder {
    param([string]$Folder)
    if ([string]::IsNullOrWhiteSpace($Folder)) { return $false }
    if (-not (Test-Path -LiteralPath $Folder)) { return $false }
    $full = Get-FullPathSafe $Folder
    if (Test-ProtectedUserFolder $full) { return $false }
    if ((Split-Path -Leaf $full) -ne $ExtensionFolderName) { return $false }
    return (Test-IsGiveawayManifest (Join-Path $full 'manifest.json'))
}

function Get-CommonGiveawayFolders {
    $roots = @(
        $env:USERPROFILE,
        (Join-Path $env:USERPROFILE 'Downloads'),
        (Join-Path $env:USERPROFILE 'Documents'),
        (Join-Path $env:USERPROFILE 'Desktop'),
        $env:LOCALAPPDATA,
        (Join-Path $env:LOCALAPPDATA 'ZiggyGiveawayPicker'),
        (Join-Path $env:LOCALAPPDATA 'ZiggyGiveawayPicker-V2.0')
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }

    $hits = New-Object System.Collections.Generic.List[string]
    foreach ($root in $roots) {
        $direct = Join-Path $root $ExtensionFolderName
        if (Test-DedicatedGiveawayFolder $direct) {
            $hits.Add((Get-FullPathSafe $direct)) | Out-Null
        }
        Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue | ForEach-Object {
            $nested = Join-Path $_.FullName $ExtensionFolderName
            if (Test-DedicatedGiveawayFolder $nested) {
                $hits.Add((Get-FullPathSafe $nested)) | Out-Null
            }
        }
    }
    $unique = @($hits | Select-Object -Unique)
    foreach ($folder in $unique) { Write-Log ("Common-folder candidate: {0}" -f $folder) }
    if ($unique.Count -eq 0) { Write-Log 'No common-folder unpacked copy was found.' }
    return $unique
}

function Get-ScriptDirectory {
    if ($ScriptDir) { return $ScriptDir }
    if ($PSScriptRoot) { return $PSScriptRoot }
    if ($LauncherPath) { return (Split-Path -Parent $LauncherPath) }
    return (Get-Location).Path
}

function Test-PackagedExtensionFolder {
    param([string]$Folder)
    if ([string]::IsNullOrWhiteSpace($Folder)) { return $false }
    return (Test-IsGiveawayManifest (Join-Path $Folder 'manifest.json'))
}

function Find-PackagedExtensionFolder {
    $roots = New-Object System.Collections.Generic.List[string]
    foreach ($root in @(
        (Get-ScriptDirectory),
        (Get-Location).Path
    )) {
        if ($root -and -not $roots.Contains($root)) { $roots.Add((Get-FullPathSafe $root)) | Out-Null }
    }
    $scriptDirNow = Get-ScriptDirectory
    if ($scriptDirNow) {
        $parent = Split-Path -Parent $scriptDirNow
        if ($parent -and -not $roots.Contains($parent)) { $roots.Add((Get-FullPathSafe $parent)) | Out-Null }
    }
    foreach ($root in $roots) {
        $direct = Join-Path $root $ExtensionFolderName
        Write-Log ("Packaged extension candidate: {0} exists={1}" -f $direct, (Test-Path -LiteralPath $direct))
        if (Test-PackagedExtensionFolder $direct) { return (Get-FullPathSafe $direct) }
        $outer = Join-Path $root $PackageFolderName
        $nested = Join-Path $outer $ExtensionFolderName
        Write-Log ("Packaged extension candidate: {0} exists={1}" -f $nested, (Test-Path -LiteralPath $nested))
        if (Test-PackagedExtensionFolder $nested) { return (Get-FullPathSafe $nested) }
        if (Test-PackagedExtensionFolder $root) { return (Get-FullPathSafe $root) }
    }
    return $null
}

function Resolve-ZipPath {
    param([string]$Requested)
    if ($Requested) {
        $full = Get-FullPathSafe $Requested
        Write-Log ("ZipPath parameter: {0}" -f $full)
        if (-not (Test-Path -LiteralPath $full)) { throw "Zip not found: $full" }
        return $full
    }
    $candidates = @()
    $scriptDirNow = Get-ScriptDirectory
    if ($scriptDirNow) { $candidates += (Join-Path $scriptDirNow $ZipFileName) }
    if ($ScriptDir) { $candidates += (Join-Path $ScriptDir $ZipFileName) }
    if ($PSScriptRoot) { $candidates += (Join-Path $PSScriptRoot $ZipFileName) }
    $candidates += (Join-Path (Get-Location) $ZipFileName)
    if ($scriptDirNow) {
        $parent = Split-Path -Parent $scriptDirNow
        if ($parent) { $candidates += (Join-Path $parent $ZipFileName) }
    }
    $candidates += (Join-Path (Join-Path $env:USERPROFILE 'Downloads') $ZipFileName)
    $seen = @{}
    foreach ($candidate in $candidates) {
        if (-not $candidate) { continue }
        $full = Get-FullPathSafe $candidate
        if ($seen.ContainsKey($full)) { continue }
        $seen[$full] = $true
        Write-Log ("Zip candidate: {0} exists={1}" -f $full, (Test-Path -LiteralPath $full))
        if (Test-Path -LiteralPath $full) { return $full }
    }
    throw "Could not find $ExtensionFolderName next to this script, and could not find $ZipFileName next to this script or in Downloads. Drag the ziggy-giveaway-picker-V2.0 folder out of the zip and run the installer from that folder, or pass the zip path."
}

function Resolve-GiveawaySource {
    param([string]$RequestedZip)
    if ($RequestedZip) {
        return @{ Kind = 'zip'; Path = (Resolve-ZipPath $RequestedZip) }
    }
    $folder = Find-PackagedExtensionFolder
    if ($folder) {
        Write-Log ("Using packaged extension folder: {0}" -f $folder)
        return @{ Kind = 'folder'; Path = $folder }
    }
    return @{ Kind = 'zip'; Path = (Resolve-ZipPath $null) }
}

function Install-GiveawayFiles {
    param([string]$Source, [string]$DestinationRoot)
    Write-Log ("Copying V2.0 files from {0} to {1}" -f $Source, $DestinationRoot)
    if (Test-ProtectedUserFolder $DestinationRoot) {
        Write-Log ("Install parent is a protected user folder. Only the dedicated {0} child will be replaced: {1}" -f $ExtensionFolderName, $DestinationRoot)
    }
    New-Item -ItemType Directory -Path $DestinationRoot -Force | Out-Null
    $target = Join-Path $DestinationRoot $ExtensionFolderName
    if (Test-Path -LiteralPath $target) {
        if (-not (Test-DedicatedGiveawayFolder $target)) {
            throw ("Refusing to replace {0}; it is not the dedicated Giveaway Picker folder." -f $target)
        }
        try {
            Remove-Item -LiteralPath $target -Recurse -Force
        } catch {
            throw ("Could not replace extension folder {0} while Chrome is open: {1}" -f $target, $_.Exception.Message)
        }
    }
    Copy-Item -LiteralPath $Source -Destination $target -Recurse -Force
    $manifest = Read-JsonFile (Join-Path $target 'manifest.json')
    $version = [string](Get-NoteProperty $manifest 'version')
    $name = [string](Get-NoteProperty $manifest 'name')
    Write-Log ("Installed manifest name={0} version={1}" -f $name, $version)
    if ($name -ne $ExtensionName) { throw "Installed manifest name was '$name'." }
    if ($version -ne $ExpectedVersion) { throw "Installed manifest version was '$version', expected $ExpectedVersion." }
    $hosts = @(Get-NoteProperty $manifest 'host_permissions')
    Write-Log ('Installed host_permissions: ' + ($hosts -join ', '))
    if ($hosts -notcontains '<all_urls>') { throw 'Installed V2.0 manifest is missing <all_urls>.' }
    return (Get-FullPathSafe $target)
}

function Expand-GiveawayZip {
    param([string]$Zip, [string]$DestinationRoot)
    Write-Log ("Extracting {0} to {1}" -f $Zip, $DestinationRoot)
    $temp = Join-Path $env:TEMP ('ziggy-giveaway-v2-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $temp -Force | Out-Null
    try {
        Expand-Archive -LiteralPath $Zip -DestinationPath $temp -Force
        $source = $null
        $manifestDirect = Join-Path $temp (Join-Path $ExtensionFolderName 'manifest.json')
        $manifestPackaged = Join-Path $temp (Join-Path $PackageFolderName (Join-Path $ExtensionFolderName 'manifest.json'))
        if (Test-Path -LiteralPath $manifestDirect) {
            $source = Join-Path $temp $ExtensionFolderName
        } elseif (Test-IsGiveawayManifest $manifestPackaged) {
            $source = Join-Path $temp (Join-Path $PackageFolderName $ExtensionFolderName)
        } else {
            $nested = Get-ChildItem -LiteralPath $temp -Recurse -Filter 'manifest.json' -ErrorAction SilentlyContinue |
                Where-Object { Test-IsGiveawayManifest $_.FullName } |
                Select-Object -First 1
            if ($nested) { $source = $nested.Directory.FullName }
        }
        if (-not $source) { throw "The zip did not contain $ExtensionFolderName with a Ziggy's Giveaway Picker manifest." }
        return (Install-GiveawayFiles -Source $source -DestinationRoot $DestinationRoot)
    } finally {
        if (Test-Path -LiteralPath $temp) {
            Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

function Remove-OldGiveawayFolder {
    param([string]$Folder, [string]$KeepFolder)
    if ([string]::IsNullOrWhiteSpace($Folder)) { return }
    if (-not (Test-Path -LiteralPath $Folder)) {
        Write-Log ("Old folder already gone: {0}" -f $Folder)
        return
    }
    if (Test-SamePath $Folder $KeepFolder) {
        Write-Log ("Keeping new V2.0 folder: {0}" -f $Folder)
        return
    }
    if ($script:PackageSourceFolder -and (Test-SamePath $Folder $script:PackageSourceFolder)) {
        Write-Log ("Keeping packaged source folder: {0}" -f $Folder)
        return
    }
    $scriptDirNow = Get-ScriptDirectory
    if ($scriptDirNow) {
        $scriptRoot = (Get-FullPathSafe $scriptDirNow).TrimEnd('\') + '\'
        $candidate = (Get-FullPathSafe $Folder).TrimEnd('\') + '\'
        if ($candidate.StartsWith($scriptRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
            Write-Log ("Keeping packaged folder next to this script: {0}" -f $Folder)
            return
        }
    }
    $full = Get-FullPathSafe $Folder
    $profileRoot = Get-FullPathSafe (Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data')
    if ($full.StartsWith($profileRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
        Write-Log ("Leaving Chrome profile folder in place: {0}" -f $full)
        return
    }
    if (Test-ProtectedUserFolder $full) {
        Write-Log ("Not deleting protected user folder: {0}" -f $full)
        return
    }
    if (-not (Test-DedicatedGiveawayFolder $full)) {
        Write-Log ("Not deleting {0}; only the dedicated {1} folder is replaced." -f $full, $ExtensionFolderName)
        return
    }
    try {
        Write-Log ("Removing old unpacked folder: {0}" -f $full)
        Remove-Item -LiteralPath $full -Recurse -Force
    } catch {
        Write-Log ("Could not delete old folder {0}: {1}" -f $full, $_.Exception.Message) 'WARN'
    }
}

function Initialize-UiAutomation {
    Write-Log 'Loading Windows UI Automation assemblies.'
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    Add-Type -AssemblyName System.Windows.Forms
    # Win32 folder-picker controls need the client-side providers. PowerShell
    # does not always register them on its own. The first Register call can
    # throw even when the second call succeeds.
    try {
        $providers = [System.Reflection.Assembly]::LoadWithPartialName('UIAutomationClientsideProviders')
        if ($null -eq $providers) { throw 'UIAutomationClientsideProviders did not load.' }
        try {
            [System.Windows.Automation.ClientSettings]::RegisterClientSideProviderAssembly($providers.GetName())
        } catch {
            [System.Windows.Automation.ClientSettings]::RegisterClientSideProviderAssembly($providers.GetName())
        }
        Write-Log 'Registered UIAutomationClientsideProviders.'
    } catch {
        Write-Log ('Could not register UIAutomationClientsideProviders: ' + $_.Exception.Message) 'WARN'
    }
    $uiSource = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Automation;
using System.Windows.Forms;

public static class GiveawayChromeUi
{
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr hWnd, EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("oleacc.dll")] public static extern int AccessibleObjectFromWindow(IntPtr hwnd, uint dwObjectID, ref Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object ppvObject);

    public static readonly Guid IID_IAccessible = new Guid("618736E0-3C3D-11CF-810C-00AA00389B71");

    public static string WindowTitle(IntPtr hWnd)
    {
        StringBuilder sb = new StringBuilder(512);
        GetWindowText(hWnd, sb, sb.Capacity);
        return sb.ToString();
    }

    public static string WindowClass(IntPtr hWnd)
    {
        StringBuilder sb = new StringBuilder(256);
        GetClassName(hWnd, sb, sb.Capacity);
        return sb.ToString();
    }

    public static List<IntPtr> TopWindows()
    {
        List<IntPtr> list = new List<IntPtr>();
        EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
        {
            if (IsWindowVisible(hWnd)) list.Add(hWnd);
            return true;
        }, IntPtr.Zero);
        return list;
    }

    public static void ActivateChromeAccessibility(IntPtr chromeHwnd)
    {
        try
        {
            object accessible;
            Guid iid = IID_IAccessible;
            AccessibleObjectFromWindow(chromeHwnd, 0xFFFFFFFC, ref iid, out accessible);
        }
        catch { }

        EnumChildWindows(chromeHwnd, delegate(IntPtr child, IntPtr lParam)
        {
            try
            {
                object accessible;
                Guid iid = IID_IAccessible;
                AccessibleObjectFromWindow(child, 0xFFFFFFFC, ref iid, out accessible);
            }
            catch { }
            return true;
        }, IntPtr.Zero);
    }

    public static void FocusWindow(IntPtr hWnd)
    {
        if (hWnd == IntPtr.Zero) return;
        if (IsIconic(hWnd)) ShowWindow(hWnd, 9);
        SetForegroundWindow(hWnd);
    }

    public static AutomationElement FromHandle(IntPtr hWnd)
    {
        if (hWnd == IntPtr.Zero) return null;
        try { return AutomationElement.FromHandle(hWnd); }
        catch { return null; }
    }

    public static List<AutomationElement> Descendants(AutomationElement root)
    {
        List<AutomationElement> list = new List<AutomationElement>();
        if (root == null) return list;
        try
        {
            AutomationElementCollection found = root.FindAll(TreeScope.Descendants, Condition.TrueCondition);
            foreach (AutomationElement item in found) list.Add(item);
        }
        catch { }
        return list;
    }

    public static string SafeName(AutomationElement element)
    {
        try { return element.Current.Name ?? ""; }
        catch { return ""; }
    }

    public static string SafeId(AutomationElement element)
    {
        try { return element.Current.AutomationId ?? ""; }
        catch { return ""; }
    }

    public static string SafeTypeName(AutomationElement element)
    {
        try
        {
            ControlType type = element.Current.ControlType;
            return type == null ? "" : type.ProgrammaticName;
        }
        catch { return ""; }
    }

    public static ControlType SafeType(AutomationElement element)
    {
        try { return element.Current.ControlType; }
        catch { return null; }
    }

    public static bool Invoke(AutomationElement element)
    {
        if (element == null) return false;
        try
        {
            object pattern;
            if (element.TryGetCurrentPattern(InvokePattern.Pattern, out pattern))
            {
                ((InvokePattern)pattern).Invoke();
                return true;
            }
            if (element.TryGetCurrentPattern(TogglePattern.Pattern, out pattern))
            {
                ((TogglePattern)pattern).Toggle();
                return true;
            }
        }
        catch { }
        return false;
    }

    public static bool SetValue(AutomationElement element, string value)
    {
        if (element == null) return false;
        try
        {
            object pattern;
            if (element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern))
            {
                ValuePattern valuePattern = (ValuePattern)pattern;
                if (!valuePattern.Current.IsReadOnly)
                {
                    valuePattern.SetValue(value);
                    return true;
                }
            }
        }
        catch { }
        return false;
    }

    public static ToggleState? GetToggle(AutomationElement element)
    {
        if (element == null) return null;
        try
        {
            object pattern;
            if (element.TryGetCurrentPattern(TogglePattern.Pattern, out pattern))
            {
                return ((TogglePattern)pattern).Current.ToggleState;
            }
        }
        catch { }
        return null;
    }

    public static AutomationElement FindByNameContains(AutomationElement root, string text)
    {
        if (root == null || string.IsNullOrEmpty(text)) return null;
        foreach (AutomationElement item in Descendants(root))
        {
            if (SafeName(item).IndexOf(text, StringComparison.OrdinalIgnoreCase) >= 0) return item;
        }
        return null;
    }

    public static AutomationElement FindButton(AutomationElement root, string[] names)
    {
        if (root == null) return null;
        foreach (AutomationElement item in Descendants(root))
        {
            ControlType type = SafeType(item);
            if (type != ControlType.Button && type != ControlType.SplitButton) continue;
            string name = SafeName(item);
            foreach (string want in names)
            {
                if (string.Equals(name, want, StringComparison.OrdinalIgnoreCase)) return item;
            }
        }
        return null;
    }

    public static bool TreeContains(AutomationElement root, string text)
    {
        if (root == null || string.IsNullOrEmpty(text)) return false;
        if (SafeName(root).IndexOf(text, StringComparison.OrdinalIgnoreCase) >= 0) return true;
        foreach (AutomationElement item in Descendants(root))
        {
            if (SafeName(item).IndexOf(text, StringComparison.OrdinalIgnoreCase) >= 0) return true;
        }
        return false;
    }

    public static AutomationElement AncestorWithButton(AutomationElement start, string buttonName, string mustContain)
    {
        AutomationElement current = start;
        TreeWalker walker = TreeWalker.ControlViewWalker;
        for (int i = 0; i < 12 && current != null; i++)
        {
            bool hasText = string.IsNullOrEmpty(mustContain) || TreeContains(current, mustContain);
            if (hasText)
            {
                AutomationElement button = FindButton(current, new string[] { buttonName });
                if (button != null) return button;
            }
            try { current = walker.GetParent(current); }
            catch { break; }
        }
        return null;
    }

    public static IntPtr FindWindowByTitlePart(string part)
    {
        foreach (IntPtr hWnd in TopWindows())
        {
            if (WindowTitle(hWnd).IndexOf(part, StringComparison.OrdinalIgnoreCase) >= 0) return hWnd;
        }
        return IntPtr.Zero;
    }

    public static IntPtr FindChromeWindow()
    {
        IntPtr best = IntPtr.Zero;
        foreach (IntPtr hWnd in ChromeBrowserWindows())
        {
            best = hWnd;
            if (WindowTitle(hWnd).IndexOf("Extensions", StringComparison.OrdinalIgnoreCase) >= 0) return hWnd;
        }
        return best;
    }

    public static IntPtr FindExistingChromeWindow()
    {
        IntPtr foreground = GetForegroundWindow();
        if (IsChromeBrowserWindow(foreground)) return foreground;
        List<IntPtr> windows = ChromeBrowserWindows();
        if (windows.Count == 0) return IntPtr.Zero;
        return windows[0];
    }

    public static bool IsChromeBrowserWindow(IntPtr hWnd)
    {
        if (hWnd == IntPtr.Zero) return false;
        if (WindowClass(hWnd) != "Chrome_WidgetWin_1") return false;
        string title = WindowTitle(hWnd);
        if (string.IsNullOrWhiteSpace(title)) return false;
        if (string.Equals(title, "Restore pages?", StringComparison.OrdinalIgnoreCase)) return false;
        if (title.IndexOf("Google Chrome", StringComparison.OrdinalIgnoreCase) >= 0) return true;
        if (title.IndexOf("Extensions", StringComparison.OrdinalIgnoreCase) >= 0) return true;
        return false;
    }

    public static List<IntPtr> ChromeBrowserWindows()
    {
        List<IntPtr> list = new List<IntPtr>();
        foreach (IntPtr hWnd in TopWindows())
        {
            if (IsChromeBrowserWindow(hWnd)) list.Add(hWnd);
        }
        return list;
    }

    public static bool HasTabByName(AutomationElement root, string name)
    {
        if (root == null || string.IsNullOrEmpty(name)) return false;
        foreach (AutomationElement item in Descendants(root))
        {
            if (SafeType(item) != ControlType.TabItem) continue;
            if (SafeName(item).IndexOf(name, StringComparison.OrdinalIgnoreCase) >= 0) return true;
        }
        return false;
    }

    public static bool SelectTabByName(AutomationElement root, string name)
    {
        if (root == null || string.IsNullOrEmpty(name)) return false;
        foreach (AutomationElement item in Descendants(root))
        {
            if (SafeType(item) != ControlType.TabItem) continue;
            if (SafeName(item).IndexOf(name, StringComparison.OrdinalIgnoreCase) < 0) continue;
            try
            {
                object pattern;
                if (item.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pattern))
                {
                    ((SelectionItemPattern)pattern).Select();
                    return true;
                }
            }
            catch { }
            if (Invoke(item)) return true;
        }
        return false;
    }

    public static string[] DescribeWindows()
    {
        List<string> lines = new List<string>();
        int other = 0;
        foreach (IntPtr hWnd in TopWindows())
        {
            string cls = WindowClass(hWnd);
            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            if (cls != "Chrome_WidgetWin_1") { other++; continue; }
            string title = WindowTitle(hWnd);
            bool extensions = !string.IsNullOrEmpty(title) && title.IndexOf("Extensions", StringComparison.OrdinalIgnoreCase) >= 0;
            lines.Add(cls + " | pid=" + pid + (extensions ? " | Extensions" : " | Chrome"));
        }
        if (other > 0) lines.Add("other-visible-windows=" + other);
        return lines.ToArray();
    }

    static bool InstallerControlName(string name)
    {
        if (string.IsNullOrWhiteSpace(name)) return false;
        string[] keep = {
            "Developer mode", "Load unpacked", "Ziggy's Giveaway Picker", "2.0.0",
            "Extensions", "Select Folder", "Select", "OK", "Cancel", "Remove",
            "Add extension", "Accept permissions", "Allow", "Allow on all websites"
        };
        foreach (string item in keep)
        {
            if (name.IndexOf(item, StringComparison.OrdinalIgnoreCase) >= 0) return true;
        }
        return false;
    }

    public static string[] DescribeControls(AutomationElement root, int limit)
    {
        List<string> lines = new List<string>();
        if (root == null) return lines.ToArray();
        lines.Add("ROOT | " + SafeTypeName(root));
        int count = 0;
        foreach (AutomationElement item in Descendants(root))
        {
            string name = SafeName(item);
            string id = SafeId(item);
            if (!InstallerControlName(name) && id != "enableToggle" && id != "searchInput" && id != "name") continue;
            if (id == "name" && !InstallerControlName(name)) continue;
            lines.Add(SafeTypeName(item) + " | id=" + id + (InstallerControlName(name) ? " | " + name : ""));
            count++;
            if (count >= limit) break;
        }
        return lines.ToArray();
    }

    public static AutomationElement FindToggleForExtension(AutomationElement root, string extensionName)
    {
        if (root == null || string.IsNullOrEmpty(extensionName)) return null;
        bool seen = false;
        foreach (AutomationElement item in Descendants(root))
        {
            string id = SafeId(item);
            string name = SafeName(item);
            if (id == "name" && string.Equals(name, extensionName, StringComparison.OrdinalIgnoreCase))
            {
                seen = true;
                continue;
            }
            if (seen && id == "name") return null;
            if (seen && id == "enableToggle") return item;
        }
        return null;
    }

    public static void SendKeysToForeground(string keys)
    {
        SendKeys.SendWait(keys);
    }
}
'@
    # PowerShell 5.1 Add-Type compiles against these assemblies only.
    # LegacyIAccessiblePattern lives in UIAutomationClientsideProviders and
    # must not be named in this C# or the compile fails before Chrome is touched.
    Add-Type -TypeDefinition $uiSource -ReferencedAssemblies @(
        'UIAutomationClient',
        'UIAutomationTypes',
        'System.Windows.Forms',
        'WindowsBase'
    )
    Write-Log 'UI Automation helper loaded.'
}

function Write-WindowSnapshot {
    param([string]$Reason)
    Write-Log ("Window snapshot: {0}" -f $Reason)
    try {
        foreach ($line in [GiveawayChromeUi]::DescribeWindows()) {
            Write-Log ("  WINDOW {0}" -f $line)
        }
    } catch {
        Write-Log ('Window snapshot failed: ' + $_.Exception.Message) 'WARN'
    }
}

function Write-ControlSnapshot {
    param($Root, [string]$Reason)
    Write-Log ("Control snapshot: {0}" -f $Reason)
    if ($null -eq $Root) {
        Write-Log '  No automation root.'
        return
    }
    try {
        $lines = [GiveawayChromeUi]::DescribeControls($Root, 120)
        Write-Log ("  Named controls logged: {0}" -f $lines.Count)
        foreach ($line in $lines) { Write-Log ("  CTRL {0}" -f $line) }
        foreach ($probe in @('Developer mode', 'Load unpacked', $ExtensionName, '2.0.0', 'Extensions')) {
            $seen = [GiveawayChromeUi]::TreeContains($Root, $probe)
            Write-Log ("  Probe '{0}' visible={1}" -f $probe, $seen)
        }
    } catch {
        Write-Log ('Control snapshot failed: ' + $_.Exception.Message) 'WARN'
    }
}

function Wait-Until {
    param([scriptblock]$Condition, [int]$TimeoutSeconds = 20, [int]$PollMilliseconds = 400)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        $result = & $Condition
        if ($result) { return $result }
        Start-Sleep -Milliseconds $PollMilliseconds
    }
    return $null
}


function Test-ExtensionsPageReady {
    param($Root)
    if ($null -eq $Root) { return $false }
    return (
        [GiveawayChromeUi]::TreeContains($Root, 'Developer mode') -or
        [GiveawayChromeUi]::TreeContains($Root, 'Load unpacked')
    )
}

function Find-OpenExtensionsPage {
    param([switch]$SwitchToTab)
    foreach ($hwnd in [GiveawayChromeUi]::ChromeBrowserWindows()) {
        $title = [GiveawayChromeUi]::WindowTitle($hwnd)
        $titleIsExtensions = ($title.IndexOf('Extensions', [System.StringComparison]::OrdinalIgnoreCase) -ge 0)
        if (-not $titleIsExtensions -and -not $SwitchToTab) { continue }
        [GiveawayChromeUi]::ActivateChromeAccessibility($hwnd)
        $root = [GiveawayChromeUi]::FromHandle($hwnd)
        if ($null -eq $root) { continue }
        $hasTab = $false
        if (-not $titleIsExtensions) {
            $hasTab = [GiveawayChromeUi]::HasTabByName($root, 'Extensions')
            if (-not $hasTab) { continue }
        }
        if ($SwitchToTab -and ($hasTab -or $titleIsExtensions) -and -not (Test-ExtensionsPageReady $root)) {
            Write-Log ("Switching to an existing Extensions tab in window '{0}'." -f $title)
            [GiveawayChromeUi]::FocusWindow($hwnd)
            if ($hasTab) { [void][GiveawayChromeUi]::SelectTabByName($root, 'Extensions') }
            Start-Sleep -Milliseconds 400
            [GiveawayChromeUi]::ActivateChromeAccessibility($hwnd)
            $root = [GiveawayChromeUi]::FromHandle($hwnd)
        }
        if (Test-ExtensionsPageReady $root) {
            [GiveawayChromeUi]::FocusWindow($hwnd)
            return $root
        }
    }
    return $null
}

function Find-ReadyExtensionsWindow {
    foreach ($hwnd in [GiveawayChromeUi]::ChromeBrowserWindows()) {
        $title = [GiveawayChromeUi]::WindowTitle($hwnd)
        if ($title.IndexOf('Extensions', [System.StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
        [GiveawayChromeUi]::ActivateChromeAccessibility($hwnd)
        $root = [GiveawayChromeUi]::FromHandle($hwnd)
        if (Test-ExtensionsPageReady $root) {
            [GiveawayChromeUi]::FocusWindow($hwnd)
            return $root
        }
    }
    return $null
}

function Wait-ForChromeWindow {
    param([int]$TimeoutSeconds = 20)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $nextLog = Get-Date
    while ((Get-Date) -lt $deadline) {
        if ((Get-Date) -ge $nextLog) {
            $left = [Math]::Max(0, [int]($deadline - (Get-Date)).TotalSeconds)
            Write-Log ("Still waiting for a Chrome window to appear. {0}s left." -f $left)
            $nextLog = (Get-Date).AddSeconds(2)
        }
        $hwnd = [GiveawayChromeUi]::FindExistingChromeWindow()
        if ($hwnd -ne [IntPtr]::Zero) { return $hwnd }
        Start-Sleep -Milliseconds 400
    }
    Write-Log ("Timed out after {0}s waiting for a Chrome window." -f $TimeoutSeconds) 'WARN'
    return [IntPtr]::Zero
}

function Wait-ForExtensionsPage {
    param([int]$TimeoutSeconds = 25)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $nextLog = Get-Date
    while ((Get-Date) -lt $deadline) {
        if ((Get-Date) -ge $nextLog) {
            $left = [Math]::Max(0, [int]($deadline - (Get-Date)).TotalSeconds)
            Write-Log ("Still waiting for chrome://extensions. Developer mode or Load unpacked is not visible yet. {0}s left." -f $left)
            $nextLog = (Get-Date).AddSeconds(2)
        }
        $ready = Find-ReadyExtensionsWindow
        if ($ready) { return $ready }
        Start-Sleep -Milliseconds 400
    }
    Write-Log ("Timed out after {0}s waiting for chrome://extensions." -f $TimeoutSeconds) 'WARN'
    return $null
}

function Find-AddressBar {
    param($Root)
    if ($null -eq $Root) { return $null }
    foreach ($item in [GiveawayChromeUi]::Descendants($Root)) {
        $name = [GiveawayChromeUi]::SafeName($item)
        $id = [GiveawayChromeUi]::SafeId($item)
        if ($id -eq 'view_1012') { return $item }
        if ($name -eq 'Address and search bar') { return $item }
    }
    return $null
}

function Open-ExtensionsFromAddressBar {
    param([IntPtr]$Hwnd)
    if ($Hwnd -eq [IntPtr]::Zero) { throw 'No existing Chrome window was found to open chrome://extensions.' }
    Write-Log ("Opening chrome://extensions once in the existing window '{0}'." -f [GiveawayChromeUi]::WindowTitle($Hwnd))
    [GiveawayChromeUi]::ActivateChromeAccessibility($Hwnd)
    [GiveawayChromeUi]::FocusWindow($Hwnd)
    Start-Sleep -Milliseconds 300
    $root = [GiveawayChromeUi]::FromHandle($Hwnd)
    $bar = Find-AddressBar $root
    $typed = $false
    if ($bar -and [GiveawayChromeUi]::SetValue($bar, 'chrome://extensions')) {
        $typed = $true
        Write-Log 'Set the address bar to chrome://extensions.'
    }
    if (-not $typed) {
        [GiveawayChromeUi]::SendKeysToForeground('^l')
        Start-Sleep -Milliseconds 200
        [GiveawayChromeUi]::SendKeysToForeground('chrome://extensions')
        Write-Log 'Typed chrome://extensions into the address bar.'
    }
    Start-Sleep -Milliseconds 200
    [GiveawayChromeUi]::SendKeysToForeground('{ENTER}')
}

function Start-ChromeExtensionsUrl {
    param(
        [string]$ChromePath,
        [string]$ProfileDirectory
    )
    $chromeArgs = @(
        '--force-renderer-accessibility',
        "--profile-directory=$ProfileDirectory",
        '--no-first-run',
        'chrome://extensions'
    )
    Write-Log ("Starting Chrome with: {0}" -f ($chromeArgs -join ' '))
    Start-Process -FilePath $ChromePath -ArgumentList $chromeArgs | Out-Null
}

function Get-ChromeAutomationRoot {
    $ready = Find-ReadyExtensionsWindow
    if ($ready) { return $ready }
    $ready = Find-OpenExtensionsPage -SwitchToTab
    if ($ready) { return $ready }
    $hwnd = [GiveawayChromeUi]::FindChromeWindow()
    if ($hwnd -eq [IntPtr]::Zero) { return $null }
    [GiveawayChromeUi]::ActivateChromeAccessibility($hwnd)
    [GiveawayChromeUi]::FocusWindow($hwnd)
    Start-Sleep -Milliseconds 250
    return [GiveawayChromeUi]::FromHandle($hwnd)
}

function Open-ChromeExtensionsPage {
    param([string]$ChromePath, [string]$ProfileDirectory)
    $chromeProcs = @(Get-Process -Name 'chrome' -ErrorAction SilentlyContinue)
    $chromeWindows = [GiveawayChromeUi]::ChromeBrowserWindows()
    Write-Log ("Chrome process count before open: {0}" -f $chromeProcs.Count)
    Write-Log ("Visible Chrome window count before open: {0}" -f $chromeWindows.Count)
    Write-Log 'Chrome will stay open. This script does not close or kill Chrome.'

    $root = $null
    if ($chromeWindows.Count -gt 0) {
        $root = Find-OpenExtensionsPage -SwitchToTab
    }
    if ($root) {
        Write-Log 'chrome://extensions was already open. Switched to that tab.'
        return $root
    }
    Write-Log 'chrome://extensions was not already open. The script will open it once.'

    $startedChrome = $false
    $hwnd = [IntPtr]::Zero
    if ($chromeWindows.Count -gt 0) {
        $hwnd = [GiveawayChromeUi]::FindExistingChromeWindow()
        if ($hwnd -eq [IntPtr]::Zero) {
            Start-Sleep -Seconds 1
            $hwnd = [GiveawayChromeUi]::FindExistingChromeWindow()
        }
    }

    if ($hwnd -eq [IntPtr]::Zero) {
        if ($chromeWindows.Count -gt 0) {
            Write-Log 'The Chrome window disappeared before chrome://extensions could be opened. Starting Chrome once so a window opens.'
        } elseif ($chromeProcs.Count -gt 0) {
            Write-Log ("Chrome processes are running, but no Chrome window is open. Starting Chrome once so a window opens for profile {0}." -f $ProfileDirectory)
        } else {
            Write-Log ("Chrome is not running. Starting it once on profile {0}." -f $ProfileDirectory)
        }
        Start-ChromeExtensionsUrl -ChromePath $ChromePath -ProfileDirectory $ProfileDirectory
        $startedChrome = $true
        Write-Log 'Waiting for a Chrome window to appear.'
        $hwnd = Wait-ForChromeWindow -TimeoutSeconds 20
        if ($hwnd -eq [IntPtr]::Zero) {
            Write-WindowSnapshot 'Chrome window did not appear'
            throw 'Chrome did not open a window. chrome://extensions could not be opened.'
        }
        Write-Log ("A Chrome window appeared: '{0}'." -f [GiveawayChromeUi]::WindowTitle($hwnd))
    }

    $root = Find-OpenExtensionsPage -SwitchToTab
    if ($root) {
        Write-Log 'chrome://extensions was already open. Switched to that tab.'
        return $root
    }

    if ($startedChrome) {
        Write-Log 'Developer mode and Load unpacked are not visible after Chrome opened. Chrome may have restored earlier tabs. Opening chrome://extensions once in that existing window.'
    } else {
        Write-Log ("A Chrome window is open. Opening chrome://extensions once in an existing window on profile {0}." -f $ProfileDirectory)
    }
    Open-ExtensionsFromAddressBar -Hwnd $hwnd

    Write-Log 'Waiting until Developer mode or Load unpacked is visible.'
    $root = Wait-ForExtensionsPage -TimeoutSeconds 25
    if ($root) {
        Write-ControlSnapshot -Root $root -Reason 'after opening chrome://extensions'
        return $root
    }

    Write-Log 'chrome://extensions did not become visible after the wait. Developer mode and Load unpacked were not found.' 'ERROR'
    Write-ControlSnapshot -Root (Find-ReadyExtensionsWindow) -Reason 'after opening chrome://extensions'
    Write-WindowSnapshot 'extensions page not visible'
    throw 'chrome://extensions did not become visible. Developer mode and Load unpacked were not found.'
}

function Find-ConfirmButton {
    param($Root, [string[]]$ButtonNames, [string[]]$RequiredText)
    if ($null -eq $Root) { return $null }
    $hasRequired = $false
    foreach ($text in $RequiredText) {
        if ([GiveawayChromeUi]::TreeContains($Root, $text)) { $hasRequired = $true; break }
    }
    if (-not $hasRequired) { return $null }
    foreach ($name in $ButtonNames) {
        foreach ($item in [GiveawayChromeUi]::Descendants($Root)) {
            $type = [GiveawayChromeUi]::SafeType($item)
            if ($type -ne [System.Windows.Automation.ControlType]::Button -and
                $type -ne [System.Windows.Automation.ControlType]::SplitButton) { continue }
            $buttonName = [GiveawayChromeUi]::SafeName($item)
            if (-not [string]::Equals($buttonName, $name, [System.StringComparison]::OrdinalIgnoreCase)) { continue }
            $cancel = [GiveawayChromeUi]::AncestorWithButton($item, 'Cancel', $null)
            if ($cancel) { return $item }
        }
    }
    foreach ($name in $ButtonNames) {
        if ([string]::Equals($name, 'Remove', [System.StringComparison]::OrdinalIgnoreCase) -or
            [string]::Equals($name, 'Uninstall', [System.StringComparison]::OrdinalIgnoreCase)) {
            return $null
        }
    }
    return [GiveawayChromeUi]::FindButton($Root, $ButtonNames)
}

function Confirm-IfDialog {
    param([string[]]$ButtonNames, [string[]]$RequiredText)
    Write-Log ('Looking for confirmation buttons: ' + ($ButtonNames -join ', ') + ' required text: ' + ($RequiredText -join ' | '))
    $roots = New-Object System.Collections.Generic.List[object]
    $chrome = Get-ChromeAutomationRoot
    if ($chrome) { $roots.Add($chrome) | Out-Null }
    foreach ($hwnd in [GiveawayChromeUi]::TopWindows()) {
        $root = [GiveawayChromeUi]::FromHandle($hwnd)
        if ($root) { $roots.Add($root) | Out-Null }
    }
    foreach ($root in $roots) {
        $button = Find-ConfirmButton -Root $root -ButtonNames $ButtonNames -RequiredText $RequiredText
        if ($button) {
            Write-Log ('Clicking confirmation control: ' + [GiveawayChromeUi]::SafeName($button))
            if ([GiveawayChromeUi]::Invoke($button)) {
                Start-Sleep -Milliseconds 500
                return $true
            }
            Write-Log 'Confirmation control was found but could not be clicked.' 'WARN'
        }
    }
    return $false
}

function Enable-DeveloperMode {
    Write-LogSection 'Developer mode'
    $root = Get-ChromeAutomationRoot
    Write-ControlSnapshot -Root $root -Reason 'before Developer mode'
    if (-not $root) { throw 'Chrome window was lost before Developer mode.' }
    if ([GiveawayChromeUi]::FindButton($root, @('Load unpacked'))) {
        Write-Log 'Developer mode is already on because Load unpacked is visible.'
        return
    }
    $toggle = $null
    foreach ($item in [GiveawayChromeUi]::Descendants($root)) {
        $name = [GiveawayChromeUi]::SafeName($item)
        if ($name.IndexOf('Developer mode', [System.StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
        Write-Log ('Developer mode candidate: ' + [GiveawayChromeUi]::SafeTypeName($item) + ' | ' + $name)
        if ($null -ne [GiveawayChromeUi]::GetToggle($item)) { $toggle = $item; break }
        $type = [GiveawayChromeUi]::SafeType($item)
        if ($type -eq [System.Windows.Automation.ControlType]::Button -or
            $type -eq [System.Windows.Automation.ControlType]::CheckBox) {
            $toggle = $item
            break
        }
    }
    if (-not $toggle) { $toggle = [GiveawayChromeUi]::FindByNameContains($root, 'Developer mode') }
    if (-not $toggle) {
        Write-ControlSnapshot -Root $root -Reason 'Developer mode not found'
        throw 'Could not find the Developer mode control.'
    }
    $state = [GiveawayChromeUi]::GetToggle($toggle)
    Write-Log ('Developer mode toggle state: ' + $state)
    if ($state -eq [System.Windows.Automation.ToggleState]::On) {
        Write-Log 'Developer mode toggle is already On.'
    } else {
        Write-Log 'Turning on Developer mode.'
        if (-not [GiveawayChromeUi]::Invoke($toggle)) { throw 'Could not turn on Developer mode.' }
        Start-Sleep -Seconds 1
        [void](Confirm-IfDialog -ButtonNames @('Turn on', 'Enable', 'OK', 'Continue') -RequiredText @('developer mode', 'Developer mode'))
    }
    $ready = Wait-Until -TimeoutSeconds 10 -Condition {
        $fresh = Get-ChromeAutomationRoot
        if ($fresh -and [GiveawayChromeUi]::FindButton($fresh, @('Load unpacked'))) { return $true }
        return $false
    }
    $root = Get-ChromeAutomationRoot
    Write-ControlSnapshot -Root $root -Reason 'after Developer mode'
    if (-not $ready) { throw 'Developer mode did not reveal Load unpacked.' }
}

function Remove-OldGiveawayFromChrome {
    Write-LogSection 'Remove old extension'
    for ($attempt = 1; $attempt -le 8; $attempt++) {
        $root = Get-ChromeAutomationRoot
        Write-ControlSnapshot -Root $root -Reason ("remove attempt {0}" -f $attempt)
        if (-not $root) { throw 'Chrome window was lost while removing the old extension.' }
        if (-not [GiveawayChromeUi]::TreeContains($root, $ExtensionName)) {
            if ($attempt -eq 1) {
                Write-Log 'No loaded Ziggy''s Giveaway Picker card was visible. Continuing with V2.0.'
            } else {
                Write-Log 'Old Ziggy''s Giveaway Picker cards are gone.'
            }
            return
        }
        Write-Log ("Removing a loaded copy of {0}." -f $ExtensionName)
        $nameNode = [GiveawayChromeUi]::FindByNameContains($root, $ExtensionName)
        $remove = $null
        if ($nameNode) {
            Write-Log ('Name node: ' + [GiveawayChromeUi]::SafeTypeName($nameNode) + ' | ' + [GiveawayChromeUi]::SafeName($nameNode))
            $remove = [GiveawayChromeUi]::AncestorWithButton($nameNode, 'Remove', $ExtensionName)
        }
        if (-not $remove) { $remove = [GiveawayChromeUi]::FindButton($root, @("Remove $ExtensionName", 'Remove extension')) }
        if (-not $remove) { throw "Found $ExtensionName, but could not find its Remove button." }
        Write-Log ('Clicking Remove: ' + [GiveawayChromeUi]::SafeName($remove))
        if (-not [GiveawayChromeUi]::Invoke($remove)) { throw 'Could not click Remove.' }
        Start-Sleep -Milliseconds 700
        $confirmed = Wait-Until -TimeoutSeconds 8 -Condition {
            $did = Confirm-IfDialog -ButtonNames @('Remove', 'Uninstall') -RequiredText @(
                "Remove $ExtensionName",
                "Remove `"$ExtensionName`""
            )
            if ($did) { return $true }
            $fresh = Get-ChromeAutomationRoot
            if ($fresh -and -not [GiveawayChromeUi]::TreeContains($fresh, $ExtensionName)) { return $true }
            return $false
        }
        if (-not $confirmed) {
            $chromeRoot = Get-ChromeAutomationRoot
            Write-ControlSnapshot -Root $chromeRoot -Reason 'remove confirmation not clicked'
            if ($chromeRoot -and [GiveawayChromeUi]::TreeContains($chromeRoot, "Remove $ExtensionName")) {
                Write-Log 'Sending Enter to confirm removal.'
                [GiveawayChromeUi]::FocusWindow([GiveawayChromeUi]::FindChromeWindow())
                [GiveawayChromeUi]::SendKeysToForeground('{ENTER}')
                Start-Sleep -Milliseconds 700
                $fresh = Get-ChromeAutomationRoot
                if ($fresh -and -not [GiveawayChromeUi]::TreeContains($fresh, $ExtensionName)) { $confirmed = $true }
            }
        }
        if (-not $confirmed) { throw 'Could not confirm removal of the old extension.' }
        Start-Sleep -Seconds 1
    }
    $root = Get-ChromeAutomationRoot
    if ($root -and [GiveawayChromeUi]::TreeContains($root, $ExtensionName)) {
        throw "Could not remove every loaded copy of $ExtensionName."
    }
}

function Select-ExtensionFolder {
    param([string]$Folder)
    Write-LogSection 'Folder picker'
    Write-Log ("Choosing folder {0}" -f $Folder)
    $dialogHwnd = Wait-Until -TimeoutSeconds 15 -Condition {
        foreach ($part in @('Select the extension directory', 'Select Folder', 'Browse For Folder')) {
            $hwnd = [GiveawayChromeUi]::FindWindowByTitlePart($part)
            if ($hwnd -ne [IntPtr]::Zero) { return $hwnd }
        }
        foreach ($hwnd in [GiveawayChromeUi]::TopWindows()) {
            if ([GiveawayChromeUi]::WindowClass($hwnd) -ne '#32770') { continue }
            $root = [GiveawayChromeUi]::FromHandle($hwnd)
            if ($root -and (
                [GiveawayChromeUi]::FindButton($root, @('Select Folder')) -or
                [GiveawayChromeUi]::TreeContains($root, 'Select the extension directory')
            )) { return $hwnd }
        }
        return $null
    }
    if (-not $dialogHwnd) {
        Write-WindowSnapshot 'folder picker missing'
        throw 'The Select the extension directory dialog did not appear.'
    }
    Write-Log ('Folder picker title: ' + [GiveawayChromeUi]::WindowTitle($dialogHwnd))
    [GiveawayChromeUi]::FocusWindow($dialogHwnd)
    $dialog = [GiveawayChromeUi]::FromHandle($dialogHwnd)
    Write-ControlSnapshot -Root $dialog -Reason 'folder picker'
    $edits = @()
    foreach ($item in [GiveawayChromeUi]::Descendants($dialog)) {
        if ([GiveawayChromeUi]::SafeType($item) -eq [System.Windows.Automation.ControlType]::Edit) {
            Write-Log ('Folder picker edit: id=' + [GiveawayChromeUi]::SafeId($item) + ' name=' + [GiveawayChromeUi]::SafeName($item))
            $edits += $item
        }
    }
    $targetEdit = $null
    foreach ($id in @('1152', '1148', '1001', '3162', '41477')) {
        foreach ($edit in $edits) {
            if ([GiveawayChromeUi]::SafeId($edit) -eq $id) { $targetEdit = $edit; break }
        }
        if ($targetEdit) { break }
    }
    if (-not $targetEdit -and $edits.Count -gt 0) { $targetEdit = $edits[$edits.Count - 1] }
    $wrote = $false
    if ($targetEdit) { $wrote = [GiveawayChromeUi]::SetValue($targetEdit, $Folder) }
    Write-Log ("Folder path written through UI Automation: {0}" -f $wrote)
    if (-not $wrote) {
        Write-Log 'Using keyboard fallback for the folder picker.'
        $clipboardBackup = $null
        try { $clipboardBackup = [System.Windows.Forms.Clipboard]::GetDataObject() } catch { $clipboardBackup = $null }
        try {
            [System.Windows.Forms.Clipboard]::SetText($Folder)
            [GiveawayChromeUi]::FocusWindow($dialogHwnd)
            Start-Sleep -Milliseconds 200
            [GiveawayChromeUi]::SendKeysToForeground('^l')
            Start-Sleep -Milliseconds 200
            [GiveawayChromeUi]::SendKeysToForeground('^a')
            [GiveawayChromeUi]::SendKeysToForeground('^v')
            [GiveawayChromeUi]::SendKeysToForeground('{ENTER}')
            Start-Sleep -Milliseconds 600
        } finally {
            if ($null -ne $clipboardBackup) {
                try { [System.Windows.Forms.Clipboard]::SetDataObject($clipboardBackup, $true) } catch {
                    Write-Log 'Could not restore the previous clipboard contents.' 'WARN'
                }
            }
        }
    }
    $select = [GiveawayChromeUi]::FindButton($dialog, @('Select Folder', 'Select', 'OK'))
    if (-not $select) {
        foreach ($item in [GiveawayChromeUi]::Descendants($dialog)) {
            if ([GiveawayChromeUi]::SafeId($item) -eq '1' -and [GiveawayChromeUi]::SafeType($item) -eq [System.Windows.Automation.ControlType]::Button) {
                $select = $item
                break
            }
        }
    }
    if (-not $select) { throw 'Could not find the Select Folder button.' }
    Write-Log ('Clicking folder button: ' + [GiveawayChromeUi]::SafeName($select))
    if (-not [GiveawayChromeUi]::Invoke($select)) { throw 'Could not click Select Folder.' }
    Start-Sleep -Milliseconds 800
    $stillOpen = $false
    foreach ($hwnd in [GiveawayChromeUi]::TopWindows()) {
        if ($hwnd -eq $dialogHwnd) { $stillOpen = $true; break }
    }
    if ($stillOpen) {
        Write-Log 'Folder picker stayed open after the first Select Folder click. Clicking again.'
        $dialog = [GiveawayChromeUi]::FromHandle($dialogHwnd)
        $select = [GiveawayChromeUi]::FindButton($dialog, @('Select Folder', 'Select', 'OK'))
        if ($select) { [void][GiveawayChromeUi]::Invoke($select) }
        Start-Sleep -Milliseconds 800
    }
}

function Test-IsExtensionToggle {
    param($Element)
    if ($null -eq $Element) { return $false }
    $id = [GiveawayChromeUi]::SafeId($Element)
    $name = [GiveawayChromeUi]::SafeName($Element)
    if ($id -eq 'enableToggle') { return $true }
    if ($name -eq 'On, extension enabled' -or $name -eq 'Off') { return $true }
    return $false
}

function Find-PermissionApproveButton {
    $roots = New-Object System.Collections.Generic.List[object]
    $chrome = Get-ChromeAutomationRoot
    if ($chrome) { $roots.Add($chrome) | Out-Null }
    foreach ($hwnd in [GiveawayChromeUi]::TopWindows()) {
        if ([GiveawayChromeUi]::WindowClass($hwnd) -ne 'Chrome_WidgetWin_1') { continue }
        $root = [GiveawayChromeUi]::FromHandle($hwnd)
        if ($root) { $roots.Add($root) | Out-Null }
    }

    $approveNames = @('Add extension', 'Accept permissions', 'Allow', 'Allow on all websites')
    foreach ($root in $roots) {
        $hasExtension = [GiveawayChromeUi]::TreeContains($root, $ExtensionName)
        $hasDialogText = $false
        foreach ($text in @('read and change all your data', 'Accept permissions', 'Add extension', 'added to Chrome')) {
            if ([GiveawayChromeUi]::TreeContains($root, $text)) { $hasDialogText = $true; break }
        }
        if (-not ($hasExtension -and $hasDialogText)) { continue }
        Write-Log 'A permission dialog for Ziggy''s Giveaway Picker appears to be open.'
        foreach ($item in [GiveawayChromeUi]::Descendants($root)) {
            if (Test-IsExtensionToggle $item) { continue }
            $type = [GiveawayChromeUi]::SafeType($item)
            if ($type -ne [System.Windows.Automation.ControlType]::Button -and
                $type -ne [System.Windows.Automation.ControlType]::SplitButton) { continue }
            $buttonName = [GiveawayChromeUi]::SafeName($item)
            foreach ($want in $approveNames) {
                if ([string]::Equals($buttonName, $want, [System.StringComparison]::OrdinalIgnoreCase)) {
                    return $item
                }
            }
        }
    }
    return $null
}

function Approve-PermissionIfAsked {
    Write-LogSection 'Permission prompt'
    $deadline = (Get-Date).AddSeconds(6)
    $sawClick = $false
    while ((Get-Date) -lt $deadline) {
        $button = Find-PermissionApproveButton
        if ($button) {
            Write-Log ('Clicking permission button: ' + [GiveawayChromeUi]::SafeName($button) + ' id=' + [GiveawayChromeUi]::SafeId($button))
            if ([GiveawayChromeUi]::Invoke($button)) {
                $sawClick = $true
                Write-Log 'Approved a Chrome permission dialog for Ziggy''s Giveaway Picker.'
                Start-Sleep -Milliseconds 600
                continue
            }
            Write-Log 'Permission button was found but could not be clicked.' 'WARN'
        }
        Start-Sleep -Milliseconds 400
    }
    if (-not $sawClick) { Write-Log 'No permission dialog for Ziggy''s Giveaway Picker was shown.' }
}

function Find-SearchBox {
    param($Root)
    if ($null -eq $Root) { return $null }
    foreach ($item in [GiveawayChromeUi]::Descendants($Root)) {
        if ([GiveawayChromeUi]::SafeId($item) -eq 'searchInput') { return $item }
    }
    return $null
}

function Enable-GiveawayPicker {
    Write-LogSection 'Enable Ziggy Giveaway Picker'
    $root = Get-ChromeAutomationRoot
    $toggle = $null
    if ($root) { $toggle = [GiveawayChromeUi]::FindToggleForExtension($root, $ExtensionName) }
    if (-not $toggle) {
        Write-Log 'Ziggy toggle was not visible. Filtering the extensions list.'
        $search = Find-SearchBox $root
        if ($search -and [GiveawayChromeUi]::SetValue($search, $ExtensionName)) {
            Start-Sleep -Seconds 1
            $root = Get-ChromeAutomationRoot
            $toggle = [GiveawayChromeUi]::FindToggleForExtension($root, $ExtensionName)
        }
    }
    if (-not $toggle) {
        Write-ControlSnapshot -Root (Get-ChromeAutomationRoot) -Reason 'Ziggy toggle not found'
        throw 'Could not find the enable toggle for Ziggy''s Giveaway Picker.'
    }
    $toggleName = [GiveawayChromeUi]::SafeName($toggle)
    Write-Log ("Ziggy enableToggle id={0} name={1}" -f [GiveawayChromeUi]::SafeId($toggle), $toggleName)
    if ($toggleName -eq 'Off' -or $toggleName -like 'Off*') {
        Write-Log 'Ziggy''s Giveaway Picker is Off. Turning on only that toggle.'
        if (-not [GiveawayChromeUi]::Invoke($toggle)) { throw 'Could not turn on Ziggy''s Giveaway Picker.' }
        Start-Sleep -Milliseconds 800
        Approve-PermissionIfAsked
        $root = Get-ChromeAutomationRoot
        $toggle = [GiveawayChromeUi]::FindToggleForExtension($root, $ExtensionName)
        if (-not $toggle) { throw 'Ziggy''s Giveaway Picker toggle disappeared after enabling it.' }
        $toggleName = [GiveawayChromeUi]::SafeName($toggle)
        Write-Log ("Ziggy enableToggle after click: {0}" -f $toggleName)
    } else {
        Write-Log 'Ziggy''s Giveaway Picker is already on.'
    }
    if ($toggleName -eq 'Off' -or $toggleName -like 'Off*') {
        throw 'Ziggy''s Giveaway Picker is still Off.'
    }
    $search = Find-SearchBox (Get-ChromeAutomationRoot)
    if ($search) { [void][GiveawayChromeUi]::SetValue($search, '') }
}

function Install-UnpackedGiveaway {
    param([string]$Folder)
    Enable-DeveloperMode
    Remove-OldGiveawayFromChrome
    Write-LogSection 'Load unpacked'
    $root = Get-ChromeAutomationRoot
    Write-ControlSnapshot -Root $root -Reason 'before Load unpacked'
    $load = [GiveawayChromeUi]::FindButton($root, @('Load unpacked'))
    if (-not $load) { throw 'Load unpacked was not found.' }
    Write-Log ("Clicking Load unpacked for {0}" -f $Folder)
    if (-not [GiveawayChromeUi]::Invoke($load)) { throw 'Could not click Load unpacked.' }
    Select-ExtensionFolder -Folder $Folder
    Approve-PermissionIfAsked
    Enable-GiveawayPicker
    $ok = Wait-Until -TimeoutSeconds 15 -Condition {
        $fresh = Get-ChromeAutomationRoot
        if (-not $fresh) { return $false }
        if ([GiveawayChromeUi]::TreeContains($fresh, $ExtensionName) -and [GiveawayChromeUi]::TreeContains($fresh, $ExpectedVersion)) {
            return $true
        }
        return $false
    }
    $fresh = Get-ChromeAutomationRoot
    Write-ControlSnapshot -Root $fresh -Reason 'after Load unpacked'
    if ($ok) {
        Write-Log ("chrome://extensions shows {0} version {1}." -f $ExtensionName, $ExpectedVersion)
        return
    }
    if ($fresh -and [GiveawayChromeUi]::TreeContains($fresh, $ExtensionName)) {
        Write-Log ("Chrome shows {0}, but version {1} was not visible on the card." -f $ExtensionName, $ExpectedVersion) 'WARN'
        return
    }
    throw 'V2.0 did not appear on chrome://extensions after Load unpacked.'
}

# ----- main -----
if ([string]::IsNullOrWhiteSpace($LogPath)) { $LogPath = Get-DefaultLogPath }
$script:LogPath = Get-FullPathSafe $LogPath
$logDir = Split-Path -Parent $script:LogPath
if ($logDir -and -not (Test-Path -LiteralPath $logDir)) {
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
}
@(
    'Ziggy Giveaway Picker V2.0 Command Prompt install log',
    ('Started: ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss.fff')),
    'This debugging build writes a log. A later working version can drop it.',
    ''
) | Set-Content -LiteralPath $script:LogPath -Encoding UTF8

$exitCode = 0
$relaunched = $false
try {
    Write-LogSection 'Start'
    Write-Log 'Launcher: Command Prompt'
    if ($LauncherPath) {
        Write-Log ("Script: {0}" -f $LauncherPath)
    } else {
        Write-Log ("Script: {0}" -f $PSCommandPath)
    }
    Write-Log ("Engine script: {0}" -f $PSCommandPath)
    if ($ScriptDir) { Write-Log ("Script folder: {0}" -f $ScriptDir) }
    Write-Log ("Log: {0}" -f $script:LogPath)
    Write-Log ("PowerShell: {0}" -f $PSVersionTable.PSVersion)
    Write-Log 'Engine: built-in Windows PowerShell. Command Prompt starts this installer; Chrome UI Automation runs through PowerShell because batch cannot drive those Chrome controls by itself.'
    Write-Log ("OS: {0}" -f $env:OS)
    Write-Log ("Apartment: {0}" -f [System.Threading.Thread]::CurrentThread.GetApartmentState())
    Write-Log 'Chrome will not be closed.'

    if ($env:OS -ne 'Windows_NT') { throw 'This script runs on Windows with Windows PowerShell 5.1.' }

    if ([System.Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA') {
        Write-Log 'Relaunching in STA so UI Automation and the clipboard work.'
        $relaunch = @('-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath, '-LogPath', $script:LogPath)
        if ($ZipPath) { $relaunch += @('-ZipPath', $ZipPath) }
        if ($InstallFolder) { $relaunch += @('-InstallFolder', $InstallFolder) }
        if ($ChromeProfile) { $relaunch += @('-ChromeProfile', $ChromeProfile) }
        if ($ScriptDir) { $relaunch += @('-ScriptDir', $ScriptDir) }
        if ($LauncherPath) { $relaunch += @('-LauncherPath', $LauncherPath) }
        $exe = Join-Path $PSHOME 'powershell.exe'
        if (-not (Test-Path -LiteralPath $exe)) { $exe = 'powershell.exe' }
        $proc = Start-Process -FilePath $exe -ArgumentList $relaunch -Wait -PassThru -NoNewWindow
        $exitCode = $proc.ExitCode
        $relaunched = $true
    }

    if (-not $relaunched) {
    $chromeExe = Find-ChromeExe
    $userData = Get-ChromeUserData
    $source = Resolve-GiveawaySource $ZipPath
    Write-Log ("Chrome exe: {0}" -f $chromeExe)
    Write-Log ("Chrome user data: {0}" -f $userData)
    Write-Log ("V2.0 source kind={0} path={1}" -f $source.Kind, $source.Path)
    if ($source.Kind -eq 'folder') { $script:PackageSourceFolder = $source.Path }
    Write-Log ("Chrome running at start: {0}" -f (@(Get-Process -Name 'chrome' -ErrorAction SilentlyContinue).Count -gt 0))

    if ([string]::IsNullOrWhiteSpace($InstallFolder)) {
        $InstallFolder = Join-Path $env:LOCALAPPDATA 'ZiggyGiveawayPicker'
    }
    $InstallFolder = Get-FullPathSafe $InstallFolder
    if ((Split-Path -Leaf $InstallFolder) -eq $ExtensionFolderName) {
        $InstallFolder = Split-Path -Parent $InstallFolder
    }

    Write-LogSection 'Find old extension'
    $recorded = @(Get-RecordedGiveawayInstalls $userData)
    $commonFolders = @(Get-CommonGiveawayFolders)
    if ($recorded.Count -eq 0) {
        Write-Log 'Old extension was not found in Chrome profile settings.'
    } else {
        Write-Log ("Old extension records found: {0}" -f $recorded.Count)
    }

    $loadedPaths = @()
    foreach ($item in $recorded) { if ($item.Path) { $loadedPaths += $item.Path } }
    $defaultLoaded = Join-Path $InstallFolder $ExtensionFolderName
    foreach ($path in $loadedPaths) {
        if (Test-SamePath $path $defaultLoaded) {
            $InstallFolder = Join-Path $env:LOCALAPPDATA 'ZiggyGiveawayPicker-V2.0'
            Write-Log ("Chrome currently loads {0}. Extracting V2.0 to {1} so the open browser does not keep the old files locked." -f $path, $InstallFolder)
            break
        }
    }
    Write-Log ("Install folder: {0}" -f $InstallFolder)

    $requestedProfile = Resolve-ProfileDirectory -UserData $userData -Requested $ChromeProfile
    $targetProfiles = New-Object System.Collections.Generic.List[string]
    if ($requestedProfile) {
        $targetProfiles.Add($requestedProfile) | Out-Null
    } else {
        foreach ($item in $recorded) {
            if (-not $targetProfiles.Contains($item.Profile)) { $targetProfiles.Add($item.Profile) | Out-Null }
        }
        if ($targetProfiles.Count -eq 0) { $targetProfiles.Add((Get-LastUsedProfile $userData)) | Out-Null }
    }
    Write-Log ('Target profiles: ' + ($targetProfiles -join ', '))
    Write-Log ('Last used profile: ' + (Get-LastUsedProfile $userData))

    Write-LogSection 'Extract V2.0'
    if ($source.Kind -eq 'folder') {
        $script:LoadedFolder = Install-GiveawayFiles -Source $source.Path -DestinationRoot $InstallFolder
    } else {
        $script:LoadedFolder = Expand-GiveawayZip -Zip $source.Path -DestinationRoot $InstallFolder
    }
    Write-Log ("V2.0 folder: {0}" -f $script:LoadedFolder)

    Initialize-UiAutomation

    $failures = @()
    foreach ($profileName in $targetProfiles) {
        Write-LogSection ("Profile {0}" -f $profileName)
        try {
            [void](Open-ChromeExtensionsPage -ChromePath $chromeExe -ProfileDirectory $profileName)
            Install-UnpackedGiveaway -Folder $script:LoadedFolder
            Write-Log ("Finished profile {0}." -f $profileName)
        } catch {
            $failures += ("Profile {0}: {1}" -f $profileName, $_.Exception.Message)
            Write-Log ("FAILED profile {0}: {1}" -f $profileName, $_.Exception.Message) 'ERROR'
            Write-Log ("Failure point stack: {0}" -f $_.ScriptStackTrace) 'ERROR'
            Write-WindowSnapshot 'failure'
            try { Write-ControlSnapshot -Root (Get-ChromeAutomationRoot) -Reason 'failure' } catch { }
        }
    }

    if ($failures.Count -eq 0) {
        Write-LogSection 'Remove old folders'
        $oldFolders = New-Object System.Collections.Generic.List[string]
        foreach ($item in $recorded) { if ($item.Path) { $oldFolders.Add($item.Path) | Out-Null } }
        foreach ($folder in $commonFolders) { $oldFolders.Add($folder) | Out-Null }
        foreach ($folder in @($oldFolders | Select-Object -Unique)) {
            Remove-OldGiveawayFolder -Folder $folder -KeepFolder $script:LoadedFolder
        }
        Write-Log 'Install finished. Chrome was left open.'
        Write-Log ("Keep this folder: {0}" -f $script:LoadedFolder)
    } else {
        $exitCode = 1
        Write-Log 'Install did not finish for every profile.' 'ERROR'
        foreach ($failure in $failures) { Write-Log $failure 'ERROR' }
        Write-Log 'Old unpacked folders were left in place because the Chrome clicks did not finish.'
    }
    }
} catch {
    $exitCode = 1
    Write-Log ('FAILURE: ' + $_.Exception.Message) 'ERROR'
    Write-Log ('Failure point stack: ' + $_.ScriptStackTrace) 'ERROR'
} finally {
    Write-Log ("Chrome process count at end: {0}" -f @(Get-Process -Name 'chrome' -ErrorAction SilentlyContinue).Count)
    Write-Log ("Exit code: {0}" -f $exitCode)
    Write-Host ''
    Write-Host ("Log written to {0}" -f $script:LogPath)
    if ($script:LoadedFolder) {
        Write-Host ("V2.0 folder: {0}" -f $script:LoadedFolder)
    }
}

exit $exitCode
