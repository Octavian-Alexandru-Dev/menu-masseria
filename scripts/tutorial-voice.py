"""Voce dei video della guida: una frase, un file WAV (docs/tutorial.md).

Legge da stdin [{"text": ..., "file": ...}] e scrive i file. Kokoro (licenza
Apache 2.0) gira sul computer: nessun testo esce, nessun account serve.
Uso: python tutorial-voice.py <cartella del modello> <voce> <velocità>
"""
import json
import sys

import numpy as np
import onnxruntime as ort
import soundfile as sf
from kokoro_onnx import Kokoro

folder, voice, speed = sys.argv[1], sys.argv[2], float(sys.argv[3])
options = ort.SessionOptions()
options.intra_op_num_threads = 3  # lascia respirare il resto del computer
session = ort.InferenceSession(f"{folder}/kokoro-v1.0.onnx", options, providers=["CPUExecutionProvider"])
kokoro = Kokoro.from_session(session, f"{folder}/voices-v1.0.bin")

for line in json.load(sys.stdin):
    samples, rate = kokoro.create(line["text"], voice=voice, speed=speed, lang="it")
    loud = np.flatnonzero(np.abs(samples) > 0.01)  # via i silenzi in testa e in coda
    if len(loud):
        samples = samples[max(0, loud[0] - rate // 50):loud[-1] + rate // 10]
    sf.write(line["file"], samples, rate)
    print(f"{len(samples) / rate:5.1f} s  {line['text']}", flush=True)
