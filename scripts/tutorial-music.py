"""Sottofondo dei video per sito e social: composto qui, quindi senza licenze.

Accordi lenti e note pizzicate leggere. Uso: python tutorial-music.py <file.wav>
"""
import sys

import numpy as np
import soundfile as sf

RATE = 48000
BEAT = 60 / 76
CHORDS = [[48, 55, 64, 67], [45, 52, 60, 67], [41, 53, 60, 64], [43, 55, 59, 62]]  # Do, La-, Fa, Sol
BARS = 24

hz = lambda note: 440 * 2 ** ((note - 69) / 12)
out = np.zeros(int((BARS * 4 + 4) * BEAT * RATE))


def add(start, signal):
    a = int(start * RATE)
    out[a:a + len(signal)] += signal[: max(0, len(out) - a)]


for bar in range(BARS):
    chord = CHORDS[bar % 4]
    t = np.arange(int(5.2 * BEAT * RATE)) / RATE
    envelope = np.clip(t / 0.9, 0, 1) * np.clip((t[-1] - t) / 1.1, 0, 1)
    for note in chord:
        pad = sum(np.sin(2 * np.pi * hz(note) * detune * t) / 3 for detune in (0.998, 1, 1.002))
        add(bar * 4 * BEAT, 0.05 * envelope * (pad + 0.15 * np.sin(4 * np.pi * hz(note) * t)))
    for step, pick in enumerate([0, 2, 3, 2, 1, 3, 2, 3]):
        t = np.arange(int(1.3 * RATE)) / RATE
        f = hz(chord[pick] + 12)
        pluck = np.exp(-4.2 * t) * np.clip(t / 0.006, 0, 1) * (np.sin(2 * np.pi * f * t) + 0.25 * np.exp(-6 * t) * np.sin(4 * np.pi * f * t))
        add((bar * 4 + step / 2) * BEAT, 0.045 * pluck)

for delay, gain in ((0.21, 0.28), (0.37, 0.18), (0.61, 0.1)):  # un po' d'aria
    n = int(delay * RATE)
    out[n:] += gain * out[:-n]
sf.write(sys.argv[1], 0.7 * out / np.abs(out).max(), RATE)
