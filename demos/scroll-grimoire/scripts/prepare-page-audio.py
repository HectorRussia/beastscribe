"""Prepare the four user-supplied recordings, without changing the originals.
Usage: python scripts/prepare-page-audio.py <source-directory>
No ffmpeg required: trimmed, peak-normalized mono PCM WAV, with 8ms fades.
"""
import array
import pathlib
import sys
import wave

sources = [
    ('Page_turning_sound_o_#1-1792745925710.wav', .565, 2.235),
    ('Page_turning_sound_o_#2-1792745957473.wav', .215, 2.685),
    ('Page_turning_sound_o_#3-1792745957473.wav', .615, 2.985),
    ('Page_turning_sound_o_#4-1792745957473.wav', .415, 2.985),
]
output = pathlib.Path(__file__).resolve().parents[1] / 'public' / 'audio'
output.mkdir(parents=True, exist_ok=True)
for index, (name, start, end) in enumerate(sources, 1):
    with wave.open(str(pathlib.Path(sys.argv[1]) / name), 'rb') as source:
        assert source.getsampwidth() == 2 and source.getnchannels() == 2
        rate = source.getframerate()
        source.setpos(round(start * rate))
        samples = array.array('h', source.readframes(round((end - start) * rate)))
        if sys.byteorder != 'little':
            samples.byteswap()
    mono = [(samples[i] + samples[i + 1]) / 2 for i in range(0, len(samples), 2)]
    gain = .65 * 32767 / max(1, max(abs(sample) for sample in mono))
    fade = round(rate * .008)
    encoded = array.array('h', (
        round(sample * gain * min(1, i / fade, (len(mono) - 1 - i) / fade))
        for i, sample in enumerate(mono)
    ))
    if sys.byteorder != 'little':
        encoded.byteswap()
    target = output / f'page-turn-{index}.wav'
    with wave.open(str(target), 'wb') as dest:
        dest.setnchannels(1)
        dest.setsampwidth(2)
        dest.setframerate(rate)
        dest.writeframes(encoded.tobytes())
    print(f'{target.name}: {len(mono) / rate:.2f}s, {target.stat().st_size} bytes, gain {gain:.2f}x')
