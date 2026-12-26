#!/usr/bin/env python3
"""Regenerates public/audio/*.wav. The clips are committed, so you only need this to change the voice.

Needs SVOX Pico (`apt install libttspico-utils`, Apache-2.0). Output is 16 kHz mono 16-bit PCM:
WAV decodes on every target browser and, unlike MP3/AAC, has no encoder delay before the sound.
"""
import array, math, pathlib, subprocess, tempfile, wave

OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "audio"
RATE = 16000
TARGET_RMS = 0.16   # of full scale, measured over the voiced part
PEAK_LIMIT = 0.95


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for letter in "CHKLQRST":
        with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
            subprocess.run(["pico2wave", "-l", "en-US", "-w", tmp.name, f"{letter}."], check=True)
            with wave.open(tmp.name) as w:
                assert (w.getframerate(), w.getnchannels(), w.getsampwidth()) == (RATE, 1, 2)
                pcm = array.array("h", w.readframes(w.getnframes()))
        x = [s / 32768 for s in pcm]
        peak = max(map(abs, x))
        loud = [i for i, s in enumerate(x) if abs(s) > peak * 0.012]
        x = x[max(0, loud[0] - 80): loud[-1] + 240]
        # RMS over 20 ms frames within 20 dB of the loudest, so quiet consonants don't skew it.
        frames = [math.sqrt(sum(s * s for s in x[i:i + 320]) / 320) for i in range(0, len(x) - 320, 320)]
        voiced = [f for f in frames if f > max(frames) / 10]
        gain = TARGET_RMS / math.sqrt(sum(f * f for f in voiced) / len(voiced))
        gain = min(gain, PEAK_LIMIT / max(map(abs, x)))
        fade_in, fade_out = 48, 200
        n = len(x)
        y = [s * gain * min(1, i / fade_in, (n - 1 - i) / fade_out) for i, s in enumerate(x)]
        with wave.open(str(OUT / f"{letter.lower()}.wav"), "wb") as w:
            w.setnchannels(1), w.setsampwidth(2), w.setframerate(RATE)
            w.writeframes(array.array("h", (round(s * 32767) for s in y)).tobytes())
        print(f"{letter}: {n / RATE:.3f}s gain {gain:.2f} peak {max(map(abs, y)):.2f}")


if __name__ == "__main__":
    main()
