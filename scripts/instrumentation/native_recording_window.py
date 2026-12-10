#!/usr/bin/env python3
"""Standalone, manually operated Kali engineering recorder; no Notebook service."""
import json
import os
from pathlib import Path
import queue
import subprocess
import threading
import tkinter as tk
from tkinter import messagebox, ttk


class RecordingWindow:
    def __init__(self, root, engine_command=None):
        self.root = root
        root.title('Nodevision — trusted microphone recorder (ALSA verification update)')
        root.protocol('WM_DELETE_WINDOW', self.close)
        self.events, self.pending, self.next_id = queue.Queue(), {}, 0
        self.preview_lock, self.latest_preview = threading.Lock(), None
        self.devices, self.state, self.closing = [], 'idle', False
        self.stage, self.expected_frames, self.buttons = 'idle', 0, {}
        self.child = subprocess.Popen(engine_command or ['node', str(Path(__file__).with_name('native_recording_engine.mjs'))],
                                      stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)
        threading.Thread(target=self.read_output, daemon=True).start()
        self.make_controls()
        root.after(50, self.poll)

    def make_controls(self):
        panel = ttk.Frame(self.root, padding=12)
        panel.grid(sticky='nsew')
        self.root.columnconfigure(0, weight=1)
        panel.columnconfigure(1, weight=1)
        ttk.Label(panel, text='Standalone trusted engineering session. Close untrusted same-user Notebook processes first.').grid(row=0, column=0, columnspan=4, sticky='w')
        self.buttons['Refresh inputs'] = ttk.Button(panel, text='Refresh inputs', command=lambda: self.command('list', callback=self.listed))
        self.buttons['Refresh inputs'].grid(row=1, column=0, sticky='w', pady=5)
        self.input = ttk.Combobox(panel, state='readonly', width=60)
        self.input.grid(row=1, column=1, columnspan=3, sticky='ew')
        ttk.Label(panel, text='1. Refresh and select an input.  2. Review and record.  3. Apply, then Save, Reopen and Play.').grid(row=2, column=1, columnspan=3, sticky='w')
        self.rate, self.duration, self.channels = tk.StringVar(value='48000'), tk.StringVar(value='5'), tk.StringVar(value='2')
        for col, (label, value, choices) in enumerate((('Rate (Hz)', self.rate, ('48000', '44100', '16000', '8000')), ('Seconds (max 30)', self.duration, ('5', '10', '30')), ('Input channels', self.channels, ('2', '1')))):
            box = ttk.Frame(panel)
            box.grid(row=3, column=col, sticky='w', pady=5)
            ttk.Label(box, text=label).pack(anchor='w')
            ttk.Combobox(box, textvariable=value, values=choices, width=12).pack(anchor='w')
        self.canvas = tk.Canvas(panel, width=400, height=160, background='white', highlightthickness=1)
        self.canvas.grid(row=4, column=0, columnspan=4, sticky='w', pady=4)
        self.progress = ttk.Progressbar(panel, length=400, maximum=1, value=0)
        self.progress.grid(row=5, column=0, columnspan=4, sticky='w')
        self.preview_text = tk.StringVar(value='No live acquisition.')
        ttk.Label(panel, textvariable=self.preview_text, wraplength=700).grid(row=6, column=0, columnspan=4, sticky='w')
        buttons = ttk.Frame(panel)
        buttons.grid(row=7, column=0, columnspan=4, sticky='w', pady=8)
        for text, action in (('Review and record', self.review), ('Stop', lambda: self.command('stop')), ('Discard', self.discard), ('Apply', self.apply), ('Save', self.save), ('Reopen', self.reopen), ('Play saved', self.play)):
            button = ttk.Button(buttons, text=text, command=action)
            button.pack(side='left', padx=2)
            self.buttons[text] = button
        self.status = tk.StringVar(value='Refresh inputs to begin. No microphone has been opened.')
        ttk.Label(panel, textvariable=self.status, wraplength=700).grid(row=8, column=0, columnspan=4, sticky='w')
        self.path = tk.StringVar(value='')
        ttk.Label(panel, textvariable=self.path, wraplength=700).grid(row=9, column=0, columnspan=4, sticky='w')
        self.diagnostics = tk.StringVar(value='Starting private diagnostics…')
        ttk.Label(panel, textvariable=self.diagnostics, wraplength=700).grid(row=10, column=0, columnspan=4, sticky='w')
        self.set_stage('idle')

    def set_stage(self, stage):
        self.stage = stage
        enabled = {
            'idle': {'Refresh inputs', 'Review and record'},
            'preparing': set(), 'recording': {'Stop', 'Discard'},
            'review': {'Apply', 'Discard'}, 'incomplete': {'Discard'},
            'applied': {'Save'}, 'saved': {'Reopen', 'Play saved'},
            'faulted': set(),
        }[stage]
        for name, button in self.buttons.items():
            button.configure(state='normal' if name in enabled else 'disabled')

    def discard(self):
        self.command('discard', callback=lambda _: self.set_stage('idle'))

    def read_output(self):
        try:
            for line in self.child.stdout:
                try:
                    item = json.loads(line)
                    if item.get('event') == 'preview':
                        with self.preview_lock:
                            self.latest_preview = item
                    else:
                        self.events.put(item)
                except json.JSONDecodeError:
                    self.events.put({'event': 'error', 'error': 'Invalid engine response.'})
        finally:
            self.events.put({'event': 'closed'})

    def command(self, command, options=None, callback=None):
        if self.closing and command != 'dispose':
            return
        self.next_id += 1
        self.pending[self.next_id] = callback
        try:
            self.child.stdin.write(json.dumps({'id': self.next_id, 'command': command, 'options': options}) + '\n')
            self.child.stdin.flush()
        except (BrokenPipeError, OSError) as error:
            self.status.set('Engine unavailable: ' + str(error))

    def render_preview(self, item):
        self.canvas.delete('all')
        lane, previous_x = [], -1
        for x1, y1, x2, y2 in item.get('lines', []):
            if x1 <= previous_x and lane:
                self.canvas.create_line(*lane, fill='#2365a0')
                lane = []
            lane.extend((x1, y1, x2, y2))
            previous_x = x1
        if lane:
            self.canvas.create_line(*lane, fill='#2365a0')
        self.preview_text.set(item.get('text', ''))

    def poll(self):
        with self.preview_lock:
            preview, self.latest_preview = self.latest_preview, None
        if preview is not None:
            self.render_preview(preview)
        try:
            while True:
                item = self.events.get_nowait()
                if 'id' in item:
                    callback = self.pending.pop(item['id'], None)
                    if item.get('error'):
                        self.status.set(item['error'])
                        if self.stage == 'preparing':
                            self.set_stage('idle')
                        if self.closing:
                            messagebox.showerror('Cleanup unconfirmed', item['error'], parent=self.root)
                    elif callback and not self.closing:
                        callback(item.get('result'))
                elif item.get('event') == 'diagnostics':
                    self.diagnostics.set('Private session diagnostics: ' + item['path'])
                elif item.get('event') == 'state':
                    self.state = item.get('state', '')
                    frames, reason, cleanup = item.get('frames', 0), item.get('reason', ''), item.get('cleanupStatus', 'unknown')
                    if self.state == 'recording':
                        self.progress.configure(maximum=max(1, self.expected_frames), value=min(frames, self.expected_frames))
                        self.set_stage('recording')
                    elif self.state == 'review':
                        self.progress.configure(maximum=max(1, self.expected_frames), value=min(frames, self.expected_frames))
                        complete = frames == self.expected_frames and cleanup == 'adapter-stop-completed' and not reason.startswith('Acquisition failed:')
                        self.set_stage('review' if complete else 'incomplete')
                        reason += ' Press Apply, then Save.' if complete else ' Incomplete capture: press Discard.'
                    elif self.state in ('faulted', 'invalidated') or (self.state == 'idle' and cleanup in ('adapter-stop-failed', 'timed-out')):
                        self.set_stage('faulted')
                        reason += ' Close the window; device cleanup was not confirmed.' if cleanup in ('adapter-stop-failed', 'timed-out') else ' Close and reopen the window before recording again.'
                    self.status.set(f'{self.state}: {frames} frames. {reason} Cleanup: {cleanup}')
                elif item.get('event') == 'closed':
                    if self.closing:
                        self.root.destroy()
                        return
                    self.status.set('Recording engine exited; cleanup must be checked.')
                elif item.get('event') == 'error':
                    self.status.set(item['error'])
        except queue.Empty:
            pass
        self.root.after(50, self.poll)

    def listed(self, devices):
        self.devices = devices
        self.input['values'] = [f"{d['index']}: {d['name']} ({d['host_api']}; {d['max_input_channels']} input channels)" for d in devices]
        self.input.set('')
        self.status.set(f'{len(devices)} guest input(s) found. Select an endpoint; no recording has started.')

    def review(self):
        selected = self.input.current()
        if selected < 0:
            self.status.set('Refresh and select an input first.')
            return
        try:
            options = {'index': self.devices[selected]['index'], 'sampleRate': int(self.rate.get()), 'duration': float(self.duration.get()), 'channels': int(self.channels.get())}
        except ValueError:
            self.status.set('Enter a numeric rate, duration and channel count.')
            return
        self.expected_frames = round(options['sampleRate'] * options['duration'])
        self.progress.configure(maximum=max(1, self.expected_frames), value=0)
        self.set_stage('preparing')
        self.command('prepare', options, self.review_prepared)

    def review_prepared(self, description):
        text = (f"Input: {description['device']}\nRate: {description['sampleRate']} Hz\n"
                f"Channels: {len(description['channels'])}\nMaximum duration: {description['durationSeconds']} s\n\n"
                'Approve this one microphone acquisition? Recording starts immediately.')
        if messagebox.askyesno('One-use microphone acquisition', text, parent=self.root, default='no'):
            self.command('approve')
        else:
            self.command('deny', callback=self.denied)

    def denied(self, _):
        self.set_stage('idle')
        self.status.set('Acquisition denied. No microphone was opened.')

    def apply(self):
        def applied(result):
            self.set_stage('applied')
            self.status.set(f"Applied {result['format']['frames']} frames. Cleanup: {result['cleanup']}. Press Save.")
        self.command('apply', callback=applied)

    def save(self):
        def saved(result):
            self.set_stage('saved')
            self.path.set(f"WAV: {result['wavPath']}\nMetadata: {result['metadataPath']}\nImport the WAV explicitly into Nodevision's WAV editor.")
            self.status.set(f"Saved {result['format']['frames']} frames; SHA-256 {result['sha']}. Press Reopen, then Play saved.")
        self.command('save', callback=saved)

    def reopen(self):
        self.command('reopen', callback=lambda result: self.status.set(f"Reopened and verified {result['format']['frames']} frames, {result['format']['sampleRate']} Hz, {result['format']['channels']} channels."))

    def play(self):
        self.status.set('Playing the saved WAV through Kali audio…')
        self.command('play', callback=lambda _: self.status.set('Saved WAV playback completed.'))

    def close(self):
        if self.closing:
            return
        if self.stage == 'applied' and not messagebox.askyesno('Unsaved recording', 'The applied recording has not been saved. Close and discard the in-memory recording?', parent=self.root, default='no'):
            return
        self.closing = True
        self.status.set('Closing the recording session and releasing its device…')
        self.command('dispose')


def main():
    root = tk.Tk()
    RecordingWindow(root)
    root.mainloop()


if __name__ == '__main__':
    main()
