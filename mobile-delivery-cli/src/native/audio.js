import { useEffect, useRef } from "react";
import Sound from "react-native-sound";

// The new-order ringtone: android/app/src/main/res/raw/<name>.mp3, played through react-native-sound.
// Keeps the small player interface the panel already used: loop, volume, seekTo(), play(), pause().
export function useAudioPlayer(name) {
  const ref = useRef(null);
  if (!ref.current) {
    let sound = null;
    let loop = false;
    let volume = 1;
    const load = () => {
      if (sound) return sound;
      sound = new Sound(name, Sound.MAIN_BUNDLE, (err) => {
        if (err) sound = null;
      });
      return sound;
    };
    ref.current = {
      set loop(v) {
        loop = !!v;
        load()?.setNumberOfLoops(loop ? -1 : 0);
      },
      get loop() {
        return loop;
      },
      set volume(v) {
        volume = v;
        load()?.setVolume(v);
      },
      get volume() {
        return volume;
      },
      seekTo(sec) {
        load()?.setCurrentTime(sec);
      },
      play() {
        const s = load();
        if (!s) return;
        s.setNumberOfLoops(loop ? -1 : 0);
        s.setVolume(volume);
        s.play();
      },
      pause() {
        sound?.pause();
      },
      release() {
        sound?.release();
        sound = null;
      },
    };
  }
  useEffect(() => () => ref.current?.release(), []);
  return ref.current;
}
