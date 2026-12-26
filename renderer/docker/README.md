# Run the avatar program on a Linux VPS

You need an x86 (Intel or AMD) VPS with 2 GB of memory and [Docker](https://docs.docker.com/engine/install/). ARM servers can't run RCCService.

1. Copy the `renderer` folder to the VPS.
2. Put the files of your RCCService folder in `renderer/docker/rcc`, so that `renderer/docker/rcc/RCCService.exe` exists.
3. In `renderer/docker`, copy `.env.example` to `.env` and fill in `RENDER_KEY`.
4. Start it. It comes back by itself after a restart of the VPS.

```bash
docker compose up -d --build
```

See what it's doing:

```bash
docker compose logs -f renderer
```

Close the program on your PC afterwards, so that only one draws. No ports have to be opened: keep them closed.
