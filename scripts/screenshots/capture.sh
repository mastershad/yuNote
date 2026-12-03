#!/usr/bin/env bash
# Captures the five store screens for one language from the screenshot copy
# (com.yunote.app.shots) on a connected phone. See README.md next to this file.
#
# usage: scripts/screenshots/capture.sh <en|ru> <locale> <demo db> <raw out dir>
#   e.g. scripts/screenshots/capture.sh en en-US "$TMP/en/yunote.sqlite" "$TMP/raw"
#
# Tap coordinates are for a 1440x3200 screen (Galaxy S20 Ultra, WQHD+).
# Every tap first checks that the copy is in front, so a stray gesture can
# never land in the real yuNote (com.yunote.app) and its user data.
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash: keep /data/... paths for adb as written

LANG_CODE=$1 LOCALE=$2 DB=$3 RAW=$4
P=com.yunote.app.shots
mkdir -p "$RAW"

front() {
  adb shell dumpsys activity activities | grep -m1 topResumedActivity | grep -q "$P/" \
    || { echo "ABORT: $P is not in front" >&2; exit 1; }
}
tap() { front; adb shell input tap "$1" "$2"; }
shot() {
  front
  adb shell screencap -p /sdcard/yunote-shot.png
  adb pull /sdcard/yunote-shot.png "$RAW/$LANG_CODE-$1.png" >/dev/null
  adb shell rm /sdcard/yunote-shot.png
  echo "$RAW/$LANG_CODE-$1.png"
}

# Load the demo database and the language (per-app locale, Android 13+).
adb shell am force-stop $P
adb push "$DB" /data/local/tmp/yunote-shots.sqlite >/dev/null
adb shell "run-as $P rm -f databases/default/yunote.sqlite-wal databases/default/yunote.sqlite-shm databases/default/yunote.sqlite-journal"
adb shell "cat /data/local/tmp/yunote-shots.sqlite | run-as $P sh -c 'cat > databases/default/yunote.sqlite'"
adb shell rm /data/local/tmp/yunote-shots.sqlite
adb shell cmd locale set-app-locales $P --locales "$LOCALE"
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 7

shot 1-notes
# Long-press the third card (a loose note) and hold it over the second (a class).
front; adb shell input motionevent DOWN 500 1736; sleep 1.2
for y in 1700 1600 1500 1400 1350 1320; do adb shell input motionevent MOVE 520 $y; sleep 0.15; done
sleep 0.8; shot 2-drag
adb shell input motionevent MOVE 500 1736; sleep 0.3; adb shell input motionevent UP 500 1736; sleep 1
tap 372 744; sleep 2; shot 3-class   # first card: a class
tap 140 264; sleep 1.5               # class header back arrow
tap 1076 3063; sleep 2.5; shot 4-lists
tap 496 707; sleep 2; shot 5-list    # first list
tap 140 215; sleep 1                 # list "Close"
