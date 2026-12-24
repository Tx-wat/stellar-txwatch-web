# Notification sound assets

The alert notification sounds used by txwatch-web are **synthesized at runtime**
using the Web Audio API (no bundled binary audio files).

## Presets

- `beep` (default): 880 Hz sine, short decay
- `chime`: 660 Hz -> 1320 Hz sine, gentle decay
- `ping`: 1200 Hz triangle, short decay
- `low`: 440 Hz sine, softer decay

## Licence

These tones are generated procedurally by project code (`lib/alertSounds.ts`) and
contain no third-party audio recordings or samples. They are original to this
project and released under the repository licence (Apache-2.0).
