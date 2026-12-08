# Sample project

The project a new editor opens with **Try the sample project** (see `apps/server/src/services/sampleProject.ts`). The desktop app ships this folder as its `sample` resource.

- `Breaking Slop News - Gu and Claudia.mp4`: a 48.6-second excerpt from the opening of Kuble’s *Breaking Slop News* encryption special, featuring the AI characters Gu and Claudia, encoded to 720p H.264/AAC at 24 fps.
  Source: Kuble. © Kuble AG, bundled as an example with Kuble Video Editor.
- `sample.json`: what the engine read from the video on a real import (its probe and its Whisper large-v3-turbo transcript with aligned word timings). It also holds the finished request, "Make it about 30 seconds", and that request's four cuts, in the video's own clock: the opening silence, the teaser sentence, the exact date, and the closing list of companies.

To replace the clip:

1. Import the new clip into a scratch library with the engine.
2. Copy its media fields and transcript into `sample.json`.
3. Write the request and cuts against the new transcript.
4. Run `apps/server/src/services/sampleProject.test.ts`.
