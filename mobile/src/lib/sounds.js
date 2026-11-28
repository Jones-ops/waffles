// Soft sound effects (off by default; Settings → Sounds). They respect the
// phone's silent switch and mix with other audio instead of interrupting it.
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { usePrefs } from '../store/prefs';

const SOURCES = {
  rustle: require('../../assets/sounds/paper-rustle.wav'),
  crack: require('../../assets/sounds/wax-crack.wav'),
  thud: require('../../assets/sounds/stamp-thud.wav'),
  drawer: require('../../assets/sounds/drawer-slide.wav'),
  mailDrop: require('../../assets/sounds/mail-drop.wav'),
};

const players = {};
let modeSet = false;

function player(name) {
  if (!players[name]) {
    players[name] = createAudioPlayer(SOURCES[name]);
    players[name].volume = 0.6;
  }
  return players[name];
}

/** Play a sound if sounds are on. name: rustle | crack | thud | drawer | mailDrop */
export function playSound(name) {
  if (!usePrefs.getState().sounds || !SOURCES[name]) return;
  try {
    if (!modeSet) {
      modeSet = true;
      setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
    }
    const p = player(name);
    p.seekTo(0).catch(() => {});
    p.play();
  } catch {
    // sound is decoration; never let it break anything
  }
}
