#!/usr/bin/env python3
"""Headless native-window integration using the existing fake sounddevice worker only."""
import os
from pathlib import Path
import tempfile
import tkinter as tk
from tkinter import messagebox
from native_recording_window import RecordingWindow

here = Path(__file__).resolve().parent
os.environ['PYTHONPATH'] = str(here / 'test_fixtures')
messagebox.askyesno = lambda *args, **kwargs: True
with tempfile.TemporaryDirectory(prefix='nodevision-window-test-') as directory:
    source = (here / 'native_recording_engine.mjs').read_text()
    source = source.replace("'./NativeRecordingEngine.mjs'", repr((here / 'NativeRecordingEngine.mjs').as_uri()))
    source = source.replace("'./NativeRecordingPipe.mjs'", repr((here / 'NativeRecordingPipe.mjs').as_uri()))
    source = source.replace("'./NativeRecordingDiagnostics.mjs'", repr((here / 'NativeRecordingDiagnostics.mjs').as_uri()))
    source = source.replace("fileURLToPath(new URL('../../ApplicationSystem/build/inst019-private/', import.meta.url))", repr(str(directory)))
    source = source.replace('createNativeRecordingEngine({ send })', f'createNativeRecordingEngine({{ send, directory: {str(directory)!r} }})')
    launcher = Path(directory) / 'fixture.mjs'
    launcher.write_text(source)
    root = tk.Tk()
    window = RecordingWindow(root, ['node', str(launcher)])
    stage = [0]
    attempts = [0]

    def advance():
        attempts[0] += 1
        if attempts[0] > 400:
            raise RuntimeError(f'Timed out at stage {stage[0]}: {window.status.get()}')
        if stage[0] == 0:
            assert str(window.buttons['Save'].cget('state')) == 'disabled'
            window.command('list', callback=window.listed)
            stage[0] = 1
        elif stage[0] == 1 and window.devices:
            window.input.current(0)
            window.rate.set('8000'); window.duration.set('0.0005'); window.channels.set('2')
            window.review()
            stage[0] = 2
        elif stage[0] == 2 and window.state == 'review' and window.canvas.find_all():
            assert 'channel 2' in window.preview_text.get()
            assert len(window.canvas.find_all()) <= 2
            assert str(window.buttons['Apply'].cget('state')) == 'normal'
            assert str(window.buttons['Save'].cget('state')) == 'disabled'
            window.apply()
            stage[0] = 3
        elif stage[0] == 3 and window.status.get().startswith('Applied 4 frames'):
            assert str(window.buttons['Save'].cget('state')) == 'normal'
            window.save()
            stage[0] = 4
        elif stage[0] == 4 and window.status.get().startswith('Saved 4 frames'):
            assert str(window.buttons['Reopen'].cget('state')) == 'normal'
            window.reopen()
            stage[0] = 5
        elif stage[0] == 5 and window.status.get().startswith('Reopened and verified 4 frames'):
            assert len(list(Path(directory).glob('native-*.wav'))) == 1
            assert len(list(Path(directory).glob('native-*.json'))) == 1
            print('PASS native GUI: fake input review, waveform, Apply, private save and reopen')
            window.close()
            return
        root.after(25, advance)

    root.after(25, advance)
    root.mainloop()
    assert stage[0] == 5
