# Microphone startup configuration

The single-tab microphone workflow is an explicit installation opt-in. To enable
it, create or edit `ServerSettings/Instrumentation.json` in the Nodevision
installation directory and set:

```json
{
  "trustedMicrophoneShell": true
}
```

Keep any other settings already in that file. Then start Nodevision normally
with `npm start` and open the local address reported at startup. The setting
persists across restarts and is local to this installation. It does not grant
microphone permission: the user must still select and authorize an input and
approve each recording and its release.

To return to the standard workspace, set `trustedMicrophoneShell` to `false`
or remove the setting and restart. To temporarily override the persistent
setting for one launch, use `NODEVISION_MICROPHONE_SHELL=0 npm start` (off) or
`NODEVISION_MICROPHONE_SHELL=1 npm start` (on). Without an explicit boolean
setting, the single-tab workflow remains off. Changes take effect at startup.

The single-tab shell is still being qualified for other workspace features;
save work before trying it and use the off switch if a feature is incompatible.
